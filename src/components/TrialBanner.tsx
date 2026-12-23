import { Link } from "react-router-dom";
import { Clock, Lock } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isNativeApp } from "@/lib/native";
import { FREE_TRIAL } from "@/lib/tiers";

/** Thin bar across the app while the no-card free trial runs. */
export function TrialBanner() {
  const { trial, isOwner } = useSubscription();
  if (trial.kind !== "active") return null;
  const days = trial.daysLeft === 1 ? "1 day" : `${trial.daysLeft} days`;
  return (
    <div role="status" className="w-full border-b border-primary/30 bg-primary/10 px-4 py-2 text-center text-sm">
      <Clock className="mr-2 inline h-4 w-4 align-text-bottom text-primary" />
      Free trial: {days} left, no card on file.
      {isOwner && !isNativeApp() && (
        <>
          {" "}
          <Link to="/app/billing" className="font-medium underline">
            Pick a plan
          </Link>{" "}
          any time to keep going.
        </>
      )}
    </div>
  );
}

/** Paths that stay open after the trial ends, so the owner can pay or change settings. */
export function isOpenAfterTrial(pathname: string) {
  return pathname.startsWith("/app/billing") || pathname.startsWith("/app/settings");
}

/** Shown in place of a page once the free trial or a paid plan has ended. */
export function TrialEndedNotice() {
  const { isOwner, planEnded } = useSubscription();
  return (
    <div className="p-6">
      <Card className="mx-auto max-w-xl p-10 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Lock className="h-6 w-6 text-primary" />
        </div>
        <h2 className="text-2xl font-semibold">{planEnded ? "Your FastTract plan has ended" : "Your free trial has ended"}</h2>
        <p className="mt-2 text-muted-foreground">
          Everything you added is saved. {isOwner
            ? "Pick a plan to pick up right where you left off."
            : "Ask your company owner to pick a plan to keep using FastTract."}
        </p>
        {isOwner && !isNativeApp() && (
          <Button asChild className="mt-6">
            <Link to="/app/billing">Pick a plan</Link>
          </Button>
        )}
        {!planEnded && (
          <p className="mt-4 text-xs text-muted-foreground">
            The trial lasted {FREE_TRIAL.days} days and included {FREE_TRIAL.aiEstimates} AI estimates.
          </p>
        )}
      </Card>
    </div>
  );
}
