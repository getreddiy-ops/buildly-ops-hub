import { supabase } from "@/integrations/supabase/client";
import { FASTTRACT_SALES_MAILTO } from "@/lib/sales";

export type PlanTier = "base" | "plus" | "premium";

export type BillingResult =
  | { kind: "redirect"; url: string }
  | { kind: "email"; url: string }
  | { kind: "error"; message: string };

/**
 * Ask the billing function for a Stripe page (checkout or the customer portal).
 * While online billing isn't switched on, it answers "email" so the owner is
 * sent to the sales inbox instead of seeing an error.
 */
export async function requestBillingPage(input: {
  action: "checkout" | "portal";
  organizationId: string;
  tier?: PlanTier;
}): Promise<BillingResult> {
  const { data, error } = await supabase.functions.invoke("billing", { body: input });
  if (!error && typeof data?.url === "string") return { kind: "redirect", url: data.url };

  const err = error as { name?: string; context?: Response; message?: string } | null;
  if (err?.name === "FunctionsFetchError" || err?.name === "FunctionsRelayError") {
    return { kind: "email", url: FASTTRACT_SALES_MAILTO };
  }
  let body: { code?: string; error?: string } | null = null;
  try {
    body = await err?.context?.clone().json();
  } catch { /* not JSON */ }
  const status = err?.context?.status ?? 0;
  if (body?.code === "billing_not_configured" || status === 404) return { kind: "email", url: FASTTRACT_SALES_MAILTO };
  return { kind: "error", message: body?.error ?? "Billing isn't available right now. Try again in a moment." };
}

/** Only follow Stripe's own hosted pages. */
export function isStripeHostedUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && (hostname === "checkout.stripe.com" || hostname === "billing.stripe.com");
  } catch {
    return false;
  }
}
