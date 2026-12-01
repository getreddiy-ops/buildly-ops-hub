// Plan limits for FastTract's AI assistant (decided Nov 30).
//
//   $197 (base)    40 full AI estimates a month, questions unlimited
//   $297 (plus)   120 full AI estimates a month, questions unlimited
//   $397 (premium) no estimate count, but a $40 monthly AI-cost ceiling
//   7-day trial     5 AI estimates and 50 questions in total
//
// Every estimate draft counts, kept or not. At the cap AI estimates pause and the
// app shows an upgrade button; nothing is charged automatically.
//
// Runtime-agnostic so it can be unit tested.

export type PlanKey = "base" | "plus" | "premium" | "trial";

export const PRICE_TO_PLAN: Record<string, Exclude<PlanKey, "trial">> = {
  contractor_os_pro_monthly: "base",
  contractor_os_plus_monthly: "plus",
  contractor_os_premium_monthly: "premium",
};

export const AI_LIMITS: Record<PlanKey, { estimates: number | null; questions: number | null; costCeilingUsd: number | null; window: "month" | "trial" }> = {
  base: { estimates: 40, questions: null, costCeilingUsd: null, window: "month" },
  plus: { estimates: 120, questions: null, costCeilingUsd: null, window: "month" },
  premium: { estimates: null, questions: null, costCeilingUsd: 40, window: "month" },
  trial: { estimates: 5, questions: 50, costCeilingUsd: null, window: "trial" },
};

export type UsageSoFar = { estimates: number; questions: number; costUsd: number };

export type Allowance =
  | { ok: true; plan: PlanKey; remaining: { estimates: number | null; questions: number | null } }
  | { ok: false; plan: PlanKey; code: "ai_cap_reached"; reason: "estimates" | "questions" | "cost"; message: string };

/**
 * Plan for a subscription row. The no-card free trial uses the trial limits;
 * a paid plan that is still inside its free days (Stripe "trialing") uses that
 * plan's limits.
 */
export function planFor(sub: { price_id?: string | null; status?: string | null } | null): PlanKey | null {
  if (!sub) return null;
  if (sub.status === "trialing" && (sub.price_id === "fasttract_trial" || !PRICE_TO_PLAN[String(sub.price_id)])) return "trial";
  if (!["active", "trialing", "past_due"].includes(String(sub.status))) return null;
  return PRICE_TO_PLAN[String(sub.price_id)] ?? null;
}

/** Start of the window usage is counted in: calendar month (UTC) or the whole trial. */
export function windowStart(plan: PlanKey, now: Date, trialStartedAt?: string | null): string {
  if (plan === "trial" && trialStartedAt) return new Date(trialStartedAt).toISOString();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export function checkAllowance(plan: PlanKey, mode: "ask" | "estimate", used: UsageSoFar): Allowance {
  const lim = AI_LIMITS[plan];
  const upgrade = plan === "premium" ? "" : " Upgrade your plan to keep going.";
  if (lim.costCeilingUsd != null && used.costUsd >= lim.costCeilingUsd) {
    return { ok: false, plan, code: "ai_cap_reached", reason: "cost", message: "You've used this month's AI allowance. It resets on the 1st." };
  }
  if (mode === "estimate" && lim.estimates != null && used.estimates >= lim.estimates) {
    return {
      ok: false, plan, code: "ai_cap_reached", reason: "estimates",
      message: plan === "trial"
        ? `Your free trial includes ${lim.estimates} AI estimates, and you've used them.${upgrade}`
        : `You've used all ${lim.estimates} AI estimates this month. They reset on the 1st.${upgrade}`,
    };
  }
  if (mode === "ask" && lim.questions != null && used.questions >= lim.questions) {
    return { ok: false, plan, code: "ai_cap_reached", reason: "questions", message: `Your free trial includes ${lim.questions} AI questions, and you've used them.${upgrade}` };
  }
  return {
    ok: true, plan,
    remaining: {
      estimates: lim.estimates == null ? null : Math.max(0, lim.estimates - used.estimates - (mode === "estimate" ? 1 : 0)),
      questions: lim.questions == null ? null : Math.max(0, lim.questions - used.questions - (mode === "ask" ? 1 : 0)),
    },
  };
}

/** Tally ai_usage rows (metadata.kind is "estimate" or "ask"). Failed calls don't count. */
export function tallyUsage(rows: Array<{ estimated_cost_usd?: number | string | null; status?: string | null; metadata?: unknown }>): UsageSoFar {
  const used: UsageSoFar = { estimates: 0, questions: 0, costUsd: 0 };
  for (const r of rows) {
    used.costUsd += Number(r.estimated_cost_usd ?? 0) || 0;
    if (r.status === "error") continue;
    const kind = (r.metadata && typeof r.metadata === "object" ? (r.metadata as { kind?: string }).kind : undefined);
    if (kind === "estimate") used.estimates++;
    else if (kind === "ask") used.questions++;
  }
  used.costUsd = Math.round(used.costUsd * 10000) / 10000;
  return used;
}
