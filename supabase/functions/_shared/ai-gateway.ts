// Vercel AI Gateway provider for FastTract's assistant.
//
// One OpenAI-compatible endpoint, two Claude models:
//   - Haiku for quick questions ("who's on what job?")
//   - Sonnet for full estimates and anything with photos
// Every request asks the gateway for zero data retention and no prompt training,
// so customer records sent to the model are not kept or trained on by providers.
//
// Runtime-agnostic (no Deno or npm imports) so it can be unit tested.

export const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
export const QUICK_MODEL = "anthropic/claude-haiku-5.5";
export const ESTIMATE_MODEL = "anthropic/claude-sonnet-5.5";

/** "ask" is a quick question; "estimate" is a full AI estimate (counts toward the plan's cap). */
export type AiMode = "ask" | "estimate";

type AnyMessage = { role?: string; content?: unknown };

/** True when any user message carries a photo (OpenAI image_url content parts). */
export function hasImages(messages: AnyMessage[]): boolean {
  return messages.some((m) => Array.isArray(m.content) &&
    m.content.some((p) => p && typeof p === "object" && (p as { type?: string }).type === "image_url"));
}

export function pickModel(opts: { mode: AiMode; messages: AnyMessage[] }): string {
  return opts.mode === "estimate" || hasImages(opts.messages) ? ESTIMATE_MODEL : QUICK_MODEL;
}

/** The chat/completions body, with the gateway's privacy controls always on. */
export function gatewayBody(opts: {
  model: string;
  messages: unknown[];
  tools?: unknown[];
  allowTools: boolean;
  orgTag?: string;
  safetyIdentifier?: string;
  maxTokens?: number;
}): Record<string, unknown> {
  const gateway: Record<string, unknown> = {
    zeroDataRetention: true,
    disallowPromptTraining: true,
    tags: ["fasttract", "assistant", ...(opts.orgTag ? [opts.orgTag] : [])],
  };
  if (opts.safetyIdentifier) gateway.safetyIdentifier = opts.safetyIdentifier.slice(0, 64);
  return {
    model: opts.model,
    messages: opts.messages,
    ...(opts.tools?.length ? { tools: opts.tools, tool_choice: opts.allowTools ? "auto" : "none" } : {}),
    max_tokens: opts.maxTokens ?? (opts.model === ESTIMATE_MODEL ? 4096 : 1500),
    providerOptions: { gateway },
  };
}

/** Errors the app can act on, mapped from gateway HTTP status. */
export class GatewayError extends Error {
  constructor(public status: number, public code: "rate_limited" | "out_of_credit" | "not_configured" | "provider_failed") {
    super("AI provider request failed");
  }
}

export function gatewayErrorFor(status: number): GatewayError {
  if (status === 401 || status === 403) return new GatewayError(503, "not_configured");
  if (status === 402) return new GatewayError(402, "out_of_credit");
  if (status === 429) return new GatewayError(429, "rate_limited");
  return new GatewayError(502, "provider_failed");
}

/** SHA-256 of a user id, so providers can isolate abuse to one user without seeing who it is. */
export async function opaqueId(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("fasttract:" + value)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function callGateway(apiKey: string, body: Record<string, unknown>, timeoutMs = 45_000, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(GATEWAY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw gatewayErrorFor(res.status);
  const data = await res.json();
  return { message: data.choices?.[0]?.message ?? {}, usage: data.usage, model: String(data.model ?? body.model) };
}
