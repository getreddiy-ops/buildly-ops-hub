import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useSubscription } from "@/hooks/useSubscription";
import { supabase } from "@/integrations/supabase/client";
import { getPaddleEnvironment } from "@/lib/paddle";
import { FASTTRACT_BILLING_MAILTO, FASTTRACT_SALES_MAILTO } from "@/lib/sales";
import { FREE_TRIAL } from "@/lib/tiers";
import { isNativeApp } from "@/lib/native";
import { toast } from "sonner";

export default function PlanBilling() {
  const { activeOrg } = useAuth();
  const { subscription, isActive, isFreeTrial, isOwner, trial, loading, refetch } = useSubscription();
  const [starting, setStarting] = useState(false);
  const hasPaidPlan = isActive && !isFreeTrial;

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
        No card on file, so nothing is charged. Your trial ends {new Date(trial.endsAt).toLocaleDateString()} and includes {FREE_TRIAL.aiEstimates} AI estimates. To keep going after that, pick a plan and we'll set it up.
      </p>
      {isOwner && !isNativeApp() && <Button asChild><a href={FASTTRACT_SALES_MAILTO}>Pick a plan</a></Button>}
    </Card>}

    {trial.kind === "ended" && !isActive && <Card role="alert" className="space-y-2 border-amber-500/50 bg-amber-500/5 p-6">
      <h2 className="text-xl font-semibold">Your free trial has ended</h2>
      <p className="text-muted-foreground">Everything you added is saved. Pick a plan and we'll turn your company back on.</p>
      {isOwner && !isNativeApp() && <Button asChild><a href={FASTTRACT_SALES_MAILTO}>Pick a plan</a></Button>}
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
      <p className="text-muted-foreground">Basic, Pro, and Enterprise all include the AI assistant. Contact us to switch plans.</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild variant="outline"><Link to="/pricing">Compare plans</Link></Button>
        <Button asChild><a href={FASTTRACT_SALES_MAILTO}>Contact us</a></Button>
      </div>
    </Card>}
  </div>;
}
