import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import ts from "typescript";
import { describe, it, expect, vi } from "vitest";

const source = readFileSync(new NodeURL("../../supabase/functions/mcp/index.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;

function server(options: { openShift?: boolean; lineFailure?: boolean; unauthorized?: boolean; anonymous?: boolean; memberships?: { organization_id: string; role: string }[] } = {}) {
  let handler!: (req: Request) => Promise<Response>;
  const calls: { table: string; method: string; query: URLSearchParams; body: any }[] = [];
  const fetcher = vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    if (url.pathname === "/auth/v1/user") return options.unauthorized
      ? Response.json({ error: "invalid token" }, { status: 401 })
      : Response.json({ id: "user-A", is_anonymous: options.anonymous ?? false });
    const table = url.pathname.split("/").pop()!;
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ table, method, query: url.searchParams, body });
    if (["jobs", "invoices", "invoice_line_items", "time_entries"].includes(table)) {
      return Response.json({ message: "Legacy schema is incompatible" }, { status: 400 });
    }
    if (table === "organization_members") return Response.json(options.memberships ?? [{ organization_id: "org-A", role: "owner" }]);
    if (table === "customers") return Response.json([{ id: "customer-A", name: "Customer A" }]);
    if (table === "org_jobs") return Response.json([{ id: "job-A", title: "Patio", ...body }]);
    if (table === "org_invoices") return Response.json([{ id: "invoice-A", number: "INV-A", status: "draft", total: 100, ...body }]);
    if (table === "org_invoice_line_items" && options.lineFailure) return Response.json({ message: "Line item rejected" }, { status: 400 });
    if (table === "contractor_time_entries") {
      return Response.json(method === "GET" ? (options.openShift ? [{ id: "shift-A", user_id: "user-B", job_id: "job-A", job_title: "Patio", clock_in: "2026-10-06T08:00:00Z" }] : []) : [{ id: "shift-A", ...body }]);
    }
    if (table === "profiles") return Response.json([{ id: "user-B", full_name: "Sam Crew" }]);
    if (table === "estimates") return Response.json(method === "GET" ? [{ id: "est-A", title: "Deck", status: "draft", total: 500 }] : [{ id: "est-A", title: "Deck", ...body }]);
    return Response.json([]);
  });
  new Function("Deno", "fetch", code)({
    env: { get: (name: string) => name === "SUPABASE_URL" ? "https://test.invalid" : "test-key" },
    serve: (fn: typeof handler) => { handler = fn; },
  }, fetcher);
  const call = async (name: string, args: Record<string, unknown>) => {
    const response = await handler(new Request("https://test.invalid/mcp", {
      method: "POST", headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ id: 1, method: "tools/call", params: { name, arguments: args } }),
    }));
    return (await response.json()).result;
  };
  return { call, calls, handler, fetcher };
}

