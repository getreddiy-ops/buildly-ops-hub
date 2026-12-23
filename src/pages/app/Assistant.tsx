import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { AudioLines, Bot, Check, Download, FileText, ImagePlus, Loader2, Mic, Search, Send, Sparkles, Square, Volume2, VolumeX, X } from "lucide-react";
import { generateDocumentPdf, type DocArgs } from "@/lib/generateDocumentPdf";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useVoiceRecorder, useVoiceSpeaker } from "@/hooks/useVoice";
import { toast } from "sonner";


type ToolCall = { id: string; name: string; args: any; needsApproval: boolean; voiceConfirmable?: boolean };
type ProposalStatus = "pending" | "approved" | "rejected" | "executing" | "error";
type Proposal = ToolCall & { status: ProposalStatus; error?: string; result?: string; organizationId: string; userId: string };
type AgentStep = { name: string; summary: string };

type DocAttachment = { id: string; filename: string; url: string; docType: string; title: string };

type RecordSource = { label: string; path: string; available: boolean; shown: number; total: number | null; truncated: boolean; asOf: string };

type Msg =
  | { role: "user"; content: string; images?: string[]; hidden?: boolean }
  | { role: "assistant"; content: string; proposals?: Proposal[]; documents?: DocAttachment[]; sources?: RecordSource[]; steps?: AgentStep[]; upgrade?: boolean };

type SendOpts = { hidden?: boolean; voice?: boolean; mode?: "ask" | "estimate" };

