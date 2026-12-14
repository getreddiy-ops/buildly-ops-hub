import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, CheckCircle2, Circle, FileText, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { buildChecklist, checklistComplete, type SetupFacts } from "@/lib/onboarding-checklist";

const dismissKey = (orgId: string) => `fasttract-get-started-dismissed-${orgId}`;

function readDismissed(orgId: string) {
  try {
    return localStorage.getItem(dismissKey(orgId)) === "1";
  } catch {
    return false;
  }
}

/**
 * Home screen card for new companies: a "build your first estimate" panel
 * until one is sent, then a short checklist of the remaining setup steps.
 * Hides itself once every required step is done, or when the owner hides it.
 */
export function GetStartedCard({ orgId, justFinishedSetup }: { orgId: string; justFinishedSetup: boolean }) {
  const [facts, setFacts] = useState<SetupFacts | null>(null);
  const [dismissed, setDismissed] = useState(() => readDismissed(orgId));

  useEffect(() => {
    setDismissed(readDismissed(orgId));
    let cancelled = false;
    (async () => {
      const [orgRes, estimatesRes, sentRes, customersRes, jobsRes, membersRes, qbRes] = await Promise.all([
        supabase.from("organizations").select("logo_url,stripe_charges_enabled").eq("id", orgId).maybeSingle(),
        supabase.from("estimates").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
        supabase.from("estimates").select("id", { count: "exact", head: true }).eq("organization_id", orgId)
          .in("status", ["sent", "approved"]),
        supabase.from("customers").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
        supabase.from("org_jobs").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
        supabase.from("organization_members").select("user_id", { count: "exact", head: true }).eq("organization_id", orgId),
        supabase.from("quickbooks_connections").select("organization_id", { count: "exact", head: true }).eq("organization_id", orgId),
      ]);
      if (cancelled) return;
      setFacts({
        hasLogo: Boolean(orgRes.data?.logo_url),
        estimateCount: estimatesRes.count ?? 0,
        sentEstimateCount: sentRes.count ?? 0,
        customerCount: customersRes.count ?? 0,
        jobCount: jobsRes.count ?? 0,
        memberCount: membersRes.count ?? 1,
        paymentsOn: Boolean(orgRes.data?.stripe_charges_enabled),
        quickbooksConnected: (qbRes.count ?? 0) > 0,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  if (!facts || dismissed || checklistComplete(facts)) return null;

  const items = buildChecklist(facts);
  const doneCount = items.filter((item) => item.done && !item.optional).length;
  const requiredCount = items.filter((item) => !item.optional).length;
  const needsFirstEstimate = facts.sentEstimateCount === 0;

  const hide = () => {
    try {
      localStorage.setItem(dismissKey(orgId), "1");
    } catch {
      // Private browsing: hiding just won't stick after a reload.
    }
    setDismissed(true);
  };

  return (
    <Card className="relative overflow-hidden border-primary/30 p-5" data-testid="get-started-card">
      <button
        type="button"
        onClick={hide}
        className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
        aria-label="Hide setup checklist"
      >
        <X className="h-4 w-4" />
      </button>

      {needsFirstEstimate && (
        <div className="mb-5" data-testid="first-estimate-panel">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            {justFinishedSetup ? "Your workspace is ready" : "Next step"}
          </p>
          <h2 className="mt-1 text-xl font-semibold">Let's build your first estimate</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {facts.estimateCount > 0
              ? "You have a draft started. Finish it and send it to a customer, or to yourself as a test."
              : "Most contractors send their first one in under 10 minutes."}
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Button asChild size="lg" className="h-auto justify-start py-3">
              <Link to="/app/estimates?start=photo">
                <Camera className="h-5 w-5" />
                <span className="text-left">
                  <span className="block font-semibold">Snap a job photo</span>
                  <span className="block text-xs font-normal opacity-80">We draft the line items for you</span>
                </span>
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-auto justify-start py-3">
              <Link to={facts.estimateCount > 0 ? "/app/estimates" : "/app/estimates?start=new"}>
                <FileText className="h-5 w-5" />
                <span className="text-left">
                  <span className="block font-semibold">{facts.estimateCount > 0 ? "Open my estimates" : "Type it in"}</span>
                  <span className="block text-xs font-normal opacity-80">
                    {facts.estimateCount > 0 ? "Pick up your draft" : "Add the job and your prices"}
                  </span>
                </span>
              </Link>
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-baseline justify-between gap-3 pr-6">
        <h3 className="text-base font-semibold">Get set up</h3>
        <span className="text-xs text-muted-foreground tabular-nums">{doneCount} of {requiredCount} done</span>
      </div>
      <ul className="mt-3 grid gap-1 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              to={item.to}
              className="flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors hover:bg-secondary/50"
            >
              {item.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-label="Done" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Not done yet" />
              )}
              <span className={item.done ? "text-muted-foreground line-through" : ""}>{item.label}</span>
              {item.optional && <span className="text-xs text-muted-foreground">(optional)</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
