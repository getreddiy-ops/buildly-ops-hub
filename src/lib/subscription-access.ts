export type SubscriptionAccessRow = {
  status: string;
  current_period_end: string | null;
};

const ACCESS_STATUSES = new Set(["active", "trialing", "past_due"]);

/**
 * Scheduled cancellations remain `active` until the billing period ends.
 * A `canceled` status therefore means the cancellation is effective and access
 * must stop, even when the provider still includes the former period end date.
 */
export function hasSubscriptionAccess(
  subscription: SubscriptionAccessRow | null | undefined,
  now = Date.now(),
) {
  if (!subscription || !ACCESS_STATUSES.has(subscription.status)) return false;
  if (!subscription.current_period_end) return true;
  return new Date(subscription.current_period_end).getTime() > now;
}

export type FreeTrialState =
  | { kind: "none" }
  | { kind: "active"; daysLeft: number; endsAt: string }
  | { kind: "ended"; endedAt: string | null };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * State of the no-card free trial for the company's latest subscription row.
 * "ended" only when the latest row is a free trial that has run out: a company
 * with no row at all (for example one billed outside the app) is never locked out.
 */
export function freeTrialState(
  subscription: (SubscriptionAccessRow & { price_id?: string | null }) | null | undefined,
  now = Date.now(),
): FreeTrialState {
  if (!subscription || subscription.price_id !== "fasttract_trial") return { kind: "none" };
  const end = subscription.current_period_end ? new Date(subscription.current_period_end).getTime() : null;
  if (subscription.status === "trialing" && end !== null && end > now) {
    return { kind: "active", daysLeft: Math.max(1, Math.ceil((end - now) / DAY_MS)), endsAt: subscription.current_period_end! };
  }
  return { kind: "ended", endedAt: subscription.current_period_end };
}

const ENDED_STATUSES = new Set(["canceled", "unpaid", "incomplete_expired", "paused"]);

/**
 * True when the company's latest row is a paid plan that has ended (canceled,
 * unpaid after retries, or paused). Used to lock the app the same way an
 * ended free trial does. A company with no row is never locked.
 */
export function paidPlanEnded(
  subscription: (SubscriptionAccessRow & { price_id?: string | null }) | null | undefined,
  now = Date.now(),
): boolean {
  if (!subscription || subscription.price_id === "fasttract_trial") return false;
  if (hasSubscriptionAccess(subscription, now)) return false;
  return ENDED_STATUSES.has(subscription.status);
}
