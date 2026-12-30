import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BrandingProvider } from "./BrandingProvider";

const state = vi.hoisted(() => ({ branding: null as any }));
vi.mock("@/hooks/useBranding", () => ({ useBranding: () => state }));
describe("organization theme boundaries", () => {
  it("applies brand colors, swaps tenant colors and removes tokens on logout", () => {
    const root = document.documentElement;
    state.branding = { id: "bfc", brand_color: "#33EB06", brand_color_secondary: "#101510" };
    const { rerender, unmount } = render(<BrandingProvider><h1>Workspace</h1></BrandingProvider>);
    expect(screen.getByRole("heading")).toBeVisible();
    expect(root.classList.contains("org-branded")).toBe(true);
    expect(root.style.getPropertyValue("--org-brand-raw")).toBe("#33EB06");
    expect(root.style.getPropertyValue("--org-brand-secondary")).toBe("#101510");
    expect(root.style.getPropertyValue("--org-brand-ink")).not.toBe("#33EB06");
    state.branding = { id: "other", brand_color: "#0000FF", brand_color_secondary: "#FFFFFF" };
    rerender(<BrandingProvider><h1>Workspace</h1></BrandingProvider>);
    expect(root.style.getPropertyValue("--org-brand-raw")).toBe("#0000FF");
    expect(root.style.getPropertyValue("--org-brand-secondary")).toBe("#FFFFFF");
    state.branding = null;
    rerender(<BrandingProvider><h1>Workspace</h1></BrandingProvider>);
    expect(root.classList.contains("org-branded")).toBe(false);
    expect(root.style.getPropertyValue("--org-brand-raw")).toBe("");
    unmount();
  });
  it("does not apply invalid brand values", () => {
    state.branding = { id: "other", brand_color: "url(https://example.com)", brand_color_secondary: null };
    const { unmount } = render(<BrandingProvider>Workspace</BrandingProvider>);
    expect(document.documentElement.classList.contains("org-branded")).toBe(false);
    unmount();
  });
});
