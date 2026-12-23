import { describe, expect, it } from "vitest";
import {
  billingEnvForKey,
  checkoutParams,
  isStripeId,
  parseTier,
  subscriptionRowFromStripe,
  trialEndForCheckout,
  verifyStripeSignature,
} from "../../supabase/functions/_shared/stripe-billing";

const NOW = Date.UTC(2026, 11, 1, 12);
const DAY = 24 * 60 * 60 * 1000;

describe("stripe billing helpers", () => {
  it("reads plan tiers and key modes", () => {
    expect(parseTier("plus")).toBe("plus");
    expect(parseTier("gold")).toBeNull();
    expect(billingEnvForKey("sk_test_abc")).toBe("sandbox");
    expect(billingEnvForKey("rk_test_abc")).toBe("sandbox");
    expect(billingEnvForKey("sk_live_abc")).toBe("live");
    expect(isStripeId("cus_123", "cus_")).toBe(true);
    expect(isStripeId("free_trial", "cus_")).toBe(false);
    expect(isStripeId(null, "sub_")).toBe(false);
  });

  it("holds the first charge until the free trial ends, when there are 2+ days left", () => {
    const trial = { price_id: "fasttract_trial", status: "trialing", current_period_end: new Date(NOW + 5 * DAY).toISOString() };
    expect(trialEndForCheckout(trial, NOW)).toBe(Math.floor((NOW + 5 * DAY) / 1000));
    expect(trialEndForCheckout({ ...trial, current_period_end: new Date(NOW + DAY).toISOString() }, NOW)).toBeNull();
    expect(trialEndForCheckout({ ...trial, status: "canceled" }, NOW)).toBeNull();
    expect(trialEndForCheckout({ ...trial, price_id: "contractor_os_pro_monthly" }, NOW)).toBeNull();
    expect(trialEndForCheckout(null, NOW)).toBeNull();
  });

  it("builds a subscription checkout tagged with the company", () => {
    const p = checkoutParams({
      tier: "base",
      organizationId: "org-1",
      userId: "user-1",
      email: "owner@example.com",
      customerId: null,
      stripePriceId: null,
      trialEnd: 1_800_000_000,
      appUrl: "https://app.fasttract.org",
    });
    expect(p.get("mode")).toBe("subscription");
    expect(p.get("client_reference_id")).toBe("org-1");
    expect(p.get("customer_email")).toBe("owner@example.com");
    expect(p.get("line_items[0][price_data][unit_amount]")).toBe("19700");
    expect(p.get("line_items[0][price_data][recurring][interval]")).toBe("month");
    expect(p.get("subscription_data[metadata][fasttract_org_id]")).toBe("org-1");
    expect(p.get("subscription_data[metadata][fasttract_tier]")).toBe("base");
    expect(p.get("subscription_data[trial_end]")).toBe("1800000000");
    expect(p.get("success_url")).toBe("https://app.fasttract.org/app/billing?checkout=success");
  });

  it("uses a saved Stripe price and customer when there is one", () => {
    const p = checkoutParams({
      tier: "premium", organizationId: "o", userId: "u", email: "x@example.com",
      customerId: "cus_9", stripePriceId: "price_9", trialEnd: null, appUrl: "https://app.fasttract.org",
    });
    expect(p.get("customer")).toBe("cus_9");
    expect(p.get("customer_email")).toBeNull();
    expect(p.get("line_items[0][price]")).toBe("price_9");
    expect(p.get("line_items[0][price_data][unit_amount]")).toBeNull();
    expect(p.get("subscription_data[trial_end]")).toBeNull();
  });

  it("turns a Stripe subscription into the row the app reads", () => {
    const row = subscriptionRowFromStripe({
      id: "sub_1",
      customer: "cus_1",
      status: "active",
      livemode: false,
      cancel_at_period_end: false,
      metadata: { fasttract_org_id: "org-1", fasttract_user_id: "user-1", fasttract_tier: "plus" },
      items: { data: [{ current_period_start: 1_800_000_000, current_period_end: 1_802_592_000, price: { id: "price_x" } }] },
    });
    expect(row).toMatchObject({
      organization_id: "org-1",
      user_id: "user-1",
      paddle_subscription_id: "sub_1",
      paddle_customer_id: "cus_1",
      price_id: "contractor_os_plus_monthly",
      product_id: "contractor_os_plus",
      status: "active",
      environment: "sandbox",
      cancel_at_period_end: false,
      current_period_end: new Date(1_802_592_000 * 1000).toISOString(),
    });
  });

  it("ignores subscriptions FastTract's checkout didn't make", () => {
    expect(subscriptionRowFromStripe({ id: "sub_2", customer: { id: "cus_2" }, status: "active", livemode: true, metadata: {} })).toBeNull();
  });

  it("checks Stripe's webhook signature", async () => {
    const secret = "whsec_test";
    const payload = '{"id":"evt_1"}';
    const t = Math.floor(NOW / 1000);
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`))))
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(await verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, NOW)).toBe(true);
    expect(await verifyStripeSignature(payload + " ", `t=${t},v1=${sig}`, secret, NOW)).toBe(false);
    expect(await verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, NOW + 10 * 60 * 1000)).toBe(false);
  });
});
