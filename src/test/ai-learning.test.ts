import { describe, expect, it } from "vitest";
import { learnFromRecords, lineKey } from "../../supabase/functions/_shared/learning";

describe("learning pass", () => {
  const est = (id: string, status: string, subtotal: number, tax: number, deposit: number) =>
    ({ id, status, subtotal, tax, total: subtotal + tax, deposit_required: deposit });

  it("suggests tax, deposit and usual prices only with enough examples", () => {
    const estimates = [est("a", "approved", 1000, 80, 270), est("b", "approved", 2000, 160, 540), est("c", "sent", 500, 40, 135), est("d", "draft", 900, 0, 0)];
    const lines = [
      { estimate_id: "a", description: "Deck framing 2x6", quantity: 10, unit_price: 9 },
      { estimate_id: "b", description: "deck framing 2x6", quantity: 10, unit_price: 10 },
      { estimate_id: "c", description: "Deck Framing 2x6 (needs price)", quantity: 10, unit_price: 0 },
      { estimate_id: "c", description: "Deck framing 2x6", quantity: 10, unit_price: 12 },
      { estimate_id: "a", description: "Railing", quantity: 1, unit_price: 40 },
    ];
    const out = learnFromRecords({ estimates, lines, invoices: [] });
    const keys = out.map((s) => s.key);
    expect(keys).toContain("learned.tax_rate");
    expect(keys).toContain("learned.deposit");
    expect(out.find((s) => s.key === "learned.tax_rate")!.content).toMatch(/8%/);
    const deck = out.find((s) => s.key.startsWith("learned.price."))!;
    expect(deck.content).toMatch(/\$10\.00/); // median of all three priced lines (only 2 won)
    expect(keys.some((k) => k.includes("railing"))).toBe(false);
  });

  it("groups line descriptions that differ only in case and the needs-price marker", () => {
    expect(lineKey("Deck Framing 2x6 (needs price)")).toBe(lineKey("deck framing 2x6"));
  });
});
