// Single source of truth for FastTract subscription tiers.
// price_id values come from Paddle (created via create_product).

export type Tier = "base" | "plus" | "premium";

export const TIERS: Record<Tier, { name: string; price: number; priceId: string; productId: string }> = {
  base: {
    name: "FastTract",
    price: 197,
    priceId: "contractor_os_pro_monthly",
    productId: "contractor_os_pro",
  },
  plus: {
    name: "FastTract Plus",
    price: 297,
    priceId: "contractor_os_plus_monthly",
    productId: "contractor_os_plus",
  },
  premium: {
    name: "FastTract Premium",
    price: 397,
    priceId: "contractor_os_premium_monthly",
    productId: "contractor_os_premium",
  },
};

// The 7-day free trial (no card). It unlocks the core plan's features; the AI
// assistant applies trial limits (5 AI estimates, 50 questions) server-side.
export const FREE_TRIAL = { priceId: "fasttract_trial", days: 7, aiEstimates: 5 } as const;

export function isFreeTrialPrice(priceId: string | null | undefined): boolean {
  return priceId === FREE_TRIAL.priceId;
}

export function tierFromPriceId(priceId: string | null | undefined): Tier | null {
  if (!priceId) return null;
  if (isFreeTrialPrice(priceId)) return "base";
  if (priceId === TIERS.premium.priceId || priceId === TIERS.premium.productId) return "premium";
  if (priceId === TIERS.plus.priceId || priceId === TIERS.plus.productId) return "plus";
  if (priceId === TIERS.base.priceId || priceId === TIERS.base.productId) return "base";
  return null;
}

// Feature gates.
// Every plan includes Ask AI (decided Nov 30); plans differ in monthly AI estimate limits.
export function hasAssistant(tier: Tier | null): boolean {
  return tier !== null;
}
export function hasPhoneAssistant(tier: Tier | null): boolean {
  return tier === "premium";
}
