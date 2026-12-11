import { Resend } from "resend";

export type ResendBatchEmail = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  headers?: Record<string, string>;
};

function resendFromAddress(): string {
  return String(process.env.RESEND_DAILY_SCHEDULE_FROM || process.env.RESEND_FROM_EMAIL || "").trim();
}

export function missingResendEnvironment(): string[] {
  const missing: string[] = [];
  if (!String(process.env.RESEND_API_KEY || "").trim()) missing.push("RESEND_API_KEY");
  if (!resendFromAddress()) missing.push("RESEND_DAILY_SCHEDULE_FROM or RESEND_FROM_EMAIL");
  return missing;
}

/**
 * Sends up to 100 emails in one Resend batch call. Strict batch validation is
 * all-or-nothing, so either every email gets an id or the call throws.
 */
export async function sendResendBatch(
  emails: ResendBatchEmail[],
  idempotencyKey: string,
): Promise<string[]> {
  const missing = missingResendEnvironment();
  if (missing.length) throw new Error(`missing_resend_env:${missing.join(",")}`);
  if (emails.length === 0) return [];
  if (emails.length > 100) throw new Error("resend_batch_too_large");

  const apiKey = String(process.env.RESEND_API_KEY).trim();
  const from = resendFromAddress();
  const safeDetail = (value: unknown) => String(value || "").replaceAll(apiKey, "[redacted]").slice(0, 300);

  let result: Awaited<ReturnType<Resend["batch"]["send"]>>;
  try {
    result = await new Resend(apiKey).batch.send(
      emails.map((email) => ({
        from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        ...(email.text ? { text: email.text } : {}),
        ...(email.replyTo ? { replyTo: email.replyTo } : {}),
        ...(email.headers ? { headers: email.headers } : {}),
      })),
      { idempotencyKey },
    );
  } catch (error) {
    throw new Error(`resend_transport_failed:${safeDetail(error instanceof Error ? error.message : error)}`);
  }

  if (result.error) {
    const name = safeDetail((result.error as any).name || "UNKNOWN");
    console.error("[resend] batch send failed", { name, message: safeDetail(result.error.message), idempotencyKey });
    throw new Error(`resend_send_failed:${name}`);
  }

  const ids = (result.data?.data || []).map((item: { id?: unknown } | null) => String(item?.id || ""));
  if (ids.length !== emails.length) throw new Error(`resend_batch_incomplete:${ids.length}/${emails.length}`);
  return ids;
}
