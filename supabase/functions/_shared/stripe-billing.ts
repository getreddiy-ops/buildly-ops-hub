// FastTract's own subscription billing through Stripe Checkout.
// Pure helpers only (no Deno or npm imports) so they can be unit tested.
//
// Rows land in public.subscriptions. The column names still say "paddle_" from
// the earlier provider; for Stripe rows paddle_subscription_id holds the Stripe
// subscription id (sub_...) and paddle_customer_id the Stripe customer (cus_...).
// price_id/product_id hold FastTract's own plan ids, so the app's tier logic
// works the same whichever provider billed the company.

export type BillingTier = "base" | "plus" | "premium";
export type BillingEnv = "sandbox" | "live";

export const BILLING_PLANS: Record<BillingTier, {
  name: string;
  monthlyCents: number;
  priceId: string;
  productId: string;
  stripePriceEnv: string;
}> = {
  base: { name: "FastTract Basic", monthlyCents: 19700, priceId: "contractor_os_pro_monthly", productId: "contractor_os_pro", stripePriceEnv: "STRIPE_PRICE_BASIC" },
  plus: { name: "FastTract Pro", monthlyCents: 29700, priceId: "contractor_os_plus_monthly", productId: "contractor_os_plus", stripePriceEnv: "STRIPE_PRICE_PRO" },
  premium: { name: "FastTract Enterprise", monthlyCents: 39700, priceId: "contractor_os_premium_monthly", productId: "contractor_os_premium", stripePriceEnv: "STRIPE_PRICE_ENTERPRISE" },
};

export function parseTier(value: unknown): BillingTier | null {
  return value === "base" || value === "plus" || value === "premium" ? value : null;
}

/** Test keys (sk_test_, rk_test_) bill the sandbox; anything else is live. */
export function billingEnvForKey(secretKey: string): BillingEnv {
  return /^(sk|rk)_test_/.test(secretKey) ? "sandbox" : "live";
}

/** True for a Stripe id like cus_... or sub_..., so older Paddle rows are never sent to Stripe. */
export function isStripeId(value: string | null | undefined, prefix: "cus_" | "sub_"): value is string {
  return typeof value === "string" && value.startsWith(prefix);
}

/**
 * Seconds-since-epoch for Stripe's trial_end when the company is part-way
 * through its free trial, so picking a plan early never charges before the
 * trial is over. Stripe needs trial_end at least 48 hours out; nearer than
 * that, billing starts now.
 */
export function trialEndForCheckout(
  latest: { price_id?: string | null; status?: string | null; current_period_end?: string | null } | null,
  now = Date.now(),
): number | null {
  if (!latest || latest.price_id !== "fasttract_trial" || latest.status !== "trialing" || !latest.current_period_end) return null;
  const end = new Date(latest.current_period_end).getTime();
  if (!Number.isFinite(end) || end - now < 48 * 60 * 60 * 1000) return null;
  return Math.floor(end / 1000);
}

export function checkoutParams(input: {
  tier: BillingTier;
  organizationId: string;
  userId: string;
  email: string | null;
  customerId: string | null;
  stripePriceId: string | null;
  trialEnd: number | null;
  appUrl: string;
}): URLSearchParams {
  const plan = BILLING_PLANS[input.tier];
  const p = new URLSearchParams();
  p.set("mode", "subscription");
  p.set("client_reference_id", input.organizationId);
  p.set("success_url", `${input.appUrl}/app/billing?checkout=success`);
  p.set("cancel_url", `${input.appUrl}/app/billing?checkout=canceled`);
  p.set("allow_promotion_codes", "true");
  p.set("billing_address_collection", "auto");
  if (input.customerId) p.set("customer", input.customerId);
  else if (input.email) p.set("customer_email", input.email);
  if (input.stripePriceId) {
    p.set("line_items[0][price]", input.stripePriceId);
  } else {
    p.set("line_items[0][price_data][currency]", "usd");
    p.set("line_items[0][price_data][unit_amount]", String(plan.monthlyCents));
    p.set("line_items[0][price_data][recurring][interval]", "month");
    p.set("line_items[0][price_data][product_data][name]", plan.name);
  }
  p.set("line_items[0][quantity]", "1");
  for (const [key, value] of Object.entries(subscriptionMetadata(input))) {
    p.set(`metadata[${key}]`, value);
    p.set(`subscription_data[metadata][${key}]`, value);
  }
  if (input.trialEnd) p.set("subscription_data[trial_end]", String(input.trialEnd));
  return p;
}

function subscriptionMetadata(input: { tier: BillingTier; organizationId: string; userId: string }) {
  return { fasttract_org_id: input.organizationId, fasttract_user_id: input.userId, fasttract_tier: input.tier };
}

export type StripeSubscriptionLike = {
  id: string;
  customer: string | { id: string };
  status: string;
  livemode: boolean;
  cancel_at_period_end?: boolean | null;
  cancel_at?: number | null;
  current_period_start?: number | null;
  current_period_end?: number | null;
  metadata?: Record<string, string> | null;
  items?: { data?: Array<{ current_period_start?: number | null; current_period_end?: number | null; price?: { id?: string | null } | null }> } | null;
};

const iso = (seconds: number | null | undefined) => (typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null);

/**
 * Turn a Stripe subscription into the subscriptions row the app reads.
 * Returns null when the subscription isn't one FastTract's checkout made.
 */
export function subscriptionRowFromStripe(
  sub: StripeSubscriptionLike,
  priceIdToTier: (stripePriceId: string | null) => BillingTier | null = () => null,
) {
  const meta = sub.metadata ?? {};
  const organizationId = meta.fasttract_org_id;
  const userId = meta.fasttract_user_id;
  const item = sub.items?.data?.[0];
  const tier = parseTier(meta.fasttract_tier) ?? priceIdToTier(item?.price?.id ?? null);
  if (!organizationId || !userId || !tier) return null;
  const plan = BILLING_PLANS[tier];
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  return {
    user_id: userId,
    organization_id: organizationId,
    // paddle_* stay filled because the table's unique key and older code use them.
    paddle_subscription_id: sub.id,
    paddle_customer_id: customer,
    billing_provider: "stripe",
    stripe_subscription_id: sub.id,
    stripe_customer_id: customer,
    product_id: plan.productId,
    price_id: plan.priceId,
    status: sub.status,
    current_period_start: iso(sub.current_period_start ?? item?.current_period_start),
    current_period_end: iso(sub.current_period_end ?? item?.current_period_end),
    cancel_at_period_end: sub.cancel_at_period_end === true || typeof sub.cancel_at === "number",
    environment: (sub.livemode ? "live" : "sandbox") as BillingEnv,
    updated_at: new Date().toISOString(),
  };
}

// --- Webhook signature (Stripe-Signature header, HMAC-SHA256) ---

const encoder = new TextEncoder();

function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyStripeSignature(payload: string, signatureHeader: string, secret: string, nowMs = Date.now()) {
  const fields = signatureHeader.split(",").map((part) => part.trim());
  const timestamp = fields.find((part) => part.startsWith("t="))?.slice(2);
  const signatures = fields.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!timestamp || signatures.length === 0) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`)));
  return signatures.some((candidate) => constantTimeEqual(candidate, expected));
}
