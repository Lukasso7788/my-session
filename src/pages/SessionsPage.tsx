import { ScheduleOpenTimes } from "../components/ScheduleHoursPreview";
const DEBUG = false;

import { lazy, Suspense, useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import SessionCard from "../components/SessionCard";
import { pickFeaturedLiveSession } from "../lib/featuredLiveSession";
import ActiveBanModal from "../components/ActiveBanModal";
import SessionsNoticeBar, { type SessionsNotice } from "../components/SessionsNoticeBar";
import { prioritySlotsFor } from "../lib/hostPrioritySlots";
import { getFreeSessionUsage } from "../lib/freeSessionNotice";
import InviteFriendsModal from "../components/InviteFriendsModal";
import { supabase } from "../lib/supabase";
import { isMissingSupabaseRpc } from "../lib/rpcFallbackPolicy";
import {
  getCurrentUserActiveBan,
  isCurrentUserAdmin,
  type ActiveBan,
} from "../lib/bans";
import { loadEntitlementState, type EntitlementState } from "../lib/entitlements";
import { PRICING } from "../lib/billing";
import { PAYWALL_ENABLED } from "../lib/flags";
import { findScheduleGaps } from "../lib/scheduleGap";
import { useCreateSessionModal } from "../context/CreateSessionModalContext";
import CreateKindSwitch, { OPEN_INFINITE_ROOM_CREATOR_EVENT, takePendingInfiniteRoomCreator } from "../components/CreateKindSwitch";
import { useAuth } from "../context/AuthContext";
import type { Session } from "../types/session";
import { UserPlus } from "lucide-react";
import { captureProductEvent } from "../lib/analytics";
import { buildSessionSeries } from "../lib/sessionSeries";
import {
  musicSessionIdsFromPresence,
  roomMusicPresenceKey,
  sameSessionIds,
  SESSION_LIVE_STATUS_CHANNEL,
} from "../lib/roomMusicPresence";

const OneOnOnePage = lazy(() => import("./OneOnOnePage"));
const FloatingTasksWidget = lazy(() => import("../components/FloatingTasksWidget"));
const UnifiedSessionsLayout = lazy(() => import("../components/UnifiedSessionsLayout"));

type BookingProfile = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
};

type CurrentProfile = BookingProfile & {
  email?: string | null;
};

type SessionBookingRow = {
  user_id: string;
  profiles?: BookingProfile | null;
  created_at?: string | null;
  booked_start_time?: string | null;
  booked_end_time?: string | null;
  booking_role?: "participant" | "host";
};

type BookSessionOptions = {
  booked_start_time?: string | null;
  booked_end_time?: string | null;
  booking_note?: string | null;
  booking_role?: "participant" | "host";
};

type SessionWithRelations = Session & {
  host_id?: string;
  host_name?: string;
  duration_minutes?: number;
  format?: string;
  start_time?: string;
  status?: string;
  created_at?: string;
  description?: string | null;
  custom_slug?: string | null;

  session_format_type?: "group" | "infinite" | "body" | string;
  is_silent?: boolean;
  is_private?: boolean;
  is_hidden?: boolean;
  is_pinned?: boolean;

  max_participants?: number | null;
  schedule?: any;
  camera_required?: boolean | null;
  screen_share_required?: boolean | null;
  public_chat_disabled?: boolean | null;

  session_bookings?: SessionBookingRow[];
  host_slots?: {
    series_id?: string | null;
    user_id: string;
    starts_at: string;
    ends_at: string;
    profiles?: BookingProfile | BookingProfile[] | null;
  }[];

  live_count?: number;
  active_host_user_id?: string | null;
  active_host_profile?: BookingProfile | null;
};


type PostSessionPromptState = {
  open: boolean;
  sessionId: string;
  sessionTitle: string;
  hostId: string;
  hostName: string;
  hostAvatarUrl?: string | null;
  hostBio?: string | null;
  minutesSpent: number;
  followerCount?: number;
  sessionsCount?: number;
  joinedSince?: string | null;
};

type PostSessionSessionOption = {
  id: string;
  title?: string | null;
  start_time?: string | null;
  duration_minutes?: number | null;
  host_id?: string | null;
};

type HostPromptStats = {
  hostedTotal: number;
  upcomingHosted: number;
};

type HostPromptKind = "never_hosted" | "inactive_host";

type InfiniteCreatorEligibility = {
  attendedCount: number;
  hostedCount: number;
  eligible: boolean;
};

const COMMUNITY_WHATSAPP_URL = "https://chat.whatsapp.com/JjoQhL64NOMITOi7mrG6EC";
const COMMUNITY_DISCORD_URL = "https://discord.gg/j42NkFmmEj";


const COMMUNITY_PROMPT_DISMISSED_KEY = "mysession_community_prompt_dismissed_at";
const COMMUNITY_PROMPT_JOINED_KEY = "mysession_community_prompt_joined_at";

function toLocalYMDFromISO(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;

  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${y}-${m}-${day}`;
}

function ymdFromLocalDate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${y}-${m}-${day}`;
}

function todayLocalYMD() {
  return ymdFromLocalDate(new Date());
}

function tomorrowLocalYMD() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return ymdFromLocalDate(d);
}

function fromLocalYMD(ymd: string) {
  const [y, m, d] = String(ymd || "")
    .split("-")
    .map((n) => Number(n));

  if (!y || !m || !d) return null;

  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return null;

  return date;
}

function isAllDatesValue(value: string | null) {
  return !value || value === "all";
}

function getDateGroupMeta(ymd: string) {
  if (ymd === "__undated__") {
    return {
      label: "Scheduled",
      pretty: "Date TBD",
    };
  }

  const d = fromLocalYMD(ymd);
  if (!d) {
    return {
      label: "Scheduled",
      pretty: ymd,
    };
  }

  const today = todayLocalYMD();
  const tomorrow = tomorrowLocalYMD();

  let label = d.toLocaleDateString(undefined, { weekday: "long" });

  if (ymd === today) label = "Today";
  if (ymd === tomorrow) label = "Tomorrow";

  const pretty = d.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
  });

  return { label, pretty };
}

function formatPostSessionTime(iso?: string | null) {
  const value = String(iso || "").trim();
  if (!value) return "Time TBD";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time TBD";

  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getFocusRatingTone(value: number) {
  const n = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

  if (n >= 80) return "Great focus";
  if (n >= 55) return "Solid focus";
  if (n >= 25) return "Some focus";
  return "Low focus";
}

function formatJoinedSince(iso?: string | null) {
  const value = String(iso || "").trim();
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString(undefined, {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  });
}

function getInitialLetter(name: string) {
  const value = String(name || "").trim();
  return (value[0] || "H").toUpperCase();
}

function safeParseSchedule(raw: any) {
  if (!raw) return null;

  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  return raw;
}

function isInfiniteBySchedule(s: SessionWithRelations) {
  const sch = safeParseSchedule((s as any)?.schedule);
  if (!sch || typeof sch !== "object") return false;

  if ((sch as any)?.kind === "infinite_room") return true;
  if (!Array.isArray(sch) && (sch as any)?.timer?.phases) return true;

  return false;
}

function resolveSessionType(
  s: SessionWithRelations
): "group" | "infinite" | "body" {
  const t = String(s.session_format_type || "").toLowerCase();

  if (t === "infinite") return "infinite";
  if (t === "body") return "body";
  if (t === "group") return "group";

  if (isInfiniteBySchedule(s)) return "infinite";
  if (String(s.format || "").toLowerCase() === "body") return "body";

  return "group";
}

function InfinityIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <img
      src="/icons/infinite.svg"
      className={className}
      alt=""
      draggable={false}
    />
  );
}

function ClockIcon({ className = "w-[27px] h-[27px]" }: { className?: string }) {
  return (
    <img
      src="/icons/always-open.svg"
      className={className}
      alt=""
      draggable={false}
    />
  );
}

function EyeIcon({ className = "w-[27px] h-[27px]" }: { className?: string }) {
  return (
    <img
      src="/icons/stay-accountable.svg"
      className={className}
      alt=""
      draggable={false}
    />
  );
}

function WorkflowIcon({
  className = "w-[27px] h-[27px]",
}: {
  className?: string;
}) {
  return (
    <img
      src="/icons/structured-flow.svg"
      className={className}
      alt=""
      draggable={false}
    />
  );
}

function RocketIcon({ className = "w-[27px] h-[27px]" }: { className?: string }) {
  return (
    <img
      src="/icons/keep-momentum.svg"
      className={className}
      alt=""
      draggable={false}
    />
  );
}

type Feature = {
  title: string;
  subtitle: string;
  color: string;
  bg20: string;
  Icon: (p: { className?: string }) => JSX.Element;
};

function InfiniteRoomsIntroCard({ headingId }: { headingId?: string } = {}) {
  const features: Feature[] = [
    {
      title: "Always Open",
      subtitle: "24/7 Access",
      color: "#5286F6",
      bg20: "#5286F633",
      Icon: ClockIcon,
    },
    {
      title: "Stay accountable",
      subtitle: "With others",
      color: "#65D46C",
      bg20: "#65D46C33",
      Icon: EyeIcon,
    },
    {
      title: "Structured Flow",
      subtitle: "Built-in Workflow",
      color: "#F65252",
      bg20: "#F6525233",
      Icon: WorkflowIcon,
    },
    {
      title: "Keep momentum",
      subtitle: "Day & Night",
      color: "#5286F6",
      bg20: "#5286F633",
      Icon: RocketIcon,
    },
  ];

  return (
    <div className="w-full flex justify-center">
      <div className="w-full max-w-[980px]">
        <div className="border border-[#DBD8D8] rounded-[24px] bg-white px-5 py-5 sm:px-8 sm:py-6 flex flex-col gap-6 sm:gap-8">
          <div className="flex items-center justify-center gap-[10px]">
            <div className="p-3 sm:p-4 rounded-[20px] bg-[#111827] text-white inline-flex items-center justify-center">
              <InfinityIcon className="w-5 h-5" />
            </div>

            <h2 id={headingId} className="font-inter font-semibold text-[20px] sm:text-[24px] text-brandBlack">
              24/7 Focus Rooms
            </h2>
          </div>

          <p className="font-inter font-light text-[14px] sm:text-[16px] leading-[160%] text-brandBlack text-center max-w-[860px] mx-auto">
            24/7 Focus Rooms are always open, giving you a structured space to
            focus whenever inspiration strikes. Join at any time, follow the
            built-in workflow (Pomodoro or Deep Work), stay accountable with
            others, and keep your momentum going — day or night.
          </p>

          <div className="w-full flex justify-center">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-8">
              {features.map((f) => (
                <div
                  key={f.title}
                  className="flex items-center gap-3 sm:gap-4 min-w-0"
                >
                  <div
                    className="shrink-0 border rounded-[13.5px] inline-flex items-center justify-center w-[44px] h-[44px] sm:w-[54px] sm:h-[54px]"
                    style={{
                      borderColor: f.color,
                      backgroundColor: f.bg20,
                    }}
                  >
                    <f.Icon className="w-5 h-5 sm:w-[27px] sm:h-[27px]" />
                  </div>

                  <div className="flex flex-col min-w-0 gap-1.5 sm:gap-2">
                    <div className="font-inter font-semibold text-[13px] sm:text-[14px] text-brandBlack leading-snug">
                      {f.title}
                    </div>
                    <div className="font-inter font-light text-[11px] sm:text-[12px] text-brandBlack/70 leading-snug">
                      {f.subtitle}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="h-12" />
      </div>
    </div>
  );
}

const SESSIONS_BASE_TIMEOUT_MS = 12_000;
const SESSIONS_ENRICHMENT_TIMEOUT_MS = 10_000;

function withTimeout<T>(
  promise: PromiseLike<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timeoutId: number | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(new Error(`${label}_timeout`));
    }, timeoutMs);
  });

  return Promise.race([
    Promise.resolve(promise),
    timeoutPromise,
  ]).finally(() => {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  });
}


