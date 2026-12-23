import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PlanBilling from "./PlanBilling";

const { sub, request, toastError } = vi.hoisted(() => ({
  sub: { current: {} as Record<string, unknown> },
  request: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@/lib/native", () => ({ isNativeApp: () => false }));
vi.mock("@/hooks/useSubscription", () => ({ useSubscription: () => sub.current }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ activeOrg: { organization_id: "org-1", role: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock("@/lib/billing", async (orig) => ({ ...(await orig<typeof import("@/lib/billing")>()), requestBillingPage: request }));

const base = { subscription: null, isActive: false, isFreeTrial: false, isOwner: true, planEnded: false, trial: { kind: "none" }, loading: false, refetch: vi.fn() };
const assign = vi.fn();

beforeEach(() => {
  request.mockReset();
  toastError.mockReset();
  assign.mockReset();
  Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
});

describe("picking a plan", () => {
  it("sends the owner to Stripe checkout for the plan they tap", async () => {
    sub.current = { ...base, subscription: { status: "trialing", price_id: "fasttract_trial" }, isActive: true, isFreeTrial: true, trial: { kind: "active", daysLeft: 5, endsAt: "2026-12-06T00:00:00Z" } };
    request.mockResolvedValue({ kind: "redirect", url: "https://checkout.stripe.com/c/pay/cs_test_1" });
    render(<MemoryRouter><PlanBilling /></MemoryRouter>);
    expect(screen.getByText(/first charge waits until your free trial ends/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /FastTract Pro/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/cs_test_1"));
    expect(request).toHaveBeenCalledWith({ action: "checkout", organizationId: "org-1", tier: "plus" });
  });

  it("falls back to email while online billing is off", async () => {
    sub.current = { ...base, subscription: { status: "trialing", price_id: "fasttract_trial" }, isActive: true, isFreeTrial: true, trial: { kind: "active", daysLeft: 2, endsAt: "2026-12-03T00:00:00Z" } };
    request.mockResolvedValue({ kind: "email", url: "mailto:sales@example.com" });
    render(<MemoryRouter><PlanBilling /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /FastTract Basic/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("mailto:sales@example.com"));
  });

  it("never follows a non-Stripe address", async () => {
    sub.current = { ...base, subscription: { status: "canceled", price_id: "contractor_os_pro_monthly" }, planEnded: true };
    request.mockResolvedValue({ kind: "redirect", url: "https://evil.example.com/pay" });
    render(<MemoryRouter><PlanBilling /></MemoryRouter>);
    expect(screen.getByText("Your FastTract plan has ended")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /FastTract Enterprise/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(assign).not.toHaveBeenCalled();
  });

  it("lets a paying owner open Manage billing", async () => {
    sub.current = { ...base, subscription: { status: "active", price_id: "contractor_os_pro_monthly", cancel_at_period_end: false }, isActive: true };
    request.mockResolvedValue({ kind: "redirect", url: "https://billing.stripe.com/p/session/test_1" });
    render(<MemoryRouter><PlanBilling /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Manage billing" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://billing.stripe.com/p/session/test_1"));
    expect(request).toHaveBeenCalledWith({ action: "portal", organizationId: "org-1", tier: undefined });
  });
});
