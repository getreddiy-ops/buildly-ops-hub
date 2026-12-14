// Stripe webhook for FastTract's own plan billing (not the contractors'
// customer payments, which use stripe-connect-webhook). Keeps
// public.subscriptions in step with Stripe so the app grants or ends access.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  BILLING_PLANS,
  type BillingTier,
  subscriptionRowFromStripe,
  verifyStripeSignature,
} from "../_shared/stripe-billing.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("STRIPE_BILLING_WEBHOOK_SECRET") ?? "";

const HANDLED = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

function tierForStripePrice(priceId: string | null): BillingTier | null {
  if (!priceId) return null;
  for (const [tier, plan] of Object.entries(BILLING_PLANS)) {
    if (Deno.env.get(plan.stripePriceEnv) === priceId) return tier as BillingTier;
  }
  return null;
}

async function fetchSubscription(id: string) {
  const response = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}` },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message ?? `Could not read subscription ${id}`);
  return data;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!WEBHOOK_SECRET || !STRIPE_SECRET_KEY) return new Response("Billing webhook is not configured", { status: 503 });

  const payload = await req.text();
  const signature = req.headers.get("Stripe-Signature") ?? "";
  if (!(await verifyStripeSignature(payload, signature, WEBHOOK_SECRET))) {
    return new Response("Invalid Stripe signature", { status: 400 });
  }

  const event = JSON.parse(payload);
  if (!HANDLED.has(event.type)) return new Response("ignored", { status: 200 });

  try {
    const object = event.data?.object ?? {};
    let subscriptionId: string | null = null;
    if (event.type === "checkout.session.completed") {
      if (object.mode !== "subscription" || typeof object.subscription !== "string") {
        return new Response("ignored", { status: 200 });
      }
      subscriptionId = object.subscription;
    } else {
      subscriptionId = object.id ?? null;
    }
    if (!subscriptionId) return new Response("ignored", { status: 200 });

    // Always read the current state from Stripe, so events arriving out of order
    // can't roll a subscription back to an older status.
    const subscription = await fetchSubscription(subscriptionId);
    const row = subscriptionRowFromStripe(subscription, tierForStripePrice);
    if (!row) return new Response("not a FastTract plan", { status: 200 });

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await admin.from("subscriptions").upsert(row, { onConflict: "paddle_subscription_id" });
    // A non-2xx answer makes Stripe retry, so a paying company is never left locked out.
    if (error) throw new Error(`Could not save subscription ${subscriptionId}: ${error.message}`);
    return new Response("ok", { status: 200 });
  } catch (error) {
    console.error("stripe-billing-webhook error", error);
    return new Response("error", { status: 500 });
  }
});
