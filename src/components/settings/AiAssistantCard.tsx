import { useCallback, useEffect, useState } from "react";
import { Bot, Check, Loader2, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

type Learned = { id: string; knowledge_key: string; content: string; approved: boolean; metadata: { evidence?: string } | null; updated_at: string };
type Activity = {
  id: string; created_at: string; model: string | null; status: string | null;
  metadata: { kind?: string; voice?: boolean; steps?: Array<{ summary: string }>; proposed?: string[]; error?: string } | null;
};

const ACTION_NAMES: Record<string, string> = {
  create_lead: "new lead", create_customer: "new customer", schedule_job: "schedule a job",
  draft_estimate_for_customer: "draft an estimate", update_lead: "update a lead", update_job: "update a job",
  update_estimate: "update an estimate", generate_document: "make a document",
};

/** Owner view of the assistant: what it has learned (Keep or Ignore) and what it did (last 90 days). */
export function AiAssistantCard() {
  const { activeOrg } = useAuth();
  const orgId = activeOrg?.organization_id;
  const canManage = activeOrg?.role === "owner" || activeOrg?.role === "admin";
  const [learned, setLearned] = useState<Learned[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [learning, setLearning] = useState(false);

  const load = useCallback(async () => {
    if (!orgId || !canManage) return;
    setLoading(true);
    const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const [k, a] = await Promise.all([
      supabase.from("ai_knowledge_entries").select("id,knowledge_key,content,approved,metadata,updated_at")
        .eq("organization_id", orgId).like("knowledge_key", "learned.%").order("updated_at", { ascending: false }).limit(50),
      supabase.from("ai_usage").select("id,created_at,model,status,metadata")
        .eq("organization_id", orgId).eq("function_name", "ai-assistant").gte("created_at", since)
        .order("created_at", { ascending: false }).limit(100),
    ]);
    setLearned((k.data ?? []) as unknown as Learned[]);
    setActivity((a.data ?? []) as unknown as Activity[]);
    setLoading(false);
  }, [orgId, canManage]);
  useEffect(() => { load(); }, [load]);

  if (!canManage) return null;

  const decide = async (item: Learned, keep: boolean) => {
    setBusy(item.id);
    const { error } = keep
      ? await supabase.from("ai_knowledge_entries").update({ approved: true }).eq("id", item.id)
      : await supabase.from("ai_knowledge_entries").delete().eq("id", item.id);
    setBusy(null);
    if (error) return toast.error("Couldn't save that. Try again.");
    setLearned((cur) => keep ? cur.map((l) => l.id === item.id ? { ...l, approved: true } : l) : cur.filter((l) => l.id !== item.id));
  };

  const waiting = learned.filter((l) => !l.approved);
  const runLearning = async () => {
    setLearning(true);
    const { data, error } = await supabase.functions.invoke("ai-learn", { body: { organizationId: orgId } });
    setLearning(false);
    if (error) return toast.error("Couldn't look through your records just now.");
    toast.success(data?.added || data?.refreshed ? "New suggestions are ready for you to keep or ignore." : "Nothing new to suggest yet.");
    load();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Bot className="h-5 w-5" /> AI assistant</CardTitle>
        <CardDescription>What the assistant has learned about how you work, and everything it did in the last 90 days. It only uses what you keep.</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : (
          <Tabs defaultValue={waiting.length ? "learned" : "activity"}>
            <TabsList>
              <TabsTrigger value="learned">What I've learned{waiting.length ? ` (${waiting.length} new)` : ""}</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>
            <TabsContent value="learned" className="space-y-2 pt-2">
              <Button size="sm" variant="outline" onClick={runLearning} disabled={learning}>
                {learning && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Learn from my records
              </Button>
              {learned.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet. As you send estimates and invoices, the assistant will suggest things it noticed, like your usual markup, for you to keep or ignore.</p>}
              {learned.map((l) => (
                <div key={l.id} className="flex items-start justify-between gap-3 rounded-md border border-border p-3">
                  <div className="min-w-0 text-sm">
                    <p>{l.content}</p>
                    {l.metadata?.evidence && <p className="mt-1 text-xs text-muted-foreground">Based on {l.metadata.evidence}</p>}
                  </div>
                  {l.approved ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant="secondary">Kept</Badge>
                      <Button size="sm" variant="ghost" disabled={busy === l.id} onClick={() => decide(l, false)}>Forget</Button>
                    </div>
                  ) : (
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" disabled={busy === l.id} onClick={() => decide(l, true)}><Check className="mr-1 h-4 w-4" />Keep</Button>
                      <Button size="sm" variant="ghost" disabled={busy === l.id} onClick={() => decide(l, false)}><X className="mr-1 h-4 w-4" />Ignore</Button>
                    </div>
                  )}
                </div>
              ))}
            </TabsContent>
            <TabsContent value="activity" className="pt-2">
              {activity.length === 0 && <p className="text-sm text-muted-foreground">No assistant activity in the last 90 days.</p>}
              <ul className="divide-y divide-border text-sm">
                {activity.map((a) => {
                  const m = a.metadata ?? {};
                  const looked = (m.steps ?? []).map((s) => s.summary);
                  const proposed = (m.proposed ?? []).map((p) => ACTION_NAMES[p] ?? p);
                  return (
                    <li key={a.id} className="py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground">{new Date(a.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
                        <Badge variant="outline">{m.kind === "estimate" ? "AI estimate" : "Question"}</Badge>
                        {m.voice && <Badge variant="outline">Voice</Badge>}
                        {a.status === "error" && <Badge variant="destructive">Didn't finish</Badge>}
                      </div>
                      {looked.length > 0 && <p className="mt-1">Looked at: {looked.join("; ")}</p>}
                      {proposed.length > 0 && <p className="mt-1">Suggested: {proposed.join(", ")} (waits for approval)</p>}
                    </li>
                  );
                })}
              </ul>
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}