export function SessionsPage() {
  const navigate = useNavigate();
  const modal = useCreateSessionModal();
  const { user, profile: authProfile, loading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();

  const [sessions, setSessions] = useState<SessionWithRelations[]>([]);
  const [switcherLiveCounts, setSwitcherLiveCounts] = useState({ group: 0, infinite: 0 });
  const liveCountsGenerationRef = useRef(0);
  const [musicSessionIds, setMusicSessionIds] = useState<Set<string>>(() => new Set());
  const musicKeysRef = useRef<Map<string, string>>(new Map());
  const musicChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionsLoadError, setSessionsLoadError] = useState<string | null>(null);

  const sessionsFetchGenerationRef = useRef(0);
  const hasLoadedSessionsOnceRef = useRef(false);

  const [activeBan, setActiveBan] = useState<ActiveBan | null>(null);
  const [banChecking, setBanChecking] = useState(false);

  const [sessionTypeTab, setSessionTypeTab] = useState<
    "group" | "infinite" | "one-on-one"
  >("group");

  const [dateFilter, setDateFilter] = useState<string | null>(null);
  const [currentProfile, setCurrentProfile] = useState<CurrentProfile | null>(
    null
  );
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  const [entitlementState, setEntitlementState] = useState<EntitlementState | null>(null);
  const [lifetimeSessionsCount, setLifetimeSessionsCount] = useState<number | null>(null);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [hostPromptStats, setHostPromptStats] = useState<HostPromptStats | null>(null);
  const [hostPromptOpen, setHostPromptOpen] = useState(false);
  const [hostPromptKind, setHostPromptKind] = useState<HostPromptKind>("never_hosted");
  const [communityPromptOpen, setCommunityPromptOpen] = useState(false);
  const [inviteFriendsOpen, setInviteFriendsOpen] = useState(false);
  const [inviteFriendsLink, setInviteFriendsLink] = useState("");
  const [overflowCreatingKey, setOverflowCreatingKey] = useState("");
  const [overflowCreateError, setOverflowCreateError] = useState("");
  const [infiniteRoomCreatorOpen, setInfiniteRoomCreatorOpen] = useState(false);
  const [infiniteCreatorEligibility, setInfiniteCreatorEligibility] =
    useState<InfiniteCreatorEligibility | null>(null);

  const [postSessionPrompt, setPostSessionPrompt] =
    useState<PostSessionPromptState>({
      open: false,
      sessionId: "",
      sessionTitle: "",
      hostId: "",
      hostName: "Host",
      hostAvatarUrl: "",
      hostBio: "",
      minutesSpent: 0,
      followerCount: 0,
      sessionsCount: 0,
      joinedSince: null,
    });

  const [postSessionRating, setPostSessionRating] = useState(0);
  const [postSessionFeedback, setPostSessionFeedback] = useState("");
  const [postSessionTechFeedback, setPostSessionTechFeedback] = useState("");
  const [postSessionSubmitting, setPostSessionSubmitting] = useState(false);
  const [postSessionSubmitted, setPostSessionSubmitted] = useState(false);

  const [postSessionFollowing, setPostSessionFollowing] = useState(false);
  const [postSessionFollowBusy, setPostSessionFollowBusy] = useState(false);

  const [postSessionNextSessions, setPostSessionNextSessions] = useState<
    PostSessionSessionOption[]
  >([]);
  const [postSessionBookingBusyId, setPostSessionBookingBusyId] = useState("");

  const openInviteFriends = useCallback(async () => {
    if (!user?.id) {
      navigate("/login");
      return;
    }

    const origin =
      typeof window === "undefined" ? "https://mysession.club" : window.location.origin;
    setInviteFriendsLink(`${origin}/sessions`);
    setInviteFriendsOpen(true);
    captureProductEvent("invite_friends_opened", { source: "sessions_page" });

    const { data, error } = await supabase.rpc("get_or_create_referral_code");
    if (error) {
      console.warn("[invite-friends] referral link unavailable:", error);
      return;
    }

    const code = String((data as { code?: string } | null)?.code || "").trim();
    if (code) {
      setInviteFriendsLink(`${origin}/?ref=${encodeURIComponent(code)}`);
    }
  }, [navigate, user?.id]);

  const sendFriendInvite = useCallback(
    async (recipientEmail: string, inviteMessage: string) => {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (!accessToken) {
        navigate("/login");
        throw new Error("Please sign in again before sending an invitation.");
      }

      const response = await fetch("/api/livekit/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: "send_friend_invite",
          recipientEmail,
          inviteMessage,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; inviteUrl?: string }
        | null;

      if (!response.ok) {
        const message =
          payload?.error === "invite_your_friend_not_yourself"
            ? "Use a friend’s email rather than your own."
            : payload?.error === "valid_recipient_email_required"
              ? "Enter a valid email address."
              : "The invitation could not be sent. Please try again.";
        throw new Error(message);
      }

      if (payload?.inviteUrl) setInviteFriendsLink(payload.inviteUrl);
      captureProductEvent("friend_invite_sent", {
        source: "sessions_page",
        channel: "email",
      });
    },
    [navigate],
  );

  const checkSessionsPageBan = useCallback(async () => {
    if (!user?.id) {
      setActiveBan(null);
      return;
    }

    try {
      setBanChecking(true);
      const ban = await getCurrentUserActiveBan();
      setActiveBan(ban);
    } catch (e) {
      if (DEBUG) console.warn("[sessions-ban] active ban check failed:", e);
      setActiveBan(null);
    } finally {
      setBanChecking(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void checkSessionsPageBan();
  }, [checkSessionsPageBan]);

  useEffect(() => {
    if (!user?.id) {
      setEntitlementState(null);
      setLifetimeSessionsCount(null);
      setSupportModalOpen(false);
      setHostPromptStats(null);
      setHostPromptOpen(false);
      setCommunityPromptOpen(false);
      return;
    }

    let cancelled = false;

    const run = async () => {
      const nowIso = new Date().toISOString();

      try {
        const [
          stateResult,
          hostedTotalResult,
          upcomingHostedResult,
        ] = await Promise.allSettled([
          loadEntitlementState(),
          supabase
            .from("sessions")
            .select("id", { count: "exact", head: true })
            .eq("host_id", user.id),
          supabase
            .from("sessions")
            .select("id", { count: "exact", head: true })
            .eq("host_id", user.id)
            .gte("start_time", nowIso),
        ]);

        if (cancelled) return;

        if (stateResult.status === "fulfilled") {
          setEntitlementState(stateResult.value);
          setLifetimeSessionsCount(stateResult.value.lifetimeSessionsCount);
        } else {
          if (DEBUG) {
            console.warn(
              "[sessions-support] entitlement load failed:",
              stateResult.reason
            );
          }
          setEntitlementState(null);
          setLifetimeSessionsCount(null);
        }

        let hostedTotal = 0;
        let upcomingHosted = 0;

        if (hostedTotalResult.status === "fulfilled") {
          const { count, error } = hostedTotalResult.value;

          if (error) {
            if (DEBUG) {
              console.warn("[sessions-host-prompt] hosted total count failed:", error);
            }
          } else {
            hostedTotal = Number(count || 0);
          }
        } else if (DEBUG) {
          console.warn(
            "[sessions-host-prompt] hosted total count crashed:",
            hostedTotalResult.reason
          );
        }

        if (upcomingHostedResult.status === "fulfilled") {
          const { count, error } = upcomingHostedResult.value;

          if (error) {
            if (DEBUG) {
              console.warn("[sessions-host-prompt] upcoming hosted count failed:", error);
            }
          } else {
            upcomingHosted = Number(count || 0);
          }
        } else if (DEBUG) {
          console.warn(
            "[sessions-host-prompt] upcoming hosted count crashed:",
            upcomingHostedResult.reason
          );
        }

        setHostPromptStats({
          hostedTotal,
          upcomingHosted,
        });
      } catch (e) {
        if (DEBUG) console.warn("[sessions-support] load failed:", e);
        if (!cancelled) {
          setEntitlementState(null);
          setLifetimeSessionsCount(null);
          setHostPromptStats(null);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!PAYWALL_ENABLED) return;
    if (!user?.id) return;
    if (!entitlementState?.isLoggedIn) return;
    if (entitlementState.isUnlimited) return;
    if (lifetimeSessionsCount === null) return;

    if (lifetimeSessionsCount <= PRICING.supportPromptAfterSessions) return;

    const key = "mysession_support_modal_dismissed_at";
    const lastDismissed = Number(localStorage.getItem(key) || 0);
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    if (lastDismissed && Date.now() - lastDismissed < sevenDaysMs) return;

    setSupportModalOpen(true);
  }, [user?.id, entitlementState, lifetimeSessionsCount]);

  // Notices below are pinned lines under the header; the bar shows one at a
  // time (hosts, then community, then support), so they no longer wait on each other.
  useEffect(() => {
    if (!user?.id) return;
    if (activeBan) return;
    if (postSessionPrompt.open) return;

    if (!hostPromptStats) return;

    const hostedTotal = Math.max(0, Number(hostPromptStats.hostedTotal || 0));

    const upcomingHostedFromStats = Math.max(
      0,
      Number(hostPromptStats.upcomingHosted || 0)
    );

    const upcomingHostedFromLoadedSessions = sessions.filter((s) => {
      if (String(s.host_id || "") !== String(user.id)) return false;
      if (!s.start_time) return false;

      const startMs = new Date(s.start_time).getTime();
      if (Number.isNaN(startMs)) return false;

      return startMs >= Date.now();
    }).length;

    const upcomingHosted = Math.max(
      upcomingHostedFromStats,
      upcomingHostedFromLoadedSessions
    );

    // Active hosts already have supply on the schedule, so we do not nag them.
    if (upcomingHosted > 0) return;

    const kind: HostPromptKind =
      hostedTotal <= 0 ? "never_hosted" : "inactive_host";

    const key = `mysession_host_prompt_dismissed_at:${user.id}:${kind}`;
    const lastDismissed = Number(localStorage.getItem(key) || 0);
    const cooldownMs =
      kind === "never_hosted"
        ? 24 * 60 * 60 * 1000
        : 3 * 24 * 60 * 60 * 1000;

    if (lastDismissed && Date.now() - lastDismissed < cooldownMs) return;

    setHostPromptKind(kind);
    setHostPromptOpen(true);
  }, [
    user?.id,
    activeBan,
    postSessionPrompt.open,
    hostPromptStats,
    sessions,
  ]);


  useEffect(() => {
    if (!user?.id) return;
    if (activeBan) return;
    if (postSessionPrompt.open) return;

    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;

    const joinedAt = Number(localStorage.getItem(COMMUNITY_PROMPT_JOINED_KEY) || 0);
    if (joinedAt && now - joinedAt < ninetyDaysMs) return;

    const dismissedAt = Number(
      localStorage.getItem(COMMUNITY_PROMPT_DISMISSED_KEY) || 0
    );
    if (dismissedAt && now - dismissedAt < sevenDaysMs) return;

    setCommunityPromptOpen(true);
  }, [
    user?.id,
    activeBan,
    postSessionPrompt.open,
  ]);

  useEffect(() => {
    const onRefresh = () => {
      void checkSessionsPageBan();
    };

    window.addEventListener("mysession-ban-refresh", onRefresh);
    return () => window.removeEventListener("mysession-ban-refresh", onRefresh);
  }, [checkSessionsPageBan]);

  const showBanModal = useCallback(() => {
    if (activeBan) {
      return true;
    }

    void checkSessionsPageBan();
    return false;
  }, [activeBan, checkSessionsPageBan]);

  const closePostSessionPrompt = useCallback(() => {
    setPostSessionPrompt({
      open: false,
      sessionId: "",
      sessionTitle: "",
      hostId: "",
      hostName: "Host",
      hostAvatarUrl: "",
      hostBio: "",
      minutesSpent: 0,
      followerCount: 0,
      sessionsCount: 0,
      joinedSince: null,
    });

    setPostSessionRating(0);
    setPostSessionFeedback("");
    setPostSessionTechFeedback("");
    setPostSessionSubmitting(false);
    setPostSessionSubmitted(false);
    setPostSessionFollowing(false);
    setPostSessionFollowBusy(false);
    setPostSessionNextSessions([]);
    setPostSessionBookingBusyId("");

    const clean = new URLSearchParams(searchParams);
    clean.delete("postSession");
    clean.delete("sessionId");
    clean.delete("sessionTitle");
    clean.delete("hostId");
    clean.delete("hostName");
    clean.delete("minutes");

    const nextQuery = clean.toString();
    navigate(nextQuery ? `/sessions?${nextQuery}` : "/sessions", {
      replace: true,
    });
  }, [navigate, searchParams]);

  useEffect(() => {
    const tab = (searchParams.get("tab") || "").toLowerCase();

    if (tab === "body") {
      navigate("/sessions?tab=one-on-one", { replace: true });
      return;
    }

    if (tab === "group" || tab === "infinite" || tab === "one-on-one") {
      setSessionTypeTab(tab);

      if (DEBUG) console.log("[DEBUG Sessions] Tab from query:", tab);

      if (tab === "infinite") setDateFilter(null);
    }
  }, [navigate, searchParams]);

  useEffect(() => {
    if (searchParams.get("postSession") !== "1") return;
    if (!user?.id) return;

    const sessionId = String(searchParams.get("sessionId") || "").trim();
    const sessionTitle = String(searchParams.get("sessionTitle") || "").trim();
    const hostId = String(searchParams.get("hostId") || "").trim();
    const hostName = String(searchParams.get("hostName") || "").trim();
    const minutesSpent = Math.max(0, Number(searchParams.get("minutes") || 0) || 0);

    if (!sessionId) return;

    let cancelled = false;

    const run = async () => {
      let finalTitle = sessionTitle || "Session";
      let finalHostId = hostId;
      let finalHostName = hostName || "Host";
      let finalHostAvatarUrl = "";
      let finalHostBio = "";
      let finalFollowerCount = 0;
      let finalSessionsCount = 0;
      let finalJoinedSince: string | null = null;

      try {
        const { data, error } = await supabase
          .from("sessions")
          .select(
            `
            id,
            title,
            host_id,
            host_name,
            created_at,
            host_profile:profiles!sessions_host_id_fkey (
              id,
              full_name,
              avatar_url,
              bio,
              created_at
            )
          `
          )
          .eq("id", sessionId)
          .maybeSingle();

        if (error) throw error;

        const row = data as any;

        if (row?.title) finalTitle = String(row.title);
        if (row?.host_id) finalHostId = String(row.host_id);

        const hp = row?.host_profile;
        if (hp?.full_name) finalHostName = String(hp.full_name);
        else if (row?.host_name) finalHostName = String(row.host_name);

        if (hp?.avatar_url) finalHostAvatarUrl = String(hp.avatar_url);
        if (hp?.bio) finalHostBio = String(hp.bio);
        if (hp?.created_at) finalJoinedSince = String(hp.created_at);

        if (finalHostId) {
          const { count: followersCount } = await supabase
            .from("host_followers")
            .select("*", { count: "exact", head: true })
            .eq("host_user_id", finalHostId);

          finalFollowerCount = Number(followersCount || 0);

          const { count: hostedCount } = await supabase
            .from("sessions")
            .select("*", { count: "exact", head: true })
            .eq("host_id", finalHostId);

          finalSessionsCount = Number(hostedCount || 0);
        }
      } catch (e) {
        if (DEBUG) console.warn("[post-session] session/host load failed:", e);
      }

      if (!cancelled) {
        setPostSessionPrompt({
          open: true,
          sessionId,
          sessionTitle: finalTitle,
          hostId: finalHostId,
          hostName: finalHostName,
          hostAvatarUrl: finalHostAvatarUrl,
          hostBio: finalHostBio,
          minutesSpent,
          followerCount: finalFollowerCount,
          sessionsCount: finalSessionsCount,
          joinedSince: finalJoinedSince,
        });
      }

      if (finalHostId && !cancelled) {
        try {
          const { data: followRow } = await supabase
            .from("host_followers")
            .select("host_user_id")
            .eq("host_user_id", finalHostId)
            .eq("follower_user_id", user.id)
            .maybeSingle();

          if (!cancelled) setPostSessionFollowing(!!followRow);
        } catch (e) {
          if (DEBUG) console.warn("[post-session] follow state load failed:", e);
        }

        try {
          const { data: nextRows, error: nextErr } = await supabase
            .from("sessions")
            .select("id, title, start_time, duration_minutes, host_id")
            .eq("host_id", finalHostId)
            .or("is_hidden.is.null,is_hidden.eq.false")
            .gte("start_time", new Date().toISOString())
            .order("start_time", { ascending: true })
            .limit(3);

          if (nextErr) throw nextErr;

          const filtered = ((nextRows || []) as any[]).filter(
            (sessionRow) => String(sessionRow.id) !== sessionId
          );

          if (!cancelled) setPostSessionNextSessions(filtered);
        } catch (e) {
          if (DEBUG) console.warn("[post-session] next sessions load failed:", e);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [searchParams, user?.id]);


  useEffect(() => {
    const run = async () => {
      if (!user?.id) {
        setCurrentProfile(null);
        setIsSuperAdmin(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url, email")
          .eq("id", user.id)
          .maybeSingle();

        if (error) throw error;

        setCurrentProfile((data as CurrentProfile) || null);
      } catch (e) {
        if (DEBUG) console.warn("[DEBUG Sessions] profile load failed:", e);
        setCurrentProfile(null);
      }
    };

    void run();
  }, [user?.id]);

  useEffect(() => {
    let cancelled = false;

    if (!user?.id) {
      setIsSuperAdmin(false);
      return;
    }

    void isCurrentUserAdmin().then((allowed) => {
      if (!cancelled) setIsSuperAdmin(allowed);
    });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);


  const fetchLiveCounts = useCallback(async (groupIds: string[], infiniteIds: string[]) => {
    const generation = ++liveCountsGenerationRef.current;

    try {
      const { data, error } = await supabase.rpc("get_live_counts_with_unique", {
        p_group_session_ids: groupIds,
        p_infinite_session_ids: infiniteIds,
        p_ttl_seconds: 90,
      });

      if (error) throw error;
      if (generation !== liveCountsGenerationRef.current) return;
      const counts = (data || {}) as {
        room_counts?: Record<string, number>;
        group?: number;
        infinite?: number;
      };
      const roomCounts = counts.room_counts || {};

      if (DEBUG) {
        console.log("[DEBUG Sessions] live counts:", counts);
      }

      setSwitcherLiveCounts({
        group: Math.max(0, Number(counts.group) || 0),
        infinite: Math.max(0, Number(counts.infinite) || 0),
      });
      setSessions((prev) =>
        prev.map((s) => ({
          ...s,
          live_count: Math.max(0, Number(roomCounts[String(s.id)]) || 0),
        }))
      );
    } catch (e) {
      // Leave the last confirmed values visible during a transient RPC failure.
      if (DEBUG) console.warn("[DEBUG Sessions] live counts error:", e);
    }
  }, []);

  const fetchSessions = useCallback(async () => {
    const requestGeneration = ++sessionsFetchGenerationRef.current;
    const isCurrentRequest = () =>
      requestGeneration === sessionsFetchGenerationRef.current;

    if (DEBUG) {
      console.log("[Sessions] Fetch started:", requestGeneration);
    }

    /**
     * Only show the full-page loader on the initial load.
     *
     * Refreshes after booking/editing/creating keep the current cards visible.
     */
    if (!hasLoadedSessionsOnceRef.current) {
      setIsLoading(true);
    }

    setSessionsLoadError(null);

    try {
      /**
       * CRITICAL REQUEST.
       *
       * This is the only request allowed to block the initial SessionsPage render.
       */
      const { data, error } = await withTimeout(
        supabase
          .from("sessions")
          .select(
            `
            id,
            title,
            host_id,
            host_name,
            duration_minutes,
            format,
            start_time,
            status,
            created_at,
            custom_slug,
            session_format_type,
            is_silent,
            is_private,
            is_hidden,
            max_participants,
            description,
            schedule
          `
          )
          .or(
            `session_format_type.eq.infinite,start_time.gte.${new Date(
              Date.now() - 12 * 60 * 60 * 1000
            ).toISOString()}`
          )
          .order("start_time", { ascending: true })
          .limit(120),
        SESSIONS_BASE_TIMEOUT_MS,
        "sessions_base_load"
      );

      if (!isCurrentRequest()) {
        if (DEBUG) {
          console.log(
            "[Sessions] Ignoring stale base response:",
            requestGeneration
          );
        }

        return;
      }

      if (error) throw error;

      const rows = ((data || []) as unknown as SessionWithRelations[]).filter(
        (session) => !String(session.description || "").startsWith("one-on-one:")
      );

      const ids = rows
        .map((session) => String(session.id || "").trim())
        .filter(Boolean);
      const hostIds = Array.from(
        new Set(
          rows
            .map((session) => String(session.host_id || "").trim())
            .filter(Boolean)
        )
      );

      /**
       * Render base session cards immediately.
       *
       * Slugs, bookings and live counts are intentionally not required here.
       */
      const baseRows = rows.map((session) => ({
        ...session,
        session_bookings: session.session_bookings || [],
        live_count: session.live_count ?? 0,
      }));

      setSessions(baseRows);
      hasLoadedSessionsOnceRef.current = true;
      setIsLoading(false);

      if (DEBUG) {
        console.log("[Sessions] Base sessions rendered:", baseRows.length);
      }

      if (!ids.length) return;

      /**
       * OPTIONAL ENRICHMENT:
       * room policies
       *
       * Kept outside the base query so deployments remain readable before the
       * accompanying migration is applied. A missing column only skips badges;
       * it can never blank the Sessions page.
       */
      const loadRoomPolicies = async () => {
        try {
          const { data: policyRows, error: policyError } = await withTimeout(
            supabase
              .from("sessions")
              .select("id, camera_required, screen_share_required, public_chat_disabled, is_pinned")
              .in("id", ids),
            SESSIONS_ENRICHMENT_TIMEOUT_MS,
            "sessions_room_policies_enrichment"
          );

          if (!isCurrentRequest()) return;
          if (policyError) throw policyError;

          const policiesBySessionId = new Map<string, any>();
          for (const row of (policyRows || []) as any[]) {
            const sessionId = String(row?.id || "").trim();
            if (sessionId) policiesBySessionId.set(sessionId, row);
          }

          setSessions((previousSessions) =>
            previousSessions.map((session) => {
              const policy = policiesBySessionId.get(String(session.id || ""));
              return policy ? { ...session, ...policy } : session;
            })
          );
        } catch (error) {
          if (DEBUG) {
            console.warn("[Sessions] Optional room policy enrichment failed:", error);
          }
        }
      };

      /**
       * OPTIONAL ENRICHMENT 1:
       * public slugs
       *
       * Never blocks page rendering.
       */
      const loadPublicSlugs = async () => {
        try {
          const { data: slugRows, error: slugError } = await withTimeout(
            supabase
              .from("public_url_slugs")
              .select("slug, owner_id")
              .eq("owner_type", "session")
              .in("owner_id", ids),
            SESSIONS_ENRICHMENT_TIMEOUT_MS,
            "sessions_slug_enrichment"
          );

          if (!isCurrentRequest()) return;

          if (slugError) throw slugError;

          const publicSlugBySessionId = new Map<string, string>();

          for (const row of (slugRows || []) as any[]) {
            const ownerId = String(row?.owner_id || "").trim();
            const slug = String(row?.slug || "").trim();

            if (ownerId && slug) {
              publicSlugBySessionId.set(ownerId, slug);
            }
          }

          setSessions((previousSessions) =>
            previousSessions.map((session) => {
              const sessionId = String(session.id || "").trim();
              const publicSlug =
                publicSlugBySessionId.get(sessionId) || "";

              if (!publicSlug) return session;

              return {
                ...session,
                public_slug: publicSlug,
                public_url_slug: {
                  slug: publicSlug,
                },
                public_url_slugs: [
                  {
                    slug: publicSlug,
                    owner_type: "session",
                    owner_id: sessionId,
                  },
                ],
              };
            })
          );
        } catch (error) {
          if (DEBUG) {
            console.warn(
              "[Sessions] Optional slug enrichment failed:",
              error
            );
          }
        }
      };

      /**
       * OPTIONAL ENRICHMENT 2:
       * booked users / avatars
       *
       * Never blocks page rendering.
       */
      const loadPublicBookings = async () => {
        try {
          let bookingsData: any[] | null = null;

          const timedBookings = await withTimeout(
            supabase.rpc("get_public_session_bookings_with_times", {
              p_session_ids: ids,
            }),
            SESSIONS_ENRICHMENT_TIMEOUT_MS,
            "sessions_timed_bookings_enrichment"
          );

          if (!timedBookings.error) {
            bookingsData = (timedBookings.data || []) as any[];
          } else if (isMissingSupabaseRpc(timedBookings.error)) {
            const legacyBookings = await withTimeout(
              supabase
                .from("public_session_bookings")
                .select("session_id, user_id, full_name, avatar_url")
                .in("session_id", ids),
              SESSIONS_ENRICHMENT_TIMEOUT_MS,
              "sessions_bookings_enrichment"
            );

            if (legacyBookings.error) throw legacyBookings.error;
            bookingsData = (legacyBookings.data || []) as any[];
          } else {
            // Skip optional booking enrichment during an API/DB outage instead
            // of adding another expensive request to the failing backend.
            throw timedBookings.error;
          }

          if (!isCurrentRequest()) return;

          const bookingsBySessionId = new Map<
            string,
            SessionBookingRow[]
          >();

          for (const row of (bookingsData || []) as any[]) {
            const sessionId = String(row?.session_id || "").trim();

            if (!sessionId) continue;

            const previousBookings =
              bookingsBySessionId.get(sessionId) || [];

            previousBookings.push({
              user_id: String(row?.user_id || ""),
              created_at: row?.created_at || null,
              booked_start_time: row?.booked_start_time || null,
              booked_end_time: row?.booked_end_time || null,
              booking_role: row?.booking_role === "host" ? "host" : "participant",
              profiles: {
                id: String(row?.user_id || ""),
                full_name: row?.full_name || null,
                avatar_url: row?.avatar_url || null,
              },
            });

            bookingsBySessionId.set(
              sessionId,
              previousBookings
            );
          }

          setSessions((previousSessions) =>
            previousSessions.map((session) => ({
              ...session,
              session_bookings:
                bookingsBySessionId.get(String(session.id)) || [],
            }))
          );
        } catch (error) {
          if (DEBUG) {
            console.warn(
              "[Sessions] Optional bookings enrichment failed:",
              error
            );
          }
        }
      };

      /**
       * OPTIONAL ENRICHMENT 3:
       * real host names / avatars for session cards and the details drawer.
       */
      const loadHostProfiles = async () => {
        if (!hostIds.length) return;

        try {
          const { data: profileRows, error: profilesError } = await withTimeout(
            supabase
              .from("profiles")
              .select("id, full_name, avatar_url")
              .in("id", hostIds),
            SESSIONS_ENRICHMENT_TIMEOUT_MS,
            "sessions_host_profiles_enrichment"
          );

          if (!isCurrentRequest()) return;
          if (profilesError) throw profilesError;

          const profilesById = new Map<string, any>();
          for (const profile of (profileRows || []) as any[]) {
            const profileId = String(profile?.id || "").trim();
            if (profileId) profilesById.set(profileId, profile);
          }

          setSessions((previousSessions) =>
            previousSessions.map((session) => {
              const profile = profilesById.get(String(session.host_id || ""));
              if (!profile) return session;

              return {
                ...session,
                host_name: profile.full_name || session.host_name,
                host_avatar_url: profile.avatar_url || null,
                host_profile: profile,
              };
            })
          );
        } catch (error) {
          if (DEBUG) {
            console.warn("[Sessions] Optional host profile enrichment failed:", error);
          }
        }
      };

      const loadInfiniteRoomHosts = async () => {
        try {
          const { data: leaseRows, error: leaseError } = await withTimeout(
            supabase
              .from("infinite_room_host_leases")
              .select(
                "session_id,user_id,expires_at,active_host_profile:profiles!infinite_room_host_leases_user_id_fkey(id,full_name,avatar_url)"
              )
              .in("session_id", ids)
              .gt("expires_at", new Date().toISOString()),
            SESSIONS_ENRICHMENT_TIMEOUT_MS,
            "sessions_active_hosts_enrichment"
          );

          if (!isCurrentRequest()) return;
          if (leaseError) throw leaseError;

          const leasesBySessionId = new Map<string, any>();
          for (const lease of (leaseRows || []) as any[]) {
            const sid = String(lease?.session_id || "").trim();
            if (sid) leasesBySessionId.set(sid, lease);
          }

          setSessions((previousSessions) =>
            previousSessions.map((session) => {
              const lease = leasesBySessionId.get(String(session.id || ""));
              if (!lease) return session;
              const rawProfile = lease.active_host_profile;
              return {
                ...session,
                active_host_user_id: lease.user_id || null,
                active_host_profile: Array.isArray(rawProfile)
                  ? rawProfile[0] || null
                  : rawProfile || null,
              };
            })
          );
        } catch (error) {
          if (DEBUG) console.warn("[Sessions] Optional active host enrichment failed:", error);
        }
      };

      /**
       * OPTIONAL ENRICHMENT:
       * extra days hosts booked in infinite rooms (the first day is a normal
       * booking). The table comes with a migration; until it exists this
       * request fails and the cards simply show the regular bookings.
       */
      const loadInfiniteHostSlots = async () => {
        const infiniteIds = rows
          .filter((session) => resolveSessionType(session) === "infinite")
          .map((session) => String(session.id || "").trim())
          .filter(Boolean);
        if (!infiniteIds.length) return;
        try {
          const { data: slotRows, error: slotError } = await withTimeout(
            supabase
              .from("infinite_room_host_slots")
              .select("*, profiles(full_name, avatar_url)")
              .in("session_id", infiniteIds)
              .gt("ends_at", new Date().toISOString())
              .order("starts_at", { ascending: true }),
            SESSIONS_ENRICHMENT_TIMEOUT_MS,
            "sessions_infinite_host_slots_enrichment"
          );

          if (!isCurrentRequest()) return;
          if (slotError) throw slotError;

          const slotsBySessionId = new Map<string, any[]>();
          for (const slot of (slotRows || []) as any[]) {
            const sid = String(slot?.session_id || "").trim();
            if (!sid) continue;
            const list = slotsBySessionId.get(sid) || [];
            list.push(slot);
            slotsBySessionId.set(sid, list);
          }

          setSessions((previousSessions) =>
            previousSessions.map((session) => {
              const slots = slotsBySessionId.get(String(session.id || ""));
              return slots ? { ...session, host_slots: slots } : session;
            })
          );
        } catch (error) {
          if (DEBUG) console.warn("[Sessions] Optional infinite host slots enrichment failed:", error);
        }
      };

      /**
       * Start all optional enrichment in parallel.
       *
       * IMPORTANT:
       * No await here.
       */
      void loadInfiniteHostSlots();
      void loadRoomPolicies();
      void loadPublicSlugs();
      void loadPublicBookings();
      void loadHostProfiles();
      void loadInfiniteRoomHosts();
    } catch (error) {
      if (!isCurrentRequest()) return;

      console.error(
        "[Sessions] Critical base session load failed:",
        error
      );

      /**
       * Keep already loaded sessions visible during a failed refresh.
       *
       * Only show an empty/error state when the first load itself fails.
       */
      if (!hasLoadedSessionsOnceRef.current) {
        setSessions([]);
      }

      setSessionsLoadError(
        "We couldn't load the sessions. Please try again."
      );

      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

  useEffect(() => {
    const syncMusicPresence = () => {
      const presence = musicChannelRef.current?.presenceState() || {};
      const next = musicSessionIdsFromPresence(presence, musicKeysRef.current);
      setMusicSessionIds((current) => sameSessionIds(current, next) ? current : next);
    };
    const channel = supabase
      .channel(SESSION_LIVE_STATUS_CHANNEL)
      .on("presence", { event: "sync" }, syncMusicPresence)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "infinite_room_host_leases",
        },
        (payload) => {
          // Host heartbeats update the same lease about every 90s.
          // That does not require downloading sessions, bookings, profiles,
          // slugs and counts again. Apply the expiry/user fields locally and
          // reserve a full refresh for actual INSERT/DELETE lifecycle changes.
          if (String(payload?.eventType || "").toUpperCase() === "UPDATE") {
            const row = payload?.new as any;
            const sid = String(row?.session_id || "").trim();
            const uid = String(row?.user_id || "").trim();
            if (!sid) return;

            setSessions((previousSessions) =>
              previousSessions.map((session) => {
                if (String(session.id || "") !== sid) return session;
                if (String(session.active_host_user_id || "") === uid) return session;
                return {
                  ...session,
                  active_host_user_id: uid || null,
                  active_host_profile: null,
                };
              })
            );
            return;
          }
          void fetchSessions();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") syncMusicPresence();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setMusicSessionIds((current) => current.size ? new Set() : current);
        }
      });

    musicChannelRef.current = channel;

    return () => {
      musicChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [fetchSessions]);

  useEffect(() => {
    modal.setOnCreatedCallback(fetchSessions);

    if (DEBUG) console.log("[DEBUG Sessions] Modal callback set");
  }, [modal, fetchSessions]);

  useEffect(() => {
    if (!user?.id) {
      setInfiniteCreatorEligibility(null);
      return;
    }

    let cancelled = false;
    void supabase
      .rpc("get_infinite_room_creator_eligibility")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.warn("[Infinite creator] eligibility lookup failed:", error);
          setInfiniteCreatorEligibility(null);
          return;
        }
        const row = Array.isArray(data) ? data[0] : data;
        setInfiniteCreatorEligibility({
          attendedCount: Number(row?.attended_count || 0),
          hostedCount: Number(row?.hosted_count || 0),
          eligible: Boolean(row?.eligible),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const sessionIds = useMemo(
    () =>
      sessions
        .map((s) => String((s as any).id || ""))
        .filter((x) => x.length > 0),
    [sessions]
  );

  const musicVisibleIds = sessionIds.join("|");
  useEffect(() => {
    let cancelled = false;
    const ids = musicVisibleIds ? musicVisibleIds.split("|") : [];
    void Promise.all(ids.map(async (id) => [await roomMusicPresenceKey(id), id] as const))
      .then((pairs) => {
        if (cancelled) return;
        musicKeysRef.current = new Map(pairs);
        const presence = musicChannelRef.current?.presenceState() || {};
        const next = musicSessionIdsFromPresence(presence, musicKeysRef.current);
        setMusicSessionIds((current) => sameSessionIds(current, next) ? current : next);
      })
      .catch(() => {
        // If WebCrypto is unavailable, cards simply omit the live badge.
      });
    return () => { cancelled = true; };
  }, [musicVisibleIds]);

  const isExpired = (s: SessionWithRelations) => {
    const type = resolveSessionType(s);

    if (type === "infinite") return false;
    if (!s.start_time) return false;

    const dur = Number(s.duration_minutes) || 0;
    if (dur <= 0) return false;

    return Date.now() > new Date(s.start_time).getTime() + dur * 60_000;
  };

  const activeSessions = useMemo(
    () => sessions.filter((s) => {
      const status = String(s.status || "active").toLowerCase();
      return status !== "cancelled" && status !== "deleted" && !isExpired(s);
    }),
    [sessions]
  );

  const privacyFilteredSessions = useMemo(() => {
    return activeSessions.filter((session) => {
      if (session.is_hidden && !isSuperAdmin) return false;
      if (!session.is_private) return true;
      return isSuperAdmin || (!!user?.id && String(session.host_id || "") === String(user.id));
    });
  }, [activeSessions, isSuperAdmin, user?.id]);

  // Query the same visible rooms as the cards, once on load/visibility and
  // every 90s. The RPC deduplicates user IDs across rooms of each format.
  const liveCountRoomIds = useMemo(() => {
    const group: string[] = [];
    const infinite: string[] = [];
    for (const session of privacyFilteredSessions) {
      const type = resolveSessionType(session);
      if (type === "group" || type === "infinite") {
        const id = String(session.id || "").trim();
        if (id) (type === "group" ? group : infinite).push(id);
      }
    }
    return { group, infinite };
  }, [privacyFilteredSessions]);
  const liveCountRoomIdsKey = JSON.stringify([liveCountRoomIds.group, liveCountRoomIds.infinite]);
  useEffect(() => {
    const [groupIds, infiniteIds] = JSON.parse(liveCountRoomIdsKey) as [string[], string[]];
    if (!groupIds.length && !infiniteIds.length) {
      setSwitcherLiveCounts({ group: 0, infinite: 0 });
      return;
    }

    const run = () => {
      if (document.visibilityState === "visible") void fetchLiveCounts(groupIds, infiniteIds);
    };
    run();
    const timer = window.setInterval(run, 90_000);
    document.addEventListener("visibilitychange", run);
    const generationRef = liveCountsGenerationRef;
    return () => {
      ++generationRef.current;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [fetchLiveCounts, liveCountRoomIdsKey]);

  const seriesBySession = useMemo(
    () => buildSessionSeries(
      privacyFilteredSessions.filter((s) => resolveSessionType(s) === "group"),
      { userId: user?.id }
    ),
    [privacyFilteredSessions, user?.id]
  );

  const typeFilteredSessions = useMemo(() => {
    return privacyFilteredSessions.filter(
      (s) => resolveSessionType(s) === sessionTypeTab
    );
  }, [sessionTypeTab, privacyFilteredSessions]);

const visibleSessions = useMemo(() => {
    if (sessionTypeTab === "infinite") {
      return typeFilteredSessions
        .map((session, index) => ({ session, index }))
        .sort((a, b) => {
          const pinDelta = Number(b.session.is_pinned === true) - Number(a.session.is_pinned === true);
          return pinDelta || a.index - b.index;
        })
        .map(({ session }) => session);
    }
    if (isAllDatesValue(dateFilter)) return typeFilteredSessions;

    return typeFilteredSessions.filter((s) => {
      if (!s.start_time) return false;

      const ymd = toLocalYMDFromISO(s.start_time);
      return ymd === dateFilter;
    });
  }, [typeFilteredSessions, dateFilter, sessionTypeTab]);

  const fullStandardInfiniteRooms = useMemo(() => {
    if (sessionTypeTab !== "infinite") return [] as SessionWithRelations[];
    const seen = new Set<string>();
    return visibleSessions.filter((session) => {
      const match = String(session.title || "").match(/\b(15\/3|25\/5|50\/10|100\/20)\b/i);
      if (!match) return false;
      const capacity = Math.max(1, Number(session.max_participants || 16));
      const full = Number(session.live_count || 0) >= capacity;
      const key = match[1].toLowerCase();
      if (!full || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [sessionTypeTab, visibleSessions]);

  const freeFlowInfiniteRooms = useMemo(
    () =>
      visibleSessions.filter((session) => {
        const schedule = safeParseSchedule(session.schedule) || {};
        return (
          String((schedule as any).variant || "").toLowerCase() === "free_flow" ||
          (schedule as any).free_flow === true
        );
      }),
    [visibleSessions],
  );

  const availableFreeFlowRoom = freeFlowInfiniteRooms.find((session) => {
    const capacity = Math.max(1, Number(session.max_participants || 8));
    return Number(session.live_count || 0) < capacity;
  });
  const freeFlowRoomAvailable = Boolean(availableFreeFlowRoom);

  // Keep the action visible for signed-in users. The database trigger is the
  // source of truth and counts hosted sessions across every session format.
  const hasInfiniteCreatorAccess = Boolean(user?.id);
  const canCreateFreeFlow = hasInfiniteCreatorAccess && (isSuperAdmin || !freeFlowRoomAvailable);
  const standardCreatorRooms = useMemo(() => {
    if (!isSuperAdmin) return fullStandardInfiniteRooms;
    const seen = new Set<string>();
    return sessions.filter((session) => {
      const format = String(session.title || "").match(/\b(15\/3|25\/5|50\/10|100\/20)\b/i)?.[1];
      if (resolveSessionType(session) !== "infinite" || !format || seen.has(format)) return false;
      seen.add(format);
      return true;
    });
  }, [isSuperAdmin, sessions, fullStandardInfiniteRooms]);

  const createInfiniteOverflow = useCallback(
    async (source: SessionWithRelations | null, freeFlow = false) => {
      if (!user?.id) {
        navigate(`/login?next=${encodeURIComponent("/sessions?tab=infinite")}`);
        return;
      }
      if (freeFlow && !canCreateFreeFlow) return;

      if (!freeFlow && !source) return;

      const key = freeFlow ? "free-flow" : String(source?.id || "");
      setOverflowCreatingKey(key);
      setOverflowCreateError("");

      const suggestedBlocks = [
        { type: "checkin", title: "Goal setting", minutes: 2 },
        { type: "focus", title: "Focus", minutes: 10 },
        { type: "checkin", title: "Check-in", minutes: 2 },
        { type: "focus", title: "Focus", minutes: 15 },
        { type: "checkin", title: "Check-in", minutes: 2 },
        { type: "focus", title: "Focus", minutes: 20 },
        { type: "checkin", title: "Check-in", minutes: 2 },
        { type: "focus", title: "Focus", minutes: 25 },
        { type: "break", title: "Break", minutes: 10 },
      ];

      const schedule = freeFlow
        ? {
            kind: "infinite_room",
            variant: "free_flow",
            free_flow: true,
            requires_host_timeline: true,
            max_timeline_blocks: 9,
            host_configured: false,
            blocks: suggestedBlocks,
          }
        : {
            ...(safeParseSchedule(source?.schedule) || {}),
            kind: "infinite_room",
            overflow_of: source?.id,
          };

      const payload = {
        title: freeFlow ? "✨ Free Flow - 24/7" : `${source?.title} · Extra`,
        host_id: user.id,
        host_name: currentProfile?.full_name || "Host",
        duration_minutes: freeFlow ? 86 : source?.duration_minutes,
        format: "infinite",
        session_format_type: "infinite",
        start_time: new Date().toISOString(),
        status: "active",
        is_silent: freeFlow ? false : Boolean(source?.is_silent),
        camera_required: freeFlow ? false : Boolean(source?.camera_required),
        is_private: false,
        is_hidden: false,
        max_participants: source?.max_participants || 8,
        description: freeFlow
          ? "Host-built Free Flow room with a custom timeline of up to 9 blocks."
          : source?.description,
        schedule,
      };

      try {
        const { data, error } = await supabase
          .from("sessions")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;
        setInfiniteRoomCreatorOpen(false);
        await fetchSessions();
        if (data?.id) navigate(`/room-livekit/${data.id}`);
      } catch (error: any) {
        console.error("[Sessions] overflow room creation failed:", error);
        setOverflowCreateError(
          String(error?.message || "Could not create another room. Please try again."),
        );
      } finally {
        setOverflowCreatingKey("");
      }
    },
    [
      canCreateFreeFlow,
      currentProfile?.full_name,
      fetchSessions,
      navigate,
      user?.id,
    ],
  );

  const join = (id: string) => {
    const next = `/room-livekit/${id}`;

    if (showBanModal()) return;

    captureProductEvent("join_clicked", { authenticated: Boolean(user) });

    if (!user) {
      // RoomPageLiveKit now has in-room auth, so guests should go directly to the room.
      return navigate(next);
    }

    navigate(next);
  };

  const book = async (
    id: string,
    opts: BookSessionOptions = {},
    { refresh = true }: { refresh?: boolean } = {}
  ): Promise<boolean> => {
    if (showBanModal()) return false;

    if (!user) {
      navigate(`/login?next=${encodeURIComponent("/sessions")}`);
      return false;
    }

    try {
      const bookingRole = opts.booking_role || "participant";
      const bookedStartTime = opts.booked_start_time || null;
      const bookedEndTime = opts.booked_end_time || null;
      const bookingNote = opts.booking_note || null;

      const { error: rpcError } = await supabase.rpc("save_session_booking", {
        p_session_id: id,
        p_booked_start_time: bookedStartTime,
        p_booked_end_time: bookedEndTime,
        p_booking_note: bookingNote,
        p_booking_role: bookingRole,
      });

      if (rpcError) {
        const rpcUnavailable =
          rpcError.code === "PGRST202" ||
          rpcError.code === "42883" ||
          /save_session_booking|schema cache|could not find the function/i.test(rpcError.message || "");

        if (!rpcUnavailable) throw rpcError;

        // Keep the current production database working until the companion
        // migration is applied. Once available, the RPC is authoritative.
        const payload = {
          session_id: id,
          user_id: user.id,
          booked_start_time: bookedStartTime,
          booked_end_time: bookedEndTime,
          booking_note: bookingNote,
          booking_role: bookingRole,
        };

        const { data: existing, error: lookupError } = await supabase
          .from("session_bookings")
          .select("id")
          .eq("session_id", id)
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1);
        if (lookupError) throw lookupError;

        const existingId = Array.isArray(existing) ? existing[0]?.id : null;
        let { error: fallbackError } = existingId
          ? await supabase.from("session_bookings").update(payload).eq("id", existingId)
          : await supabase.from("session_bookings").insert(payload);

        const bookingRoleColumnUnavailable =
          fallbackError &&
          (
            fallbackError.code === "PGRST204" ||
            /booking_role.*(?:column|schema cache)|(?:column|schema cache).*booking_role/i.test(
              fallbackError.message || ""
            )
          );

        if (bookingRoleColumnUnavailable) {
          const legacyPayload = {
            session_id: id,
            user_id: user.id,
            booked_start_time: bookedStartTime,
            booked_end_time: bookedEndTime,
            booking_note: bookingNote,
          };

          const legacyResult = existingId
            ? await supabase.from("session_bookings").update(legacyPayload).eq("id", existingId)
            : await supabase.from("session_bookings").insert(legacyPayload);

          fallbackError = legacyResult.error;
        }

        if (fallbackError) throw fallbackError;
      }

      captureProductEvent("session_booked", {
        booking_mode: opts.booked_start_time || opts.booked_end_time ? "timed" : "whole_session",
        booking_role: opts.booking_role || "participant",
      });

      if (refresh) await fetchSessions();
      return true;
    } catch (err) {
      console.error("[DEBUG Sessions] Booking error:", err);
      return false;
    }
  };

  // Books every listed occurrence of a series one by one (the booking RPC is
  // per session) and refreshes the list once at the end.
  const bookSeries = async (ids: string[]): Promise<string[]> => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent("/sessions")}`);
      return [];
    }
    const booked: string[] = [];
    for (const id of ids) {
      if (await book(id, {}, { refresh: false })) booked.push(id);
      else if (activeBan) break;
    }
    if (booked.length) {
      captureProductEvent("session_series_booked", { occurrences: booked.length });
    }
    await fetchSessions();
    return booked;
  };

  const cancelSeries = async (ids: string[]): Promise<boolean> => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent("/sessions")}`);
      return false;
    }
    if (!ids.length) return true;

    try {
      const { error } = await supabase
        .from("session_bookings")
        .delete()
        .in("session_id", ids)
        .eq("user_id", user.id);

      if (error) throw error;
      await fetchSessions();
      return true;
    } catch (err) {
      console.error("[DEBUG Sessions] Series cancel error:", err);
      return false;
    }
  };

  const cancel = async (id: string) => {
    if (!user) {
      return navigate(`/login?next=${encodeURIComponent("/sessions")}`);
    }

    try {
      const { error } = await supabase
        .from("session_bookings")
        .delete()
        .eq("session_id", id)
        .eq("user_id", user.id);

      if (error) throw error;

      // Extra hosting days in infinite rooms go too. The table may not exist
      // yet (migration pending); that is not an error here.
      await supabase
        .from("infinite_room_host_slots")
        .delete()
        .eq("session_id", id)
        .eq("user_id", user.id);

      await fetchSessions();
    } catch (err) {
      console.error("[DEBUG Sessions] Cancel error:", err);
    }
  };

  // Saves the extra days of a "host every day" booking in an infinite room.
  // "unavailable" means the database update for this has not been applied.
  const bookHostSlots = async (
    id: string,
    slots: Array<{ starts_at: string; ends_at: string }>
  ): Promise<"ok" | "unavailable" | "error"> => {
    if (!user || !slots.length) return "ok";
    const { error } = await supabase.rpc("create_infinite_host_series", {
      p_session_id: id,
      p_slots: slots,
    });
    if (error) {
      const missing =
        error.code === "PGRST202" ||
        error.code === "42883" ||
        /save_infinite_room_host_slots|schema cache|could not find the function/i.test(error.message || "");
      if (!missing) console.error("[DEBUG Sessions] Host slots error:", error);
      return missing ? "unavailable" : "error";
    }
    captureProductEvent("infinite_room_host_week_booked", { days: slots.length });
    await fetchSessions();
    return "ok";
  };

  const remove = async (id: string) => {
    if (!user) {
      return navigate(`/login?next=${encodeURIComponent("/sessions")}`);
    }

    try {
      const { error } = await supabase.from("sessions").delete().eq("id", id);

      if (error) throw error;

      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      console.error("[DEBUG Sessions] Delete error:", err);
    }
  };

  const editSession = async (
    sessionId: string,
    updates: {
      title?: string;
      start_time?: string;
      max_participants?: number | null;
      description?: string | null;
      schedule?: any;
      stages_json?: any;
      duration_minutes?: number | null;
      camera_required?: boolean;
      screen_share_required?: boolean;
      public_chat_disabled?: boolean;
    }
  ) => {
    if (!user) {
      return navigate(`/login?next=${encodeURIComponent("/sessions")}`);
    }

    if (!updates || Object.keys(updates).length === 0) return;

    try {
      const { error } = await supabase
        .from("sessions")
        .update(updates)
        .eq("id", sessionId);

      if (error) throw error;

      await fetchSessions();
    } catch (err) {
      console.error("[DEBUG Sessions] Edit session error:", err);
      throw err;
    }
  };

  const setSessionHidden = async (sessionId: string, hidden: boolean) => {
    if (!user || !isSuperAdmin) {
      throw new Error("Super-admin access is required.");
    }

    const { error } = await supabase.rpc("set_session_catalog_visibility", {
      p_session_id: sessionId,
      p_hidden: hidden,
    });

    if (error) throw error;

    setSessions((previous) =>
      previous.map((session) =>
        String(session.id) === String(sessionId)
          ? { ...session, is_hidden: hidden }
          : session
      )
    );
  };

  const setSessionPinned = async (sessionId: string, pinned: boolean) => {
    if (!user || !isSuperAdmin) {
      throw new Error("Super-admin access is required.");
    }

    const { error } = await supabase.rpc("set_infinite_room_catalog_pinned", {
      p_session_id: sessionId,
      p_pinned: pinned,
    });

    if (error) throw error;

    setSessions((previous) =>
      previous.map((session) =>
        String(session.id) === String(sessionId)
          ? { ...session, is_pinned: pinned }
          : session
      )
    );
  };

  const inviteToSession = async (
    sessionId: string,
    payload: { email: string; message?: string }
  ) => {
    const email = (payload?.email || "").trim();
    if (!email) return;

    const s = sessions.find((x) => x.id === sessionId);
    const title = s?.title || "MySession";
    const when = s?.start_time ? new Date(s.start_time).toLocaleString() : "";
    const link = `${window.location.origin}/room-livekit/${sessionId}`;

    const subject = encodeURIComponent(`Invitation: ${title}`);
    const body = encodeURIComponent(
      `${payload?.message ? payload.message + "\n\n" : ""}` +
      `Join this session on MySession:\n${title}\n` +
      `${when ? `When: ${when}\n` : ""}` +
      `Link: ${link}\n`
    );

    window.location.href = `mailto:${encodeURIComponent(
      email
    )}?subject=${subject}&body=${body}`;
  };

  // The admin "24/7 room" switch in the Create session modal opens the
  // Infinite room creator here (directly, or after navigating to this page).
  useEffect(() => {
    const open = () => {
      if (!user?.id || showBanModal()) return;
      setOverflowCreateError("");
      setInfiniteRoomCreatorOpen(true);
    };
    if (user?.id && takePendingInfiniteRoomCreator()) open();
    window.addEventListener(OPEN_INFINITE_ROOM_CREATOR_EVENT, open);
    return () => window.removeEventListener(OPEN_INFINITE_ROOM_CREATOR_EVENT, open);
  }, [user?.id, showBanModal]);

  const [, refreshScheduleClock] = useState(0);
  useEffect(() => {
    if (!user || sessionTypeTab !== "group") return;
    const timer = window.setInterval(() => refreshScheduleClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [user, sessionTypeTab]);

  const openCreate = () => {
    if (showBanModal()) return;

    if (!user) {
      return navigate(`/login?next=${encodeURIComponent("/sessions")}`);
    }

    modal.open();
  };

  // /sessions?create=session (e.g. from the host guide) opens Create session right away.
  useEffect(() => {
    if (searchParams.get("create") !== "session" || authLoading) return;
    const clean = new URLSearchParams(searchParams);
    clean.delete("create");
    const nextQuery = clean.toString();
    if (!user) {
      navigate(`/login?next=${encodeURIComponent("/sessions?create=session")}`, { replace: true });
      return;
    }
    navigate(nextQuery ? `/sessions?${nextQuery}` : "/sessions", { replace: true });
    openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, authLoading, user?.id]);

  const submitPostSessionFeedback = useCallback(async () => {
    if (!user?.id) {
      return navigate(`/login?next=${encodeURIComponent("/sessions")}`);
    }

    if (!postSessionPrompt.sessionId) return;

    setPostSessionSubmitting(true);

    try {
      const general = String(postSessionFeedback || "").trim();
      const tech = String(postSessionTechFeedback || "").trim();

      const combinedFeedback = [
        general ? `Session feedback:\n${general}` : "",
        tech ? `Technical feedback:\n${tech}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const payload = {
        session_id: postSessionPrompt.sessionId,
        user_id: user.id,
        host_id: postSessionPrompt.hostId || null,
        rating: Math.max(0, Math.min(100, Math.round(Number(postSessionRating) || 0))),
        feedback_text: combinedFeedback,
        minutes_in_room: Math.max(0, Number(postSessionPrompt.minutesSpent || 0)),
      };

      const { error } = await supabase.from("session_feedback").insert(payload);

      if (error) throw error;

      setPostSessionSubmitted(true);
    } catch (e) {
      console.error("[post-session] submit failed:", e);
      alert("Failed to submit feedback. Please try again.");
    } finally {
      setPostSessionSubmitting(false);
    }
  }, [
    navigate,
    user?.id,
    postSessionPrompt,
    postSessionRating,
    postSessionFeedback,
    postSessionTechFeedback,
  ]);

  const togglePostSessionFollowHost = useCallback(async () => {
    if (!user?.id) {
      return navigate(`/login?next=${encodeURIComponent("/sessions")}`);
    }

    const hostId = String(postSessionPrompt.hostId || "").trim();
    if (!hostId || hostId === user.id) return;

    setPostSessionFollowBusy(true);

    try {
      if (postSessionFollowing) {
        const { error } = await supabase
          .from("host_followers")
          .delete()
          .eq("host_user_id", hostId)
          .eq("follower_user_id", user.id);

        if (error) throw error;

        setPostSessionFollowing(false);
        setPostSessionPrompt((prev) => ({
          ...prev,
          followerCount: Math.max(0, Number(prev.followerCount || 0) - 1),
        }));
      } else {
        const { error } = await supabase.from("host_followers").insert({
          host_user_id: hostId,
          follower_user_id: user.id,
        });

        if (error) throw error;

        setPostSessionFollowing(true);
        setPostSessionPrompt((prev) => ({
          ...prev,
          followerCount: Number(prev.followerCount || 0) + 1,
        }));
      }
    } catch (e) {
      console.error("[post-session] follow host failed:", e);
      alert("Follow failed. Please try again.");
    } finally {
      setPostSessionFollowBusy(false);
    }
  }, [navigate, user?.id, postSessionPrompt.hostId, postSessionFollowing]);

  const bookPostSessionNextSession = useCallback(
    async (nextSessionId: string) => {
      if (!user?.id) {
        return navigate(`/login?next=${encodeURIComponent("/sessions")}`);
      }

      const sid = String(nextSessionId || "").trim();
      if (!sid) return;

      setPostSessionBookingBusyId(sid);

      try {
        const { error } = await supabase.from("session_bookings").insert({
          session_id: sid,
          user_id: user.id,
        });

        if (error) throw error;

        await fetchSessions();

        setPostSessionNextSessions((prev) => prev.filter((sessionRow) => sessionRow.id !== sid));
      } catch (e) {
        console.error("[post-session] book next session failed:", e);
        alert("Could not book this session. Maybe it is already booked.");
      } finally {
        setPostSessionBookingBusyId("");
      }
    },
    [navigate, user?.id, fetchSessions]
  );

  const closeSupportModal = useCallback(() => {
    localStorage.setItem(
      "mysession_support_modal_dismissed_at",
      Date.now().toString()
    );
    setSupportModalOpen(false);
  }, []);

  const closeHostPromptModal = useCallback(() => {
    if (user?.id) {
      localStorage.setItem(
        `mysession_host_prompt_dismissed_at:${user.id}:${hostPromptKind}`,
        Date.now().toString()
      );
    }

    setHostPromptOpen(false);
  }, [hostPromptKind, user?.id]);

  const openCreateFromHostPrompt = useCallback(() => {
    if (user?.id) {
      localStorage.setItem(
        `mysession_host_prompt_dismissed_at:${user.id}:${hostPromptKind}`,
        Date.now().toString()
      );
    }

    setHostPromptOpen(false);

    if (showBanModal()) return;

    if (!user) {
      navigate(`/login?next=${encodeURIComponent("/sessions")}`);
      return;
    }

    modal.open();
  }, [hostPromptKind, modal, navigate, showBanModal, user]);

  const closeCommunityPromptModal = useCallback(() => {
    localStorage.setItem(
      COMMUNITY_PROMPT_DISMISSED_KEY,
      Date.now().toString()
    );
    setCommunityPromptOpen(false);
  }, []);

  const markCommunityPromptJoined = useCallback(() => {
    localStorage.setItem(
      COMMUNITY_PROMPT_JOINED_KEY,
      Date.now().toString()
    );
    setCommunityPromptOpen(false);
  }, []);

  // One pinned line under the header at a time. The free sessions line
  // (Header) wins over all of these.
  const freeSessionsNoticeShown = !!(
    entitlementState && getFreeSessionUsage({ ...entitlementState, enabled: PAYWALL_ENABLED })?.showWarning
  );
  const headerNotice: SessionsNotice | null = freeSessionsNoticeShown || activeBan
    ? null
    : hostPromptOpen
      ? "hosts"
      : communityPromptOpen
        ? "community"
        : supportModalOpen
          ? "support"
          : null;
  const hostPrioritySlots = useMemo(
    () => prioritySlotsFor(authProfile?.timezone),
    [authProfile?.timezone],
  );
  const dismissHeaderNotice = useCallback((notice: SessionsNotice) => {
    if (notice === "hosts") closeHostPromptModal();
    else if (notice === "community") closeCommunityPromptModal();
    else closeSupportModal();
  }, [closeCommunityPromptModal, closeHostPromptModal, closeSupportModal]);


  const renderSessionCard = (s: SessionWithRelations, inSchedule = false, hostedTime?: React.ComponentProps<typeof SessionCard>["hostedTime"], key = s.id) => (
    <SessionCard
      key={key}
      session={s}
      hostedTime={hostedTime}
      inSchedule={inSchedule}
      musicPlaying={musicSessionIds.has(String(s.id))}
      userId={user?.id}
      currentUser={
        user?.id
          ? {
            id: user.id,
            full_name: currentProfile?.full_name || undefined,
            avatar_url: currentProfile?.avatar_url || undefined,
            email: (currentProfile?.email ||
              (user as any)?.email ||
              undefined) as any,
          }
          : undefined
      }
      onJoin={join}
      onBook={book}
      onCancelBooking={cancel}
      onBookHostSlots={bookHostSlots}
      seriesOccurrences={seriesBySession.get(String(s.id))}
      onBookSeries={bookSeries}
      onCancelSeries={cancelSeries}
      onDelete={remove}
      onEditSession={editSession}
      onInviteToSession={inviteToSession}
      onHostTransferComplete={fetchSessions}
      canManageAnySession={isSuperAdmin}
      onVisibilityChange={isSuperAdmin ? setSessionHidden : undefined}
      onPinnedChange={isSuperAdmin ? setSessionPinned : undefined}
      showTimeColumn
    />
  );

  const schedulePreview = import.meta.env.DEV && searchParams.get("preview") === "schedule";
  const [scheduleNow, setScheduleNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setScheduleNow(Date.now());
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const previewStart = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const previewRoom = privacyFilteredSessions.find((session) => resolveSessionType(session) === "infinite");
  const listingSessions = schedulePreview && previewRoom ? [
    {
      ...previewRoom,
      id: "schedule-preview-group",
      title: "Evening Focus Sprint",
      session_format_type: "group",
      start_time: previewStart(30),
      session_bookings: [],
    },
    {
      ...previewRoom,
      session_bookings: [],
      host_slots: [{ user_id: "preview-host", starts_at: previewStart(90), ends_at: previewStart(150), profiles: { full_name: "Alex (demo)" } as BookingProfile }],
    },
  ] : privacyFilteredSessions;
  const alwaysOpen = listingSessions
    .filter((session) => resolveSessionType(session) === "infinite")
    .sort((a, b) => Number(b.is_pinned === true) - Number(a.is_pinned === true));
  const scheduled = listingSessions
    .filter((session) => resolveSessionType(session) === "group")
    .map((session) => ({
      end: Date.parse(session.start_time || "") + (Number(session.duration_minutes) || 100) * 60_000,
      sessionId: String(session.id),
      startsAt: Date.parse(session.start_time || ""),
      endsAt: Date.parse(session.start_time || "") + Number(session.duration_minutes || 0) * 60_000,
      online: Number(session.live_count || 0),
      start: session.start_time || "", card: renderSessionCard(session, true),
    }));
  const now = scheduleNow;
  for (const room of alwaysOpen) {
    const seen = new Set<string>();
    const windows = [
      ...(room.session_bookings || [])
        .filter((booking) => booking.booking_role === "host")
        .map((booking) => ({ ...booking, seriesId: null })),
      ...(room.host_slots || []).map((slot) => ({
        user_id: slot.user_id,
        seriesId: slot.series_id,
        booked_start_time: slot.starts_at,
        booked_end_time: slot.ends_at,
        profiles: Array.isArray(slot.profiles) ? slot.profiles[0] : slot.profiles,
      })),
    ];
    for (const slot of windows) {
      const start = Date.parse(slot.booked_start_time || "");
      const end = Date.parse(slot.booked_end_time || "");
      if (!Number.isFinite(start) || !(end > now && end > start)) continue;
      const key = `${slot.user_id}-${start}`;
      if (seen.has(key)) continue;
      seen.add(key);
      scheduled.push({
        sessionId: String(room.id), startsAt: start, endsAt: end, online: Number(room.live_count || 0),
        start: new Date(start).toISOString(),
        end,
        card: renderSessionCard(room, true, {
          startsAt: start,
          endsAt: end,
          seriesId: slot.seriesId,
          host: {
            id: slot.user_id,
            full_name: slot.profiles?.full_name || undefined,
            avatar_url: slot.profiles?.avatar_url || undefined,
          },
        }, `host-slot-${room.id}-${key}`),
      });
    }
  }
  scheduled.sort((a, b) => (a.start ? Date.parse(a.start) : Infinity) - (b.start ? Date.parse(b.start) : Infinity));
  const featuredLiveSession = pickFeaturedLiveSession([
    ...scheduled,
    ...alwaysOpen.map((room) => ({
      sessionId: String(room.id), startsAt: -Infinity, endsAt: Infinity, end: Infinity,
      online: Number(room.live_count || 0), start: "", card: renderSessionCard(room),
    })),
  ], now);
  const groups = new Map<string, typeof scheduled>();
  for (const entry of scheduled) {
    if (featuredLiveSession && entry.sessionId === featuredLiveSession.sessionId && entry.startsAt <= now && now < entry.endsAt) continue;
    const key = entry.start ? toLocalYMDFromISO(entry.start) || "__undated__" : "__undated__";
    if (!isAllDatesValue(dateFilter) && key !== dateFilter) continue;
    const items = groups.get(key) || [];
    items.push(entry);
    groups.set(key, items);
  }

  const promptDay = isAllDatesValue(dateFilter)
    ? toLocalYMDFromISO(new Date(now).toISOString())
    : dateFilter;
  if (user && promptDay && !groups.has(promptDay) && findScheduleGaps(promptDay, scheduled, now).length) {
    groups.set(promptDay, []);
  }

  const timeLabel = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const scheduledGroups = Array.from(groups).sort(([a], [b]) => a.localeCompare(b)).map(([key, items]) => {
    const gaps = user && key !== "__undated__" ? findScheduleGaps(key, scheduled, now) : [];
    return {
      key,
      ...getDateGroupMeta(key),
      cards: items.map(({ card }) => card),
      openTimes: gaps.length > 0 ? (
        <ScheduleOpenTimes
          ranges={gaps.map(({ start, end }) => timeLabel(start) + " – " + timeLabel(end))}
          initialStart={gaps[0].local}
          onCreate={() => { if (!showBanModal()) modal.openAt(gaps[0].local); }}
          canHost={() => !showBanModal()}
          onSaved={() => void fetchSessions()}
        />
      ) : undefined,
    };
  });

  return (
    <div className="min-h-screen bg-white text-brandBlack font-inter">
      {activeBan ? (
        <div className="mx-auto mt-4 max-w-[1180px] rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-800">
          Access to joining sessions is restricted while your ban is active. Click any Join/Create action to view details.
        </div>
      ) : null}

      <Suspense fallback={<div className="py-12 text-center text-sm text-[#606060]">Loading sessions…</div>}>
        {schedulePreview && <p className="pt-3 text-center text-sm text-[#606060]">Local preview · sample schedule</p>}
        {sessionTypeTab === "one-on-one" ? <OneOnOnePage embedded /> : (
          <UnifiedSessionsLayout
            infiniteRoomsIntro={(
              <>
                {searchParams.get("hostTime") === "1" && (
                  <p className="mb-3 rounded-xl bg-[#F4F4F5] px-4 py-3 text-sm text-[#2F2F2F]">
                    Choose a 24/7 room and select <strong>Host a time</strong> on its card.
                  </p>
                )}
                <InfiniteRoomsIntroCard headingId="always-open-heading" />
              </>
            )}
            alwaysOpenCards={alwaysOpen.map((room) => renderSessionCard(room))}
            featuredLiveCard={featuredLiveSession?.card}
            scheduledGroups={scheduledGroups}
            dateFilter={isAllDatesValue(dateFilter) ? null : dateFilter}
            onDateChange={setDateFilter}
            liveCounts={switcherLiveCounts}
            blurLiveCounts={!user?.id}
            onSectionChange={setSessionTypeTab}
            isLoading={isLoading && !schedulePreview}
            error={schedulePreview ? null : sessionsLoadError}
            onRetry={() => void fetchSessions()}
            schedulePreviewContent={schedulePreview ? (
              <div className="space-y-8">
                <ScheduleOpenTimes sampleDay={0} ranges={["12:00–15:00", "16:00–18:00"]} />
                <ScheduleOpenTimes sampleDay={1} ranges={["08:00–10:00", "12:00–15:00", "16:00–22:00"]} />
                <ScheduleOpenTimes sampleDay={2} ranges={[]} />
              </div>
            ) : undefined}
            emptyAction={user ? <button type="button" onClick={openCreate} className="text-sm underline underline-offset-4">Create the first session</button> : null}
            toolbar={user?.id ? (
              // Where the floating Tasks pill starts until it is dragged elsewhere.
              <div className="flex justify-end">
                <div data-tasks-pill-anchor className="mb-5 h-9 w-px" aria-hidden />
              </div>
            ) : null}
          />
        )}
      </Suspense>

      {user?.id ? (
        <button
          type="button"
          onClick={() => void openInviteFriends()}
          className="fixed bottom-[max(20px,env(safe-area-inset-bottom))] right-5 z-40 inline-flex h-11 items-center gap-2 rounded-full border border-[#2F2F2F] bg-white/95 px-4 text-[13px] font-semibold text-[#2F2F2F] shadow-[0_8px_28px_rgba(0,0,0,0.10)] backdrop-blur transition hover:bg-[#2F2F2F] hover:text-white"
          aria-label="Invite friends"
        >
          <UserPlus size={16} />
          Invite
        </button>
      ) : null}

      <InviteFriendsModal
        open={inviteFriendsOpen}
        onClose={() => setInviteFriendsOpen(false)}
        referralLink={inviteFriendsLink}
        onSendEmail={sendFriendInvite}
      />

      {user?.id ? (
        <Suspense fallback={null}>
          <FloatingTasksWidget userId={user.id} />
        </Suspense>
      ) : null}



      <SessionsNoticeBar
        notice={headerNotice}
        slots={hostPrioritySlots}
        whatsappUrl={COMMUNITY_WHATSAPP_URL}
        discordUrl={COMMUNITY_DISCORD_URL}
        onApplyToHost={openCreateFromHostPrompt}
        onDismiss={dismissHeaderNotice}
        onJoinedCommunity={markCommunityPromptJoined}
      />

      <ActiveBanModal
        open={!!activeBan}
        ban={activeBan}
        onBackToSessions={() => navigate("/sessions", { replace: true })}
      />

      {infiniteRoomCreatorOpen ? (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center px-4 py-6">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setInfiniteRoomCreatorOpen(false)}
            aria-label="Close infinite room creator"
          />
          <section role="dialog" aria-modal="true" aria-label="Create infinite room" className="relative max-h-[calc(100dvh-48px)] w-full max-w-[520px] overflow-y-auto rounded-[26px] bg-white p-6 text-[#2F2F2F] shadow-[0_24px_80px_rgba(0,0,0,0.24)] md:p-7">
            <button
              type="button"
              onClick={() => setInfiniteRoomCreatorOpen(false)}
              className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-[#F1F1F1] text-[20px] text-[#666] transition hover:bg-[#E7E7E7] hover:text-[#2F2F2F]"
              aria-label="Close"
            >
              ×
            </button>

            <div className="pr-12">
              {isSuperAdmin ? (
                <CreateKindSwitch
                  value="infinite"
                  className="mb-4"
                  onChange={() => {
                    setInfiniteRoomCreatorOpen(false);
                    modal.open();
                  }}
                />
              ) : null}
              <h2 className="text-[21px] font-semibold">Create infinite room</h2>
              <p className="mt-1.5 text-[13px] leading-5 text-[#6B6B6B]">
                {isSuperAdmin ? "Admin access: create a room even when existing rooms have space." : "Available room formats are based on what the community needs right now."}
              </p>
            </div>

            <div className="mt-6 grid gap-2.5">
              {hasInfiniteCreatorAccess
                ? standardCreatorRooms.map((room) => {
                    const format = String(room.title || "").match(/\b(15\/3|25\/5|50\/10|100\/20)\b/i)?.[1] || "Infinite";
                    const busy = overflowCreatingKey === String(room.id);
                    return (
                      <button
                        key={room.id}
                        type="button"
                        disabled={Boolean(overflowCreatingKey)}
                        onClick={() => void createInfiniteOverflow(room, false)}
                        className="flex min-h-14 items-center justify-between rounded-[16px] border border-[#D9D9D9] px-4 text-left transition hover:border-[#2F2F2F] hover:bg-[#FAFAFA] disabled:cursor-wait disabled:opacity-50"
                      >
                        <span>
                          <span className="block text-[14px] font-semibold">{format} room</span>
                          <span className="mt-0.5 block text-[11px] text-[#777]">{isSuperAdmin ? "Create another room in this format" : "The current room is full"}</span>
                        </span>
                        <span className="text-[12px] font-medium">{busy ? "Creating…" : "Create"}</span>
                      </button>
                    );
                  })
                : null}

              {canCreateFreeFlow ? (
                <button
                  type="button"
                  disabled={Boolean(overflowCreatingKey)}
                  onClick={() => void createInfiniteOverflow(null, true)}
                  className="flex min-h-14 items-center justify-between rounded-[16px] bg-[#2F2F2F] px-4 text-left text-white transition hover:bg-black disabled:cursor-wait disabled:opacity-50"
                >
                  <span>
                    <span className="block text-[14px] font-semibold">Free Flow</span>
                    <span className="mt-0.5 block text-[11px] text-white/65">Build a custom timeline with up to 9 blocks</span>
                  </span>
                  <span className="text-[12px] font-medium">
                    {overflowCreatingKey === "free-flow" ? "Creating…" : "Create"}
                  </span>
                </button>
              ) : null}

              {hasInfiniteCreatorAccess && availableFreeFlowRoom && !isSuperAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    setInfiniteRoomCreatorOpen(false);
                    navigate(`/room-livekit/${availableFreeFlowRoom.id}`);
                  }}
                  className="flex min-h-14 items-center justify-between rounded-[16px] bg-[#2F2F2F] px-4 text-left text-white transition hover:bg-black"
                >
                  <span>
                    <span className="block text-[14px] font-semibold">Free Flow</span>
                    <span className="mt-0.5 block text-[11px] text-white/65">
                      An available Free Flow room already exists
                    </span>
                  </span>
                  <span className="text-[12px] font-medium">Open room</span>
                </button>
              ) : null}

              {(!hasInfiniteCreatorAccess ||
                (standardCreatorRooms.length === 0 &&
                  !canCreateFreeFlow &&
                  !availableFreeFlowRoom)) ? (
                <div className="rounded-[16px] bg-[#F4F4F4] px-4 py-5 text-center text-[13px] text-[#666]">
                  No additional infinite room is available right now.
                </div>
              ) : null}
            </div>

            {overflowCreateError ? (
              <p className="mt-4 text-[12px] font-medium text-red-600">{overflowCreateError}</p>
            ) : null}
          </section>
        </div>
      ) : null}

      {postSessionPrompt.open && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center px-4 py-6">
          <div
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px] animate-[fadeIn_180ms_ease-out]"
            onClick={closePostSessionPrompt}
          />

          <div className="relative w-full max-w-[440px] max-h-[calc(100dvh-32px)] overflow-y-auto rounded-[28px] bg-[#F5F5F5] text-[#2F2F2F] shadow-[0_24px_80px_rgba(0,0,0,0.28)] animate-[postSessionIn_220ms_ease-out]">
            <button
              type="button"
              onClick={closePostSessionPrompt}
              className="absolute right-5 top-5 z-10 text-[#6B7280] hover:text-[#2F2F2F] transition"
              aria-label="Close"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M6 6L18 18M18 6L6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>

            <div className="px-6 pb-7 pt-7">
              <div className="flex flex-col items-center text-center">
                <button
                  type="button"
                  onClick={() => {
                    if (postSessionPrompt.hostId) {
                      window.open(`/profile/${postSessionPrompt.hostId}`, "_blank");
                    }
                  }}
                  disabled={!postSessionPrompt.hostId}
                  className="h-[86px] w-[86px] overflow-hidden rounded-full bg-[#D9D9D9] transition hover:scale-[1.02] disabled:cursor-default disabled:hover:scale-100"
                  title={postSessionPrompt.hostId ? "Open host profile" : undefined}
                >
                  {postSessionPrompt.hostAvatarUrl ? (
                    <img
                      src={postSessionPrompt.hostAvatarUrl}
                      alt={postSessionPrompt.hostName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[28px] font-semibold text-[#2F2F2F]">
                      {getInitialLetter(postSessionPrompt.hostName)}
                    </div>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (postSessionPrompt.hostId) {
                      window.open(`/profile/${postSessionPrompt.hostId}`, "_blank");
                    }
                  }}
                  disabled={!postSessionPrompt.hostId}
                  className="mt-4 text-[19px] font-semibold leading-none text-[#2F2F2F] transition hover:opacity-70 disabled:cursor-default disabled:hover:opacity-100"
                  title={postSessionPrompt.hostId ? "Open host profile" : undefined}
                >
                  {postSessionPrompt.hostName}
                </button>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[13px] text-[#666666]">
                  <div className="flex items-center gap-1.5">
                    <img
                      src="/icons/session_count.svg"
                      alt=""
                      className="h-[14px] w-[14px]"
                      draggable={false}
                    />
                    <span>{Number(postSessionPrompt.sessionsCount || 0)} sessions</span>
                  </div>

                  <span className="text-[#B8B8B8]">|</span>

                  <div className="flex items-center gap-1.5">
                    <img
                      src="/icons/followers_profile.svg"
                      alt=""
                      className="h-[14px] w-[14px]"
                      draggable={false}
                    />
                    <span>{Number(postSessionPrompt.followerCount || 0)} Followers</span>
                  </div>

                  <span className="text-[#B8B8B8]">|</span>

                  <div className="flex items-center gap-1.5">
                    <img
                      src="/icons/date-profile.svg"
                      alt=""
                      className="h-[14px] w-[14px]"
                      draggable={false}
                    />
                    <span>Since {formatJoinedSince(postSessionPrompt.joinedSince)}</span>
                  </div>
                </div>
              </div>

              <div className="mt-7">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[16px] font-semibold text-[#2F2F2F]">
                    Thanks for joining
                  </div>

                  <button
                    type="button"
                    onClick={() => void togglePostSessionFollowHost()}
                    disabled={postSessionFollowBusy || postSessionPrompt.hostId === user?.id}
                    className={`shrink-0 rounded-full border px-3.5 py-2 text-[12px] font-semibold transition disabled:opacity-60 ${postSessionFollowing
                      ? "border-[#2F2F2F] bg-[#2F2F2F] text-white"
                      : "border-[#CAC3C3] bg-white text-[#2F2F2F] hover:bg-[#F8F8F8]"
                      }`}
                  >
                    {postSessionFollowBusy
                      ? "Saving..."
                      : postSessionFollowing
                        ? "Following"
                        : "Follow host"}
                  </button>
                </div>

                <div className="mt-2 text-[14px] leading-[1.6] text-[#666666]">
                  You spent{" "}
                  <span className="font-semibold text-[#2F2F2F]">
                    {postSessionPrompt.minutesSpent || 0} minutes
                  </span>{" "}
                  in{" "}
                  <span className="font-semibold text-[#2F2F2F]">
                    {postSessionPrompt.sessionTitle || "this session"}
                  </span>
                  .
                </div>
              </div>

              <div className="mt-7">
                <div className="text-[16px] font-semibold text-[#2F2F2F]">
                  Current & upcoming sessions:
                </div>

                <div className="mt-3 flex flex-col gap-3">
                  {postSessionNextSessions.length > 0 ? (
                    postSessionNextSessions.slice(0, 1).map((sessionRow) => (
                      <div
                        key={sessionRow.id}
                        className="rounded-[12px] bg-[#ECECEC] px-4 py-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[14px] leading-[1.35] text-[#3A3A3A]">
                              {sessionRow.title || "Focus session"}
                            </div>
                          </div>

                          <div className="shrink-0 text-right text-[13px] leading-[1.35] text-[#4B4B4B]">
                            <div className="text-[11px] uppercase tracking-[0.08em] text-[#888888]">
                              Starts
                            </div>
                            <div className="font-semibold">
                              {formatPostSessionTime(sessionRow.start_time)}
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => void bookPostSessionNextSession(sessionRow.id)}
                            disabled={postSessionBookingBusyId === sessionRow.id}
                            className="rounded-full bg-[#2F2F2F] px-4 py-2 text-[13px] font-medium text-white transition hover:opacity-90 disabled:opacity-60"
                          >
                            {postSessionBookingBusyId === sessionRow.id ? "Booking..." : "Book next"}
                          </button>

                          <button
                            type="button"
                            onClick={() => window.open(`/room-livekit/${sessionRow.id}`, "_blank")}
                            className="rounded-full border border-[#CAC3C3] bg-white px-4 py-2 text-[13px] font-medium text-[#2F2F2F] transition hover:bg-[#F7F7F7]"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-[12px] bg-[#ECECEC] px-4 py-4 text-[14px] text-[#666666]">
                      No upcoming sessions yet.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-7">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-[15px] font-semibold text-[#2F2F2F]">
                      Rate your focus in this session
                    </div>
                    <div className="mt-1 text-[12px] leading-[1.5] text-[#777777]">
                      Not the host, not the room — just your own focus.
                    </div>
                  </div>

                  <div className="shrink-0 rounded-full bg-[#2F2F2F] px-3 py-1.5 text-[13px] font-bold text-white">
                    {Math.max(0, Math.min(100, Math.round(Number(postSessionRating) || 0)))}%
                  </div>
                </div>

                <div className="mt-4">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.max(0, Math.min(100, Math.round(Number(postSessionRating) || 0)))}
                    onChange={(e) => {
                      const next = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                      setPostSessionRating(next);
                    }}
                    className="w-full accent-[#2F2F2F]"
                    aria-label="Rate your focus from 0 to 100 percent"
                  />

                  <div className="mt-2 flex items-center justify-between text-[12px] text-[#777777]">
                    <span>0%</span>
                    <span className="font-semibold text-[#2F2F2F]">
                      {getFocusRatingTone(postSessionRating)}
                    </span>
                    <span>100%</span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-5 gap-2">
                  {[20, 40, 60, 80, 100].map((ratingValue) => {
                    const active =
                      Math.max(0, Math.min(100, Math.round(Number(postSessionRating) || 0))) === ratingValue;

                    return (
                      <button
                        key={ratingValue}
                        type="button"
                        onClick={() => setPostSessionRating(ratingValue)}
                        className={`h-9 rounded-full border text-[12px] font-semibold transition ${active
                          ? "border-[#2F2F2F] bg-[#2F2F2F] text-white"
                          : "border-[#CAC3C3] bg-white text-[#666666] hover:bg-[#F0F0F0]"
                          }`}
                      >
                        {ratingValue}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6">
                <textarea
                  value={postSessionFeedback}
                  onChange={(e) => setPostSessionFeedback(e.target.value)}
                  placeholder="Session feedback"
                  className="min-h-[88px] w-full resize-none rounded-[14px] border border-[#CAC3C3] bg-white px-4 py-3 text-[14px] text-[#2F2F2F] outline-none placeholder:text-[#999999] focus:border-[#2F2F2F]"
                />

                <textarea
                  value={postSessionTechFeedback}
                  onChange={(e) => setPostSessionTechFeedback(e.target.value)}
                  placeholder="Technical feedback (optional)"
                  className="mt-3 min-h-[88px] w-full resize-none rounded-[14px] border border-[#CAC3C3] bg-white px-4 py-3 text-[14px] text-[#2F2F2F] outline-none placeholder:text-[#999999] focus:border-[#2F2F2F]"
                />
              </div>

              <div className="mt-6 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => void submitPostSessionFeedback()}
                  disabled={postSessionSubmitting || postSessionSubmitted}
                  className="w-full rounded-full bg-[#2F2F2F] px-6 py-4 text-[18px] font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
                >
                  {postSessionSubmitted
                    ? "Feedback sent"
                    : postSessionSubmitting
                      ? "Sending..."
                      : "Submit feedback"}
                </button>

                <button
                  type="button"
                  onClick={closePostSessionPrompt}
                  className="w-full rounded-full border border-[#CAC3C3] bg-white px-6 py-3 text-[14px] font-medium text-[#2F2F2F] transition hover:bg-[#F8F8F8]"
                >
                  Skip for now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SessionsPage;
