import { describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));

import { isStripeHostedUrl, requestBillingPage } from "./billing";
import { FASTTRACT_SALES_MAILTO } from "./sales";

const httpError = (status: number, body: unknown) => ({
  name: "FunctionsHttpError",
  context: new Response(JSON.stringify(body), { status }),
});

describe("requestBillingPage", () => {
  it("returns Stripe's page", async () => {
    invoke.mockResolvedValueOnce({ data: { url: "https://checkout.stripe.com/x" }, error: null });
    expect(await requestBillingPage({ action: "checkout", organizationId: "o", tier: "base" })).toEqual({ kind: "redirect", url: "https://checkout.stripe.com/x" });
  });
  it("falls back to email while billing is off or the function isn't deployed", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: httpError(503, { code: "billing_not_configured" }) });
    expect(await requestBillingPage({ action: "checkout", organizationId: "o", tier: "base" })).toEqual({ kind: "email", url: FASTTRACT_SALES_MAILTO });
    invoke.mockResolvedValueOnce({ data: null, error: { name: "FunctionsFetchError" } });
    expect((await requestBillingPage({ action: "portal", organizationId: "o" })).kind).toBe("email");
  });
  it("shows the function's plain message otherwise", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: httpError(403, { error: "Only the company owner can change the plan." }) });
    expect(await requestBillingPage({ action: "checkout", organizationId: "o", tier: "plus" })).toEqual({ kind: "error", message: "Only the company owner can change the plan." });
  });
});

describe("isStripeHostedUrl", () => {
  it("accepts only Stripe's hosted pages", () => {
    expect(isStripeHostedUrl("https://checkout.stripe.com/c/pay/1")).toBe(true);
    expect(isStripeHostedUrl("https://billing.stripe.com/p/1")).toBe(true);
    expect(isStripeHostedUrl("http://checkout.stripe.com/c")).toBe(false);
    expect(isStripeHostedUrl("https://checkout.stripe.com.evil.io/")).toBe(false);
    expect(isStripeHostedUrl("not a url")).toBe(false);
  });
});
