// Learning pass for the AI assistant. An owner or office admin runs it (a nightly
// schedule can call it later). It reads only this company's own records, writes
// suggestions as unapproved ai_knowledge_entries, and never changes kept ones.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { learnFromRecords } from "../_shared/learning.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json(401, { error: "Unauthorized" });
    const { organizationId } = await req.json() as { organizationId?: string };
    if (!organizationId) return json(400, { error: "organizationId required" });

    const url = Deno.env.get("SUPABASE_URL")!;
    // Reads and writes run as the caller, so row-level security keeps it to their company.
    const db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await db.auth.getUser();
    if (!userData.user) return json(401, { error: "Unauthorized" });
    const { data: member } = await db.from("organization_members").select("role")
      .eq("organization_id", organizationId).eq("user_id", userData.user.id).maybeSingle();
    if (!member || !["owner", "admin"].includes(String(member.role))) return json(403, { error: "Forbidden" });

    const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
    const { data: estimates } = await db.from("estimates").select("id,status,subtotal,tax,total,deposit_required")
      .eq("organization_id", organizationId).gte("created_at", since).limit(2000);
    const ids = (estimates ?? []).map((e) => e.id);
    const lines: Array<Record<string, unknown>> = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await db.from("estimate_line_items").select("estimate_id,description,quantity,unit_price").in("estimate_id", ids.slice(i, i + 200)).limit(5000);
      lines.push(...(data ?? []));
    }
    const { data: invoices } = await db.from("org_invoices").select("status,issue_date,paid_at")
      .eq("organization_id", organizationId).gte("created_at", since).limit(2000);

    type LearnInput = Parameters<typeof learnFromRecords>[0];
    const suggestions = learnFromRecords({
      estimates: (estimates ?? []) as unknown as LearnInput["estimates"],
      lines: lines as unknown as LearnInput["lines"],
      invoices: (invoices ?? []) as unknown as LearnInput["invoices"],
    });

    const { data: existing } = await db.from("ai_knowledge_entries").select("id,knowledge_key,content,approved")
      .eq("organization_id", organizationId).like("knowledge_key", "learned.%").limit(500);
    const byKey = new Map((existing ?? []).map((e) => [e.knowledge_key, e]));
    let added = 0, refreshed = 0;
    for (const s of suggestions) {
      const prior = byKey.get(s.key);
      if (prior?.approved) continue; // the owner kept the old wording; they can Forget it to relearn
      if (prior && prior.content === s.content) continue;
      if (prior) {
        await db.from("ai_knowledge_entries").update({ content: s.content, metadata: { evidence: s.evidence, source: "learning_pass" } }).eq("id", prior.id);
        refreshed++;
      } else {
        await db.from("ai_knowledge_entries").insert({
          organization_id: organizationId, user_id: userData.user.id, knowledge_key: s.key, content: s.content,
          source: "learning_pass", approved: false, metadata: { evidence: s.evidence },
        });
        added++;
      }
    }
    return json(200, { suggestions: suggestions.length, added, refreshed });
  } catch (e) {
    console.error("ai-learn failed", e);
    return json(500, { error: "Learning pass failed" });
  }
});
