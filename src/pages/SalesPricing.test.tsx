import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, describe, expect, it, vi } from "vitest";
import Pricing from "./SalesPricing";
import Billing from "./app/PlanBilling";
import { FASTTRACT_SALES_MAILTO } from "@/lib/sales";

const { refetch, rpc, subState } = vi.hoisted(() => ({
  refetch: vi.fn(),
  rpc: vi.fn(),
  subState: { subscription: null as null | { status: string }, isActive: false, isFreeTrial: false, isOwner: true, trial: { kind: "none" } as { kind: string; daysLeft?: number; endsAt?: string } },
}));
vi.mock("@/hooks/useSubscription", () => ({ useSubscription: () => ({ ...subState, loading: false, refetch }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ activeOrg: { organization_id: "org-1", role: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/lib/paddle", () => ({ getPaddleEnvironment: () => "live" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
afterEach(cleanup);

describe("FastTract sales path while checkout is paused", () => {
  afterEach(() => { subState.subscription = null; subState.trial = { kind: "none" }; subState.isActive = false; subState.isFreeTrial = false; rpc.mockReset(); });
  it("shows the plans and sends signups to contact instead of a checkout", () => {
    render(<HelmetProvider><MemoryRouter><Pricing /></MemoryRouter></HelmetProvider>);
    for (const name of ["FastTract Basic", "FastTract Pro", "FastTract Enterprise"]) expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Talk to us about this plan" })) expect(link).toHaveAttribute("href", FASTTRACT_SALES_MAILTO);
    expect(screen.getByRole("link", { name: "Start your 7-day free trial" })).toHaveAttribute("href", "/signup");
    expect(screen.getByText("$197")).toBeInTheDocument();
    expect(screen.getByText("$297")).toBeInTheDocument();
    expect(screen.getByText("$397")).toBeInTheDocument();
    expect(document.body.innerHTML).not.toMatch(/payment-link|highlevel/i);
  });
  it("lets existing customers check access and reach billing help", () => {
    render(<MemoryRouter><Billing /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Check app access" }));
    expect(refetch).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Get billing or access help" })).toHaveAttribute("href", expect.stringContaining("mailto:"));
  });
  it("starts the no-card free trial from billing for a company without one", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    render(<MemoryRouter><Billing /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Start free trial" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("start_free_trial", { p_organization_id: "org-1", p_environment: "live" }));
  });
  it("shows the days left while the trial runs", () => {
    subState.subscription = { status: "trialing" };
    subState.isActive = true;
    subState.isFreeTrial = true;
    subState.trial = { kind: "active", daysLeft: 4, endsAt: "2026-12-04T12:00:00Z" };
    render(<MemoryRouter><Billing /></MemoryRouter>);
    expect(screen.getByText("4 days left")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start free trial" })).not.toBeInTheDocument();
  });
});
