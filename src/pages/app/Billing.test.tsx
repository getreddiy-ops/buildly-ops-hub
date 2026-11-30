import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Billing from "./Billing";

type MockSubscription = {
  status: string;
  current_period_end: string | null;
  cancel_at_period_end?: boolean;
  price_id?: string;
};

type MockTrial =
  | { kind: "none" }
  | { kind: "active"; daysLeft: number; endsAt: string }
  | { kind: "ended"; endedAt: string | null };

const {
  openCheckout,
  refetch,
  invoke,
  rpc,
  trackTrialStart,
  toastSuccess,
  subscriptionState,
} = vi.hoisted(() => ({
  openCheckout: vi.fn(),
  refetch: vi.fn(),
  invoke: vi.fn(),
  rpc: vi.fn(),
  trackTrialStart: vi.fn(),
  toastSuccess: vi.fn(),
  subscriptionState: {
    subscription: null as MockSubscription | null,
    isActive: false,
    isPastDue: false,
    isOwner: true,
    tier: null as "base" | "plus" | "premium" | null,
    trial: { kind: "none" } as MockTrial,
    isFreeTrial: false,
    loading: false,
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "user-1", email: "owner@example.com" },
    activeOrg: { organization_id: "org-1", role: "owner" },
  }),
}));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ ...subscriptionState, refetch }),
}));
vi.mock("@/hooks/usePaddleCheckout", () => ({
  usePaddleCheckout: () => ({ openCheckout, loading: false }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke }, rpc },
}));
vi.mock("@/lib/paddle", () => ({ getPaddleEnvironment: () => "live" }));
vi.mock("@/lib/gtag", () => ({ trackTrialStart }));
vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: vi.fn() },
}));
vi.mock("@/components/PageHeader", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

describe("Billing checkout activation", () => {
  beforeEach(() => {
    subscriptionState.subscription = null;
    subscriptionState.isActive = false;
    subscriptionState.isPastDue = false;
    subscriptionState.isOwner = true;
    subscriptionState.tier = null;
    subscriptionState.loading = false;
    subscriptionState.trial = { kind: "none" };
    subscriptionState.isFreeTrial = false;
    openCheckout.mockReset();
    rpc.mockReset();
    refetch.mockReset();
    invoke.mockReset();
    trackTrialStart.mockReset();
    toastSuccess.mockReset();
  });

  it("waits for verified entitlement before claiming checkout activated", async () => {
    const view = render(
      <MemoryRouter initialEntries={["/app/billing?checkout=success"]}>
        <Billing />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("status")).toHaveTextContent(/activating your subscription/i);
    expect(toastSuccess).not.toHaveBeenCalled();

    subscriptionState.subscription = {
      status: "trialing",
      current_period_end: "2026-08-20T12:00:00Z",
    };
    subscriptionState.isActive = true;
    subscriptionState.tier = "base";
    view.rerender(
      <MemoryRouter initialEntries={["/app/billing"]}>
        <Billing />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(toastSuccess).toHaveBeenCalledWith(
        "Subscription activated — your plan is ready.",
      );
    });
    expect(trackTrialStart).toHaveBeenCalledTimes(1);
  });

  it("sends an existing subscriber to management instead of opening a second checkout", async () => {
    subscriptionState.subscription = {
      status: "active",
      current_period_end: "2026-08-20T12:00:00Z",
    };
    subscriptionState.isActive = true;
    subscriptionState.tier = "base";
    invoke.mockResolvedValue({ data: { url: "https://customer-portal.paddle.com/session" }, error: null });
    const openWindow = vi.spyOn(window, "open").mockImplementation(() => null);

    render(
      <MemoryRouter initialEntries={["/app/billing"]}>
        <Billing />
      </MemoryRouter>,
    );
    const upgradeButtons = screen.getAllByRole("button", { name: /manage upgrade/i });
    expect(upgradeButtons).toHaveLength(2);
    fireEvent.click(upgradeButtons[0]);

    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    expect(openCheckout).not.toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith(
      "https://customer-portal.paddle.com/session",
      "_blank",
      "noopener,noreferrer",
    );
    openWindow.mockRestore();
  });

  it("offers new customers only the FastTract core checkout", async () => {
    openCheckout.mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/app/billing"]}>
        <Billing />
      </MemoryRouter>,
    );

    expect(screen.getByText("FastTract")).toBeInTheDocument();
    expect(screen.queryByText("FastTract Plus")).not.toBeInTheDocument();
    expect(screen.queryByText("FastTract Premium")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^subscribe$/i }));

    await waitFor(() => expect(openCheckout).toHaveBeenCalledWith({
      priceId: "contractor_os_pro_monthly",
      customerEmail: "owner@example.com",
      customData: { userId: "user-1", orgId: "org-1" },
    }));
  });

  it("starts the no-card free trial for a new company", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    render(
      <MemoryRouter initialEntries={["/app/billing"]}>
        <Billing />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /start free trial/i }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("start_free_trial", {
      p_organization_id: "org-1",
      p_environment: "live",
    }));
    expect(openCheckout).not.toHaveBeenCalled();
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });

  it("lets a company on the free trial pick a plan through checkout, not the billing portal", async () => {
    openCheckout.mockResolvedValue(undefined);
    subscriptionState.subscription = { status: "trialing", current_period_end: "2026-12-07T12:00:00Z", price_id: "fasttract_trial" };
    subscriptionState.isActive = true;
    subscriptionState.tier = "base";
    subscriptionState.trial = { kind: "active", daysLeft: 5, endsAt: "2026-12-07T12:00:00Z" };
    subscriptionState.isFreeTrial = true;
    render(
      <MemoryRouter initialEntries={["/app/billing"]}>
        <Billing />
      </MemoryRouter>,
    );

    expect(screen.getByText("5 days left")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /manage subscription/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /choose this plan/i })[0]);

    await waitFor(() => expect(openCheckout).toHaveBeenCalledWith({
      priceId: "contractor_os_pro_monthly",
      customerEmail: "owner@example.com",
      customData: { userId: "user-1", orgId: "org-1" },
    }));
    expect(invoke).not.toHaveBeenCalled();
  });
});
