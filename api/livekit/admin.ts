import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { cameraRestrictionMinutes, ordinaryMediaSources, readCameraRestriction } from "../_lib/roomCameraRestriction.js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { missingPlunkEnvironment, sendPlunkEmail } from "../_lib/plunk.js";
import { missingResendEnvironment, sendResendBatch } from "../_lib/resend.js";
import { RESEND_LEDGER_PREFIX, resendDailyLimit, selectRotationBatch, type RotationMember } from "../_lib/dailyScheduleRotation.js";
import { buildFoundingThanksEmail, FOUNDING_THANKS_CAMPAIGN } from "../_lib/foundingThanksEmail.js";
import { classifyYesterdayAudience, previousDateKey, utcDayBounds, yesterdayIntro, type YesterdayIntro, type YesterdayKind } from "../_lib/yesterdayInvite.js";
import { canReceiveDailyDigest, isLocalMorning, isPlausibleEmail } from "../_lib/dailyScheduleAudience.js";
import { dateKeyInTimeZone, hostSlotOverlapsLocalDate, normalizeEmailBaseUrl, renderInfiniteHostingSlots, sampleInfiniteHostingSlot, type DailyHostingSlot } from "../_lib/dailyScheduleHosting.js";
import {
  PLUNK_LIFECYCLE_EVENT_TYPES,
  emitPlunkTestSuite,
  plunkLifecycleStatus,
  processPlunkOutbox,
} from "../_lib/plunkLifecycle.js";

type LiveKitAdminAction =
  | "restrict_camera"
  | "restore_own_camera"
  | "mute_track"
  | "unmute_track"
  | "remove_participant"
  | "mute_camera"
  | "unmute_camera"
  | "turn_off_camera"
  | "turn_on_camera"
  | "mute_microphone"
  | "unmute_microphone";

type EmailAdminAction =
  | "plunk_test_preview"
  | "plunk_test_send"
  | "daily_schedule_preview"
  | "daily_schedule_send"
  | "daily_schedule_all_users"
  | "daily_schedule_saved_audience_get"
  | "daily_schedule_saved_audience_set"
  | "daily_schedule_send_saved_audience"
  | "daily_schedule_send_all_active"
  | "daily_schedule_yesterday_preview"
  | "daily_schedule_send_yesterday";

type SenderAdminAction =
  | "sender_outbox_list"
  | "sender_outbox_retry"
  | "sender_outbox_process"
  | "sender_test_all";

type RoomMediaAdminAction =
  | "prepare_room_soundtrack_upload"
  | "upload_room_soundtrack";

type GrowthAction = "send_friend_invite" | "capture_profile_country";

type AccessControlAction =
  | "session_bootstrap"
  | "moderation_restriction_create"
  | "moderation_restriction_list"
  | "moderation_restriction_revoke";

type AdminAction =
  | LiveKitAdminAction
  | EmailAdminAction
  | SenderAdminAction
  | RoomMediaAdminAction
  | AccessControlAction
  | GrowthAction;

type TrackKind = "camera" | "microphone" | "";

type Body = {
  action?: AdminAction | string;
  /** founding_thanks_send_batch: must equal FOUNDING_THANKS_CONFIRM. */
  confirmPhrase?: string;
  roomName?: string;
  sessionId?: string;
  participantIdentity?: string;
  partnerUserId?: string;
  durationMinutes?: number;
  matchKey?: string;
  inviteOnly?: boolean;
  scheduledAt?: string;
  targetUserId?: string;
  restrictionId?: string;
  reason?: string;
  internalNotes?: string;
  expiresAt?: string | null;
  trackSid?: string;
  trackKind?: "camera" | "microphone" | "video" | "audio" | string;

  // Daily schedule email actions
  scheduleDate?: string;
  limit?: number;
  selectedUserIds?: string[];
  audienceName?: string;
  testRequestId?: string;
  testPreviewHash?: string;
  includeSampleHostSlot?: boolean;
  localMorningOnly?: boolean;
  useRecipientLocalDate?: boolean;
  /** Send today's Resend batch to the next people in signup order. */
  rotation?: boolean;

  // Sender lifecycle email actions
  senderEventId?: string;
  senderTestEmail?: string;
  senderTestConfirmation?: string;

  // User-initiated friend invitation
  recipientEmail?: string;
  inviteMessage?: string;

  // Shared room soundtrack upload. New clients request a signed direct-upload
  // token so the audio body never passes through the Vercel function.
  fileName?: string;
  contentType?: string;
  fileSize?: number;
  audioBase64?: string;

  // deprecated / ignored for auth decisions
  isHost?: boolean;
  isModerator?: boolean;
};

type SessionRowLite = {
  id: string;
  host_id: string | null;
  assigned_server_id: string | null;
};

type LivekitServerRow = {
  id: string;
  ws_url: string | null;
};

type ActorRole = {
  userId: string;
  hostId: string;
  isHost: boolean;
  isModerator: boolean;
  isSuperAdmin: boolean;
};

type SessionContext = {
  sessionId: string;
  hostId: string;
  assignedServerId: string;
  livekitHost: string;
  usedLegacyFallback: boolean;
};

type DailyScheduleSessionRow = {
  id: string;
  title?: string | null;
  start_time?: string | null;
  duration_minutes?: number | null;
  host_id?: string | null;
  host_name?: string | null;
  format?: string | null;
  session_format_type?: string | null;
  is_silent?: boolean | null;
  is_private?: boolean | null;
  host_profile?: {
    id?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
  } | null;
};

type InfiniteHostingSlot = DailyHostingSlot;

type HostBookingRow = {
  id: string;
  session_id: string;
  user_id: string;
  booked_start_time: string;
  booked_end_time: string;
};

type RecipientCandidate = {
  userId: string;
  email: string;
  name: string;
  timeZone: string | null;
  scheduleDate: string;
  score: number;
  reasons: string[];
  lastSentAt: string | null;
  createdAt: string | null;
  enabled: boolean;
  unsubscribeToken: string;
};

type AdminEmailUser = {
  userId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  createdAt: string | null;
  emailConfirmed: boolean;
  enabled: boolean;
  lastSentAt: string | null;
  priorityOverride: number;
  unsubscribeToken: string;
};

function emailAudiencePriorityCompare(
  a: { lastSentAt?: string | null; createdAt?: string | null; email?: string | null },
  b: { lastSentAt?: string | null; createdAt?: string | null; email?: string | null }
) {
  const aNeverSent = !a.lastSentAt;
  const bNeverSent = !b.lastSentAt;
  if (aNeverSent !== bNeverSent) return aNeverSent ? -1 : 1;

  const time = (value?: string | null) => {
    const parsed = value ? new Date(value).getTime() : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  };

  if (aNeverSent && bNeverSent) {
    const newestSignupFirst = time(b.createdAt) - time(a.createdAt);
    if (newestSignupFirst) return newestSignupFirst;
  } else {
    const oldestSendFirst = time(a.lastSentAt) - time(b.lastSentAt);
    if (oldestSendFirst) return oldestSendFirst;
  }

  return 0;
}

const ACTOR_ROLE_CACHE_TTL_MS = 2_000;
const SESSION_CONTEXT_CACHE_TTL_MS = 15_000;

const DAILY_EMAIL_DEFAULT_LIMIT = 100;
const DAILY_EMAIL_MAX_FREE_LIMIT = 100;

const actorRoleCache = new Map<
  string,
  {
    expiresAt: number;
    value: ActorRole;
  }
>();

const sessionContextCache = new Map<
  string,
  {
    expiresAt: number;
    value: SessionContext;
  }
>();

const roomServiceClientCache = new Map<string, RoomServiceClient>();

function makeActorRoleCacheKey(accessToken: string, sessionId: string) {
  return `${String(sessionId || "").trim().toLowerCase()}::${String(accessToken || "").trim()}`;
}

function readActorRoleCache(accessToken: string, sessionId: string): ActorRole | null {
  const key = makeActorRoleCacheKey(accessToken, sessionId);
  const hit = actorRoleCache.get(key);
  if (!hit) return null;

  if (Date.now() >= hit.expiresAt) {
    actorRoleCache.delete(key);
    return null;
  }

  return hit.value;
}

function writeActorRoleCache(accessToken: string, sessionId: string, value: ActorRole) {
  const key = makeActorRoleCacheKey(accessToken, sessionId);
  actorRoleCache.set(key, {
    expiresAt: Date.now() + ACTOR_ROLE_CACHE_TTL_MS,
    value,
  });
}

function readSessionContextCache(sessionId: string): SessionContext | null {
  const key = String(sessionId || "").trim().toLowerCase();
  const hit = sessionContextCache.get(key);
  if (!hit) return null;

  if (Date.now() >= hit.expiresAt) {
    sessionContextCache.delete(key);
    return null;
  }

  return hit.value;
}

function writeSessionContextCache(sessionId: string, value: SessionContext) {
  const key = String(sessionId || "").trim().toLowerCase();
  sessionContextCache.set(key, {
    expiresAt: Date.now() + SESSION_CONTEXT_CACHE_TTL_MS,
    value,
  });
}

function nowMs() {
  return Date.now();
}

function elapsedMs(start: number) {
  return Math.max(0, Date.now() - start);
}

function env(name: string) {
  return String(process.env[name] || "").trim();
}

function parseBody(req: VercelRequest): Body {
  const raw = req.body as any;
  if (!raw) return {};

  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as Body;
    } catch {
      return {};
    }
  }

  return raw as Body;
}

function normalizeLiveKitHost(raw: string): string {
  let host = String(raw || "").trim();
  if (!host) return "";

  if (host.startsWith("wss://")) host = "https://" + host.slice("wss://".length);
  if (host.startsWith("ws://")) host = "http://" + host.slice("ws://".length);

  return host.replace(/\/+$/, "");
}

function getLegacyLiveKitHttpHost(): string {
  const candidates = [
    process.env.LIVEKIT_HTTP_URL,
    process.env.LIVEKIT_URL,
    process.env.VITE_LIVEKIT_URL,
  ];

  for (const c of candidates) {
    const norm = normalizeLiveKitHost(String(c || ""));
    if (norm) return norm;
  }

  return "";
}

function getBearerToken(req: VercelRequest): string {
  const h = String(req.headers.authorization || "");
  if (h.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return "";
}

function looksLikeUuid(v: string): boolean {
  const s = String(v || "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
}

function deriveSessionId(roomName?: string): string {
  const rn = String(roomName || "").trim().toLowerCase();
  if (rn.startsWith("session-")) {
    const rest = rn.slice("session-".length);
    if (looksLikeUuid(rest)) return rest;
  }
  return "";
}

function normalizeLiveKitAction(raw: unknown): LiveKitAdminAction | "" {
  const a = String(raw || "").trim().toLowerCase();

  if (a === "mute_track") return "mute_track";
  if (a === "unmute_track") return "unmute_track";
  if (a === "remove_participant") return "remove_participant";
  if (a === "restrict_camera" || a === "restore_own_camera") return a;

  if (a === "mute_camera" || a === "turn_off_camera") return "turn_off_camera";
  if (a === "unmute_camera" || a === "turn_on_camera") return "turn_on_camera";

  if (a === "mute_microphone") return "mute_microphone";
  if (a === "unmute_microphone") return "unmute_microphone";

  return "";
}

function normalizeEmailAction(raw: unknown): EmailAdminAction | "" {
  const a = String(raw || "").trim().toLowerCase();
  if (a === "plunk_test_preview" || a === "plunk_test_send") return a;

  if (a === "daily_schedule_preview") return "daily_schedule_preview";
  if (a === "daily_schedule_send") return "daily_schedule_send";
  if (a === "daily_schedule_all_users") return "daily_schedule_all_users";
  if (a === "daily_schedule_saved_audience_get") return "daily_schedule_saved_audience_get";
  if (a === "daily_schedule_saved_audience_set") return "daily_schedule_saved_audience_set";
  if (a === "daily_schedule_send_saved_audience") return "daily_schedule_send_saved_audience";
  if (a === "daily_schedule_send_all_active") return "daily_schedule_send_all_active";
  if (a === "daily_schedule_yesterday_preview") return "daily_schedule_yesterday_preview";
  if (a === "daily_schedule_send_yesterday") return "daily_schedule_send_yesterday";

  return "";
}

type FoundingThanksAction = "founding_thanks_preview" | "founding_thanks_send_test" | "founding_thanks_send_batch";

function normalizeFoundingThanksAction(raw: unknown): FoundingThanksAction | "" {
  const a = String(raw || "").trim().toLowerCase();
  if (a === "founding_thanks_preview" || a === "founding_thanks_send_test" || a === "founding_thanks_send_batch") return a;
  return "";
}

function normalizeSenderAdminAction(raw: unknown): SenderAdminAction | "" {
  const action = String(raw || "").trim().toLowerCase();
  if (action === "sender_outbox_list") return "sender_outbox_list";
  if (action === "sender_outbox_retry") return "sender_outbox_retry";
  if (action === "sender_outbox_process") return "sender_outbox_process";
  if (action === "sender_test_all") return "sender_test_all";
  return "";
}

function normalizeAccessControlAction(raw: unknown): AccessControlAction | "" {
  const action = String(raw || "").trim().toLowerCase();
  if (action === "session_bootstrap") return "session_bootstrap";
  if (action === "moderation_restriction_create") return "moderation_restriction_create";
  if (action === "moderation_restriction_list") return "moderation_restriction_list";
  if (action === "moderation_restriction_revoke") return "moderation_restriction_revoke";
  return "";
}

function normalizeRoomMediaAdminAction(raw: unknown): RoomMediaAdminAction | "" {
  const action = String(raw || "").trim().toLowerCase();
  if (action === "prepare_room_soundtrack_upload") {
    return "prepare_room_soundtrack_upload";
  }
  return action === "upload_room_soundtrack" ? "upload_room_soundtrack" : "";
}

function normalizeGrowthAction(raw: unknown): GrowthAction | "" {
  return String(raw || "").trim().toLowerCase() === "send_friend_invite"
    ? "send_friend_invite"
    : "";
}

const ROOM_SOUNDTRACK_BUCKET = "room-soundtracks";
const ROOM_SOUNDTRACK_MAX_BYTES = 30 * 1024 * 1024;
const ROOM_SOUNDTRACK_MIME_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
};

async function ensureRoomSoundtrackBucket(sb: SupabaseClient) {
  const options = {
    public: true,
    fileSizeLimit: ROOM_SOUNDTRACK_MAX_BYTES,
    allowedMimeTypes: Object.keys(ROOM_SOUNDTRACK_MIME_EXTENSIONS),
  };
  const { data: buckets, error: bucketListError } = await sb.storage.listBuckets();
  if (bucketListError) throw bucketListError;
  const exists = (buckets || []).some(
    (bucket) => bucket.name === ROOM_SOUNDTRACK_BUCKET,
  );
  if (!exists) {
    const { error } = await sb.storage.createBucket(
      ROOM_SOUNDTRACK_BUCKET,
      options,
    );
    if (error && !String(error.message || "").toLowerCase().includes("already")) {
      throw error;
    }
    return;
  }
  const { error } = await sb.storage.updateBucket(
    ROOM_SOUNDTRACK_BUCKET,
    options,
  );
  if (error) throw error;
}

function normalizeTrackKind(raw: unknown): TrackKind {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "camera" || s === "video") return "camera";
  if (s === "microphone" || s === "audio" || s === "mic") return "microphone";
  return "";
}

function sourceToKind(raw: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase();

  if (s === "1" || s.includes("camera")) return "camera";
  if (s === "2" || s.includes("microphone")) return "microphone";
  if (s === "3" || s.includes("screen_share")) return "screen_share";
  if (s === "4" || s.includes("screen_share_audio")) return "screen_share_audio";

  return s;
}

function typeToKind(raw: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s.includes("audio")) return "audio";
  if (s.includes("video")) return "video";
  return s;
}

function isTrackMatchKind(track: any, wanted: "camera" | "microphone") {
  const sourceKind = sourceToKind(track?.source);
  const typeKind = typeToKind(track?.type);
  const name = String(track?.name || "").toLowerCase();
  const mimeType = String(track?.mimeType || "").toLowerCase();
  const width = Number(track?.width || 0);
  const height = Number(track?.height || 0);

  if (wanted === "camera") {
    if (sourceKind === "camera") return true;
    if (typeKind === "video" && (width > 0 || height > 0)) return true;
    if (mimeType.startsWith("video/")) return true;
    if (name.includes("camera") || name.includes("cam") || name.includes("video")) return true;
    return false;
  }

  if (wanted === "microphone") {
    if (sourceKind === "microphone") return true;
    if (typeKind === "audio") return true;
    if (mimeType.startsWith("audio/")) return true;
    if (name.includes("microphone") || name.includes("mic")) return true;
    return false;
  }

  return false;
}