describe("MCP authentication and business selection", () => {
  const request = (method: string, token?: string) => new Request("https://test.invalid/functions/v1/mcp", {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { name: "list_customers", arguments: {} } }),
  });
  it("publishes tool schemas to a signed-in user without reading business records", async () => {
    const s = server();
    const response = await s.handler(request("tools/list", "test-token"));
    const body = await response.json();
    expect(body.result.tools.some((tool: any) => tool.name === "list_organizations")).toBe(true);
    expect(body.result.tools.find((tool: any) => tool.name === "create_estimate").inputSchema.properties.organization_id).toBeDefined();
    expect(body.result.tools.every((tool: any) => tool.securitySchemes[0].type === "oauth2")).toBe(true);
    expect(s.calls).toHaveLength(0);
  });
  it.each(["initialize", "tools/list", "tools/call"])("asks for sign-in on %s without a token, reading nothing", async method => {
    const s = server();
    const response = await s.handler(request(method));
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain('resource_metadata="https://test.invalid/functions/v1/mcp/.well-known/oauth-protected-resource"');
    expect(response.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
    expect((await response.json()).error.code).toBe(-32001);
    expect(s.fetcher).not.toHaveBeenCalled();
  });
  it("negotiates a supported protocol version", async () => {
    const s = server();
    const ask = (version: string) => s.handler(new Request("https://test.invalid/functions/v1/mcp", {
      method: "POST", headers: { Authorization: "Bearer test-token" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: version } }),
    })).then(r => r.json());
    expect((await ask("2025-06-18")).result.protocolVersion).toBe("2025-06-18");
    expect((await ask("1999-01-01")).result.protocolVersion).toBe("2025-06-18");
  });
  it("accepts notifications and refuses a server-sent event stream", async () => {
    const s = server();
    const note = await s.handler(new Request("https://test.invalid/functions/v1/mcp", {
      method: "POST", headers: { Authorization: "Bearer test-token" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    }));
    expect(note.status).toBe(202);
    const stream = await s.handler(new Request("https://test.invalid/functions/v1/mcp", { headers: { Accept: "text/event-stream" } }));
    expect(stream.status).toBe(405);
  });
  it.each([{ unauthorized: true }, { anonymous: true }])("rejects invalid or anonymous users: %j", async options => {
    const s = server(options);
    const response = await s.handler(request("tools/call", "test-token"));
    expect(response.status).toBe(401);
    expect(s.calls).toHaveLength(0);
  });
  it("serves protected-resource metadata at the advertised location", async () => {
    const s = server();
    const response = await s.handler(new Request("https://test.invalid/functions/v1/mcp/.well-known/oauth-protected-resource"));
    expect(await response.json()).toMatchObject({ resource: "https://test.invalid/functions/v1/mcp", authorization_servers: ["https://test.invalid/auth/v1"] });
    expect(s.fetcher).not.toHaveBeenCalled();
  });
  const memberships = [{ organization_id: "org-A", role: "owner" }, { organization_id: "org-B", role: "admin" }];
  it("lists only the authenticated user's memberships", async () => {
    const s = server({ memberships });
    const result = await s.call("list_organizations", {});
    expect(result.structuredContent.organizations).toEqual(memberships);
    expect(s.calls[0].query.get("user_id")).toBe("eq.user-A");
  });
  it("refuses to guess between businesses and performs no write", async () => {
    const s = server({ memberships });
    const response = await s.handler(new Request("https://test.invalid/functions/v1/mcp", {
      method: "POST", headers: { Authorization: "Bearer test-token" },
      body: JSON.stringify({ id: 1, method: "tools/call", params: { name: "create_customer", arguments: { name: "Test", confirm: true } } }),
    }));
    expect((await response.json()).error.message).toContain("Choose a business first");
    expect(s.calls.some(c => c.method !== "GET")).toBe(false);
  });
  it("scopes a confirmed write to the explicitly selected business", async () => {
    const s = server({ memberships });
    await s.call("create_customer", { organization_id: "org-B", name: "Test", confirm: true });
    expect(s.calls.find(c => c.method === "POST")?.body.organization_id).toBe("org-B");
  });
  it("rejects a business the user does not belong to", async () => {
    const s = server({ memberships });
    const response = await s.handler(new Request("https://test.invalid/functions/v1/mcp", {
      method: "POST", headers: { Authorization: "Bearer test-token" },
      body: JSON.stringify({ id: 1, method: "tools/call", params: { name: "list_customers", arguments: { organization_id: "org-C" } } }),
    }));
    expect((await response.json()).error.message).toContain("not a member");
    expect(s.calls.filter(c => c.table !== "organization_members")).toHaveLength(0);
  });
  it("blocks workers from office writes even with confirmation", async () => {
    const s = server({ memberships: [{ organization_id: "org-A", role: "worker" }] });
    const result = await s.call("create_customer", { name: "Test", confirm: true });
    expect(result.isError).toBe(true);
    expect(s.calls.some(c => c.method !== "GET")).toBe(false);
  });
});

