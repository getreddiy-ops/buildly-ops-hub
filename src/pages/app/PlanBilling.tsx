import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useSubscription } from "@/hooks/useSubscription";
import { supabase } from "@/integrations/supabase/client";
import { getPaddleEnvironment } from "@/lib/paddle";
import { FASTTRACT_BILLING_MAILTO, FASTTRACT_SALES_MAILTO, SALES_PLANS } from "@/lib/sales";
import { FREE_TRIAL } from "@/lib/tiers";
import { isStripeHostedUrl, requestBillingPage, type PlanTier } from "@/lib/billing";
import { isNativeApp } from "@/lib/native";
import { toast } from "sonner";

const PLAN_CHOICES: { tier: PlanTier; name: string; monthly: number }[] = [
  { tier: "base", name: SALES_PLANS[0].name, monthly: SALES_PLANS[0].monthly },
  { tier: "plus", name: SALES_PLANS[1].name, monthly: SALES_PLANS[1].monthly },
  { tier: "premium", name: SALES_PLANS[2].name, monthly: SALES_PLANS[2].monthly },
];

export default function PlanBilling() {
  const { activeOrg } = useAuth();
  const { subscription, isActive, isFreeTrial, isOwner, trial, planEnded, loading, refetch } = useSubscription();
  const [starting, setStarting] = useState(false);
  const hasPaidPlan = isActive && !isFreeTrial;
  const [busy, setBusy] = useState<PlanTier | "portal" | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const checkout = searchParams.get("checkout");
    if (!checkout) return;
    if (checkout === "success") {
      toast.success("Thanks! Your plan is being set up. This page updates on its own in a moment.");
      void refetch();
    }
    const next = new URLSearchParams(searchParams);
    next.delete("checkout");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, refetch]);

  const openBilling = async (action: "checkout" | "portal", tier?: PlanTier) => {
    if (!activeOrg) return;
    setBusy(action === "portal" ? "portal" : tier ?? null);
    const result = await requestBillingPage({ action, organizationId: activeOrg.organization_id, tier });
    setBusy(null);
    if (result.kind === "error") {
      toast.error(result.message);
      return;
    }
    if (result.kind === "redirect" && !isStripeHostedUrl(result.url)) {
      toast.error("Billing isn't available right now. Try again in a moment.");
      return;
    }
    window.location.assign(result.url);
  };

  const planButtons = (note: string) => <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-3">
      {PLAN_CHOICES.map((plan) => <Button
        key={plan.tier}
        variant={plan.tier === "base" ? "default" : "outline"}
        className="h-auto flex-col items-start gap-0.5 py-3"
        disabled={busy !== null}
        onClick={() => void openBilling("checkout", plan.tier)}
      >
        <span className="flex items-center gap-2 font-semibold">
          {busy === plan.tier && <Loader2 className="h-4 w-4 animate-spin" />}
          {plan.name}
        </span>
        <span className="text-xs font-normal opacity-80">${plan.monthly}/month</span>
      </Button>)}
    </div>
    <p className="text-xs text-muted-foreground">{note}</p>
  </div>;

  const startTrial = async () => {
    if (!activeOrg) return;
    setStarting(true);
    const { error } = await supabase.rpc("start_free_trial", {
      p_organization_id: activeOrg.organization_id,
      p_environment: getPaddleEnvironment(),
    });
    setStarting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Your ${FREE_TRIAL.days}-day free trial has started.`);
    void refetch();
  };

  return <div className="space-y-6">
    <PageHeader title="Plan & billing" description="Your FastTract plan and free trial." />

    {trial.kind === "active" && <Card className="space-y-2 border-primary/40 p-6">
      <div className="flex items-center gap-2">
        <h2 className="text-xl font-semibold">Free trial</h2>
        <Badge>{trial.daysLeft === 1 ? "1 day left" : `${trial.daysLeft} days left`}</Badge>
      </div>
      <p className="text-muted-foreground">
        No card on file, so nothing is charged. Your trial ends {new Date(trial.endsAt).toLocaleDateString()} and includes {FREE_TRIAL.aiEstimates} AI estimates. To keep going after that, pick a plan.
      </p>
      {isOwner && !isNativeApp() && planButtons("Pick a plan now and your first charge waits until your free trial ends. Cancel any time.")}
    </Card>}

    {trial.kind === "ended" && !isActive && <Card role="alert" className="space-y-2 border-amber-500/50 bg-amber-500/5 p-6">
      <h2 className="text-xl font-semibold">Your free trial has ended</h2>
      <p className="text-muted-foreground">Everything you added is saved. Pick a plan and your company turns back on right away.</p>
      {isOwner && !isNativeApp() && planButtons("Billed monthly. Cancel any time.")}
    </Card>}

    {planEnded && <Card role="alert" className="space-y-2 border-amber-500/50 bg-amber-500/5 p-6">
      <h2 className="text-xl font-semibold">Your FastTract plan has ended</h2>
      <p className="text-muted-foreground">Everything you added is saved. Pick a plan and your company turns back on right away.</p>
      {isOwner && !isNativeApp() && planButtons("Billed monthly. Cancel any time.")}
    </Card>}

    {!loading && !subscription && isOwner && !isNativeApp() && <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
      <div>
        <h2 className="text-xl font-semibold">Try FastTract free for {FREE_TRIAL.days} days</h2>
        <p className="text-muted-foreground">No card needed. Includes the AI assistant and {FREE_TRIAL.aiEstimates} AI estimates.</p>
      </div>
      <Button onClick={() => void startTrial()} disabled={starting}>
        {starting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Start free trial
      </Button>
    </Card>}

    {hasPaidPlan && isOwner && !isNativeApp() && <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
      <div>
        <h2 className="text-xl font-semibold">Your plan</h2>
        <p className="text-muted-foreground">
          {subscription?.cancel_at_period_end ? "Your plan ends at the close of this billing period." : "Change your card, switch plans, see receipts or cancel."}
        </p>
      </div>
      <Button variant="outline" disabled={busy !== null} onClick={() => void openBilling("portal")}>
        {busy === "portal" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Manage billing
      </Button>
    </Card>}

    <Card className="space-y-4 p-6">
      <h2 className="text-xl font-semibold">Already a FastTract customer?</h2>
      <p className="text-muted-foreground">Your subscription stays active. For renewals, payment details, or plan changes, contact us and we'll take care of it.</p>
      {hasPaidPlan && <p className="text-sm">An active app access record is available for this company.</p>}
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" disabled={loading} onClick={() => void refetch()}>Check app access</Button>
        <Button asChild><a href={FASTTRACT_BILLING_MAILTO}>Get billing or access help</a></Button>
      </div>
    </Card>
    {!isNativeApp() && <Card className="space-y-4 p-6">
      <h2 className="text-lg font-semibold">Compare plans</h2>
      <p className="text-muted-foreground">Basic, Pro, and Enterprise all include the AI assistant.</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild variant="outline"><Link to="/pricing">Compare plans</Link></Button>
        <Button asChild><a href={FASTTRACT_SALES_MAILTO}>Contact us</a></Button>
      </div>
    </Card>}
  </div>;
}
