import { supabase } from "./supabase";
import { withTimeout } from "./promiseTimeout";

const KEY = "mysession_signup_trial_v1";
const MAX_AGE = 180 * 86400;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Invitation = { link: string; receipt: string; months: number; expires: number };

function readInvitation(): Invitation | null {
  let cookie: string | undefined;
  try { cookie = document.cookie.split("; ").find(part => part.startsWith(KEY + "=")); } catch { /* Use local storage. */ }
  let stored = "";
  try { stored = localStorage.getItem(KEY) || ""; } catch { /* Cookies still work. */ }
  for (const raw of [cookie?.slice(KEY.length + 1), stored]) {
    if (!raw) continue;
    try {
      const item = JSON.parse(decodeURIComponent(raw));
      if (uuid.test(item.link) && uuid.test(item.receipt) && item.expires > Date.now() &&
          Number.isInteger(item.months) && item.months > 0 && item.months <= 36) return item;
    } catch { /* Ignore corrupt storage. */ }
  }
  return null;
}

function persist(item: Invitation | null) {
  const value = item ? encodeURIComponent(JSON.stringify(item)) : "";
  try {
    if (item) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch { /* Storage may be restricted. */ }
  const domain = /^(www\.)?mysession\.club$/.test(location.hostname) ? "; Domain=mysession.club" : "";
  try {
    document.cookie = KEY + "=" + value + "; Path=/; SameSite=Lax; Max-Age=" +
      (item ? MAX_AGE : 0) + domain + (location.protocol === "https:" ? "; Secure" : "");
  } catch { /* Use local storage. */ }
}

const origin = "https://mysession.club";

// The destination changes only the landing page. Eligibility and duration
// always come from the campaign verified by visit_trial_link.
export function trialDestination(destination: string) {
  const raw = destination.trim();
  if (!raw || /[\\\s]/.test(raw) || raw.startsWith("//")) return "";
  try {
    const url = new URL(raw.replace(/^mysession\.club\//i, "/"), origin);
    if (url.origin !== origin && url.origin !== "https://www.mysession.club") return "";
    if (url.username || url.password) return "";
    const path = url.pathname.replace(/\/$/, "");
    if (!/^\/(?:[\w-]+|room-livekit\/[\w-]+)$/.test(path)) return "";
    url.hostname = "mysession.club";
    url.pathname = path;
    return url.href;
  } catch {
    return "";
  }
}

export function trialUrl(id: string, destination = "/sessions") {
  const target = trialDestination(destination);
  if (!target) return "";
  const url = new URL(target);
  url.searchParams.set("trial", id);
  return url.href;
}

// Start once, outside React, before any redirect or analytics initialization.
async function capture() {
  const saved = readInvitation();
  const requested = new URLSearchParams(location.search).get("trial");
  // Keep the link even when the visitor closes the first tab before the RPC returns.
  const pendingKey = KEY + "_pending";
  let link = requested;
  try {
    if (requested && uuid.test(requested)) localStorage.setItem(pendingKey, requested);
    else link = localStorage.getItem(pendingKey);
  } catch { /* Continue with the current URL. */ }
  if (!link || !uuid.test(link)) return saved;
  if (saved?.link === link) {
    try { localStorage.removeItem(pendingKey); } catch { /* Storage is optional. */ }
    return saved;
  }
  try {
    const { data, error } = await withTimeout(
      supabase.rpc("visit_trial_link", { p_link: link }), 8000, "Invitation check timed out"
    );
    if (error) throw error;
    try { localStorage.removeItem(pendingKey); } catch { /* Storage is optional. */ }
    if (!data) return saved;
    const invitation = { ...data, link, expires: Date.now() + MAX_AGE * 1000 };
    persist(invitation);
    return invitation as Invitation;
  } catch {
    if (saved) return saved;
    throw new Error("Your trial link could not be verified. Reload before registering.");
  }
}

let pending: ReturnType<typeof capture> | undefined;
export function getInvitation() {
  if (!pending) {
    pending = capture().catch(error => {
      pending = undefined;
      throw error;
    });
  }
  return pending;
}

export async function signupTrialMetadata() {
  const invitation = await getInvitation();
  return invitation ? { signup_trial_receipt: invitation.receipt } : {};
}

// Auth callbacks can arrive in another browser after email verification.
// The server checks the receipt's timestamp, account and duration independently.
export async function claimSignupTrial(metadataReceipt: unknown) {
  const verifiedEmailFlow = typeof metadataReceipt === "string" && uuid.test(metadataReceipt);
  const invitation = verifiedEmailFlow ? null : await getInvitation();
  const receipt = verifiedEmailFlow ? metadataReceipt : invitation?.receipt;
  if (!receipt) return null;
  // Email signup metadata survives future logins. Skip completed checks locally.
  const checked = KEY + "_checked";
  try {
    if (!invitation && localStorage.getItem(checked) === receipt) {
      if (readInvitation()?.receipt === receipt) persist(null);
      return null;
    }
  } catch { /* Server-side deduplication is authoritative. */ }
  const { data, error } = await withTimeout(
    supabase.rpc("claim_trial_link", { p_receipt: receipt }), 10000, "Pro activation timed out"
  );
  if (error || !data) throw error || new Error("Missing trial response");
  if (readInvitation()?.receipt === receipt) {
    persist(null);
    pending = undefined;
  }
  try { localStorage.setItem(checked, receipt); } catch { /* Safe to repeat. */ }
  return data as string;
}