function getSupabaseAdminClient(supabaseUrl: string, serviceKey: string) {
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function assertAppAdmin(params: {
  sb: SupabaseClient;
  accessToken: string;
}) {
  const { sb, accessToken } = params;

  const { data: uData, error: uErr } = await sb.auth.getUser(accessToken);
  if (uErr || !uData?.user?.id) throw new Error("unauthorized");

  const userId = String(uData.user.id || "").trim().toLowerCase();
  if (!looksLikeUuid(userId)) throw new Error("unauthorized");

  const { data: adminRow, error: adminErr } = await sb
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (adminErr) {
    console.error("[admin] app admin check failed:", adminErr);
    throw new Error("admin_check_failed");
  }

  if (!adminRow?.user_id) throw new Error("admin_required");

  return { userId };
}

type AccountAccessControlRow = {
  id: string;
  user_id: string;
  created_by_user_id: string | null;
  reason: string;
  internal_notes: string | null;
  starts_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

function isMissingAccessControlStorage(error: unknown) {
  const code = String((error as { code?: string } | null)?.code || "");
  return code === "42P01" || code === "PGRST205";
}

function toAdminRestriction(row: AccountAccessControlRow) {
  return {
    id: `control:${row.id}`,
    banned_user_id: row.user_id,
    banned_by_user_id: row.created_by_user_id,
    reason: row.reason,
    internal_notes: row.internal_notes,
    starts_at: row.starts_at,
    expires_at: row.expires_at,
    revoked_at: row.revoked_at,
    created_at: row.created_at,
    control_source: "private" as const,
  };
}

async function handleAccessControlAction(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
  action: AccessControlAction;
}) {
  const { res, sb, accessToken, body, action } = params;
  res.setHeader("Cache-Control", "private, no-store, max-age=0");

  if (action === "session_bootstrap") {
    const { data: authData, error: authError } = await sb.auth.getUser(accessToken);
    const userId = String(authData?.user?.id || "").trim().toLowerCase();
    if (authError || !looksLikeUuid(userId)) return res.status(401).json({ state: "ready" });

    const now = new Date().toISOString();
    const { data, error } = await sb
      .from("account_access_controls")
      .select("id")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .lte("starts_at", now)
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .limit(1)
      .maybeSingle();

    if (error) {
      if (!isMissingAccessControlStorage(error)) {
        console.error("[bootstrap] state lookup failed", { code: String(error.code || "") });
      }
      return res.status(200).json({ state: "ready" });
    }

    return res.status(200).json({ state: data?.id ? "syncing" : "ready" });
  }

  const admin = await assertAppAdmin({ sb, accessToken });

  if (action === "moderation_restriction_create") {
    const targetUserId = String(body.targetUserId || "").trim().toLowerCase();
    const reason = String(body.reason || "").trim();
    const internalNotes = String(body.internalNotes || "").trim();
    const expiresAtRaw = body.expiresAt == null ? null : String(body.expiresAt).trim();
    const expiresAt = expiresAtRaw ? new Date(expiresAtRaw).toISOString() : null;

    if (!looksLikeUuid(targetUserId)) return res.status(400).json({ error: "invalid_target" });
    if (!reason) return res.status(400).json({ error: "reason_required" });

    const { data, error } = await sb
      .from("account_access_controls")
      .insert({
        user_id: targetUserId,
        created_by_user_id: admin.userId,
        reason,
        internal_notes: internalNotes || null,
        starts_at: new Date().toISOString(),
        expires_at: expiresAt,
      })
      .select("id, user_id, created_by_user_id, reason, internal_notes, starts_at, expires_at, revoked_at, created_at")
      .single<AccountAccessControlRow>();

    if (error || !data?.id) {
      if (isMissingAccessControlStorage(error)) {
        return res.status(503).json({ error: "moderation_setup_required" });
      }
      throw error || new Error("restriction_create_failed");
    }

    return res.status(200).json({ item: toAdminRestriction(data) });
  }

  if (action === "moderation_restriction_list") {
    const now = new Date().toISOString();
    const { data, error } = await sb
      .from("account_access_controls")
      .select("id, user_id, created_by_user_id, reason, internal_notes, starts_at, expires_at, revoked_at, created_at")
      .is("revoked_at", null)
      .lte("starts_at", now)
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingAccessControlStorage(error)) return res.status(200).json({ items: [] });
      throw error;
    }

    return res.status(200).json({ items: ((data || []) as AccountAccessControlRow[]).map(toAdminRestriction) });
  }

  const restrictionId = String(body.restrictionId || "").trim().toLowerCase();
  if (!looksLikeUuid(restrictionId)) return res.status(400).json({ error: "invalid_restriction" });

  const { data, error } = await sb
    .from("account_access_controls")
    .update({
      revoked_at: new Date().toISOString(),
      revoked_by_user_id: admin.userId,
    })
    .eq("id", restrictionId)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error) throw error;
  if (!data?.id) return res.status(404).json({ error: "restriction_not_found" });
  return res.status(200).json({ ok: true });
}
async function resolveSessionContext(params: {
  sb: SupabaseClient;
  sessionId: string;
}): Promise<SessionContext> {
  const { sb, sessionId } = params;

  const cached = readSessionContextCache(sessionId);
  if (cached) return cached;

  const { data: sessionRow, error: sessionErr } = await sb
    .from("sessions")
    .select("id, host_id, assigned_server_id")
    .eq("id", sessionId)
    .single<SessionRowLite>();

  if (sessionErr || !sessionRow?.id) {
    throw new Error("session_not_found");
  }

  const hostId = String(sessionRow.host_id || "").trim().toLowerCase();
  const assignedServerId = String(sessionRow.assigned_server_id || "").trim();

  if (!looksLikeUuid(assignedServerId)) {
    const legacyHost = getLegacyLiveKitHttpHost();
    if (!legacyHost) {
      throw new Error("legacy_livekit_host_missing");
    }

    const result: SessionContext = {
      sessionId: String(sessionRow.id || "").trim().toLowerCase(),
      hostId,
      assignedServerId: "",
      livekitHost: legacyHost,
      usedLegacyFallback: true,
    };

    writeSessionContextCache(sessionId, result);
    return result;
  }

  const { data: serverRow, error: serverErr } = await sb
    .from("livekit_servers")
    .select("id, ws_url")
    .eq("id", assignedServerId)
    .eq("enabled", true)
    .single<LivekitServerRow>();

  if (serverErr || !serverRow?.id) {
    const legacyHost = getLegacyLiveKitHttpHost();
    if (!legacyHost) {
      throw new Error("livekit_server_not_found");
    }

    const result: SessionContext = {
      sessionId: String(sessionRow.id || "").trim().toLowerCase(),
      hostId,
      assignedServerId,
      livekitHost: legacyHost,
      usedLegacyFallback: true,
    };

    writeSessionContextCache(sessionId, result);
    return result;
  }

  const livekitHost = normalizeLiveKitHost(String(serverRow.ws_url || ""));
  if (!livekitHost) {
    throw new Error("livekit_server_url_missing");
  }

  const result: SessionContext = {
    sessionId: String(sessionRow.id || "").trim().toLowerCase(),
    hostId,
    assignedServerId: String(serverRow.id || "").trim(),
    livekitHost,
    usedLegacyFallback: false,
  };

  writeSessionContextCache(sessionId, result);
  return result;
}

async function getActorRole(params: {
  sb: SupabaseClient;
  accessToken: string;
  sessionContext: SessionContext;
}): Promise<ActorRole> {
  const { sb, accessToken, sessionContext } = params;
  const { sessionId, hostId } = sessionContext;

  const cached = readActorRoleCache(accessToken, sessionId);
  if (cached) {
    return cached;
  }

  const { data: uData, error: uErr } = await sb.auth.getUser(accessToken);
  if (uErr || !uData?.user) throw new Error("unauthorized");

  const userId = String(uData.user.id || "").toLowerCase();
  if (!looksLikeUuid(userId)) throw new Error("unauthorized");

  const isHost = !!hostId && hostId === userId;

  const { data: adminRow, error: adminError } = await sb
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (adminError) {
    console.error("[livekit-admin] super-admin role check failed:", adminError);
  }

  const isSuperAdmin = !adminError && !!adminRow?.user_id;

  let isModerator = false;
  if (!isHost && !isSuperAdmin) {
    const { data: rData, error: rErr } = await sb
      .from("session_role_assignments")
      .select("id")
      .eq("session_id", sessionId)
      .eq("user_id", userId)
      .eq("role", "moderator")
      .limit(1);

    if (!rErr && Array.isArray(rData) && rData.length > 0) {
      isModerator = true;
    }
  }

  if (!isHost && !isModerator && !isSuperAdmin) {
    const { data: lease, error: leaseErr } = await sb
      .from("infinite_room_host_leases")
      .select("user_id,expires_at")
      .eq("session_id", sessionId)
      .eq("user_id", userId)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (!leaseErr && lease?.user_id) {
      const { data: ownerAttendance, error: ownerAttendanceErr } = hostId
        ? await sb
            .from("session_attendance")
            .select("user_id")
            .eq("session_id", sessionId)
            .eq("user_id", hostId)
            .is("left_at", null)
            .gte(
              "last_seen_at",
              new Date(Date.now() - 120_000).toISOString(),
            )
            .limit(1)
        : { data: [], error: null };

      const ownerIsPresent =
        !ownerAttendanceErr &&
        Array.isArray(ownerAttendance) &&
        ownerAttendance.length > 0;
      if (!ownerIsPresent) isModerator = true;
    }
  }

  const result: ActorRole = {
    userId,
    hostId,
    isHost,
    isModerator,
    isSuperAdmin,
  };

  writeActorRoleCache(accessToken, sessionId, result);
  return result;
}

function getRoomServiceClient(livekitHost: string, apiKey: string, apiSecret: string) {
  const cacheKey = `${livekitHost}::${apiKey}`;
  const cached = roomServiceClientCache.get(cacheKey);
  if (cached) return cached;

  const svc = new RoomServiceClient(livekitHost, apiKey, apiSecret);
  roomServiceClientCache.set(cacheKey, svc);
  return svc;
}

async function resolveTrackSidForKind(args: {
  svc: RoomServiceClient;
  roomName: string;
  participantIdentity: string;
  wantedKind: "camera" | "microphone";
}): Promise<string> {
  const participants = await args.svc.listParticipants(args.roomName);
  const participant = (participants || []).find(
    (p: any) => String(p?.identity || "").trim() === args.participantIdentity
  );

  if (!participant) {
    throw new Error("participant_not_found");
  }

  const tracks = Array.isArray((participant as any)?.tracks) ? (participant as any).tracks : [];
  const exact = tracks.find((t: any) => isTrackMatchKind(t, args.wantedKind));

  const sid = String(exact?.sid || "").trim();
  if (!sid) {
    throw new Error(`${args.wantedKind}_track_not_found`);
  }

  return sid;
}

function clampDailyEmailLimit(raw: any) {
  const n = Math.max(1, Math.min(DAILY_EMAIL_MAX_FREE_LIMIT, Math.round(Number(raw || DAILY_EMAIL_DEFAULT_LIMIT))));
  return Number.isFinite(n) ? n : DAILY_EMAIL_DEFAULT_LIMIT;
}

function getAppUrl() {
  return normalizeEmailBaseUrl(env("APP_URL") || env("VITE_APP_URL") || "https://www.mysession.club");
}

function ymd(date: Date) {
  return date.toISOString().slice(0, 10);
}

