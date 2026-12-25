import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { createFocusShieldHandoff } from "../_lib/focusshieldHandoff.js";

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const origin = String(req.headers.origin || "");
  if (origin && !["https://mysession.club", "https://www.mysession.club"].includes(origin)) return res.status(403).json({ error: "untrusted_origin" });
  const bearer = String(req.headers.authorization || "").match(/^Bearer (\S+)$/i)?.[1] || "";
  try {
    const result = await createFocusShieldHandoff(admin, bearer, req.body?.challenge);
    return res.status(result.status).json(result.body);
  } catch { return res.status(503).json({ error: "handoff_unavailable" }); }
}
