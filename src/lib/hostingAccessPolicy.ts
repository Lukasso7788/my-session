const DAY_MS = 24 * 60 * 60 * 1000;

export type HostingAccessState = {
  trialEndsAt: string;
  trialExtended?: boolean;
  status: "pending" | "approved" | "rejected" | "inactive" | null;
  pendingEndsAt: string | null;
};

export function allowsHostingAccess(state: HostingAccessState, now = Date.now()) {
  return state.status === "approved" || Date.parse(state.trialEndsAt) > now ||
    (state.status === "pending" && Date.parse(state.pendingEndsAt || "") > now);
}

type HostingAccessInput = {
  now: number;
  trialStartedAt: number;
  extensionDays: number;
  application: { status: "pending" | "approved" | "rejected"; submittedAt: number } | null;
  hasProAccess: boolean;
};

/** Evaluate using server timestamps. The caller supplies a verified Pro grant. */
export function getHostingAccess({
  now,
  trialStartedAt,
  extensionDays,
  application,
  hasProAccess,
}: HostingAccessInput) {
  if (hasProAccess) return { allowed: true, reason: "pro", warnTrialEndsAt: null } as const;

  const extension = Math.max(0, Math.min(7, Math.floor(extensionDays)));
  const trialEndsAt = trialStartedAt + (21 + extension) * DAY_MS;
  if (now < trialEndsAt) {
    return {
      allowed: true,
      reason: "trial",
      warnTrialEndsAt: trialEndsAt - now <= 3 * DAY_MS ? trialEndsAt : null,
    } as const;
  }

  if (application?.status === "pending" && now >= application.submittedAt && now < application.submittedAt + DAY_MS) {
    return { allowed: true, reason: "pending_application", warnTrialEndsAt: null } as const;
  }

  return { allowed: false, reason: "paywall", warnTrialEndsAt: null } as const;
}
