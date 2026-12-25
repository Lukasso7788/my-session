import { createCipheriv, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function createFocusShieldHandoff(admin: SupabaseClient, bearer: string, challenge: unknown, now = Date.now()) {
  if (!/^[a-f0-9]{48}$/i.test(String(challenge || ""))) return { status: 400, body: { error: "invalid_challenge" } };
  if (!bearer) return { status: 401, body: { error: "sign_in_required" } };
  const { data: identity, error: authError } = await admin.auth.getUser(bearer);
  const user = identity.user;
  if (authError || !user?.id) return { status: 401, body: { error: "sign_in_required" } };
  if (!user.email || !user.email_confirmed_at) return { status: 403, body: { error: "verified_email_required" } };
  // The email and user ID come only from the verified bearer, never the request body.
  // generateLink does not send mail; verify creates a separate desktop-owned session.
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: user.email });
  if (error || data.user?.id !== user.id || !/^[A-Za-z0-9_-]{32,256}$/.test(data.properties?.hashed_token || "")) {
    return { status: 503, body: { error: "handoff_unavailable" } };
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-192-gcm", Buffer.from(String(challenge), "hex"), iv);
  cipher.setAAD(Buffer.from("focusshield-browser-sign-in-v1"));
  const payload = JSON.stringify({ version: 1, userId: user.id, tokenHash: data.properties.hashed_token, issuedAt: now, expiresAt: now + 10 * 60_000 });
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const code = "FS1." + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
  return { status: 200, body: { code } };
}
