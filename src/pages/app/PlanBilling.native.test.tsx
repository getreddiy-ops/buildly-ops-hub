import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Billing from "./PlanBilling";
const { native } = vi.hoisted(() => ({ native: vi.fn() }));
vi.mock("@/lib/native", () => ({ isNativeApp: native }));
vi.mock("@/hooks/useSubscription", () => ({ useSubscription: () => ({ subscription: { status: "active" }, isActive: true, isFreeTrial: false, isOwner: true, trial: { kind: "none" }, loading: false, refetch: vi.fn() }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ activeOrg: { organization_id: "org-1", role: "owner" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
describe("native subscription screen", () => {
  it("shows existing access without a purchase link", () => {
    native.mockReturnValue(true);
    render(<MemoryRouter><Billing /></MemoryRouter>);
    expect(screen.getByText(/active app access record/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Contact us" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Compare plans" })).not.toBeInTheDocument();
  });
  it("shows the sign-up contact on the web", () => {
    native.mockReturnValue(false);
    render(<MemoryRouter><Billing /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Contact us" })).toBeInTheDocument();
  });
});
