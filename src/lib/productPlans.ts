export const PRODUCT_PLANS = {
  focusshield_monthly: {
    name: "FocusShield", amountUsd: 10, interval: "month",
    features: ["focusshield", "ai_assistant"],
    benefits: ["Block distracting apps and websites", "Hyper Focus sessions", "AI Assistant with real-time distraction tracking", "Task advice and voice conversations"],
  },
  premium_monthly: {
    name: "MySession Premium", amountUsd: 20, interval: "month",
    features: ["mysession_full", "focusshield", "ai_assistant"],
    benefits: ["Full access to MySession", "Everything in FocusShield", "AI Assistant with real-time distraction tracking", "Task advice and voice conversations"],
  },
} as const;
export type ProductPlan = keyof typeof PRODUCT_PLANS;
export function isProductPlan(value: unknown): value is ProductPlan {
  return value === "focusshield_monthly" || value === "premium_monthly";
}
export function isFoundingMember(row: { plan?: unknown; status?: unknown; founding_granted_at?: unknown } | null | undefined) {
  if (!row) return false;
  return (row.plan === "founding_free" || Boolean(row?.founding_granted_at)) && (row.status === "active" || row.status === "trialing");
}