describe("native MCP production schema", () => {
  it("creates a job in the customer's organization only after confirmation", async () => {
    const s = server();
    await s.call("create_job", { title: "Patio" });
    expect(s.calls.some(c => c.method === "POST")).toBe(false);
    const result = await s.call("create_job", { title: "Patio", confirm: true });
    expect(result.isError).not.toBe(true);
    expect(s.calls.find(c => c.method === "POST")?.body.organization_id).toBe("org-A");
  });
  it("lists organization-scoped jobs", async () => {
    const s = server();
    const result = await s.call("list_jobs", {});
    expect(result.isError).not.toBe(true);
    expect(s.calls.find(c => c.table === "org_jobs")?.query.get("organization_id")).toBe("eq.org-A");
  });
  it("stores invoice items with the newly created native invoice", async () => {
    const s = server();
    const result = await s.call("create_invoice", { customer_id: "customer-A", line_items: [{ description: "Concrete", quantity: 1, unit_price: 100 }], confirm: true });
    expect(result.isError).not.toBe(true);
    expect(s.calls.find(c => c.table === "org_invoice_line_items")?.body[0].invoice_id).toBe("invoice-A");
  });
  it("rolls back the native invoice if its items fail", async () => {
    const s = server({ lineFailure: true });
    const result = await s.call("create_invoice", { customer_id: "customer-A", line_items: [{ description: "Concrete", quantity: 1, unit_price: 100 }], confirm: true });
    expect(result.isError).toBe(true);
    expect(s.calls.find(c => c.method === "DELETE")?.table).toBe("org_invoices");
  });
  it("clocks into native time storage and retains the job title", async () => {
    const s = server();
    const result = await s.call("clock_in", { job_id: "job-A", confirm: true });
    expect(result.isError).not.toBe(true);
    expect(s.calls.find(c => c.table === "contractor_time_entries" && c.method === "POST")?.body).toMatchObject({ organization_id: "org-A", user_id: "user-A", job_title: "Patio" });
  });
  it("clocks out without relying on a nonexistent legacy job relation", async () => {
    const s = server({ openShift: true });
    const result = await s.call("clock_out", { confirm: true });
    expect(result.isError).not.toBe(true);
    expect(result.content[0].text).toContain("Patio");
    const update = s.calls.find(c => c.method === "PATCH");
    expect(update?.table).toBe("contractor_time_entries");
    expect(update?.query.get("organization_id")).toBe("eq.org-A");
  });
});

describe("connector tools for running the business by voice", () => {
  it("updates only the supplied job fields, and only after confirmation", async () => {
    const s = server();
    const preview = await s.call("update_job", { job_id: "job-A", status: "in_progress", scheduled_start: "2026-12-15T08:00:00-08:00" });
    expect(preview.structuredContent.pending).toBe(true);
    expect(s.calls.some(c => c.method === "PATCH")).toBe(false);
    await s.call("update_job", { job_id: "job-A", status: "in_progress", scheduled_start: "2026-12-15T08:00:00-08:00", confirm: true });
    const patch = s.calls.find(c => c.method === "PATCH");
    expect(patch?.table).toBe("org_jobs");
    expect(patch?.query.get("organization_id")).toBe("eq.org-A");
    expect(patch?.body).toEqual({ status: "in_progress", scheduled_start: "2026-12-15T08:00:00-08:00" });
  });
  it("refuses an empty job update", async () => {
    const s = server();
    const result = await s.call("update_job", { job_id: "job-A", confirm: true });
    expect(result.isError).toBe(true);
    expect(s.calls.some(c => c.method === "PATCH")).toBe(false);
  });
  it("updates a customer in its own business", async () => {
    const s = server();
    await s.call("update_customer", { customer_id: "customer-A", phone: "555-0100", confirm: true });
    const patch = s.calls.find(c => c.method === "PATCH");
    expect(patch?.table).toBe("customers");
    expect(patch?.body).toEqual({ phone: "555-0100" });
  });
  it("changes an estimate's status after confirmation", async () => {
    const s = server();
    await s.call("update_estimate_status", { estimate_id: "est-A", status: "sent" });
    expect(s.calls.some(c => c.method === "PATCH")).toBe(false);
    await s.call("update_estimate_status", { estimate_id: "est-A", status: "sent", confirm: true });
    expect(s.calls.find(c => c.method === "PATCH")?.body).toEqual({ status: "sent" });
  });
  it("says who is clocked in, by name", async () => {
    const s = server({ openShift: true });
    const result = await s.call("whos_working", {});
    expect(result.structuredContent.clocked_in).toEqual([{ name: "Sam Crew", job_id: "job-A", job_title: "Patio", clock_in: "2026-10-06T08:00:00Z" }]);
  });
  it("keeps crew-wide views to owners and admins", async () => {
    const s = server({ memberships: [{ organization_id: "org-A", role: "worker" }], openShift: true });
    expect((await s.call("whos_working", {})).isError).toBe(true);
    await s.call("list_time_entries", {});
    expect(s.calls.find(c => c.table === "contractor_time_entries")?.query.get("user_id")).toBe("eq.user-A");
  });
  it("blocks workers from changing jobs", async () => {
    const s = server({ memberships: [{ organization_id: "org-A", role: "worker" }] });
    const result = await s.call("update_job", { job_id: "job-A", status: "completed", confirm: true });
    expect(result.isError).toBe(true);
    expect(s.calls.some(c => c.method !== "GET")).toBe(false);
  });
});
