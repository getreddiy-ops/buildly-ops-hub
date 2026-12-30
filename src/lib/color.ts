// Convert hex color (#RRGGBB or #RGB) to "H S% L%" string for CSS HSL tokens.
export function hexToHslString(hex: string): string | null {
  if (!hex) return null;
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let hh = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: hh = (g - b) / d + (g < b ? 6 : 0); break;
      case g: hh = (b - r) / d + 2; break;
      case b: hh = (r - g) / d + 4; break;
    }
    hh /= 6;
  }
  return `${Math.round(hh * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

// Pick a readable foreground (black or white) for a given hex bg.
export function readableForeground(hex: string): string {
  let h = hex.replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return "0 0% 100%";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "0 0% 10%" : "0 0% 100%";
}


// Normalize tenant-supplied colors; do not allow arbitrary CSS or URL values.
export function normalHex(value: string | null | undefined): string | null {
  if (!value || !/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value)) return null;
  return value.length === 4 ? "#" + value.slice(1).split("").map(c => c+c).join("") : value;
}
export function rgbHex(value: string): [number, number, number] {
  const hex = normalHex(value) || "#000000";
  return [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)) as [number,number,number];
}
function luminance(rgb: [number,number,number]) {
  const v = rgb.map(n=>n/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
  return .2126*v[0]+.7152*v[1]+.0722*v[2];
}
export function lightSurfaceInk(value: string): string {
  let rgb=rgbHex(value);
  while (luminance(rgb) > (1.05/4.5-.05)) rgb=rgb.map(n=>Math.floor(n*.92)) as [number,number,number];
  return "#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join("");
}
export function contrastInk(value: string): string {
  return luminance(rgbHex(value)) > Math.sqrt(1.05*.05)-.05 ? "#000000" : "#FFFFFF";
}
