// FastTract plan billing: start a Stripe Checkout for a plan, or open the
// Stripe customer portal to change a card, switch plans or cancel.
// Only the company's owner can do either. Until STRIPE_SECRET_KEY is set the
// function answers 503 billing_not_configured and the app falls back to email.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireAuthedUser } from "../_shared/require-user.ts";
import {
  BILLING_PLANS,
  billingEnvForKey,
  checkoutParams,
  isStripeId,
  parseTier,
  trialEndForCheckout,
} from "../_shared/stripe-billing.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const APP_URL = Deno.env.get("FASTTRACT_APP_URL") || "https://app.fasttract.org";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

async function stripePost(path: string, params: URLSearchParams) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(data?.error?.message ?? `Stripe request failed (${response.status})`);
  return data;
}

/** Only send the app back to a known FastTract address. */
function returnBase(origin: string | null) {
  if (!origin) return APP_URL;
  try {
    const url = new URL(origin);
    const host = url.hostname;
    const allowed = host === "app.fasttract.org" || host === "fasttract-app.vercel.app" ||
      (host.endsWith(".vercel.app") && host.includes("-morgan-lynchmarccos-projects")) ||
      host === "localhost";
    return allowed ? url.origin : APP_URL;
  } catch {
    return APP_URL;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = requireAuthedUser(req);
  if (!auth.ok) return auth.response;
  if (!STRIPE_SECRET_KEY) {
    return json({ code: "billing_not_configured", error: "Online billing isn't switched on yet." }, 503);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action === "portal" ? "portal" : "checkout";
    const organizationId = String(body.organizationId ?? "").trim();
    if (!organizationId) return json({ error: "Pick a company first." }, 400);

    // Who is calling, checked against the database rather than the token alone.
    const userClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization")! } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) return json({ error: "Please sign in again." }, 401);
    const user = userData.user;

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: member, error: memberError } = await admin
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (memberError) throw memberError;
    if (!member || member.role !== "owner") {
      return json({ error: "Only the company owner can change the plan." }, 403);
    }

    const env = billingEnvForKey(STRIPE_SECRET_KEY);
    const { data: rows, error: rowsError } = await admin
      .from("subscriptions")
      .select("paddle_customer_id,paddle_subscription_id,price_id,status,current_period_end,created_at")
      .eq("organization_id", organizationId)
      .eq("environment", env)
      .order("created_at", { ascending: false })
      .limit(10);
    if (rowsError) throw rowsError;
    const latest = rows?.[0] ?? null;
    const customerId = rows?.find((r) => isStripeId(r.paddle_customer_id, "cus_"))?.paddle_customer_id ?? null;
    const base = returnBase(req.headers.get("Origin"));

    if (action === "portal") {
      if (!customerId) return json({ error: "There's no card on file for this company yet." }, 409);
      const session = await stripePost("billing_portal/sessions", new URLSearchParams({
        customer: customerId,
        return_url: `${base}/app/billing`,
      }));
      return json({ url: session.url });
    }

    const tier = parseTier(body.tier);
    if (!tier) return json({ error: "Pick a plan." }, 400);
    const live = rows?.find((r) =>
      isStripeId(r.paddle_subscription_id, "sub_") && ["active", "trialing", "past_due"].includes(r.status)
    );
    if (live) {
      return json({ code: "already_subscribed", error: "This company already has a plan. Use Manage billing to change it." }, 409);
    }

    const plan = BILLING_PLANS[tier];
    const session = await stripePost("checkout/sessions", checkoutParams({
      tier,
      organizationId,
      userId: user.id,
      email: user.email ?? null,
      customerId,
      stripePriceId: Deno.env.get(plan.stripePriceEnv) || null,
      trialEnd: trialEndForCheckout(latest),
      appUrl: base,
    }));
    return json({ url: session.url });
  } catch (error) {
    console.error("billing error", error);
    return json({ error: error instanceof Error ? error.message : "Billing failed" }, 500);
  }
});
