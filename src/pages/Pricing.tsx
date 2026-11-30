import { Link, useNavigate } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Check, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { usePaddleCheckout } from "@/hooks/usePaddleCheckout";
import { useSubscription } from "@/hooks/useSubscription";
import { toast } from "sonner";
import { TIERS, type Tier } from "@/lib/tiers";
import { cn } from "@/lib/utils";
import { SEO } from "@/components/SEO";

type PlanDef = {
  tier: Tier;
  tagline: string;
  features: string[];
  highlight?: boolean;
};

const PLANS: PlanDef[] = [
  {
    tier: "base",
    tagline: "Run your contractor operations from one connected workspace. No AI provider required.",
    features: [
      "Leads, customers & estimates",
      "Jobs, scheduling & crew management",
      "GPS-verified time tracking",
      "Boss-approved hours & job costing",
      "Mobile field app",
      "Unlimited crew members",
    ],
  },
];

export default function Pricing() {
  const { user, activeOrg } = useAuth();
  const navigate = useNavigate();
  const { openCheckout, loading } = usePaddleCheckout();
  const { isActive, subscription } = useSubscription();

  const onCta = async (tier: Tier) => {
    if (!user) { navigate("/signup"); return; }
    if (!activeOrg) { navigate("/onboarding"); return; }
    // Active plans and trials are managed from Billing, and a company with no trial yet starts it there (no card).
    if (isActive || !subscription) { navigate("/app/billing"); return; }
    if (activeOrg.role !== "owner") {
      toast.error("Only the organization owner can subscribe.");
      return;
    }
    try {
      await openCheckout({
        priceId: TIERS[tier].priceId,
        customerEmail: user.email ?? undefined,
        customData: { userId: user.id, orgId: activeOrg.organization_id },
        displayMode: "overlay",
        successUrl: `${window.location.origin}/app/billing?checkout=success`,
      });
    } catch {
      // usePaddleCheckout already surfaced a toast with the real message.
    }
  };

  const productLd = [TIERS.base].map((t) => ({
    "@context": "https://schema.org",
    "@type": "Product",
    name: `FastTract — ${t.name}`,
    description: `FastTract ${t.name} plan at $${t.price}/month.`,
    brand: { "@type": "Brand", name: "FastTract" },
    offers: {
      "@type": "Offer",
      price: String(t.price),
      priceCurrency: "USD",
      url: "https://fasttract.org/pricing",
      availability: "https://schema.org/InStock",
    },
  }));

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Pricing — FastTract"
        description="FastTract's core Contractor OS plan connects leads, estimates, jobs, scheduling, crew time, invoices, and job costing. AI is optional and not required."
        path="/pricing"
        jsonLd={productLd}
      />
      <header className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
        <Logo />
        <Button variant="ghost" asChild><Link to="/">Back</Link></Button>
      </header>
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-12 text-center">
          <h1 className="text-4xl font-semibold tracking-tight">One plan for your contractor operations.</h1>
          <p className="mt-3 text-muted-foreground">Try FastTract free for 7 days. Billed monthly per company. Cancel anytime.</p>
          <p className="mt-1 text-xs text-muted-foreground">No card needed · Includes 5 AI estimates</p>
        </div>
        <h2 className="mb-2 text-center text-xl font-medium tracking-tight">FastTract Core</h2>
        <p className="mb-6 text-center text-sm text-muted-foreground">Every plan includes the built-in AI assistant, with a monthly limit on AI estimates.</p>
        <div className="mx-auto grid max-w-xl gap-6">
          {PLANS.map((plan) => {
            const t = TIERS[plan.tier];
            return (
              <div
                key={plan.tier}
                className={cn(
                  "flex flex-col rounded-xl border bg-card p-8 shadow-card",
                  plan.highlight && "border-primary ring-1 ring-primary",
                )}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
                    {t.name}
                  </h3>
                  {plan.highlight && (
                    <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                      Popular
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-2">
                  <span className="text-5xl font-semibold">${t.price}</span>
                  <span className="text-sm text-muted-foreground">/ mo</span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{plan.tagline}</p>
                <ul className="mt-6 space-y-3">
                  {plan.features.map((f) => (
                    <li key={f} className="flex gap-2 text-sm">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-8 w-full"
                  size="lg"
                  variant={plan.highlight ? "default" : "outline"}
                  onClick={() => onCta(plan.tier)}
                  disabled={loading}
                >
                  {loading ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Opening checkout…</>
                  ) : "Start 7-day free trial"}
                </Button>
              </div>
            );
          })}
        </div>

      </section>

      <footer className="mt-20 border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
          <div>© {new Date().getFullYear()} Lynchmarc LLC · FastTract</div>
          <nav className="flex flex-wrap items-center gap-4">
            <Link to="/terms" className="hover:text-foreground">Terms of Service</Link>
            <Link to="/privacy" className="hover:text-foreground">Privacy Notice</Link>
            <Link to="/refunds" className="hover:text-foreground">Refund Policy</Link>
            <Link to="/contact" className="hover:text-foreground">Contact</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
