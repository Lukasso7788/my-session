/** Ledger rows written by the Resend rotation carry this prefix in `resend_id`. */
export const RESEND_LEDGER_PREFIX = "resend:";

export const RESEND_DAILY_DEFAULT_LIMIT = 100;

export type RotationMember = { userId: string; createdAt: string | null };

export function resendDailyLimit(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 1) return RESEND_DAILY_DEFAULT_LIMIT;
  return Math.min(RESEND_DAILY_DEFAULT_LIMIT, n);
}

// Users without a parseable signup time sort last so they still get a turn.
export function rotationKey(member: RotationMember): string {
  const ms = Date.parse(String(member.createdAt || ""));
  const time = Number.isFinite(ms) ? new Date(ms).toISOString() : "9999-12-31T23:59:59.999Z";
  return `${time}|${member.userId}`;
}

/**
 * Picks the next `limit` members in signup order after `cursor` (the last
 * user the rotation emailed), wrapping to the oldest signups once the end of
 * the list is reached. Each member appears at most once per batch.
 */
export function selectRotationBatch<T extends RotationMember>(
  members: T[],
  cursor: RotationMember | null,
  limit: number,
): T[] {
  if (limit <= 0 || members.length === 0) return [];
  const ordered = [...members].sort((a, b) => rotationKey(a).localeCompare(rotationKey(b)));
  const cursorKey = cursor ? rotationKey(cursor) : "";
  const firstAfterCursor = cursorKey ? ordered.findIndex((m) => rotationKey(m) > cursorKey) : 0;
  const start = firstAfterCursor === -1 ? 0 : firstAfterCursor;
  const count = Math.min(limit, ordered.length);
  return Array.from({ length: count }, (_, i) => ordered[(start + i) % ordered.length]);
}