// A spoken yes or no to the approval card read back in talk mode.
const SPOKEN_YES = /^(yes|yeah|yep|yup|sure|ok(ay)?|save it|do it|go ahead|sounds good|correct)\b/i;
const SPOKEN_NO = /^(no|nope|nah|cancel|don'?t|stop|never ?mind|wait)\b/i;

// After the user finishes approving/rejecting an agent's proposals, the results are sent back
// (as a hidden message) so the agent can carry on with any remaining steps of the request.
function approvalResultsNote(proposals: Proposal[]): string {
  const lines = proposals.map((p) => {
    const title = TITLES[p.name] ?? p.name;
    if (p.status === "approved") return `- ${title}: APPLIED${p.result ? ` — ${p.result}` : ""}`;
    if (p.status === "rejected") return `- ${title}: REJECTED by the user — do not retry it unless asked`;
    return `- ${title}: FAILED — ${p.error ?? "unknown error"}`;
  });
  return [
    "Approval results (sent automatically by the app):",
    ...lines,
    "Continue my original request if steps remain (look up anything you need, then propose the next changes). If everything is done, reply with a one-line wrap-up.",
  ].join("\n");
}

const SUGGESTIONS = [
  "Give me a briefing from my recent jobs, estimates, and invoices.",
  "Who owes me money right now, and how overdue are they?",
  "Help me draft an estimate using my business pricing rules.",
  "Help me add a customer and schedule their job.",
];

const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB per image

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

type AssistantProps = { compact?: boolean; onNavigate?: (text: string) => boolean };
export default function Assistant(props: AssistantProps = {}) {
  const { activeOrg, user } = useAuth();
  return <AssistantSession key={String(user?.id) + ':' + String(activeOrg?.organization_id)} {...props} />;
}
function AssistantSession({ compact = false, onNavigate }: AssistantProps) {
  const { activeOrg, user } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const alive = useRef(true);
  const sending = useRef(false);
  const applying = useRef(new Set<string>());
  const continued = useRef(new Set<number>());
  const documentUrls = useRef<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { speak, stop: stopSpeak, speakingId, loadingId: speakLoadingId } = useVoiceSpeaker();
  // Talk mode: tap once, speak, and it sends itself when you stop talking. Answers are read aloud.
  const [talkMode, setTalkMode] = useState(false);
  const talkRef = useRef(false);
  const voiceConfirm = useRef<{ msgIdx: number; ids: string[] } | null>(null);
  const onVoiceText = useRef<(text: string) => void>(() => {});
  const handleVoiceText = useCallback((text: string) => onVoiceText.current(text), []);
  const { recording, transcribing, start: startRec, stop: stopRec } = useVoiceRecorder(handleVoiceText);


  useEffect(() => {
    alive.current = true;
    inputRef.current?.focus();
    const urls = documentUrls.current;
    return () => {
      alive.current = false;
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const onPickImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const slots = MAX_IMAGES - pendingImages.length;
    if (slots <= 0) {
      toast.error(`You can attach up to ${MAX_IMAGES} images per message.`);
      return;
    }
    const accepted: File[] = [];
    for (const f of Array.from(files).slice(0, slots)) {
      if (!f.type.startsWith("image/")) { toast.error(`${f.name} is not an image.`); continue; }
      if (f.size > MAX_IMAGE_BYTES) { toast.error(`${f.name} is larger than 8 MB.`); continue; }
      accepted.push(f);
    }
    try {
      const urls = await Promise.all(accepted.map(fileToDataUrl));
      if (alive.current) setPendingImages((prev) => [...prev, ...urls]);
    } catch {
      toast.error("Could not read one of the images.");
    }
  };

  const send = async (text?: string, opts: SendOpts = {}) => {
    const hidden = !!opts.hidden;
    const voice = !!opts.voice;
    const content = (text ?? input).trim();
    const images = hidden ? [] : pendingImages;
    if ((!content && images.length === 0) || sending.current) return;
    if (!activeOrg?.organization_id || !user) return toast.error("Choose a company before using Ask AI.");
    if (!hidden && !images.length && onNavigate?.(content)) return;
    sending.current = true;
    if (!hidden) {
      setInput("");
      setPendingImages([]);
    }
    const next: Msg[] = [
      ...messages,
      { role: "user", content: content || "(image attached)", images: images.length ? images : undefined, hidden: hidden || undefined },
    ];
    setMessages(next);
    setLoading(true);
    try {
      const apiMessages = next.slice(-40).map((m) => {
        if (m.role === "user" && m.images && m.images.length) {
          return {
            role: "user" as const,
            content: [
              { type: "text" as const, text: m.content },
              ...m.images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
            ],
          };
        }
        return { role: m.role, content: m.content };
      });
      const { getPaddleEnvironment } = await import("@/lib/paddle");
      const { data, error } = await supabase.functions.invoke("ai-assistant", {
        body: {
          messages: apiMessages,
          organizationId: activeOrg?.organization_id,
          environment: getPaddleEnvironment(),
          mode: opts.mode ?? "ask",
          voice,
          tzOffsetMinutes: new Date().getTimezoneOffset(),
        },
      });
      if (!alive.current) return;
      if (error) {
        let message = error.message ?? "Assistant failed";
        let code: string | undefined;
        const context = (error as any).context;
        if (context instanceof Response) {
          try {
            const body = await context.clone().json();
            message = body?.error ?? message;
            code = body?.code;
          } catch {
            // Keep the SDK-provided message when the response is not JSON.
          }
        }
        const wrapped = new Error(message) as Error & { code?: string };
        wrapped.code = code;
        throw wrapped;
      }
      if (data?.error) throw new Error(data.error);
      const allTools = (data.tool_calls ?? []) as ToolCall[];
      const proposals: Proposal[] = allTools
        .filter((t) => t.needsApproval && t.name !== "generate_document")
        .map((t) => ({ ...t, status: "pending" as ProposalStatus, organizationId: activeOrg.organization_id, userId: user.id }));

      // Auto-execute generate_document → produce a real PDF the user can download
      const docTools = allTools.filter((t) => t.name === "generate_document");
      const documents: DocAttachment[] = [];
      const org = activeOrg?.organization as any;
      const orgHeader = org
        ? {
            name: org.name,
            address: org.address ?? undefined,
            email: org.business_profile?.contact_email ?? undefined,
            phone: org.business_profile?.contact_phone ?? undefined,
            website: org.business_profile?.website ?? undefined,
          }
        : {};
      for (const t of docTools) {
        try {
          const { blob, filename } = generateDocumentPdf(t.args as DocArgs, orgHeader);
          const url = URL.createObjectURL(blob);
          documentUrls.current.push(url);
          documents.push({
            id: t.id,
            filename,
            url,
            docType: (t.args as DocArgs).doc_type,
            title: (t.args as DocArgs).title,
          });
        } catch (err) {
          console.error("PDF generation failed", err);
          toast.error("Could not build the PDF — please try again.");
        }
      }

      const assistantText =
        data.content?.trim() ||
        (documents.length
          ? `Your ${documents[0].docType.replace(/_/g, " ")} is ready below.`
          : proposals.length
          ? `I drafted ${proposals.length} action${proposals.length > 1 ? "s" : ""} for your approval below.`
          : "Done.");
      const steps = Array.isArray(data.steps) ? (data.steps as AgentStep[]) : undefined;
      const replyIdx = next.length;
      setMessages((m) => [...m, { role: "assistant", content: assistantText, proposals, documents, sources: data.sources, steps }]);
      setTimeout(() => inputRef.current?.focus(), 50);
      if (voice) {
        // Read the answer aloud only when the question was spoken.
        const confirmable = proposals.filter((p) => p.voiceConfirmable);
        voiceConfirm.current = confirmable.length && confirmable.length === proposals.length
          ? { msgIdx: replyIdx, ids: confirmable.map((p) => p.id) }
          : null;
        speak(`m${replyIdx}`, assistantText);
      }
    } catch (e: any) {
      if (!alive.current) return;
      const capped = e?.code === "ai_cap_reached";
      const needsPlan = e?.code === "subscription_required";
      const message = needsPlan
        ? "Start your free trial or pick a plan to use the assistant."
        : e?.message ?? "Assistant failed";
      if (!capped) toast.error(message);
      const reply = capped || needsPlan ? message : `I couldn’t complete that request: ${message} No proposed changes were applied.`;
      setMessages((m) => [...m, { role: "assistant", content: reply, upgrade: capped || needsPlan }]);
      if (voice) speak(`m${next.length}`, capped || needsPlan ? message : "Sorry, I couldn't do that just now. Try again in a minute.");
    } finally {
      sending.current = false;
      if (alive.current) setLoading(false);
    }
  };

  // Agent continuation: once every proposal in the latest batch is settled and at least one was
  // applied, hand the results back so the agent can take the next step (e.g. schedule the job
  // for the customer that was just created). Stops if the user has typed something since.
  useEffect(() => {
    if (loading || sending.current) return;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === "user") return;
      if (!m.proposals?.length) continue;
      if (continued.current.has(i)) return;
      if (m.proposals.some((p) => p.status === "pending" || p.status === "executing")) return;
      if (!m.proposals.some((p) => p.status === "approved")) return;
      continued.current.add(i);
      void send(approvalResultsNote(m.proposals), { hidden: true });
      return;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `send` is recreated every render; messages/loading drive this
  }, [messages, loading]);

  const updateProposal = (msgIdx: number, propId: string, patch: Partial<Proposal>) => {
    setMessages((all) =>
      all.map((m, i) => {
        if (i !== msgIdx || m.role !== "assistant" || !m.proposals) return m;
        return { ...m, proposals: m.proposals.map((p) => (p.id === propId ? { ...p, ...patch } : p)) };
      }),
    );
  };

  const executeProposal = async (msgIdx: number, p: Proposal) => {
    if (!activeOrg || !user || !alive.current || p.organizationId !== activeOrg.organization_id || p.userId !== user.id) return toast.error("This proposal belongs to a different session.");
    if (p.status !== "pending" || applying.current.has(p.id)) return;
    applying.current.add(p.id);
    updateProposal(msgIdx, p.id, { status: "executing" });
    try {
      const org_id = activeOrg.organization_id;
      let resultLabel = "Done";

      if (p.name === "create_lead") {
        const { error } = await supabase.from("leads").insert({
          organization_id: org_id,
          name: p.args.name,
          email: p.args.email ?? null,
          phone: p.args.phone ?? null,
          source: p.args.source ?? null,
          notes: p.args.notes ?? null,
          status: "new",
        });
        if (error) throw error;
        resultLabel = `Lead "${p.args.name}" created`;
      } else if (p.name === "create_customer") {
        const { error } = await supabase.from("customers").insert({
          organization_id: org_id,
          name: p.args.name,
          email: p.args.email ?? null,
          phone: p.args.phone ?? null,
          address: p.args.address ?? null,
          notes: p.args.notes ?? null,
        });
        if (error) throw error;
        resultLabel = `Customer "${p.args.name}" created`;
      } else if (p.name === "schedule_job") {
        const { data: custMatches, error: cErr } = await supabase
          .from("customers").select("id").eq("organization_id", org_id)
          .ilike("name", `%${String(p.args.customer_name).replace(/[\\%_]/g, "\\$&")}%`).limit(2);
        if (cErr) throw cErr;
        if ((custMatches?.length ?? 0) > 1) throw new Error("More than one record matches. Use the full, unique name or title.");
        const cust = custMatches?.[0];
        if (!cust) throw new Error(`Customer "${p.args.customer_name}" not found. Create them first.`);
        const { error } = await supabase.from("org_jobs").insert({
          organization_id: org_id,
          customer_id: cust.id,
          title: p.args.title,
          description: p.args.description ?? null,
          scheduled_start: p.args.scheduled_start ?? null,
          scheduled_end: p.args.scheduled_end ?? null,
          address: p.args.address ?? null,
          status: "scheduled",
        });
        if (error) throw error;
        resultLabel = `Job "${p.args.title}" scheduled`;
      } else if (p.name === "draft_estimate_for_customer") {
        const { data: custMatches, error: cErr } = await supabase
          .from("customers").select("id").eq("organization_id", org_id)
          .ilike("name", `%${String(p.args.customer_name).replace(/[\\%_]/g, "\\$&")}%`).limit(2);
        if (cErr) throw cErr;
        if ((custMatches?.length ?? 0) > 1) throw new Error("More than one record matches. Use the full, unique name or title.");
        const cust = custMatches?.[0];
        if (!cust) throw new Error(`Customer "${p.args.customer_name}" not found.`);
        const items = (p.args.line_items ?? []) as Array<{ description: string; quantity: number; unit_price: number }>;
        const subtotal = items.reduce((s, li) => s + (Number(li.quantity) || 0) * (Number(li.unit_price) || 0), 0);
        const tax_rate = Number(p.args.tax_rate ?? 0);
        const tax = subtotal * (tax_rate / 100);
        const total = subtotal + tax;
        const { data: est, error } = await supabase.from("estimates").insert({
          organization_id: org_id,
          customer_id: cust.id,
          title: p.args.title,
          notes: p.args.notes ?? null,
          subtotal, tax, total,
          status: "draft",
        }).select("id").single();
        if (error) throw error;
        if (items.length) {
          const rows = items.map((li) => ({
            estimate_id: est.id,
            description: li.description,
            quantity: li.quantity,
            unit_price: li.unit_price,
            total: (Number(li.quantity) || 0) * (Number(li.unit_price) || 0),
          }));
          const { error: liErr } = await supabase.from("estimate_line_items").insert(rows);
          if (liErr) throw liErr;
        }
        resultLabel = `Estimate "${p.args.title}" drafted ($${total.toFixed(2)})`;
      } else if (p.name === "update_lead") {
        const { data: leadMatches, error: lErr } = await supabase
          .from("leads").select("id").eq("organization_id", org_id)
          .ilike("name", `%${String(p.args.lead_name).replace(/[\\%_]/g, "\\$&")}%`).limit(2);
        if (lErr) throw lErr;
        if ((leadMatches?.length ?? 0) > 1) throw new Error("More than one record matches. Use the full, unique name or title.");
        const lead = leadMatches?.[0];
        if (!lead) throw new Error(`Lead "${p.args.lead_name}" not found.`);
        const patch: Record<string, unknown> = {};
        for (const k of ["name", "email", "phone", "source", "status", "notes"]) {
          if (p.args[k] !== undefined && p.args[k] !== null && p.args[k] !== "") patch[k] = p.args[k];
        }
        if (Object.keys(patch).length === 0) throw new Error("No changes provided.");
        const { error } = await supabase.from("leads").update(patch as any).eq("id", lead.id);
        if (error) throw error;
        resultLabel = `Lead "${p.args.lead_name}" updated`;
      } else if (p.name === "update_job") {
        const { data: jobMatches, error: jErr } = await supabase
          .from("org_jobs").select("id").eq("organization_id", org_id)
          .ilike("title", `%${String(p.args.job_title).replace(/[\\%_]/g, "\\$&")}%`).limit(2);
        if (jErr) throw jErr;
        if ((jobMatches?.length ?? 0) > 1) throw new Error("More than one record matches. Use the full, unique name or title.");
        const job = jobMatches?.[0];
        if (!job) throw new Error(`Job "${p.args.job_title}" not found.`);
        const patch: Record<string, unknown> = {};
        for (const k of ["title", "description", "status", "scheduled_start", "scheduled_end", "address"]) {
          if (p.args[k] !== undefined && p.args[k] !== null && p.args[k] !== "") patch[k] = p.args[k];
        }
        if (Object.keys(patch).length === 0) throw new Error("No changes provided.");
        const { error } = await supabase.from("org_jobs").update(patch as any).eq("id", job.id);
        if (error) throw error;
        resultLabel = `Job "${p.args.job_title}" updated`;
      } else if (p.name === "update_estimate") {
        const { data: estMatches, error: eErr } = await supabase
          .from("estimates").select("id, subtotal, tax, total")
          .eq("organization_id", org_id)
          .ilike("title", `%${String(p.args.estimate_title).replace(/[\\%_]/g, "\\$&")}%`).limit(2);
        if (eErr) throw eErr;
        if ((estMatches?.length ?? 0) > 1) throw new Error("More than one record matches. Use the full, unique name or title.");
        const est = estMatches?.[0];
        if (!est) throw new Error(`Estimate "${p.args.estimate_title}" not found.`);
        const patch: Record<string, unknown> = {};
        for (const k of ["title", "status", "notes"]) {
          if (p.args[k] !== undefined && p.args[k] !== null && p.args[k] !== "") patch[k] = p.args[k];
        }
        const items = p.args.line_items as
          | Array<{ description: string; quantity: number; unit_price: number }>
          | undefined;
        if (items && items.length) {
          const subtotal = items.reduce(
            (s, li) => s + (Number(li.quantity) || 0) * (Number(li.unit_price) || 0), 0,
          );
          const tax_rate = Number(p.args.tax_rate ?? 0);
          const tax = subtotal * (tax_rate / 100);
          patch.subtotal = subtotal;
          patch.tax = tax;
          patch.total = subtotal + tax;
          const { error: delErr } = await supabase
            .from("estimate_line_items").delete().eq("estimate_id", est.id);
          if (delErr) throw delErr;
          const rows = items.map((li) => ({
            estimate_id: est.id,
            description: li.description,
            quantity: li.quantity,
            unit_price: li.unit_price,
            total: (Number(li.quantity) || 0) * (Number(li.unit_price) || 0),
          }));
          const { error: liErr } = await supabase.from("estimate_line_items").insert(rows);
          if (liErr) throw liErr;
        } else if (p.args.tax_rate !== undefined) {
          const subtotal = Number(est.subtotal) || 0;
          const tax = subtotal * (Number(p.args.tax_rate) / 100);
          patch.tax = tax;
          patch.total = subtotal + tax;
        }
        if (Object.keys(patch).length === 0) throw new Error("No changes provided.");
        const { error } = await supabase.from("estimates").update(patch as any).eq("id", est.id);
        if (error) throw error;
        resultLabel = `Estimate "${p.args.estimate_title}" updated${items?.length ? ` ($${(patch.total as number).toFixed(2)})` : ""}`;
      } else {
        throw new Error(`Unknown action: ${p.name}`);
      }

      await supabase.from("ai_actions").insert({
        organization_id: org_id,
        user_id: user.id,
        action_type: p.name,
        payload: p.args,
        status: "executed",
        executed_at: new Date().toISOString(),
        result: { label: resultLabel },
      });

      if (!alive.current) return;
      updateProposal(msgIdx, p.id, { status: "approved", result: resultLabel });
      setMessages(current => [...current, { role: "assistant", content: resultLabel + "." }]);
      toast.success(resultLabel);
    } catch (e: any) {
      if (!alive.current) return;
      updateProposal(msgIdx, p.id, { status: "error", error: e?.message ?? "Failed" });
      toast.error(e?.message ?? "Failed to execute");
    }
  };

  const rejectProposal = async (msgIdx: number, p: Proposal) => {
    if (!alive.current || p.organizationId !== activeOrg?.organization_id || p.userId !== user?.id || p.status !== "pending" || applying.current.has(p.id)) return;
    updateProposal(msgIdx, p.id, { status: "rejected" });
    if (activeOrg && user) {
      await supabase.from("ai_actions").insert({
        organization_id: activeOrg.organization_id,
        user_id: user.id,
        action_type: p.name,
        payload: p.args,
        status: "rejected",
      });
    }
  };

  // Where a finished recording goes: a spoken yes/no answers the read-back; in talk mode
  // anything else is sent straight away; otherwise it lands in the text box to edit.
  onVoiceText.current = (text: string) => {
    const pending = voiceConfirm.current;
    if (pending) {
      const msg = messages[pending.msgIdx];
      const open = msg?.role === "assistant" ? (msg.proposals ?? []).filter((p) => pending.ids.includes(p.id) && p.status === "pending") : [];
      if (open.length && SPOKEN_YES.test(text.trim())) {
        voiceConfirm.current = null;
        open.forEach((p) => executeProposal(pending.msgIdx, p));
        return;
      }
      if (open.length && SPOKEN_NO.test(text.trim())) {
        voiceConfirm.current = null;
        open.forEach((p) => rejectProposal(pending.msgIdx, p));
        speak(`m${pending.msgIdx}-no`, "Okay, I didn't save it.");
        return;
      }
      voiceConfirm.current = null;
    }
    if (talkRef.current) { send(text, { voice: true }); return; }
    setInput((cur) => (cur ? `${cur} ${text}` : text));
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const startTalking = useCallback(() => {
    talkRef.current = true;
    setTalkMode(true);
    stopSpeak();
    startRec({ autoStop: true });
  }, [startRec, stopSpeak]);
  const endTalkMode = () => { talkRef.current = false; setTalkMode(false); voiceConfirm.current = null; stopRec(); stopSpeak(); };

  // In talk mode, listen again after each spoken answer finishes, so it feels like a conversation.
  const wasSpeaking = useRef(false);
  useEffect(() => {
    const speakingNow = !!speakingId || !!speakLoadingId;
    if (wasSpeaking.current && !speakingNow && talkRef.current && !loading && !recording && !transcribing) startRec({ autoStop: true });
    wasSpeaking.current = speakingNow;
  }, [speakingId, speakLoadingId, loading, recording, transcribing, startRec]);

  // Deep links: ?talk=1 (Siri shortcut, home screen) starts talk mode with a rundown;
  // ?mode=estimate&prompt=... comes from "Build with AI" on Estimates.
  const launched = useRef(false);
  useEffect(() => {
    if (launched.current || !activeOrg?.organization_id || !user) return;
    // Read the address directly so the assistant also works embedded outside the router.
    const searchParams = new URLSearchParams(window.location.search);
    const talk = searchParams.get("talk") === "1";
    const estimate = searchParams.get("mode") === "estimate";
    if (!talk && !estimate) return;
    launched.current = true;
    const prompt = (searchParams.get("prompt") ?? "").slice(0, 2000);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (talk) {
      talkRef.current = true;
      setTalkMode(true);
      send("What needs me right now?", { voice: true, hidden: true });
    } else {
      send(prompt || "Help me build an estimate. Ask me what you need: customer, address, scope and measurements.", { mode: "estimate" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrg?.organization_id, user]);

  return (
    <div className={compact ? "flex h-full min-h-0 flex-col" : "flex flex-col h-[calc(100vh-8rem)]"}>
      {talkMode && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3" role="status">
          <div className="flex items-center gap-2 text-sm">
            <AudioLines className="h-5 w-5 text-primary" />
            <span>{recording ? "Listening… just talk." : transcribing ? "Got it…" : loading ? "Working on it…" : speakingId ? "Speaking…" : "Talk mode is on."}</span>
          </div>
          <div className="flex gap-2">
            {!recording && !loading && !transcribing && <Button size="sm" onClick={startTalking}>Talk</Button>}
            <Button size="sm" variant="outline" onClick={endTalkMode}>End</Button>
          </div>
        </div>
      )}
      {!compact && (
        <PageHeader title="Talk to FastTract" description="Your business, one conversation. Review your work and approve the next step." />
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-4 pr-2">
        {messages.length === 0 && (
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-2 text-primary">
              <Sparkles className="h-5 w-5" />
              <h3 className="font-semibold">What are we getting done today?</h3>
            </div>
            <Button size="lg" className="w-full h-14 text-base gap-2" onClick={startTalking} disabled={loading || recording || transcribing}>
              <AudioLines className="h-5 w-5" /> Talk to FastTract
            </Button>
            <p className="text-sm text-muted-foreground">Ask about any customer, job, estimate, or invoice — the assistant looks things up itself and can handle multi-step requests. You review every change before it is applied.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => { setInput(s); inputRef.current?.focus(); }}
                  className="text-left text-sm p-3 rounded-md border border-border hover:border-primary hover:bg-accent transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </Card>
        )}

        {messages.map((m, i) => m.role === "user" && m.hidden ? null : (
          <div key={i} className={`flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
            {m.role === "assistant" && (
              <div className="h-8 w-8 rounded-full bg-primary/15 flex items-center justify-center flex-shrink-0">
                <Bot className="h-4 w-4 text-primary" />
              </div>
            )}
            <div className={`max-w-[85%] space-y-3 ${m.role === "user" ? "" : "flex-1"}`}>
              {m.role === "assistant" && m.steps?.length ? (
                <ul aria-label="Agent steps" className="space-y-1 text-xs text-muted-foreground">
                  {m.steps.map((step, idx) => (
                    <li key={idx} className="flex items-center gap-1.5">
                      <Search className="h-3 w-3 shrink-0" /> {step.summary}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className={`rounded-lg px-4 py-2.5 text-sm ${m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                {m.role === "assistant" ? (
                  <div className="prose prose-sm dark:prose-invert max-w-none">
                    <ReactMarkdown>{m.content}</ReactMarkdown>
                    {m.upgrade && (
                      <Button asChild size="sm" className="mt-2 not-prose">
                        <a href="/app/billing">See plans</a>
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {m.images && m.images.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {m.images.map((src, idx) => (
                          <img
                            key={idx}
                            src={src}
                            alt={`attachment ${idx + 1}`}
                            className="h-24 w-24 rounded-md object-cover border border-primary-foreground/20"
                          />
                        ))}
                      </div>
                    )}
                    {m.content && <div className="whitespace-pre-wrap">{m.content}</div>}
                  </div>
                )}
              </div>
              {m.role === "assistant" && m.content && (
                <button
                  type="button"
                  onClick={() => (speakingId === `m${i}` ? stopSpeak() : speak(`m${i}`, m.content))}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {speakLoadingId === `m${i}` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : speakingId === `m${i}` ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  {speakingId === `m${i}` ? "Stop" : "Listen"}
                </button>
              )}
              {m.role === "assistant" && m.sources?.length ? (
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p>Business records checked · up to 30 recent records per category</p>
                  <div className="flex flex-wrap gap-2">
                    {m.sources.map(source => (
                      <a key={source.path} href={source.path} className="rounded-full border px-2 py-1 hover:text-foreground">
                        {source.label}: {source.available ? `${source.shown}${source.truncated ? ` of ${source.total ?? "more"}` : ""}` : "unavailable"}
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
              {m.role === "assistant" && m.documents?.map((d) => (
                <DocumentCard key={d.id} doc={d} />
              ))}
              {m.role === "assistant" && m.proposals?.map((p) => (
                <ProposalCard
                  key={p.id}
                  proposal={p}
                  onApprove={() => executeProposal(i, p)}
                  onReject={() => rejectProposal(i, p)}
                />
              ))}
            </div>

          </div>
        ))}

        {loading && (
          <div className="flex gap-3">
            <div className="h-8 w-8 rounded-full bg-primary/15 flex items-center justify-center">
              <Bot className="h-4 w-4 text-primary" />
            </div>
            <div className="rounded-lg px-4 py-3 bg-muted flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Working on it…
            </div>
          </div>
        )}
      </div>

      {pendingImages.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {pendingImages.map((src, idx) => (
            <div key={idx} className="relative">
              <img src={src} alt={`pending ${idx + 1}`} className="h-16 w-16 rounded-md object-cover border border-border" />
              <button
                type="button"
                aria-label="Remove image"
                onClick={() => setPendingImages((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-destructive text-destructive-foreground shadow"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => { e.preventDefault(); send(); }}
        className="mt-3 flex gap-2 items-end"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            onPickImages(e.target.files);
            if (fileInputRef.current) fileInputRef.current.value = "";
          }}
        />
        <Textarea
          ref={inputRef}
          aria-label="Ask AI"
          maxLength={16000}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
          }}
          placeholder={
            recording ? "Listening…"
            : transcribing ? "Transcribing…"
            : pendingImages.length ? "Describe what to estimate (or leave blank)…"
            : "Ask the assistant, or attach a photo…"
          }
          rows={2}
          className="resize-none flex-1 min-w-0"
          disabled={loading || recording || transcribing}
        />
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="shrink-0 h-10 w-10"
          onClick={() => fileInputRef.current?.click()}
          disabled={loading || recording || transcribing || pendingImages.length >= MAX_IMAGES}
          title="Attach photo for AI to estimate"
        >
          <ImagePlus className="h-4 w-4" />
        </Button>
        {!talkMode && (
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="shrink-0 h-10 w-10"
            onClick={startTalking}
            disabled={loading || recording || transcribing}
            title="Talk mode: speak and hear answers"
            aria-label="Start talk mode"
          >
            <AudioLines className="h-4 w-4" />
          </Button>
        )}
        <Button
          type="button"
          size="icon"
          variant={recording ? "destructive" : "outline"}
          className="shrink-0 h-10 w-10"
          onClick={() => (recording ? stopRec() : startRec())}
          disabled={loading || transcribing}
          title={recording ? "Stop recording" : "Voice input"}
        >
          {transcribing ? <Loader2 className="h-4 w-4 animate-spin" /> : recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </Button>
        <Button
          type="submit"
          aria-label="Send to Ask AI"
          disabled={loading || (!input.trim() && pendingImages.length === 0) || recording || transcribing}
          size="icon"
          className="shrink-0 h-10 w-10"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>



    </div>
  );
}

const TITLES: Record<string, string> = {
  create_lead: "Create lead",
  create_customer: "Create customer",
  schedule_job: "Schedule job",
  draft_estimate_for_customer: "Draft estimate",
  update_lead: "Update lead",
  update_job: "Update job",
  update_estimate: "Update estimate",
};

function ProposalCard({ proposal, onApprove, onReject }: { proposal: Proposal; onApprove: () => void; onReject: () => void }) {
  const statusBadge = {
    pending: <Badge variant="outline">Awaiting approval</Badge>,
    approved: <Badge className="bg-green-600 hover:bg-green-600">Approved & applied</Badge>,
    rejected: <Badge variant="secondary">Rejected</Badge>,
    executing: <Badge variant="outline">Applying…</Badge>,
    error: <Badge variant="destructive">Failed</Badge>,
  }[proposal.status];

  return (
    <Card className="p-4 border-primary/40">
      <div className="flex items-center justify-between mb-3">
        <div className="font-medium text-sm flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          {TITLES[proposal.name] ?? proposal.name}
        </div>
        {statusBadge}
      </div>
      <pre className="text-xs bg-muted/50 rounded p-3 overflow-x-auto whitespace-pre-wrap">
        {JSON.stringify(proposal.args, null, 2)}
      </pre>
      {proposal.error && <p className="text-xs text-destructive mt-2">{proposal.error}</p>}
      {proposal.status === "pending" && (
        <div className="flex gap-2 mt-3">
          <Button size="sm" onClick={onApprove}>
            <Check className="h-4 w-4 mr-1" /> Approve & apply
          </Button>
          <Button size="sm" variant="ghost" onClick={onReject}>
            <X className="h-4 w-4 mr-1" /> Reject
          </Button>
        </div>
      )}
      {proposal.status === "executing" && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground mt-3">
          <Loader2 className="h-3 w-3 animate-spin" /> Applying…
        </div>
      )}
    </Card>
  );
}

function DocumentCard({ doc }: { doc: DocAttachment }) {
  return (
    <Card className="p-4 border-primary/40 bg-gradient-to-br from-accent/40 to-transparent">
      <div className="flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-md bg-primary/15 text-primary">
          <FileText className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium truncate">{doc.title}</div>
          <div className="text-xs text-muted-foreground capitalize">
            {doc.docType.replace(/_/g, " ")} · PDF
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild size="sm" variant="outline">
            <a href={doc.url} target="_blank" rel="noopener noreferrer">
              Preview
            </a>
          </Button>
          <Button asChild size="sm">
            <a href={doc.url} download={doc.filename}>
              <Download className="h-4 w-4 mr-1" /> Download
            </a>
          </Button>
        </div>
      </div>
    </Card>
  );
}