function parseScheduleDate(raw: any) {
  const s = String(raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parsed = new Date(`${s}T00:00:00.000Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === s) return s;
  }
  return ymd(new Date());
}

function dayBounds(scheduleDate: string) {
  const start = new Date(`${scheduleDate}T00:00:00.000Z`);
  const end = new Date(start.getTime() + 86_400_000);

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

const DAILY_EMAIL_REGIONAL_TIME_ZONES = [
  { label: "US East", timeZone: "America/New_York" },
  { label: "US West", timeZone: "America/Los_Angeles" },
  { label: "Europe", timeZone: "Europe/Berlin" },
  { label: "India", timeZone: "Asia/Kolkata" },
  { label: "Australia", timeZone: "Australia/Sydney" },
] as const;

function normalizeTimeZone(raw: unknown): string | null {
  const timeZone = String(raw || "").trim();
  if (!timeZone) return null;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return timeZone;
  } catch {
    return null;
  }
}

function getRecipientTimeZone(user: { user_metadata?: Record<string, unknown> } | null | undefined, profile?: { timezone?: string | null } | null): string | null {
  const metadata = user?.user_metadata || {};
  const metadataZone = normalizeTimeZone(
    metadata.timezone ||
    metadata.time_zone ||
    metadata.timeZone ||
    metadata.tz
  );
  const profileZone = normalizeTimeZone(profile?.timezone);
  return profileZone && profileZone !== "UTC" ? profileZone : metadataZone || profileZone || "UTC";
}

function formatEmailTime(raw?: string | null, timeZone = "UTC") {
  if (!raw) return "Time TBD";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Time TBD";

  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone,
  }).format(d);
}

function formatRegionalEmailTimes(raw?: string | null) {
  if (!raw) return "Regional times TBD";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Regional times TBD";

  return DAILY_EMAIL_REGIONAL_TIME_ZONES
    .map(({ label, timeZone }) => `${label}: ${formatEmailTime(raw, timeZone)}`)
    .join(" · ");
}

function formatDateForSubject(scheduleDate: string) {
  const d = new Date(`${scheduleDate}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return scheduleDate;

  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(d);
}

function escapeHtml(input: any) {
  return String(input ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function ensureReferralCodeForInvite(sb: SupabaseClient, userId: string) {
  const { data: existing } = await sb
    .from("referral_codes")
    .select("code")
    .eq("owner_user_id", userId)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  const existingCode = String(existing?.code || "").trim();
  if (existingCode) return existingCode;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = `invite-${userId.slice(0, 8)}-${randomBytes(3).toString("hex")}`;
    const { data, error } = await sb
      .from("referral_codes")
      .insert({
        owner_user_id: userId,
        code,
        type: "user",
        is_active: true,
      })
      .select("code")
      .single();

    if (!error && data?.code) return String(data.code);
  }

  throw new Error("referral_code_create_failed");
}

async function handleFriendInviteAction(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
}) {
  const { res, sb, accessToken, body } = params;
  const { data: authData, error: authError } = await sb.auth.getUser(accessToken);
  const user = authData?.user;
  if (authError || !user?.id) return res.status(401).json({ error: "unauthorized" });

  const recipientEmail = String(body.recipientEmail || "").trim().toLowerCase();
  const senderEmail = String(user.email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(recipientEmail) || recipientEmail.length > 254) {
    return res.status(400).json({ error: "valid_recipient_email_required" });
  }
  if (senderEmail && recipientEmail === senderEmail) {
    return res.status(400).json({ error: "invite_your_friend_not_yourself" });
  }

  const inviteMessage = String(body.inviteMessage || "").trim().slice(0, 500);
  const { data: profile } = await sb
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  const senderName = String(
    profile?.full_name ||
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    senderEmail.split("@")[0] ||
    "A friend"
  ).trim().slice(0, 80);

  const referralCode = await ensureReferralCodeForInvite(sb, user.id);
  const inviteUrl = `https://mysession.club/?ref=${encodeURIComponent(referralCode)}`;
  const missingPlunkEnv = missingPlunkEnvironment();
  const replyTo = env("RESEND_REPLY_TO") || "yaroslav@mysession.club";
  if (missingPlunkEnv.length) {
    return res.status(500).json({
      error: "missing_plunk_env",
      required: missingPlunkEnv,
    });
  }

  const safeSenderName = escapeHtml(senderName);
  const safeMessage = escapeHtml(
    inviteMessage ||
    "Come work with me for one session. We’ll set our tasks and focus alongside other people."
  );
  const safeInviteUrl = escapeHtml(inviteUrl);
  const dayKey = new Date().toISOString().slice(0, 10);
  const idempotencyKey = `friend-invite-${createHash("sha256")
    .update(`${user.id}:${recipientEmail}:${dayKey}`)
    .digest("hex")}`;

  const { id: plunkId } = await sendPlunkEmail({
    to: recipientEmail,
    replyTo,
    subject: `${senderName} invited you to focus together on MySession`,
    body: `
        <div style="background:#f5f5f3;padding:36px 16px;font-family:Inter,Arial,sans-serif;color:#2f2f2f;">
          <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:24px;padding:32px;border:1px solid #e7e7e4;">
            <div style="font-size:24px;font-weight:800;letter-spacing:-0.04em;margin-bottom:28px;">MySession</div>
            <div style="display:inline-block;border-radius:999px;background:#eef8ef;color:#277d37;padding:7px 11px;font-size:12px;font-weight:700;margin-bottom:18px;">A personal invitation</div>
            <h1 style="font-size:26px;line-height:1.2;margin:0 0 12px;letter-spacing:-0.025em;">${safeSenderName} wants to focus with you</h1>
            <p style="font-size:15px;line-height:1.65;color:#606060;margin:0 0 20px;">MySession is a live body-doubling space where people set a task and work alongside others.</p>
            <div style="background:#f4f4f2;border-radius:16px;padding:16px 18px;font-size:15px;line-height:1.6;margin-bottom:24px;">“${safeMessage}”</div>
            <a href="${safeInviteUrl}" style="display:block;text-align:center;background:#2f2f2f;color:#ffffff;text-decoration:none;border-radius:14px;padding:14px 18px;font-size:15px;font-weight:700;">Join ${safeSenderName} on MySession</a>
            <p style="font-size:12px;line-height:1.55;color:#8a8a8a;margin:22px 0 0;">This one-time invitation was sent by ${safeSenderName} through MySession. You were not added to a marketing list.</p>
          </div>
        </div>`,
    headers: { "X-MySession-Email-Type": "friend_invite" },
    idempotencyKey,
  });

  return res.status(200).json({
    ok: true,
    inviteUrl,
    // Keep the legacy response field for existing clients; it now holds the Plunk email ID.
    resendId: plunkId,
  });
}

function makeUnsubscribeToken() {
  try {
    return randomUUID().replaceAll("-", "");
  } catch {
    return randomBytes(24).toString("hex");
  }
}

async function ensureUnsubscribeToken(params: {
  sb: SupabaseClient;
  userId: string;
  email: string;
  pref: any | null;
}) {
  const { sb, userId, email, pref } = params;

  const existing = String(pref?.unsubscribe_token || "").trim();
  if (existing) return existing;

  const unsubscribeToken = makeUnsubscribeToken();

  const { error } = await sb
    .from("daily_schedule_email_preferences")
    .upsert(
      {
        user_id: userId,
        email,
        enabled: pref?.enabled !== false,
        priority_override: Number(pref?.priority_override || 0),
        unsubscribe_token: unsubscribeToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

  if (error) {
    console.error("[daily-email] failed to upsert unsubscribe token", {
      userId,
      email,
      error,
    });
    throw new Error("unsubscribe_token_upsert_failed");
  }

  return unsubscribeToken;
}

function getEmailSessionHostName(session: DailyScheduleSessionRow) {
  return (
    String(session.host_profile?.full_name || "").trim() ||
    String(session.host_name || "").trim() ||
    "Host"
  );
}

function groupEmailSessionsByHost(sessions: DailyScheduleSessionRow[]) {
  const map = new Map<string, DailyScheduleSessionRow[]>();

  for (const session of sessions) {
    const host = getEmailSessionHostName(session);
    const prev = map.get(host) || [];
    prev.push(session);
    map.set(host, prev);
  }

  return Array.from(map.entries()).map(([hostName, items]) => ({
    hostName,
    sessions: items.sort((a, b) => {
      const at = a.start_time ? new Date(a.start_time).getTime() : 0;
      const bt = b.start_time ? new Date(b.start_time).getTime() : 0;
      return at - bt;
    }),
  }));
}

function isInfiniteScheduleSession(session: DailyScheduleSessionRow) {
  const mode = `${session.session_format_type || ""} ${session.format || ""}`.toLowerCase();
  return mode.includes("infinite");
}

// Extra hosting days from infinite_room_host_slots (migration 20261014150000).
// Optional: if the table is not there yet or the read fails, the email goes
// out with the session_bookings days only.
async function loadExtraInfiniteHostSlots(params: {
  sb: SupabaseClient;
  startIso: string;
  endIso: string;
  existing: HostBookingRow[];
}): Promise<HostBookingRow[]> {
  const { sb, startIso, endIso, existing } = params;
  const seen = new Set(existing.map((row) => `${row.session_id}|${row.user_id}|${Date.parse(row.booked_start_time)}`));
  const rows: HostBookingRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb
      .from("infinite_room_host_slots")
      .select("id,session_id,user_id,starts_at,ends_at")
      .lt("starts_at", endIso)
      .gt("ends_at", startIso)
      .order("starts_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error) {
      console.warn("[daily-email] extra infinite host slots unavailable", error);
      return rows;
    }
    for (const slot of (data || []) as Array<{ id: string; session_id: string; user_id: string; starts_at: string; ends_at: string }>) {
      const key = `${slot.session_id}|${slot.user_id}|${Date.parse(slot.starts_at)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        id: String(slot.id),
        session_id: String(slot.session_id),
        user_id: String(slot.user_id),
        booked_start_time: String(slot.starts_at),
        booked_end_time: String(slot.ends_at),
      });
    }
    if (!data || data.length < 1000) break;
  }
  return rows;
}

async function loadInfiniteHostingSlots(params: {
  sb: SupabaseClient;
  startIso: string;
  endIso: string;
}) {
  const { sb, startIso, endIso } = params;
  const bookingRows: HostBookingRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb
      .from("session_bookings")
      .select("id,session_id,user_id,booked_start_time,booked_end_time,booking_role")
      .eq("booking_role", "host")
      .lt("booked_start_time", endIso)
      .gt("booked_end_time", startIso)
      .order("booked_start_time", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    bookingRows.push(...((data || []) as HostBookingRow[]));
    if (!data || data.length < 1000) break;
  }

  // A host who books "every day for 7 days" keeps the first day in
  // session_bookings and the other days in infinite_room_host_slots, so read
  // both; each day's email still shows only that day's hosts.
  bookingRows.push(...(await loadExtraInfiniteHostSlots({ sb, startIso, endIso, existing: bookingRows })));

  const sessionIds = Array.from(new Set(bookingRows.map((row) => String(row.session_id || "")).filter(Boolean)));
  if (sessionIds.length === 0) return [] as InfiniteHostingSlot[];

  const { data: sessionRows, error: sessionsError } = await sb
    .from("sessions")
    .select("id,title,format,session_format_type,is_private")
    .in("id", sessionIds)
    .or("is_private.is.null,is_private.eq.false");
  if (sessionsError) throw sessionsError;

  const sessionsById = new Map(
    ((sessionRows || []) as DailyScheduleSessionRow[])
      .filter(isInfiniteScheduleSession)
      .map((session) => [String(session.id), session])
  );

  const userIds = Array.from(new Set(bookingRows.map((row) => String(row.user_id || "")).filter(Boolean)));
  const { data: profileRows, error: profilesError } = userIds.length
    ? await sb.from("profiles").select("id,full_name").in("id", userIds)
    : { data: [] as any[], error: null };
  if (profilesError) throw profilesError;
  const profilesById = new Map((profileRows || []).map((profile: any) => [String(profile.id), profile]));

  return bookingRows.flatMap((row) => {
    const session = sessionsById.get(String(row.session_id || ""));
    const start = String(row.booked_start_time || "");
    const end = String(row.booked_end_time || "");
    if (!session || !start || !end) return [];
    const profile = profilesById.get(String(row.user_id || ""));
    return [{
      sessionId: String(session.id),
      sessionTitle: String(session.title || "24/7 Focus Room"),
      hostUserId: String(row.user_id || ""),
      hostName: String(profile?.full_name || "MySession host"),
      bookedStartTime: start,
      bookedEndTime: end,
    } satisfies InfiniteHostingSlot];
  });
}
function buildDailyScheduleEmail(params: {
  scheduleDate: string;
  sessions: DailyScheduleSessionRow[];
  infiniteHostingSlots: InfiniteHostingSlot[];
  recipientName: string;
  recipientTimeZone: string | null;
  unsubscribeToken: string;
  /** Replaces the default subject, heading and greeting (yesterday invite). */
  intro?: YesterdayIntro | null;
}) {
  const appUrl = getAppUrl();
  const unsubscribeUrl = `${appUrl}/email/unsubscribe?token=${encodeURIComponent(params.unsubscribeToken)}`;
  const dateLabel = formatDateForSubject(params.scheduleDate);
  const groups = groupEmailSessionsByHost(params.sessions);
  const hostingSlots = params.infiniteHostingSlots;
  const primaryTimeZone = params.recipientTimeZone || "UTC";
  const hostingContent = renderInfiniteHostingSlots(hostingSlots, primaryTimeZone, appUrl);
  const timeZoneIntro = params.recipientTimeZone
    ? `Times are shown in your timezone (${params.recipientTimeZone}), followed by key regions.`
    : "Times are shown in UTC, followed by US, European, Indian, and Australian times.";

  const subject = params.intro?.subject || `Today on MySession — ${dateLabel}`;
  const greetingText = params.intro
    ? params.intro.lead
    : `Hey ${params.recipientName || "there"},\n\nHere is today's MySession schedule:`;

  const scheduledSessionsText = groups
    .map((group) => {
      const lines = group.sessions.map((s) => {
        const title = String(s.title || "Focus session").trim();
        return `- ${formatEmailTime(s.start_time, primaryTimeZone)} — ${title}\n  ${formatRegionalEmailTimes(s.start_time)}`;
      });
      return `${group.hostName} is hosting:\n${lines.join("\n")}`;
    })
    .join("\n\n");
  const infiniteHostsText = hostingContent.text;
  const sessionListText = [scheduledSessionsText, infiniteHostsText].filter(Boolean).join("\n\n")
    || "No scheduled sessions today yet. Check the sessions page for updates.";

  const text = `${greetingText}

${timeZoneIntro}

${sessionListText}

Join or book here:
${appUrl}/sessions

Tip: click "Book Session" — it helps increase attendance and attract more people to the session.

Don’t see a session that fits your time today?

Consider creating your own session — it helps more people find a time that works, and others may join you too.

You can create a session by clicking the "Create a session" button in the top right corner.

${appUrl}/sessions

You receive this daily schedule because you have a MySession account.

Unsubscribe from daily schedule emails:
${unsubscribeUrl}

— MySession`;

  const htmlGroups =
    groups.length === 0
      ? `<p style="margin:0;color:#555;">No scheduled sessions today yet. Check the sessions page for updates.</p>`
      : groups
        .map((group) => {
          const items = group.sessions
            .map((s) => {
              const title = escapeHtml(s.title || "Focus session");
              const time = escapeHtml(formatEmailTime(s.start_time, primaryTimeZone));
              const regionalTimes = escapeHtml(formatRegionalEmailTimes(s.start_time));
              const link = `${appUrl}/room-livekit/${encodeURIComponent(String(s.id))}`;

              return `
                  <li style="margin:8px 0;">
                    <strong>${time}</strong>
                    <span style="color:#555;"> — </span>
                    <a href="${link}" style="color:#111827;text-decoration:underline;">${title}</a>
                    <div style="margin-top:3px;color:#6b7280;font-size:12px;line-height:1.45;">${regionalTimes}</div>
                  </li>
                `;
            })
            .join("");

          return `
              <div style="margin:22px 0;padding:18px;border:1px solid #e5e7eb;border-radius:18px;background:#fafafa;">
                <div style="font-weight:700;font-size:16px;margin-bottom:8px;">${escapeHtml(group.hostName)} is hosting:</div>
                <ul style="padding-left:20px;margin:0;">${items}</ul>
              </div>
            `;
        })
        .join("");

  const htmlHostingSlots = hostingContent.html;

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;line-height:1.55;color:#111827;max-width:640px;margin:0 auto;padding:24px;">
      <div style="font-size:13px;text-transform:uppercase;letter-spacing:0.12em;color:#6b7280;font-weight:700;">MySession</div>
      <h1 style="font-size:28px;line-height:1.15;margin:10px 0 8px;">${escapeHtml(params.intro?.heading || "Today’s focus sessions")}</h1>
      <p style="margin:0 0 22px;color:#555;">${params.intro
        ? `${escapeHtml(params.intro.lead)} <span style="color:#6b7280;">Today: ${escapeHtml(dateLabel)}.</span>`
        : `Hey ${escapeHtml(params.recipientName || "there")}, here’s today’s schedule for ${escapeHtml(dateLabel)}.`}</p>
      <p style="margin:-12px 0 22px;color:#6b7280;font-size:13px;">${escapeHtml(timeZoneIntro)}</p>

      ${htmlGroups}
      ${htmlHostingSlots}

      <div style="margin-top:26px;">
        <a href="${appUrl}/sessions" style="display:inline-block;background:#111827;color:white;text-decoration:none;border-radius:999px;padding:13px 20px;font-weight:700;">Join or book a session</a>
      </div>

      <p style="margin-top:22px;color:#555;font-size:14px;">
        Tip: click <strong>Book Session</strong> — it helps increase attendance and attract more people to the session.
      </p>

            <div style="margin-top:18px;padding:16px;border:1px solid #e5e7eb;border-radius:18px;background:#f9fafb;">
        <div style="font-weight:700;font-size:15px;color:#111827;">
          Don’t see a session that fits your time?
        </div>

        <p style="margin:8px 0 0;color:#555;font-size:14px;line-height:1.5;">
          Consider creating your own session — it helps more people find a time that works, and others may join you too.
        </p>

        <p style="margin:10px 0 0;color:#555;font-size:14px;line-height:1.5;">
          You can create a session by clicking the
          <strong>"Create a session"</strong>
          button in the top right corner.
        </p>

        <div style="margin-top:14px;">
          <a
            href="${appUrl}/sessions"
            style="display:inline-block;background:#111827;color:white;text-decoration:none;border-radius:999px;padding:10px 16px;font-weight:700;font-size:14px;"
          >
            Create a session
          </a>
        </div>
      </div>

      <hr style="border:none;border-top:1px solid #e5e7eb;margin:26px 0;" />
      <p style="font-size:12px;color:#777;margin:0;">
        You’re receiving this daily schedule because you have a MySession account.
        <br />
        <a href="${unsubscribeUrl}" style="color:#777;text-decoration:underline;">Unsubscribe from daily schedule emails</a>
      </p>
    </div>
  `;

  return { subject, text, html };
}

async function listAllAuthUsers(sb: SupabaseClient) {
  const all: any[] = [];
  let page = 1;
  const perPage = 1000;

  while (page <= 1000) {
    const { data, error } = await (sb.auth.admin as any).listUsers({
      page,
      perPage,
    });

    if (error) throw error;

    const users = data?.users || [];
    all.push(...users);

    if (users.length < perPage) break;
    page += 1;
  }

  if (page > 1000) throw new Error("auth_user_page_limit_exceeded");

  return all;
}

async function loadDailyEmailPreferences(sb: SupabaseClient) {
  const rows: any[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await sb.from("daily_schedule_email_preferences")
      .select("*")
      .order("user_id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("daily_preferences_unavailable");
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}

async function loadDailySendHistory(sb: SupabaseClient, startDate: string, endDate: string) {
  const rows: any[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await sb.from("daily_schedule_email_sends")
      .select("user_id,email,schedule_date,status")
      .gte("schedule_date", startDate)
      .lt("schedule_date", endDate)
      .in("status", ["sent", "failed"])
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error("daily_send_history_unavailable");
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}

async function loadDailyRecipientProfiles(sb: SupabaseClient, userIds: string[], includeTimezone: boolean) {
  const rows: any[] = [];
  const columns = includeTimezone
    ? "id, full_name, avatar_url, email, created_at, timezone"
    : "id, full_name, avatar_url, email, created_at";
  // Keep the PostgREST URL bounded as the registered audience grows.
  for (let offset = 0; offset < userIds.length; offset += 100) {
    const { data, error } = await sb.from("profiles")
      .select(columns)
      .in("id", userIds.slice(offset, offset + 100));
    if (error) throw new Error("recipient_profiles_unavailable");
    rows.push(...(data || []));
  }
  return rows;
}

function scoreDailyEmailCandidate(params: {
  user: any;
  pref: any | null;
  profile: any | null;
  bookedToday: boolean;
  sentToday: boolean;
}) {
  let score = 0;
  const reasons: string[] = [];

  if (params.pref?.enabled === false) {
    return { score: -999999, reasons: ["disabled"] };
  }

  if (params.sentToday) {
    return { score: -99999, reasons: ["already_sent_today"] };
  }

  const override = Number(params.pref?.priority_override || 0);
  if (override) {
    score += override;
    reasons.push(`priority_override:${override}`);
  }

  if (params.bookedToday) {
    score += 1000;
    reasons.push("booked_today");
  }

  if (params.user?.email_confirmed_at || params.user?.confirmed_at) {
    score += 80;
    reasons.push("confirmed_email");
  }

  if (params.profile?.full_name) {
    score += 20;
    reasons.push("has_profile_name");
  }

  const lastSentAt = params.pref?.last_sent_at ? new Date(params.pref.last_sent_at).getTime() : 0;
  if (!lastSentAt) {
    score += 120;
    reasons.push("never_sent");
  } else {
    const daysSince = Math.max(0, Math.floor((Date.now() - lastSentAt) / 86400000));
    score += Math.min(90, daysSince * 10);
    reasons.push(`days_since_sent:${daysSince}`);
  }

  const createdAt = params.user?.created_at ? new Date(params.user.created_at).getTime() : 0;
  if (createdAt && Date.now() - createdAt < 30 * 86400000) {
    score += 30;
    reasons.push("newer_user");
  }

  return { score, reasons };
}



function normalizeAudienceName(raw: any) {
  const s = String(raw || "").trim();
  return s || "default";
}

async function handleDailyScheduleSavedAudienceAction(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
  action: EmailAdminAction;
}) {
  const { res, sb, accessToken, body, action } = params;

  const admin = await assertAppAdmin({ sb, accessToken });
  const audienceName = normalizeAudienceName(body.audienceName);

  if (action === "daily_schedule_saved_audience_get") {
    const { data, error } = await sb
      .from("daily_schedule_email_audience_members")
      .select("audience_name,user_id,email,enabled,created_by,created_at,updated_at")
      .eq("audience_name", audienceName)
      .eq("enabled", true)
      .order("created_at", { ascending: true });

    if (error) {
      return res.status(500).json({
        error: "saved_audience_load_failed",
        details: error,
      });
    }

    const rows = Array.isArray(data) ? data : [];
    const userIds = rows.map((r: any) => String(r.user_id || "")).filter(Boolean);

    const { data: profilesData } = userIds.length
      ? await sb
          .from("profiles")
          .select("id,full_name,avatar_url,created_at")
          .in("id", userIds)
      : { data: [] as any[] };

    const { data: preferencesData } = userIds.length
      ? await sb
          .from("daily_schedule_email_preferences")
          .select("user_id,enabled,last_sent_at")
          .in("user_id", userIds)
      : { data: [] as any[] };

    const profilesByUser = new Map<string, any>();
    for (const p of profilesData || []) {
      profilesByUser.set(String(p.id), p);
    }

    const preferencesByUser = new Map<string, any>();
    for (const preference of preferencesData || []) {
      preferencesByUser.set(String(preference.user_id), preference);
    }

    const members = rows.map((row: any) => {
      const userId = String(row.user_id || "");
      const profile = profilesByUser.get(userId) || null;
      const preference = preferencesByUser.get(userId) || null;

      return {
        userId,
        email: String(row.email || ""),
        name: String(profile?.full_name || row.email || "User"),
        avatarUrl: String(profile?.avatar_url || "").trim() || null,
        enabled: row.enabled !== false && preference?.enabled !== false,
        createdAt: profile?.created_at || row.created_at || null,
        lastSentAt: preference?.last_sent_at || null,
      };
    });

    const activeMembers = members
      .filter((member: any) => member.enabled)
      .sort((a: any, b: any) =>
        emailAudiencePriorityCompare(a, b) ||
        String(a.email || "").localeCompare(String(b.email || ""))
      );
    const unsubscribedMembers = members
      .filter((member: any) => !member.enabled)
      .sort((a: any, b: any) => String(a.name || a.email).localeCompare(String(b.name || b.email)));

    return res.status(200).json({
      ok: true,
      audienceName,
      members: activeMembers,
      unsubscribedMembers,
      unsubscribedCount: unsubscribedMembers.length,
      selectedUserIds: activeMembers.map((m: any) => m.userId).filter(Boolean),
      count: activeMembers.length,
    });
  }

  if (action === "daily_schedule_saved_audience_set") {
    const selectedUserIds = Array.isArray(body.selectedUserIds)
      ? Array.from(
          new Set(
            body.selectedUserIds
              .map((x) => String(x || "").trim())
              .filter(Boolean)
          )
        )
      : [];

    if (selectedUserIds.length > DAILY_EMAIL_MAX_FREE_LIMIT) {
      return res.status(400).json({
        error: "saved_audience_too_large",
        limit: DAILY_EMAIL_MAX_FREE_LIMIT,
        count: selectedUserIds.length,
      });
    }

    const { data: usersData, error: usersErr } = selectedUserIds.length
      ? await (sb.auth.admin as any).listUsers({
          page: 1,
          perPage: 1000,
        })
      : { data: { users: [] }, error: null };

    if (usersErr) {
      return res.status(500).json({
        error: "auth_users_load_failed",
        details: usersErr,
      });
    }

    const authUsers = new Map<string, any>();
    for (const u of usersData?.users || []) {
      authUsers.set(String(u.id), u);
    }

    const { data: selectedPreferences } = selectedUserIds.length
      ? await sb
          .from("daily_schedule_email_preferences")
          .select("user_id,enabled")
          .in("user_id", selectedUserIds)
      : { data: [] as any[] };
    const unsubscribedUserIds = new Set(
      (selectedPreferences || [])
        .filter((preference: any) => preference?.enabled === false)
        .map((preference: any) => String(preference.user_id || ""))
        .filter(Boolean)
    );

    const rows = selectedUserIds
      .map((userId) => {
        if (unsubscribedUserIds.has(userId)) return null;
        const u = authUsers.get(userId);
        const email = String(u?.email || "").trim().toLowerCase();
        if (!email) return null;

        return {
          audience_name: audienceName,
          user_id: userId,
          email,
          enabled: true,
          created_by: admin.userId,
          updated_at: new Date().toISOString(),
        };
      })
      .filter(Boolean);

    const { error: disableErr } = await sb
      .from("daily_schedule_email_audience_members")
      .update({
        enabled: false,
        updated_at: new Date().toISOString(),
      })
      .eq("audience_name", audienceName);

    if (disableErr) {
      return res.status(500).json({
        error: "saved_audience_clear_failed",
        details: disableErr,
      });
    }

    if (rows.length > 0) {
      const { error: upsertErr } = await sb
        .from("daily_schedule_email_audience_members")
        .upsert(rows as any[], {
          onConflict: "audience_name,user_id",
        });

      if (upsertErr) {
        return res.status(500).json({
          error: "saved_audience_save_failed",
          details: upsertErr,
        });
      }
    }

    return res.status(200).json({
      ok: true,
      audienceName,
      savedCount: rows.length,
      selectedUserIds: rows.map((row: any) => String(row.user_id || "")).filter(Boolean),
      skippedUnsubscribedCount: unsubscribedUserIds.size,
    });
  }

  return res.status(400).json({ error: "unsupported_saved_audience_action" });
}

async function handleDailyScheduleAllUsersAction(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
}) {
  const { res, sb, accessToken } = params;

  await assertAppAdmin({ sb, accessToken });

  const users = await listAllAuthUsers(sb);
  const userIds = users.map((u) => String(u.id)).filter(Boolean);

  const profilesData = await loadDailyRecipientProfiles(sb, userIds, false);

  const profilesByUser = new Map<string, any>();
  for (const p of profilesData || []) profilesByUser.set(String(p.id), p);

  const prefsData = await loadDailyEmailPreferences(sb);

  const prefsByUser = new Map<string, any>();
  for (const p of prefsData || []) prefsByUser.set(String(p.user_id), p);

  const rows: AdminEmailUser[] = [];

  for (const user of users) {
    const userId = String(user.id || "").trim();
    const email = String(user.email || "").trim().toLowerCase();
    if (!userId || !isPlausibleEmail(email)) continue;

    const profile = profilesByUser.get(userId) || null;
    const pref = prefsByUser.get(userId) || null;

    const unsubscribeToken = await ensureUnsubscribeToken({
      sb,
      userId,
      email,
      pref,
    });

    rows.push({
      userId,
      email,
      name: String(profile?.full_name || user.user_metadata?.full_name || email.split("@")[0] || "User"),
      avatarUrl: String(profile?.avatar_url || user.user_metadata?.avatar_url || "").trim() || null,
      createdAt: String(user.created_at || profile?.created_at || "").trim() || null,
      emailConfirmed: Boolean(user.email_confirmed_at || user.confirmed_at),
      enabled: pref?.enabled !== false,
      lastSentAt: pref?.last_sent_at || null,
      priorityOverride: Number(pref?.priority_override || 0),
      unsubscribeToken,
    });
  }

  rows.sort((a, b) =>
    emailAudiencePriorityCompare(a, b) ||
    String(a.name || a.email).localeCompare(String(b.name || b.email))
  );

  return res.status(200).json({
    ok: true,
    users: rows,
    count: rows.length,
  });
}

// ---------------------------------------------------------------------------
// One-time Founding Member thank-you email.
//
// Audience: active Founding Member Pro entitlements (plan founding_free) with
// an auth email, minus people who switched lifecycle email off. Every send is
// recorded in one_time_email_sends (one row per campaign and person), so the
// admin page can send in small batches, resume after a timeout, and never
// email the same person twice.
// ---------------------------------------------------------------------------

const FOUNDING_THANKS_CONFIRM = "SEND TO FOUNDING MEMBERS";
const FOUNDING_THANKS_BATCH_MAX = 25;
// A row stuck in "sending" (the function died mid-send) may be retried after
// this long; Plunk's idempotency key covers the retry.
const FOUNDING_THANKS_STALE_MS = 15 * 60_000;

type FoundingThanksRecipient = {
  userId: string;
  email: string;
  fullName: string | null;
  ledgerStatus: "sent" | "failed" | "sending" | null;
  ledgerUpdatedAt: string | null;
};

function isMissingRelation(error: unknown) {
  const code = String((error as { code?: string } | null)?.code || "");
  return code === "42P01" || code === "PGRST205";
}

async function loadFoundingThanksAudience(sb: SupabaseClient) {
  const foundingIds = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb
      .from("user_entitlements")
      .select("user_id")
      .eq("plan", "founding_free")
      .in("status", ["active", "trialing"])
      .order("user_id", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error("founding_entitlements_unavailable");
    for (const row of data || []) if (row?.user_id) foundingIds.add(String(row.user_id));
    if (!data || data.length < 1000) break;
  }

  const optedOut = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb
      .from("email_automation_preferences")
      .select("user_id")
      .eq("lifecycle_email_enabled", false)
      .order("user_id", { ascending: true })
      .range(offset, offset + 999);
    if (error) {
      if (isMissingRelation(error)) break;
      throw new Error("email_preferences_unavailable");
    }
    for (const row of data || []) if (row?.user_id) optedOut.add(String(row.user_id));
    if (!data || data.length < 1000) break;
  }

  let ledgerAvailable = true;
  const ledger = new Map<string, { status: string; updated_at: string }>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb
      .from("one_time_email_sends")
      .select("user_id,status,updated_at")
      .eq("campaign", FOUNDING_THANKS_CAMPAIGN)
      .order("user_id", { ascending: true })
      .range(offset, offset + 999);
    if (error) {
      if (isMissingRelation(error)) {
        ledgerAvailable = false;
        break;
      }
      throw new Error("one_time_email_ledger_unavailable");
    }
    for (const row of data || []) ledger.set(String(row.user_id), { status: String(row.status), updated_at: String(row.updated_at) });
    if (!data || data.length < 1000) break;
  }

  const authUsers = await listAllAuthUsers(sb);
  const usersById = new Map(authUsers.map((u: any) => [String(u.id), u]));
  const ids = Array.from(foundingIds);
  const profiles = await loadDailyRecipientProfiles(sb, ids, false);
  const namesById = new Map(profiles.map((p: any) => [String(p.id), p?.full_name ? String(p.full_name) : null]));

  const recipients: FoundingThanksRecipient[] = [];
  let missingEmail = 0;
  let optedOutCount = 0;
  let banned = 0;
  for (const userId of ids) {
    const user: any = usersById.get(userId);
    const email = String(user?.email || "").trim().toLowerCase();
    if (!user || !email || !email.includes("@")) {
      missingEmail += 1;
      continue;
    }
    if (user.banned_until && Date.parse(user.banned_until) > Date.now()) {
      banned += 1;
      continue;
    }
    if (optedOut.has(userId)) {
      optedOutCount += 1;
      continue;
    }
    const entry = ledger.get(userId);
    recipients.push({
      userId,
      email,
      fullName: namesById.get(userId) ?? (user.user_metadata?.full_name ? String(user.user_metadata.full_name) : null),
      ledgerStatus: (entry?.status as FoundingThanksRecipient["ledgerStatus"]) ?? null,
      ledgerUpdatedAt: entry?.updated_at ?? null,
    });
  }

  const counts = {
    foundingMembers: ids.length,
    recipients: recipients.length,
    alreadySent: recipients.filter((r) => r.ledgerStatus === "sent").length,
    failed: recipients.filter((r) => r.ledgerStatus === "failed").length,
    inProgress: recipients.filter((r) => r.ledgerStatus === "sending").length,
    notSentYet: recipients.filter((r) => r.ledgerStatus !== "sent").length,
    missingEmail,
    optedOut: optedOutCount,
    banned,
  };
  return { recipients, counts, ledgerAvailable };
}

// Takes the person's ledger row for this send. False when someone else is
// sending it right now or it was already sent.
async function claimFoundingThanksSend(sb: SupabaseClient, recipient: FoundingThanksRecipient) {
  const now = new Date().toISOString();
  const { error } = await sb.from("one_time_email_sends").insert({
    campaign: FOUNDING_THANKS_CAMPAIGN,
    user_id: recipient.userId,
    email: recipient.email,
    status: "sending",
    updated_at: now,
  });
  if (!error) return true;
  if (String((error as any).code || "") !== "23505") throw error;

  const { data: row, error: readError } = await sb
    .from("one_time_email_sends")
    .select("status,attempts,updated_at")
    .eq("campaign", FOUNDING_THANKS_CAMPAIGN)
    .eq("user_id", recipient.userId)
    .maybeSingle();
  if (readError) throw readError;
  if (!row || row.status === "sent") return false;
  const stale = row.status === "sending" && Date.now() - Date.parse(String(row.updated_at)) > FOUNDING_THANKS_STALE_MS;
  if (row.status !== "failed" && !stale) return false;

  const { data: claimed, error: updateError } = await sb
    .from("one_time_email_sends")
    .update({ status: "sending", attempts: Number(row.attempts || 0) + 1, updated_at: now, email: recipient.email, last_error: null })
    .eq("campaign", FOUNDING_THANKS_CAMPAIGN)
    .eq("user_id", recipient.userId)
    .eq("status", row.status)
    .eq("updated_at", row.updated_at)
    .select("user_id");
  if (updateError) throw updateError;
  return Array.isArray(claimed) && claimed.length > 0;
}

async function handleFoundingThanksAction(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
  action: FoundingThanksAction;
}) {
  const { res, sb, accessToken, body, action } = params;
  const admin = await assertAppAdmin({ sb, accessToken });
  const appUrl = getAppUrl();
  const replyTo = env("RESEND_REPLY_TO") || "yaroslav@mysession.club";
  const missingEnv = missingPlunkEnvironment();

  const { data: adminProfile } = await sb.from("profiles").select("full_name").eq("id", admin.userId).maybeSingle();
  const adminName = adminProfile?.full_name ? String(adminProfile.full_name) : null;

  if (action === "founding_thanks_preview") {
    const audience = await loadFoundingThanksAudience(sb);
    const email = buildFoundingThanksEmail({ fullName: adminName || "Anna Fischer", appUrl });
    return res.status(200).json({
      ok: true,
      campaign: FOUNDING_THANKS_CAMPAIGN,
      subject: email.subject,
      html: email.html,
      text: email.text,
      counts: audience.counts,
      ledgerAvailable: audience.ledgerAvailable,
      missing: missingEnv,
      confirmPhrase: FOUNDING_THANKS_CONFIRM,
      batchMax: FOUNDING_THANKS_BATCH_MAX,
    });
  }

  if (missingEnv.length) return res.status(500).json({ error: "missing_plunk_env", required: missingEnv });

  if (action === "founding_thanks_send_test") {
    const { data: adminUser } = await sb.auth.getUser(accessToken);
    const to = String(adminUser?.user?.email || "").trim();
    if (!to) return res.status(400).json({ error: "admin_email_missing" });
    const email = buildFoundingThanksEmail({ fullName: adminName, appUrl });
    const { id } = await sendPlunkEmail({
      to,
      replyTo,
      subject: `[Test] ${email.subject}`,
      body: email.html,
      headers: { "X-MySession-Email-Type": "founding_thanks_test" },
      idempotencyKey: `${FOUNDING_THANKS_CAMPAIGN}:test:${admin.userId}:${Date.now()}`,
    });
    return res.status(200).json({ ok: true, to, providerId: id });
  }

  // founding_thanks_send_batch
  if (String(body.confirmPhrase || "").trim() !== FOUNDING_THANKS_CONFIRM) {
    return res.status(400).json({ error: "confirm_phrase_required", confirmPhrase: FOUNDING_THANKS_CONFIRM });
  }
  const audience = await loadFoundingThanksAudience(sb);
  if (!audience.ledgerAvailable) {
    return res.status(503).json({ error: "one_time_email_ledger_missing", migration: "20261015090000_one_time_email_sends.sql" });
  }

  const limit = Math.max(1, Math.min(FOUNDING_THANKS_BATCH_MAX, Math.round(Number(body.limit) || FOUNDING_THANKS_BATCH_MAX)));
  const isStale = (r: FoundingThanksRecipient) =>
    r.ledgerStatus === "sending" && !!r.ledgerUpdatedAt && Date.now() - Date.parse(r.ledgerUpdatedAt) > FOUNDING_THANKS_STALE_MS;
  // Never-sent first, then failed and stuck ones.
  const candidates = [
    ...audience.recipients.filter((r) => r.ledgerStatus === null),
    ...audience.recipients.filter((r) => r.ledgerStatus === "failed" || isStale(r)),
  ].slice(0, limit);

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const recipient of candidates) {
    if (!(await claimFoundingThanksSend(sb, recipient))) {
      skipped += 1;
      continue;
    }
    try {
      const email = buildFoundingThanksEmail({ fullName: recipient.fullName, appUrl });
      const { id } = await sendPlunkEmail({
        to: recipient.email,
        replyTo,
        subject: email.subject,
        body: email.html,
        headers: { "X-MySession-Email-Type": "founding_thanks" },
        idempotencyKey: `${FOUNDING_THANKS_CAMPAIGN}:${recipient.userId}`,
      });
      const now = new Date().toISOString();
      await sb.from("one_time_email_sends")
        .update({ status: "sent", sent_at: now, updated_at: now, provider_id: id, last_error: null })
        .eq("campaign", FOUNDING_THANKS_CAMPAIGN)
        .eq("user_id", recipient.userId);
      sent += 1;
    } catch (error) {
      const message = String(error instanceof Error ? error.message : error).slice(0, 300);
      await sb.from("one_time_email_sends")
        .update({ status: "failed", updated_at: new Date().toISOString(), last_error: message })
        .eq("campaign", FOUNDING_THANKS_CAMPAIGN)
        .eq("user_id", recipient.userId);
      failed += 1;
      if (errors.length < 5) errors.push(message);
    }
  }

  return res.status(200).json({
    ok: true,
    sent,
    failed,
    skipped,
    errors,
    remaining: Math.max(0, audience.counts.notSentYet - sent),
    counts: audience.counts,
  });
}

async function loadResendRotationState(params: {
  sb: SupabaseClient;
  scheduleDate: string;
  users: any[];
}): Promise<{ sentToday: number; cursor: RotationMember | null }> {
  const { sb, scheduleDate, users } = params;

  const { count, error: countError } = await sb
    .from("daily_schedule_email_sends")
    .select("id", { count: "exact", head: true })
    .eq("schedule_date", scheduleDate)
    .like("resend_id", `${RESEND_LEDGER_PREFIX}%`);
  if (countError) throw countError;

  // A batch is inserted in one statement, so its rows share created_at and
  // selected_rank orders them; the newest batch's last row is the cursor.
  const { data, error } = await sb
    .from("daily_schedule_email_sends")
    .select("user_id")
    .like("resend_id", `${RESEND_LEDGER_PREFIX}%`)
    .order("created_at", { ascending: false })
    .order("selected_rank", { ascending: false })
    .limit(100);
  if (error) throw error;

  const createdAtByUser = new Map<string, string>(
    users.map((u) => [String(u.id || ""), String(u.created_at || "")])
  );
  for (const row of data || []) {
    const userId = String((row as any).user_id || "");
    if (createdAtByUser.has(userId)) {
      return { sentToday: count || 0, cursor: { userId, createdAt: createdAtByUser.get(userId) || null } };
    }
  }
  return { sentToday: count || 0, cursor: null };
}

async function sendResendRotationBatch(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  scheduleDate: string;
  selected: RecipientCandidate[];
  sessionsForDate: (date: string, timeZone: string) => DailyScheduleSessionRow[];
  hostingSlotsForDate: (date: string, timeZone: string) => InfiniteHostingSlot[];
  rotationInfo: Record<string, unknown>;
}) {
  const { res, sb, scheduleDate, selected, sessionsForDate, hostingSlotsForDate, rotationInfo } = params;
  const summary = {
    ok: true,
    dryRun: false,
    scheduleDate,
    ...rotationInfo,
    selectedCount: selected.length,
    // The Cloudflare cron keeps calling while candidatesCount exceeds
    // selectedCount; with Resend one batch is the whole day's send.
    candidatesCount: selected.length,
  };

  if (selected.length === 0) {
    return res.status(200).json({ ...summary, sentCount: 0, failedCount: 0, results: [] });
  }

  const missingResendEnv = missingResendEnvironment();
  if (missingResendEnv.length) {
    return res.status(500).json({ error: "missing_resend_env", required: missingResendEnv });
  }

  const replyTo = env("RESEND_REPLY_TO") || "yaroslav@mysession.club";
  const emails = selected.map((recipient) => {
    const timeZone = recipient.timeZone || "UTC";
    const email = buildDailyScheduleEmail({
      scheduleDate: recipient.scheduleDate,
      sessions: sessionsForDate(recipient.scheduleDate, timeZone),
      infiniteHostingSlots: hostingSlotsForDate(recipient.scheduleDate, timeZone),
      recipientName: recipient.name,
      recipientTimeZone: timeZone,
      unsubscribeToken: recipient.unsubscribeToken,
    });
    const unsubscribeUrl = `${getAppUrl()}/email/unsubscribe?token=${encodeURIComponent(recipient.unsubscribeToken)}`;
    return {
      to: recipient.email,
      subject: email.subject,
      html: email.html,
      text: email.text,
      replyTo,
      headers: {
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "X-MySession-Email-Type": "daily_schedule",
        "X-MySession-Schedule-Date": recipient.scheduleDate.replaceAll("-", "_"),
      },
    };
  });

  const batchHash = createHash("sha256").update(selected.map((r) => r.userId).join(",")).digest("hex").slice(0, 32);
  let ids: string[] = [];
  let failure = "";
  try {
    ids = await sendResendBatch(emails, `mysession-daily-schedule-${scheduleDate}-${batchHash}`);
  } catch (e: any) {
    failure = String(e?.message || e || "send_failed");
  }

  // Failed rows keep resend_id empty so tomorrow's rotation retries the same people.
  const { error: ledgerError } = await sb.from("daily_schedule_email_sends").insert(
    selected.map((recipient, i) => ({
      user_id: recipient.userId,
      email: recipient.email,
      schedule_date: recipient.scheduleDate,
      status: failure ? "failed" : "sent",
      selected_rank: i + 1,
      ...(failure ? { error: failure } : { resend_id: `${RESEND_LEDGER_PREFIX}${ids[i]}` }),
    }))
  );
  if (ledgerError) {
    console.error("[daily-email] Resend batch ledger write failed", { scheduleDate, accepted: !failure, error: ledgerError });
    return res.status(503).json({ error: "daily_send_ledger_write_failed", acceptedBeforeFailure: !failure });
  }

  if (!failure) {
    const now = new Date().toISOString();
    const { error: lastSentError } = await sb
      .from("daily_schedule_email_preferences")
      .update({ last_sent_at: now, updated_at: now })
      .in("user_id", selected.map((r) => r.userId))
      .eq("enabled", true);
    if (lastSentError) console.error("[daily-email] last_sent_at update failed", { error: lastSentError });
  }

  return res.status(200).json({
    ...summary,
    sentCount: failure ? 0 : selected.length,
    failedCount: failure ? selected.length : 0,
    ...(failure ? { error: failure } : {}),
    results: selected.map((recipient, i) => ({
      userId: recipient.userId,
      email: recipient.email,
      status: failure ? "failed" : "sent",
      ...(failure ? { error: failure } : { resendId: ids[i] }),
    })),
  });
}

async function handleDailyScheduleEmailAction(params: {
  req: VercelRequest;
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
  action: EmailAdminAction;
  skipAdminCheck?: boolean;
  /** Yesterday invite: intro per selected user (server-computed, never from the request). */
  introKinds?: Map<string, YesterdayKind>;
  extraResponse?: Record<string, unknown>;
}) {
  const { res, sb, accessToken, body, action, skipAdminCheck, introKinds, extraResponse = {} } = params;

  if (!skipAdminCheck) {
    await assertAppAdmin({ sb, accessToken });
  }

  const dryRun = action === "daily_schedule_preview";
  const scheduleDate = parseScheduleDate(body.scheduleDate);
  const localDateMode = Boolean(skipAdminCheck && body.useRecipientLocalDate !== false);
  const runAt = new Date();
  const limit = clampDailyEmailLimit(body.limit);
  const selectedUserIds = Array.isArray(body.selectedUserIds)
    ? body.selectedUserIds.map((x) => String(x || "").trim()).filter(Boolean)
    : [];

  const { startIso, endIso } = dayBounds(scheduleDate);
  const expandedStartIso = new Date(Date.parse(startIso) - 86_400_000).toISOString();
  const expandedEndIso = new Date(Date.parse(endIso) + 86_400_000).toISOString();
  let infiniteHostingSlots: InfiniteHostingSlot[] = [];
  try {
    infiniteHostingSlots = await loadInfiniteHostingSlots({ sb, startIso: expandedStartIso, endIso: expandedEndIso });
  } catch (error) {
    console.error("[daily-email] infinite hosting slots unavailable", error);
    return res.status(503).json({ error: "infinite_host_schedule_unavailable" });
  }

  const { data: sessionsData, error: sessionsError } = await sb
    .from("sessions")
    .select(`
      id,
      title,
      start_time,
      duration_minutes,
      host_id,
      host_name,
      format,
      session_format_type,
      is_silent,
      is_private,
      host_profile:profiles!sessions_host_id_fkey(id, full_name, avatar_url)
    `)
    .gte("start_time", expandedStartIso)
    .lt("start_time", expandedEndIso)
    .or("is_private.is.null,is_private.eq.false")
    .order("start_time", { ascending: true });

  if (sessionsError) {
    return res.status(500).json({ error: "sessions_load_failed", details: sessionsError });
  }

  const allSessions = ((sessionsData || []) as DailyScheduleSessionRow[]).filter(
    (session) => session?.is_private !== true && !isInfiniteScheduleSession(session)
  );
  const sessionsForDate = (date: string, timeZone: string) => allSessions.filter((session) =>
    session.start_time && dateKeyInTimeZone(session.start_time, timeZone) === date
  );
  const hostingSlotsForDate = (date: string, timeZone: string) => infiniteHostingSlots.filter((slot) =>
    hostSlotOverlapsLocalDate(slot, date, timeZone)
  );
  const sessions = sessionsForDate(scheduleDate, "UTC");
  const previewHostingSlots = hostingSlotsForDate(scheduleDate, "UTC");
  const sessionIds = allSessions.map((s) => String(s.id)).filter(Boolean);

  // Isolated admin test: no audience scan, unsubscribe creation or delivery-ledger writes.
  if (action === "plunk_test_preview" || action === "plunk_test_send") {
    const recipient = "lukasus7788@gmail.com";
    const testSessions = sessionsForDate(scheduleDate, "Europe/Kyiv");
    const realTestSlots = hostingSlotsForDate(scheduleDate, "Europe/Kyiv");
    const testHostingSlots = body.includeSampleHostSlot && realTestSlots.length === 0
      ? [sampleInfiniteHostingSlot(scheduleDate)]
      : realTestSlots;
    const email = buildDailyScheduleEmail({
      scheduleDate,
      sessions: testSessions,
      infiniteHostingSlots: testHostingSlots,
      recipientName: "Yaroslav",
      recipientTimeZone: "Europe/Kyiv",
      unsubscribeToken: "",
    });
    const subject = `[TEST] ${email.subject}`;
    const html = email.html
      .replace(`${getAppUrl()}/email/unsubscribe?token=`, `${getAppUrl()}/settings`)
      .replace("Unsubscribe from daily schedule emails", "Test preview — no subscription changed")
      .replace("You’re receiving this daily schedule because you have a MySession account.", "Admin test only — this does not change any subscription.");
    const previewHash = createHash("sha256").update(subject + html).digest("hex");
    const missing = missingPlunkEnvironment();
    if (action === "plunk_test_preview") {
      return res.status(200).json({ ok: true, provider: "Plunk", recipient, subject, html,
        previewHash, missing, scheduleDate, sessionsCount: testSessions.length,
        infiniteHostingSlots: testHostingSlots, sampleHostSlot: testHostingSlots !== realTestSlots });
    }
    if (missing.length) return res.status(503).json({ error: "missing_plunk_env", required: missing });
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(body.testRequestId || ""))) {
      return res.status(400).json({ error: "invalid_test_request_id" });
    }
    if (body.testPreviewHash !== previewHash) {
      return res.status(409).json({ error: "schedule_changed_preview_again" });
    }
    const { id } = await sendPlunkEmail({ to: recipient, subject, body: html,
      replyTo: env("RESEND_REPLY_TO") || "yaroslav@mysession.club",
      idempotencyKey: `mysession-plunk-test-${body.testRequestId}` });
    return res.status(200).json({ ok: true, accepted: true, provider: "Plunk", recipient, id });
  }

  const { data: bookingsData } = sessionIds.length
    ? await sb
      .from("session_bookings")
      .select("session_id, user_id")
      .in("session_id", sessionIds)
    : { data: [] as any[] };

  const bookedTodaySet = new Set<string>([
    ...(bookingsData || []).map((b: any) => String(b.user_id)),
    ...infiniteHostingSlots.map((slot) => slot.hostUserId),
  ]);

  const prefsData = await loadDailyEmailPreferences(sb);

  const prefsByUser = new Map<string, any>();
  for (const p of prefsData || []) prefsByUser.set(String(p.user_id), p);

  const sendsToday = await loadDailySendHistory(sb, expandedStartIso.slice(0, 10), expandedEndIso.slice(0, 10));

  const sentTodayUserIds = new Set<string>((sendsToday || []).map((s: any) => `${s.schedule_date}:${String(s.user_id || "")}`));
  const sentTodayEmails = new Set<string>((sendsToday || []).map((s: any) => `${s.schedule_date}:${String(s.email || "").toLowerCase()}`));

  const users = await listAllAuthUsers(sb);
  const userIds = users.map((u) => String(u.id)).filter(Boolean);

  const profilesData = await loadDailyRecipientProfiles(sb, userIds, true);

  const profilesByUser = new Map<string, any>();
  for (const p of profilesData || []) profilesByUser.set(String(p.id), p);

  const candidates: RecipientCandidate[] = [];

  for (const user of users) {
    const userId = String(user.id || "").trim();
    const email = String(user.email || "").trim().toLowerCase();
    if (!userId) continue;

    if (selectedUserIds.length && !selectedUserIds.includes(userId)) continue;

    const profile = profilesByUser.get(userId) || null;
    const pref = prefsByUser.get(userId) || null;
    const timeZone = getRecipientTimeZone(user, profile) || "UTC";
    if (body.localMorningOnly && !isLocalMorning(runAt, timeZone)) continue;
    const recipientDate = localDateMode ? dateKeyInTimeZone(runAt, timeZone) : scheduleDate;
    const sentToday = sentTodayUserIds.has(`${recipientDate}:${userId}`) || sentTodayEmails.has(`${recipientDate}:${email}`);
    if (!canReceiveDailyDigest({
      email,
      dailyEnabled: pref?.enabled !== false,
      alreadyAttemptedToday: sentToday,
    })) continue;

    const scored = scoreDailyEmailCandidate({
      user,
      pref,
      profile,
      bookedToday: bookedTodaySet.has(userId),
      sentToday,
    });

    if (scored.score < -1000) continue;

    candidates.push({
      userId,
      email,
      name: String(profile?.full_name || user.user_metadata?.full_name || email.split("@")[0] || "there"),
      timeZone,
      scheduleDate: recipientDate,
      score: scored.score,
      reasons: scored.reasons,
      lastSentAt: pref?.last_sent_at || null,
      createdAt: String(user.created_at || profile?.created_at || "").trim() || null,
      enabled: pref?.enabled !== false,
      unsubscribeToken: "",
    });
  }

  let selected: RecipientCandidate[];
  let rotationInfo: Record<string, unknown> | null = null;
  if (body.rotation) {
    let rotation: Awaited<ReturnType<typeof loadResendRotationState>>;
    try {
      rotation = await loadResendRotationState({ sb, scheduleDate, users });
    } catch (error) {
      console.error("[daily-email] rotation state unavailable", error);
      return res.status(503).json({ error: "daily_rotation_state_unavailable" });
    }
    const remainingToday = Math.max(0, resendDailyLimit(env("RESEND_DAILY_LIMIT")) - rotation.sentToday);
    selected = selectRotationBatch(candidates, rotation.cursor, Math.min(limit, remainingToday));
    rotationInfo = {
      provider: "Resend",
      eligibleCount: candidates.length,
      alreadySentToday: rotation.sentToday,
      remainingToday,
      cursorUserId: rotation.cursor?.userId || null,
    };
  } else {
    candidates.sort((a, b) => {
      const audiencePriority = emailAudiencePriorityCompare(a, b);
      if (audiencePriority) return audiencePriority;
      if (b.score !== a.score) return b.score - a.score;
      return a.email.localeCompare(b.email);
    });
    selected = candidates.slice(0, limit);
  }

  // Tokens are created only for people who will actually get this email.
  for (const recipient of selected) {
    recipient.unsubscribeToken = await ensureUnsubscribeToken({
      sb,
      userId: recipient.userId,
      email: recipient.email,
      pref: prefsByUser.get(recipient.userId) || null,
    });
  }

  if (dryRun) {
    // Yesterday invite: tag each recipient and render one sample per intro.
    const samples = introKinds
      ? (["new", "returning"] as const).flatMap((kind) => {
          const recipient = selected.find((item) => introKinds.get(item.userId) === kind);
          if (!recipient) return [];
          const email = buildDailyScheduleEmail({
            scheduleDate: recipient.scheduleDate,
            sessions: sessionsForDate(recipient.scheduleDate, recipient.timeZone || "UTC"),
            infiniteHostingSlots: hostingSlotsForDate(recipient.scheduleDate, recipient.timeZone || "UTC"),
            recipientName: recipient.name,
            recipientTimeZone: recipient.timeZone || "UTC",
            unsubscribeToken: "",
            intro: yesterdayIntro(kind, recipient.name, formatDateForSubject(recipient.scheduleDate)),
          });
          return [{ kind, subject: email.subject, html: email.html }];
        })
      : undefined;
    return res.status(200).json({
      ok: true,
      dryRun: true,
      scheduleDate,
      limit,
      sessions,
      infiniteHostingSlots: previewHostingSlots,
      candidatesCount: candidates.length,
      selectedCount: selected.length,
      selected: introKinds
        ? selected.map((item) => ({ ...item, introKind: introKinds.get(item.userId) || null }))
        : selected,
      samples,
      ...extraResponse,
    });
  }

  if (rotationInfo) {
    return await sendResendRotationBatch({ res, sb, scheduleDate, selected, sessionsForDate, hostingSlotsForDate, rotationInfo });
  }

  const missingPlunkEnv = missingPlunkEnvironment();
  const replyTo = env("RESEND_REPLY_TO") || "yaroslav@mysession.club";

  if (missingPlunkEnv.length) {
    return res.status(500).json({
      error: "missing_plunk_env",
      required: missingPlunkEnv,
    });
  }

  const results: any[] = [];

  for (let i = 0; i < selected.length; i += 1) {
    const recipient = selected[i];
    const recipientDate = recipient.scheduleDate;
    const recipientTimeZone = recipient.timeZone || "UTC";
    const introKind = introKinds?.get(recipient.userId);
    const email = buildDailyScheduleEmail({
      scheduleDate: recipientDate,
      sessions: sessionsForDate(recipientDate, recipientTimeZone),
      infiniteHostingSlots: hostingSlotsForDate(recipientDate, recipientTimeZone),
      recipientName: recipient.name,
      recipientTimeZone,
      unsubscribeToken: recipient.unsubscribeToken,
      intro: introKind ? yesterdayIntro(introKind, recipient.name, formatDateForSubject(recipientDate)) : null,
    });

    try {
      const { id: plunkId } = await sendPlunkEmail({
        to: recipient.email,
        replyTo,
        subject: email.subject,
        body: email.html,
        headers: {
          "X-MySession-Email-Type": introKind ? `daily_schedule_yesterday_${introKind}` : "daily_schedule",
          "X-MySession-Schedule-Date": recipientDate.replaceAll("-", "_"),
        },
        idempotencyKey: `mysession-daily-schedule-${recipient.userId}-${recipientDate}`,
      });

      const { error: sentLedgerError } = await sb.from("daily_schedule_email_sends").insert({
        user_id: recipient.userId,
        email: recipient.email,
        schedule_date: recipientDate,
        status: "sent",
        selected_rank: i + 1,
        resend_id: plunkId,
      });
      if (sentLedgerError) {
        console.error("[daily-email] accepted by Plunk but send ledger write failed", { userId: recipient.userId, scheduleDate: recipientDate, error: sentLedgerError });
        return res.status(503).json({ error: "daily_send_ledger_write_failed", acceptedBeforeFailure: true });
      }

      const { error: lastSentError } = await sb
        .from("daily_schedule_email_preferences")
        .update({
          last_sent_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", recipient.userId)
        .eq("enabled", true);
      if (lastSentError) console.error("[daily-email] last_sent_at update failed", { userId: recipient.userId, error: lastSentError });

      results.push({
        userId: recipient.userId,
        email: recipient.email,
        status: "sent",
        resendId: plunkId,
      });
    } catch (e: any) {
      const message = String(e?.message || JSON.stringify(e) || e || "send_failed");

      const { error: failedLedgerError } = await sb.from("daily_schedule_email_sends").insert({
        user_id: recipient.userId,
        email: recipient.email,
        schedule_date: recipientDate,
        status: "failed",
        selected_rank: i + 1,
        error: message,
      });
      if (failedLedgerError) {
        console.error("[daily-email] failed-send ledger write failed", { userId: recipient.userId, scheduleDate: recipientDate, error: failedLedgerError });
        return res.status(503).json({ error: "daily_send_ledger_write_failed" });
      }

      results.push({
        userId: recipient.userId,
        email: recipient.email,
        status: "failed",
        error: message,
      });
    }
  }

  return res.status(200).json({
    ok: true,
    dryRun: false,
    scheduleDate,
    requestedLimit: limit,
    selectedCount: selected.length,
    candidatesCount: candidates.length,
    sentCount: results.filter((r) => r.status === "sent").length,
    failedCount: results.filter((r) => r.status === "failed").length,
    results,
    ...extraResponse,
  });
}

function getQueryParam(req: VercelRequest, name: string) {
  const raw = (req.query as any)?.[name];
  if (Array.isArray(raw)) return String(raw[0] || "").trim();
  return String(raw || "").trim();
}

// "Come back today": people who signed up or attended yesterday (UTC days) get
// today's schedule with an intro written for them. Admin preview/send, or the
// morning cron (cronAction=daily_schedule_send_yesterday). The daily ledger
// keeps it to one schedule email per person per day.
async function handleYesterdayInviteAction(params: {
  req: VercelRequest;
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
  preview: boolean;
  fromCron: boolean;
}) {
  const { req, res, sb, accessToken, body, preview, fromCron } = params;
  if (!fromCron) await assertAppAdmin({ sb, accessToken });

  const scheduleDate = body.scheduleDate ? parseScheduleDate(body.scheduleDate) : dateKeyInTimeZone(new Date(), "Europe/Kyiv");
  const yesterday = previousDateKey(scheduleDate);
  const { startIso, endIso } = utcDayBounds(yesterday);

  const [registered, attended] = await Promise.all([
    sb.from("profiles").select("id").gte("created_at", startIso).lt("created_at", endIso).limit(5000),
    sb.from("attendance_daily_users").select("user_id").eq("attendance_date", yesterday).limit(5000),
  ]);
  if (registered.error || attended.error) {
    console.error("[yesterday-invite] audience load failed", registered.error || attended.error);
    return res.status(500).json({ error: "yesterday_audience_unavailable" });
  }

  const introKinds = classifyYesterdayAudience({
    registeredYesterday: (registered.data || []).map((row: any) => String(row.id || "")),
    attendedYesterday: (attended.data || []).map((row: any) => String(row.user_id || "")),
  });
  const counts = {
    registeredYesterday: (registered.data || []).length,
    attendedYesterday: (attended.data || []).length,
    newcomers: [...introKinds.values()].filter((kind) => kind === "new").length,
    returning: [...introKinds.values()].filter((kind) => kind === "returning").length,
  };

  if (introKinds.size === 0) {
    return res.status(200).json({ ok: true, dryRun: preview, scheduleDate, yesterday, counts, selectedCount: 0, sentCount: 0, failedCount: 0, selected: [] });
  }

  return await handleDailyScheduleEmailAction({
    req,
    res,
    sb,
    accessToken,
    body: {
      action: preview ? "daily_schedule_preview" : "daily_schedule_send",
      scheduleDate,
      limit: clampDailyEmailLimit(body.limit || DAILY_EMAIL_DEFAULT_LIMIT),
      selectedUserIds: [...introKinds.keys()],
      useRecipientLocalDate: false,
    },
    action: preview ? "daily_schedule_preview" : "daily_schedule_send",
    skipAdminCheck: true,
    introKinds,
    extraResponse: { yesterday, counts },
  });
}

async function handleDailyScheduleSavedAudienceCronAction(params: {
  req: VercelRequest;
  res: VercelResponse;
  sb: SupabaseClient;
}) {
  const { req, res, sb } = params;

  const expectedSecret = env("DAILY_SCHEDULE_CRON_SECRET");
  const suppliedSecret = String(
    req.headers["x-cron-secret"] ||
    getQueryParam(req, "secret") ||
    ""
  ).trim();

  if (!expectedSecret || suppliedSecret !== expectedSecret) {
    return res.status(401).json({ error: "cron_unauthorized" });
  }

  const audienceName = normalizeAudienceName(getQueryParam(req, "audienceName") || "default");
  const scheduleDate = parseScheduleDate(getQueryParam(req, "scheduleDate"));
  const limit = clampDailyEmailLimit(getQueryParam(req, "limit") || DAILY_EMAIL_DEFAULT_LIMIT);

  const { data: members, error } = await sb
    .from("daily_schedule_email_audience_members")
    .select("user_id")
    .eq("audience_name", audienceName)
    .eq("enabled", true)
    .order("created_at", { ascending: true });

  if (error) {
    return res.status(500).json({ error: "saved_audience_cron_load_failed", details: error });
  }

  const selectedUserIds = (members || [])
    .map((m: any) => String(m.user_id || "").trim())
    .filter(Boolean)
    .slice(0, limit);

  if (selectedUserIds.length === 0) {
    return res.status(200).json({ ok: true, scheduleDate, selectedCount: 0, sentCount: 0, failedCount: 0 });
  }

  return await handleDailyScheduleEmailAction({
    req,
    res,
    sb,
    accessToken: "",
    body: {
      action: "daily_schedule_send",
      scheduleDate,
      limit,
      selectedUserIds,
    },
    action: "daily_schedule_send",
    skipAdminCheck: true,
  });
}

async function handleDailyScheduleAllActiveCronAction(params: {
  req: VercelRequest;
  res: VercelResponse;
  sb: SupabaseClient;
}) {
  const { req, res, sb } = params;
  const expectedSecret = env("DAILY_SCHEDULE_CRON_SECRET");
  const suppliedSecret = String(req.headers["x-cron-secret"] || "").trim();
  if (!expectedSecret || suppliedSecret !== expectedSecret) {
    return res.status(401).json({ error: "cron_unauthorized" });
  }

  // Resend allows about 100 emails a day, so with Resend configured each day
  // reaches the next 100 people in signup order instead of everyone at once.
  const rotation = missingResendEnvironment().length === 0;

  return await handleDailyScheduleEmailAction({
    req,
    res,
    sb,
    accessToken: "",
    body: {
      action: "daily_schedule_send",
      scheduleDate: dateKeyInTimeZone(new Date(), "Europe/Kyiv"),
      limit: rotation
        ? resendDailyLimit(env("RESEND_DAILY_LIMIT"))
        : clampDailyEmailLimit(getQueryParam(req, "limit") || DAILY_EMAIL_DEFAULT_LIMIT),
      useRecipientLocalDate: false,
      rotation,
    },
    action: "daily_schedule_send",
    skipAdminCheck: true,
  });
}

async function handleSenderLifecycleCronAction(params: {
  req: VercelRequest;
  res: VercelResponse;
  sb: SupabaseClient;
  evaluate: boolean;
}) {
  const { req, res, sb, evaluate } = params;
  const expectedSecret = env("CRON_SECRET");
  const suppliedSecret = String(req.headers["x-cron-secret"] || "").trim();

  if (!expectedSecret || suppliedSecret !== expectedSecret) {
    return res.status(401).json({ error: "cron_unauthorized" });
  }

  const status = plunkLifecycleStatus();
  let evaluation: unknown = null;
  if (evaluate && status.enabled && env("PLUNK_LIFECYCLE_EVALUATOR_ENABLED") === "true") {
    const { data, error } = await sb.rpc("evaluate_plunk_lifecycle_events", {
      p_cutover_at: status.cutoverAt,
    });
    if (error) throw error;
    evaluation = data;
  }

  const delivery = await processPlunkOutbox(
    sb,
    Number(getQueryParam(req, "limit") || 50),
  );

  return res.status(200).json({ ok: true, evaluation, delivery });
}

async function handlePlunkUnsubscribeWebhook(params: {
  req: VercelRequest;
  res: VercelResponse;
  sb: SupabaseClient;
}) {
  const { req, res, sb } = params;
  const expected = env("PLUNK_WEBHOOK_SECRET");
  const supplied = String(req.headers["x-plunk-webhook-secret"] || "");
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  if (!expected || expectedBytes.length !== suppliedBytes.length ||
      !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return res.status(401).json({ error: "plunk_webhook_unauthorized" });
  }
  // Configure this URL only on Plunk's contact.unsubscribed workflow. No
  // subscribed webhook is accepted: a resubscribe needs in-app consent.
  const payload = parseBody(req) as Body & { contact?: { email?: unknown; subscribed?: unknown } };
  const email = String(payload.contact?.email || "").trim().toLowerCase();
  if (payload.contact?.subscribed !== false) {
    return res.status(400).json({ error: "unsubscribed_contact_required" });
  }
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 320) {
    return res.status(400).json({ error: "valid_contact_email_required" });
  }
  const { data, error } = await sb.rpc("record_plunk_marketing_unsubscribe", {
    p_email: email,
  });
  if (error) throw error;
  return res.status(200).json({ ok: true, updated: data === true });
}

async function handleSenderAdminAction(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
  action: SenderAdminAction;
}) {
  const { res, sb, accessToken, body, action } = params;
  await assertAppAdmin({ sb, accessToken });

  if (action === "sender_test_all") {
    const email = String(body.senderTestEmail || "").trim().toLowerCase();
    const testEmail = env("PLUNK_TEST_EMAIL") || "lukasus7788@gmail.com";
    if (email !== testEmail.toLowerCase()) {
      return res.status(400).json({ error: "plunk_test_recipient_not_allowed" });
    }
    if (body.senderTestConfirmation !== "SEND_ALL_TEST_EMAILS") {
      return res.status(400).json({ error: "sender_test_confirmation_required" });
    }

    const test = await emitPlunkTestSuite(email);
    return res.status(200).json({
      ok: !test.disabled && test.failed === 0,
      test,
      supportedEventTypes: PLUNK_LIFECYCLE_EVENT_TYPES,
    });
  }

  if (action === "sender_outbox_process") {
    const delivery = await processPlunkOutbox(sb, 100);
    return res.status(200).json({
      ok: !delivery.disabled && delivery.failed === 0,
      delivery,
      supportedEventTypes: PLUNK_LIFECYCLE_EVENT_TYPES,
    });
  }

  if (action === "sender_outbox_retry") {
    const id = String(body.senderEventId || "").trim();
    if (!looksLikeUuid(id)) {
      return res.status(400).json({ error: "sender_event_id_required" });
    }
    const cutoverAt = plunkLifecycleStatus().cutoverAt;
    if (!cutoverAt) return res.status(409).json({ error: "plunk_lifecycle_not_enabled" });

    const { error } = await sb
      .from("email_event_outbox")
      .update({
        status: "pending",
        next_attempt_at: new Date().toISOString(),
        last_error: null,
        claimed_at: null,
      })
      .eq("id", id)
      .gte("created_at", cutoverAt)
      .in("status", ["failed", "dead"]);
    if (error) throw error;
  }

  const { data, error } = await sb
    .from("email_event_outbox")
    .select("id,event_type,status,attempts,next_attempt_at,last_error,created_at,sent_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;

  const { count: marketingOptInCount, error: countError } = await sb
    .from("email_automation_preferences")
    .select("user_id", { count: "exact", head: true })
    .eq("marketing_email_enabled", true);
  if (countError) throw countError;

  return res.status(200).json({
    events: data || [],
    supportedEventTypes: PLUNK_LIFECYCLE_EVENT_TYPES,
    lifecycle: plunkLifecycleStatus(),
    marketingOptInCount: marketingOptInCount || 0,
    testRecipient: env("PLUNK_TEST_EMAIL") || "lukasus7788@gmail.com",
  });
}


async function handleProfileCountryCapture(params: {
  req: VercelRequest;
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
}) {
  const { req, res, sb, accessToken } = params;

  const { data, error } = await sb.auth.getUser(accessToken);
  if (error || !data.user?.id) {
    return res.status(401).json({ error: "unauthorized" });
  }

  const rawCountry = String(req.headers["x-vercel-ip-country"] || "").trim().toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "";

  if (!countryCode) {
    return res.status(200).json({ ok: true, captured: false });
  }

  const { error: updateError } = await sb
    .from("profiles")
    .update({
      country_code: countryCode,
      country_detected_at: new Date().toISOString(),
      location_source: "vercel_ip_country",
    })
    .eq("id", data.user.id);

  if (updateError) throw updateError;

  return res.status(200).json({ ok: true, captured: true });
}

function setCors(res: VercelResponse, req: VercelRequest) {
  const origin = String(req.headers.origin || "*");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Cron-Secret, X-MySession-Cron-Secret"
  );
}

function writeTimingHeaders(
  res: VercelResponse,
  timings: {
    totalMs?: number;
    authMs?: number;
    livekitMs?: number;
    resolvedTrackMs?: number;
  }
) {
  if (typeof timings.totalMs === "number") {
    res.setHeader("X-Admin-Total-Ms", String(timings.totalMs));
  }
  if (typeof timings.authMs === "number") {
    res.setHeader("X-Admin-Auth-Ms", String(timings.authMs));
  }
  if (typeof timings.livekitMs === "number") {
    res.setHeader("X-Admin-LiveKit-Ms", String(timings.livekitMs));
  }
  if (typeof timings.resolvedTrackMs === "number") {
    res.setHeader("X-Admin-Resolve-Track-Ms", String(timings.resolvedTrackMs));
  }
}

async function handleRoomSoundtrackUpload(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
}) {
  const { res, sb, accessToken, body } = params;
  const sessionId = String(body.sessionId || "").trim().toLowerCase();
  if (!looksLikeUuid(sessionId)) {
    return res.status(400).json({ error: "sessionId_required" });
  }

  const sessionContext = await resolveSessionContext({ sb, sessionId });
  const actor = await getActorRole({ sb, accessToken, sessionContext });
  if (!actor.isHost && !actor.isModerator && !actor.isSuperAdmin) {
    return res.status(403).json({ error: "host_or_moderator_required" });
  }

  const contentType = String(body.contentType || "").trim().toLowerCase();
  const extension = ROOM_SOUNDTRACK_MIME_EXTENSIONS[contentType];
  if (!extension) {
    return res.status(415).json({
      error: "unsupported_audio_type",
      allowed: Object.keys(ROOM_SOUNDTRACK_MIME_EXTENSIONS),
    });
  }

  const encoded = String(body.audioBase64 || "").replace(/^data:[^;]+;base64,/, "");
  if (!encoded) return res.status(400).json({ error: "audio_file_required" });

  let bytes: Buffer;
  try {
    bytes = Buffer.from(encoded, "base64");
  } catch {
    return res.status(400).json({ error: "invalid_audio_data" });
  }
  if (!bytes.length || bytes.length > ROOM_SOUNDTRACK_MAX_BYTES) {
    return res.status(413).json({
      error: "audio_file_too_large",
      maxBytes: ROOM_SOUNDTRACK_MAX_BYTES,
    });
  }

  await ensureRoomSoundtrackBucket(sb);

  const objectPath = `${sessionId}/${Date.now()}-${randomUUID()}.${extension}`;
  const { error: uploadError } = await sb.storage
    .from(ROOM_SOUNDTRACK_BUCKET)
    .upload(objectPath, bytes, {
      contentType,
      cacheControl: "3600",
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const { data: publicData } = sb.storage
    .from(ROOM_SOUNDTRACK_BUCKET)
    .getPublicUrl(objectPath);

  // Keep storage bounded per room. The newest five uploads remain available,
  // which also avoids deleting a track while participants are still playing it.
  const { data: existing } = await sb.storage
    .from(ROOM_SOUNDTRACK_BUCKET)
    .list(sessionId, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
  const stale = (existing || []).slice(5).map((item) => `${sessionId}/${item.name}`);
  if (stale.length) {
    await sb.storage.from(ROOM_SOUNDTRACK_BUCKET).remove(stale);
  }

  return res.status(200).json({
    url: publicData.publicUrl,
    label: String(body.fileName || "Custom track").replace(/\.[^.]+$/, "").slice(0, 60),
    size: bytes.length,
  });
}

async function handleRoomSoundtrackUploadPrepare(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
}) {
  const { res, sb, accessToken, body } = params;
  const sessionId = String(body.sessionId || "").trim().toLowerCase();
  if (!looksLikeUuid(sessionId)) {
    return res.status(400).json({ error: "sessionId_required" });
  }

  const sessionContext = await resolveSessionContext({ sb, sessionId });
  const actor = await getActorRole({ sb, accessToken, sessionContext });
  if (!actor.isHost && !actor.isModerator && !actor.isSuperAdmin) {
    return res.status(403).json({ error: "host_or_moderator_required" });
  }

  const contentType = String(body.contentType || "").trim().toLowerCase();
  const extension = ROOM_SOUNDTRACK_MIME_EXTENSIONS[contentType];
  if (!extension) {
    return res.status(415).json({
      error: "unsupported_audio_type",
      allowed: Object.keys(ROOM_SOUNDTRACK_MIME_EXTENSIONS),
    });
  }
  const fileSize = Math.max(0, Number(body.fileSize || 0));
  if (!Number.isFinite(fileSize) || !fileSize || fileSize > ROOM_SOUNDTRACK_MAX_BYTES) {
    return res.status(413).json({
      error: "audio_file_too_large",
      maxBytes: ROOM_SOUNDTRACK_MAX_BYTES,
    });
  }

  await ensureRoomSoundtrackBucket(sb);

  // Leave room for the pending upload while retaining four recent tracks.
  const { data: existing } = await sb.storage
    .from(ROOM_SOUNDTRACK_BUCKET)
    .list(sessionId, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
  const stale = (existing || []).slice(4).map((item) => `${sessionId}/${item.name}`);
  if (stale.length) {
    await sb.storage.from(ROOM_SOUNDTRACK_BUCKET).remove(stale);
  }

  const objectPath = `${sessionId}/${Date.now()}-${randomUUID()}.${extension}`;
  const { data: signedUpload, error: signedUploadError } = await sb.storage
    .from(ROOM_SOUNDTRACK_BUCKET)
    .createSignedUploadUrl(objectPath, { upsert: false });
  if (signedUploadError || !signedUpload?.token) {
    throw signedUploadError || new Error("signed_upload_token_missing");
  }
  const { data: publicData } = sb.storage
    .from(ROOM_SOUNDTRACK_BUCKET)
    .getPublicUrl(objectPath);

  return res.status(200).json({
    bucket: ROOM_SOUNDTRACK_BUCKET,
    path: objectPath,
    token: signedUpload.token,
    url: publicData.publicUrl,
    label: String(body.fileName || "Custom track").replace(/\.[^.]+$/, "").slice(0, 60),
    maxBytes: ROOM_SOUNDTRACK_MAX_BYTES,
  });
}

async function handleCreateOneOnOneSession(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Body;
}) {
  const { res, sb, accessToken, body } = params;
  const inviteOnly = body.inviteOnly === true;
  const scheduledAt = String(body.scheduledAt || "").trim();
  const scheduledStartMs = scheduledAt ? Date.parse(scheduledAt) : Number.NaN;
  const isScheduled = Number.isFinite(scheduledStartMs);
  const partnerUserId = String(body.partnerUserId || "").trim().toLowerCase();
  const durationMinutes = Math.round(Number(body.durationMinutes || 0));
  const matchKey = String(body.matchKey || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 120);

  if (!inviteOnly && !isScheduled && !looksLikeUuid(partnerUserId)) {
    return res.status(400).json({ error: "valid_partner_required" });
  }
  if (isScheduled && scheduledStartMs < Date.now() + 5 * 60_000) {
    return res.status(400).json({ error: "scheduled_time_must_be_in_future" });
  }
  if (durationMinutes !== 50) {
    return res.status(400).json({ error: "invalid_duration" });
  }
  if (!matchKey) return res.status(400).json({ error: "match_key_required" });

  const { data: authData, error: authError } = await sb.auth.getUser(accessToken);
  const user = authData?.user;
  if (authError || !user?.id) return res.status(401).json({ error: "unauthorized" });
  if (!inviteOnly && !isScheduled && user.id === partnerUserId) {
    return res.status(400).json({ error: "partner_must_be_different" });
  }

  if (!inviteOnly && !isScheduled) {
    const { data: partnerData, error: partnerError } =
      await sb.auth.admin.getUserById(partnerUserId);
    if (partnerError || !partnerData?.user?.id) {
      return res.status(404).json({ error: "partner_not_found" });
    }
  }

  const marker = isScheduled
    ? `one-on-one:scheduled:${matchKey}`
    : inviteOnly
      ? `one-on-one:invite:${matchKey}`
      : `one-on-one:${matchKey}`;
  const { data: existing } = await sb
    .from("sessions")
    .select("id")
    .eq("description", marker)
    .limit(1)
    .maybeSingle();
  if (existing?.id) {
    if (!inviteOnly || isScheduled) return res.status(200).json({ sessionId: existing.id, reused: true });
    const { data: inviteBooking } = await sb
      .from("session_bookings")
      .select("invite_uid")
      .eq("session_id", existing.id)
      .is("user_id", null)
      .not("invite_uid", "is", null)
      .maybeSingle();
    return res.status(200).json({ sessionId: existing.id, inviteToken: inviteBooking?.invite_uid || null, reused: true });
  }

  const { data: profile } = await sb
    .from("profiles")
    .select("full_name,email")
    .eq("id", user.id)
    .maybeSingle();
  const hostName = String(
    profile?.full_name || profile?.email || user.email || "Focus partner"
  ).trim();

  const { data: session, error: sessionError } = await sb
    .from("sessions")
    .insert({
      title: `${durationMinutes} min 1:1 focus session`,
      description: marker,
      host_id: user.id,
      host_name: hostName,
      duration_minutes: durationMinutes,
      format: "uninterrupted",
      // Production constrains this legacy column to group/infinite/body.
      // The one-on-one mode is identified by the durable description marker.
      session_format_type: "group",
      start_time: isScheduled ? new Date(scheduledStartMs).toISOString() : new Date().toISOString(),
      status: "planned",
      is_silent: false,
      is_private: !isScheduled,
      // Production currently enforces sessions.max_participants >= 3.
      // max_slots keeps the intended product capacity, while token admission
      // restricts this private room to the two matched bookings.
      max_slots: 2,
      max_participants: 3,
      schedule: [
        {
          name: "Focus",
          duration: durationMinutes,
          type: "focus",
          color: "#4F8CFF",
        },
      ],
    })
    .select("id")
    .single();

  if (sessionError || !session?.id) {
    console.error("one-on-one session create failed", sessionError);
    return res.status(500).json({ error: "session_create_failed", details: sessionError?.message || null, code: sessionError?.code || null });
  }

  const inviteToken = inviteOnly ? randomUUID() : "";
  const bookingRows = isScheduled
    ? [{ session_id: session.id, user_id: user.id }]
    : inviteOnly
      ? [
          { session_id: session.id, user_id: user.id },
          { session_id: session.id, user_id: null, invite_uid: inviteToken },
        ]
      : [
          { session_id: session.id, user_id: user.id },
          { session_id: session.id, user_id: partnerUserId },
        ];
  const { error: bookingError } = await sb.from("session_bookings").insert(bookingRows);
  if (bookingError) {
    await sb.from("sessions").delete().eq("id", session.id);
    console.error("one-on-one bookings create failed", bookingError);
    return res.status(500).json({ error: "booking_create_failed" });
  }

  return res.status(200).json({ sessionId: session.id, inviteToken: inviteToken || undefined, reused: false });
}
async function handleCancelOneOnOneSession(params: {
  res: VercelResponse;
  sb: SupabaseClient;
  accessToken: string;
  body: Record<string, unknown>;
}) {
  const { res, sb, accessToken, body } = params;
  const sessionId = String(body.sessionId || "").trim();
  if (!looksLikeUuid(sessionId)) {
    return res.status(400).json({ error: "valid_session_required" });
  }

  const { data: authData, error: authError } = await sb.auth.getUser(accessToken);
  const user = authData?.user;
  if (authError || !user?.id) return res.status(401).json({ error: "unauthorized" });

  const { data: session, error: sessionError } = await sb
    .from("sessions")
    .select("id,host_id,description")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionError) return res.status(500).json({ error: "session_lookup_failed" });
  if (!session?.id || !String(session.description || "").startsWith("one-on-one:scheduled:")) {
    return res.status(404).json({ error: "scheduled_session_not_found" });
  }

  const isHost = String(session.host_id || "") === user.id;
  if (isHost) {
    const { error: bookingsDeleteError } = await sb
      .from("session_bookings")
      .delete()
      .eq("session_id", sessionId);
    if (bookingsDeleteError) {
      return res.status(500).json({ error: "booking_cancel_failed", details: bookingsDeleteError.message });
    }
    const { error: deleteError } = await sb.from("sessions").delete().eq("id", sessionId);
    if (deleteError) {
      return res.status(500).json({ error: "session_cancel_failed", details: deleteError.message });
    }
    return res.status(200).json({ cancelled: true, sessionDeleted: true });
  }

  const { data: booking, error: bookingLookupError } = await sb
    .from("session_bookings")
    .select("session_id")
    .eq("session_id", sessionId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (bookingLookupError) return res.status(500).json({ error: "booking_lookup_failed" });
  if (!booking?.session_id) return res.status(403).json({ error: "booking_not_owned" });

  const { error: cancelError } = await sb
    .from("session_bookings")
    .delete()
    .eq("session_id", sessionId)
    .eq("user_id", user.id);
  if (cancelError) {
    return res.status(500).json({ error: "booking_cancel_failed", details: cancelError.message });
  }
  return res.status(200).json({ cancelled: true, sessionDeleted: false });
}
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const totalStartedAt = nowMs();
  let authMs = 0;
  let livekitMs = 0;
  let resolvedTrackMs = 0;

  try {
    setCors(res, req);

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }

    const body = req.method === "POST" ? parseBody(req) : {};
    const cronAction =
      req.method === "GET"
        ? normalizeEmailAction(getQueryParam(req, "cronAction"))
        : "";

    const isDailyEmailCron = req.method === "GET" &&
      (cronAction === "daily_schedule_send_saved_audience" ||
        cronAction === "daily_schedule_send_all_active" ||
        cronAction === "daily_schedule_send_yesterday");
    const senderCronAction = getQueryParam(req, "senderAction").toLowerCase();
    const isSenderLifecycleCron =
      req.method === "POST" &&
      (senderCronAction === "evaluate" || senderCronAction === "process");
    const isPlunkUnsubscribeWebhook = req.method === "POST" &&
      getQueryParam(req, "plunkWebhook") === "unsubscribed";

    if (req.method !== "POST" && !isDailyEmailCron) {
      res.setHeader("Allow", "GET, POST, OPTIONS");
      return res.status(405).json({ error: "method_not_allowed" });
    }

    const rawEmailAction = cronAction || normalizeEmailAction(body.action);
    const rawSenderAdminAction = normalizeSenderAdminAction(body.action);
    const rawRoomMediaAction = normalizeRoomMediaAdminAction(body.action);
    const rawAccessControlAction = normalizeAccessControlAction(body.action);
    const rawGrowthAction = normalizeGrowthAction(body.action);

    const supabaseUrl = String(
      process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ""
    ).trim();
    const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (!supabaseUrl || !serviceKey) {
      return res.status(500).json({
        error: "supabase_service_env_missing",
        hint: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
      });
    }

    const sb = getSupabaseAdminClient(supabaseUrl, serviceKey);

    if (isPlunkUnsubscribeWebhook) {
      return await handlePlunkUnsubscribeWebhook({ req, res, sb });
    }

    if (isDailyEmailCron && cronAction === "daily_schedule_send_yesterday") {
      const expectedSecret = env("DAILY_SCHEDULE_CRON_SECRET");
      const suppliedSecret = String(req.headers["x-cron-secret"] || "").trim();
      if (!expectedSecret || suppliedSecret !== expectedSecret) {
        return res.status(401).json({ error: "cron_unauthorized" });
      }
      return await handleYesterdayInviteAction({
        req,
        res,
        sb,
        accessToken: "",
        body: { limit: Number(getQueryParam(req, "limit")) || undefined },
        preview: false,
        fromCron: true,
      });
    }

    if (isDailyEmailCron) {
      return cronAction === "daily_schedule_send_all_active"
        ? await handleDailyScheduleAllActiveCronAction({ req, res, sb })
        : await handleDailyScheduleSavedAudienceCronAction({ req, res, sb });
    }

    if (isSenderLifecycleCron) {
      return await handleSenderLifecycleCronAction({
        req,
        res,
        sb,
        evaluate: senderCronAction === "evaluate",
      });
    }

    const accessToken = getBearerToken(req);
    if (!accessToken) {
      return res.status(401).json({
        error: "auth_required",
        hint: "Send Authorization: Bearer <supabase_access_token>",
      });
    }

    if (rawGrowthAction === "capture_profile_country") {
      return await handleProfileCountryCapture({
        req,
        res,
        sb,
        accessToken,
      });
    }

    if (rawGrowthAction === "send_friend_invite") {
      return await handleFriendInviteAction({
        res,
        sb,
        accessToken,
        body,
      });
    }

    if (rawAccessControlAction) {
      return await handleAccessControlAction({
        res,
        sb,
        accessToken,
        body,
        action: rawAccessControlAction,
      });
    }

    if (String(body.action || "").trim().toLowerCase() === "cancel_one_on_one_session") {
      return await handleCancelOneOnOneSession({
        res,
        sb,
        accessToken,
        body,
      });
    }
    if (String(body.action || "").trim().toLowerCase() === "create_one_on_one_session") {
      return await handleCreateOneOnOneSession({
        res,
        sb,
        accessToken,
        body,
      });
    }
    if (rawSenderAdminAction) {
      return await handleSenderAdminAction({
        res,
        sb,
        accessToken,
        body,
        action: rawSenderAdminAction,
      });
    }

    if (rawRoomMediaAction === "prepare_room_soundtrack_upload") {
      return await handleRoomSoundtrackUploadPrepare({
        res,
        sb,
        accessToken,
        body,
      });
    }

    if (rawRoomMediaAction === "upload_room_soundtrack") {
      return await handleRoomSoundtrackUpload({
        res,
        sb,
        accessToken,
        body,
      });
    }

    if (
      rawEmailAction === "daily_schedule_saved_audience_get" ||
      rawEmailAction === "daily_schedule_saved_audience_set"
    ) {
      return await handleDailyScheduleSavedAudienceAction({
        res,
        sb,
        accessToken,
        body,
        action: rawEmailAction,
      });
    }

    const foundingThanksAction = normalizeFoundingThanksAction(body.action);
    if (foundingThanksAction) {
      return await handleFoundingThanksAction({
        res,
        sb,
        accessToken,
        body,
        action: foundingThanksAction,
      });
    }

    if (rawEmailAction === "daily_schedule_all_users") {
      return await handleDailyScheduleAllUsersAction({
        res,
        sb,
        accessToken,
      });
    }

    if (rawEmailAction === "daily_schedule_yesterday_preview" || rawEmailAction === "daily_schedule_send_yesterday") {
      return await handleYesterdayInviteAction({
        req,
        res,
        sb,
        accessToken,
        body,
        preview: rawEmailAction === "daily_schedule_yesterday_preview",
        fromCron: false,
      });
    }

    if (rawEmailAction) {
      return await handleDailyScheduleEmailAction({
        req,
        res,
        sb,
        accessToken,
        body,
        action: rawEmailAction,
      });
    }

    const action = normalizeLiveKitAction(body.action);
    const roomName = String(body.roomName || "").trim();
    const participantIdentity = String(body.participantIdentity || "").trim();
    let trackSid = String(body.trackSid || "").trim();

    if (!action || !roomName) {
      return res.status(400).json({ error: "action_and_roomName_required" });
    }

    const sessionId = String(body.sessionId || deriveSessionId(roomName))
      .trim()
      .toLowerCase();

    if (!looksLikeUuid(sessionId)) {
      return res.status(400).json({
        error: "sessionId_required",
        hint: "Pass sessionId or use roomName=session-<uuid>",
      });
    }

    const apiKey = String(process.env.LIVEKIT_API_KEY || "").trim();
    const apiSecret = String(process.env.LIVEKIT_API_SECRET || "").trim();

    if (!apiKey || !apiSecret) {
      return res.status(500).json({ error: "livekit_keys_missing" });
    }

    const authStartedAt = nowMs();
    const sessionContext = await resolveSessionContext({
      sb,
      sessionId,
    });

    const actor = await getActorRole({
      sb,
      accessToken,
      sessionContext,
    });
    authMs = elapsedMs(authStartedAt);

    if (action === "restrict_camera" || action === "restore_own_camera") {
      const targetUserId = participantIdentity.toLowerCase().split("--")[0];
      if (roomName !== `session-${sessionId}` || !looksLikeUuid(targetUserId)) {
        return res.status(400).json({ error: "invalid_camera_restriction_target" });
      }
      const svc = getRoomServiceClient(sessionContext.livekitHost, apiKey, apiSecret);
      if (action === "restore_own_camera") {
        if (targetUserId !== actor.userId) return res.status(403).json({ error: "forbidden" });
        const expiresAt = await readCameraRestriction(sb, sessionId, actor.userId);
        if (expiresAt && Date.parse(expiresAt) > Date.now()) {
          return res.status(200).json({ ok: false, expiresAt });
        }
        if (expiresAt) {
          const participant = await svc.getParticipant(roomName, participantIdentity);
          const permission = participant.permission;
          if (permission?.canPublish && permission.canPublishSources.length &&
              !permission.canPublishSources.includes(TrackSource.CAMERA)) {
            await svc.updateParticipant(roomName, participantIdentity, {
              permission: { ...permission, canPublishSources: [...permission.canPublishSources, TrackSource.CAMERA] },
            });
          }
        }
        return res.status(200).json({ ok: true });
      }

      if (!actor.isSuperAdmin || targetUserId === actor.userId) {
        return res.status(403).json({ error: "forbidden" });
      }
      const minutes = cameraRestrictionMinutes(body.durationMinutes);
      if (minutes === null) return res.status(400).json({ error: "camera_duration_must_be_1_to_1440_minutes" });
      const participants = await svc.listParticipants(roomName);
      const matches = participants.filter(p => p.identity.toLowerCase().split("--")[0] === targetUserId);
      if (!matches.length) return res.status(404).json({ error: "participant_not_found" });
      const startsAt = Date.now();
      const expiresAt = new Date(startsAt + minutes * 60_000).toISOString();
      const { error } = await sb.from("room_camera_restrictions").upsert({
        session_id: sessionId,
        user_id: targetUserId,
        imposed_by: actor.userId,
        starts_at: new Date(startsAt).toISOString(),
        expires_at: expiresAt,
      });
      if (error) throw error;
      await Promise.all(matches.map(async participant => {
        const permission = participant.permission;
        if (!permission?.canPublish) return;
        const sources = (permission.canPublishSources.length ? permission.canPublishSources : ordinaryMediaSources)
          .filter(source => source !== TrackSource.CAMERA);
        await svc.updateParticipant(roomName, participant.identity, {
          permission: { ...permission, canPublish: sources.length > 0, canPublishSources: sources },
        });
      }));
      return res.status(200).json({ ok: true, expiresAt });
    }

    if (!actor.isHost && !actor.isModerator && !actor.isSuperAdmin) {
      writeTimingHeaders(res, {
        totalMs: elapsedMs(totalStartedAt),
        authMs,
      });
      return res.status(403).json({
        error: "forbidden",
        reason: "host_or_moderator_required",
      });
    }

    const targetId = participantIdentity.toLowerCase();
    if (!actor.isHost && !actor.isSuperAdmin && looksLikeUuid(targetId) && actor.hostId && targetId === actor.hostId) {
      writeTimingHeaders(res, {
        totalMs: elapsedMs(totalStartedAt),
        authMs,
      });
      return res.status(403).json({
        error: "forbidden",
        reason: "moderator_cannot_target_host",
      });
    }

    const livekitHost = sessionContext.livekitHost;
    const svc = getRoomServiceClient(livekitHost, apiKey, apiSecret);

    if (action === "remove_participant") {
      if (!participantIdentity) {
        return res.status(400).json({ error: "participantIdentity_required" });
      }

      const livekitStartedAt = nowMs();
      try {
        await svc.removeParticipant(roomName, participantIdentity);
      } catch (error) {
        // The kick broadcast can make the participant leave before this call arrives.
        const message = error instanceof Error ? error.message : String(error);
        if (!/\bparticipant (?:not found|does not exist)\b|\bparticipant_not_found\b/i.test(message)) throw error;
      }
      livekitMs = elapsedMs(livekitStartedAt);

      const totalMs = elapsedMs(totalStartedAt);
      writeTimingHeaders(res, { totalMs, authMs, livekitMs });

      return res.status(200).json({
        ok: true,
        action,
        roomName,
        participantIdentity,
        actor: {
          userId: actor.userId,
          isHost: actor.isHost,
          isModerator: actor.isModerator,
          isSuperAdmin: actor.isSuperAdmin,
        },
        routing: {
          sessionId,
          assignedServerId: sessionContext.assignedServerId,
          livekitHost,
          usedLegacyFallback: sessionContext.usedLegacyFallback,
        },
        timings: {
          authMs,
          livekitMs,
          totalMs,
        },
      });
    }

    const explicitTrackKind = normalizeTrackKind(body.trackKind);

    let wantedKind: TrackKind = explicitTrackKind;
    let muted: boolean | null = null;

    if (action === "mute_track") muted = true;
    if (action === "unmute_track") muted = false;

    if (action === "turn_off_camera" || action === "mute_camera") {
      wantedKind = "camera";
      muted = true;
    }

    if (action === "turn_on_camera" || action === "unmute_camera") {
      wantedKind = "camera";
      muted = false;
    }

    if (action === "mute_microphone") {
      wantedKind = "microphone";
      muted = true;
    }

    if (action === "unmute_microphone") {
      wantedKind = "microphone";
      muted = false;
    }

    if (!participantIdentity) {
      return res.status(400).json({ error: "participantIdentity_required" });
    }

    if (muted === null) {
      return res.status(400).json({ error: "unsupported_action" });
    }

    let trackWasResolvedServerSide = false;

    if (!trackSid && wantedKind) {
      const resolveStartedAt = nowMs();
      trackSid = await resolveTrackSidForKind({
        svc,
        roomName,
        participantIdentity,
        wantedKind,
      });
      resolvedTrackMs = elapsedMs(resolveStartedAt);
      trackWasResolvedServerSide = true;
    }

    if (!trackSid) {
      return res.status(400).json({
        error: "trackSid_required",
        hint: "Pass trackSid, or use a camera/microphone action so the server can resolve it",
      });
    }

    const livekitStartedAt = nowMs();
    await svc.mutePublishedTrack(roomName, participantIdentity, trackSid, muted);
    livekitMs = elapsedMs(livekitStartedAt);

    const totalMs = elapsedMs(totalStartedAt);
    writeTimingHeaders(res, {
      totalMs,
      authMs,
      livekitMs,
      resolvedTrackMs: trackWasResolvedServerSide ? resolvedTrackMs : 0,
    });

    return res.status(200).json({
      ok: true,
      action,
      roomName,
      participantIdentity,
      trackSid,
      trackKind: wantedKind || null,
      muted,
      actor: {
        userId: actor.userId,
        isHost: actor.isHost,
        isModerator: actor.isModerator,
        isSuperAdmin: actor.isSuperAdmin,
      },
      routing: {
        sessionId,
        assignedServerId: sessionContext.assignedServerId,
        livekitHost,
        usedLegacyFallback: sessionContext.usedLegacyFallback,
      },
      meta: {
        trackWasResolvedServerSide,
      },
      timings: {
        authMs,
        resolvedTrackMs: trackWasResolvedServerSide ? resolvedTrackMs : 0,
        livekitMs,
        totalMs,
      },
    });
  } catch (e: any) {
    const totalMs = elapsedMs(totalStartedAt);
    writeTimingHeaders(res, { totalMs, authMs, livekitMs, resolvedTrackMs });

    const message = String(e?.message || e || "admin_request_failed");
    console.error("[admin] request failed", {
      message,
      authMs,
      resolvedTrackMs,
      livekitMs,
      totalMs,
    });

    if (message === "unauthorized") {
      return res.status(401).json({
        error: "unauthorized",
        timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
      });
    }

    if (message === "admin_required") {
      return res.status(403).json({
        error: "admin_required",
        timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
      });
    }

    if (message === "admin_check_failed") {
      return res.status(500).json({
        error: "admin_check_failed",
        timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
      });
    }

    if (message === "unsubscribe_token_upsert_failed") {
      return res.status(500).json({
        error: "unsubscribe_token_upsert_failed",
        timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
      });
    }

    if (message === "daily_preferences_unavailable" || message === "daily_send_history_unavailable" || message === "recipient_profiles_unavailable") {
      return res.status(503).json({ error: message });
    }

    if (message === "session_not_found") {
      return res.status(404).json({
        error: "session_not_found",
        timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
      });
    }

    if (
      message === "participant_not_found" ||
      message === "camera_track_not_found" ||
      message === "microphone_track_not_found"
    ) {
      return res.status(404).json({
        error: message,
        timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
      });
    }

    if (
      message === "livekit_server_not_found" ||
      message === "livekit_server_url_missing" ||
      message === "legacy_livekit_host_missing"
    ) {
      return res.status(500).json({
        error: message,
        timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
      });
    }

    return res.status(500).json({
      error: "admin_request_failed",
      details: message,
      timings: { authMs, resolvedTrackMs, livekitMs, totalMs },
    });
  }
}
