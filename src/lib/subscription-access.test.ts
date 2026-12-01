import { describe, expect, it } from "vitest";
import { freeTrialState, hasSubscriptionAccess } from "./subscription-access";

const NOW = new Date("2026-07-20T12:00:00Z").getTime();
const FUTURE = "2026-08-20T12:00:00Z";

describe("hasSubscriptionAccess", () => {
  it.each(["active", "trialing", "past_due"])(
    "grants current %s subscriptions",
    (status) => {
      expect(hasSubscriptionAccess({ status, current_period_end: FUTURE }, NOW)).toBe(true);
    },
  );

  it("keeps access during a scheduled cancellation because Paddle still reports active", () => {
    expect(hasSubscriptionAccess({ status: "active", current_period_end: FUTURE }, NOW)).toBe(true);
  });

  it("denies access immediately once Paddle reports canceled", () => {
    expect(hasSubscriptionAccess({ status: "canceled", current_period_end: FUTURE }, NOW)).toBe(false);
  });

  it("denies access after the paid period expires", () => {
    expect(
      hasSubscriptionAccess(
        { status: "active", current_period_end: "2026-07-19T12:00:00Z" },
        NOW,
      ),
    ).toBe(false);
  });
});

describe("freeTrialState", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const trial = (end: string, status = "trialing") => ({ status, current_period_end: end, price_id: "fasttract_trial" });

  it("counts days left while the trial runs", () => {
    expect(freeTrialState(trial("2026-12-08T12:00:00Z"), now)).toEqual({ kind: "active", daysLeft: 7, endsAt: "2026-12-08T12:00:00Z" });
    expect(freeTrialState(trial("2026-12-01T13:00:00Z"), now)).toMatchObject({ kind: "active", daysLeft: 1 });
  });

  it("marks the trial ended once its end has passed", () => {
    expect(freeTrialState(trial("2026-11-30T12:00:00Z"), now)).toEqual({ kind: "ended", endedAt: "2026-11-30T12:00:00Z" });
  });

  it("never locks a company with no row or a paid plan", () => {
    expect(freeTrialState(null, now)).toEqual({ kind: "none" });
    expect(freeTrialState({ status: "active", current_period_end: null, price_id: "contractor_os_pro_monthly" }, now)).toEqual({ kind: "none" });
  });
});

describe("paidPlanEnded", () => {
  const now = Date.UTC(2026, 11, 1);
  it("locks only a paid plan that has ended", async () => {
    const { paidPlanEnded } = await import("./subscription-access");
    expect(paidPlanEnded(null, now)).toBe(false);
    expect(paidPlanEnded({ status: "canceled", current_period_end: null, price_id: "contractor_os_pro_monthly" }, now)).toBe(true);
    expect(paidPlanEnded({ status: "unpaid", current_period_end: null, price_id: "contractor_os_pro_monthly" }, now)).toBe(true);
    expect(paidPlanEnded({ status: "active", current_period_end: null, price_id: "contractor_os_pro_monthly" }, now)).toBe(false);
    expect(paidPlanEnded({ status: "past_due", current_period_end: null, price_id: "contractor_os_pro_monthly" }, now)).toBe(false);
    expect(paidPlanEnded({ status: "incomplete", current_period_end: null, price_id: "contractor_os_pro_monthly" }, now)).toBe(false);
    expect(paidPlanEnded({ status: "canceled", current_period_end: null, price_id: "fasttract_trial" }, now)).toBe(false);
  });
});
