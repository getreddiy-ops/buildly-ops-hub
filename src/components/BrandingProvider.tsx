import { useLayoutEffect } from "react";
import { useBranding } from "@/hooks/useBranding";
import { hexToHslString, lightSurfaceInk, normalHex, contrastInk, rgbHex } from "@/lib/color";

/** Tenant-scoped theme, including portal tokens. Clean up on switch/sign-out. */
export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const { branding } = useBranding();
  useLayoutEffect(() => {
    const root = document.documentElement;
    const primary = normalHex(branding?.brand_color);
    const secondary = normalHex(branding?.brand_color_secondary) ?? "#101510";
    if (!primary) return;
    const ink = lightSurfaceInk(primary);
    const tint = "#" + rgbHex(primary).map(n => Math.round(n * .12 + 255 * .88).toString(16).padStart(2, "0")).join("");
    const tokens: Record<string,string> = {
      "--org-brand-raw": primary, "--org-brand-ink": ink,
      "--org-brand-secondary": secondary, "--org-brand-secondary-text": contrastInk(secondary),
      "--org-brand-primary-hsl": hexToHslString(ink)!,
      "--org-brand-accent-hsl": hexToHslString(primary)!,
      "--org-brand-tint-hsl": hexToHslString(tint)!,
      "--org-brand-on-accent": hexToHslString(contrastInk(primary))!,
      "--org-brand-on-primary": hexToHslString(contrastInk(ink))!,
    };
    root.classList.add("org-branded");
    Object.entries(tokens).forEach(([key,value]) => root.style.setProperty(key,value));
    return () => {
      root.classList.remove("org-branded");
      Object.keys(tokens).forEach(key => root.style.removeProperty(key));
    };
  }, [branding?.id, branding?.brand_color, branding?.brand_color_secondary]);
  return <>{children}</>;
}
