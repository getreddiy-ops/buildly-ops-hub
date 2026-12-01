import { describe, expect, it } from "vitest";
import { checkAllowance, planFor, tallyUsage, windowStart } from "../../supabase/functions/_shared/ai-limits";
import { ESTIMATE_MODEL, QUICK_MODEL, gatewayBody, gatewayErrorFor, pickModel } from "../../supabase/functions/_shared/ai-gateway";

describe("AI plan limits", () => {
  it("maps subscriptions to plans, with trialing on trial limits", () => {
    expect(planFor({ price_id: "contractor_os_pro_monthly", status: "active" })).toBe("base");
    expect(planFor({ price_id: "contractor_os_plus_monthly", status: "past_due" })).toBe("plus");
    expect(planFor({ price_id: "fasttract_trial", status: "trialing" })).toBe("trial");
    expect(planFor({ price_id: "contractor_os_premium_monthly", status: "trialing" })).toBe("premium");
    expect(planFor({ price_id: "contractor_os_pro_monthly", status: "canceled" })).toBeNull();
    expect(planFor(null)).toBeNull();
  });

  it("pauses AI estimates at 40 on the $197 plan but keeps questions open", () => {
    const used = { estimates: 40, questions: 900, costUsd: 3 };
    expect(checkAllowance("base", "estimate", used)).toMatchObject({ ok: false, code: "ai_cap_reached", reason: "estimates" });
    expect(checkAllowance("base", "ask", used)).toMatchObject({ ok: true });
    expect(checkAllowance("plus", "estimate", used)).toMatchObject({ ok: true, remaining: { estimates: 79 } });
  });

  it("holds the trial to 5 estimates and 50 questions", () => {
    expect(checkAllowance("trial", "estimate", { estimates: 5, questions: 0, costUsd: 0 })).toMatchObject({ ok: false, reason: "estimates" });
    expect(checkAllowance("trial", "ask", { estimates: 0, questions: 50, costUsd: 0 })).toMatchObject({ ok: false, reason: "questions" });
    expect(checkAllowance("trial", "ask", { estimates: 0, questions: 49, costUsd: 0 })).toMatchObject({ ok: true, remaining: { questions: 0 } });
  });

  it("stops premium only at the $40 AI-cost ceiling", () => {
    expect(checkAllowance("premium", "estimate", { estimates: 500, questions: 0, costUsd: 39.99 })).toMatchObject({ ok: true });
    expect(checkAllowance("premium", "ask", { estimates: 0, questions: 0, costUsd: 40 })).toMatchObject({ ok: false, reason: "cost" });
  });

  it("counts drafts and questions but not failed calls", () => {
    const used = tallyUsage([
      { estimated_cost_usd: 0.2, status: "ok", metadata: { kind: "estimate" } },
      { estimated_cost_usd: "0.01", status: "ok", metadata: { kind: "ask" } },
      { estimated_cost_usd: 0, status: "error", metadata: { kind: "estimate" } },
      { estimated_cost_usd: 0.01, status: "ok", metadata: null },
    ]);
    expect(used).toEqual({ estimates: 1, questions: 1, costUsd: 0.22 });
  });

  it("counts by calendar month, or the whole trial", () => {
    const now = new Date("2026-11-30T20:00:00Z");
    expect(windowStart("base", now)).toBe("2026-11-01T00:00:00.000Z");
    expect(windowStart("trial", now, "2026-11-28T10:00:00Z")).toBe("2026-11-28T10:00:00.000Z");
  });
});

describe("AI gateway", () => {
  it("uses the quick model for questions and the estimate model for estimates and photos", () => {
    expect(pickModel({ mode: "ask", messages: [{ role: "user", content: "who's on what job?" }] })).toBe(QUICK_MODEL);
    expect(pickModel({ mode: "estimate", messages: [] })).toBe(ESTIMATE_MODEL);
    expect(pickModel({ mode: "ask", messages: [{ role: "user", content: [{ type: "text", text: "price this" }, { type: "image_url", image_url: { url: "data:x" } }] }] })).toBe(ESTIMATE_MODEL);
  });

  it("always asks for zero data retention and no training", () => {
    const body = gatewayBody({ model: QUICK_MODEL, messages: [], tools: [{}], allowTools: false, safetyIdentifier: "abc" }) as {
      providerOptions: { gateway: Record<string, unknown> }; tool_choice: string;
    };
    expect(body.providerOptions.gateway).toMatchObject({ zeroDataRetention: true, disallowPromptTraining: true, safetyIdentifier: "abc" });
    expect(body.tool_choice).toBe("none");
  });

  it("maps gateway failures to actions the app can take", () => {
    expect(gatewayErrorFor(401)).toMatchObject({ status: 503, code: "not_configured" });
    expect(gatewayErrorFor(402)).toMatchObject({ code: "out_of_credit" });
    expect(gatewayErrorFor(429)).toMatchObject({ code: "rate_limited" });
    expect(gatewayErrorFor(500)).toMatchObject({ code: "provider_failed" });
  });
});
