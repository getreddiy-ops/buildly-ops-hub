// Learning pass: turns a company's own estimates and invoices into short
// suggestions ("You usually charge $9.50 per linear foot for deck framing").
// Plain arithmetic, no AI call, so it costs nothing to run. Every suggestion is
// saved unapproved; the assistant uses one only after the owner taps Keep.
//
// Runtime-agnostic so it can be unit tested.

type Estimate = { id: string; status: string; subtotal: number | null; tax: number | null; total: number | null; deposit_required: number | null };
type Line = { estimate_id: string; description: string | null; quantity: number | null; unit_price: number | null };
type Invoice = { status: string; issue_date: string | null; paid_at: string | null };

export type Suggestion = { key: string; content: string; evidence: string };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const money = (n: number) => "$" + (n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** Normalize a line description so "Deck framing 2x6 (needs price)" and "deck framing 2x6" group together. */
export function lineKey(desc: string): string {
  return desc.toLowerCase().replace(/\(needs price\)/g, "").replace(/[^a-z0-9x ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function learnFromRecords(input: { estimates: Estimate[]; lines: Line[]; invoices: Invoice[] }, minSamples = 3): Suggestion[] {
  const out: Suggestion[] = [];
  const priced = input.estimates.filter((e) => ["sent", "approved"].includes(e.status) && Number(e.subtotal) > 0);
  const won = new Set(input.estimates.filter((e) => e.status === "approved").map((e) => e.id));

  const taxRates = priced.map((e) => Number(e.tax ?? 0) / Number(e.subtotal)).filter((r) => r > 0 && r < 0.2);
  if (taxRates.length >= minSamples) {
    out.push({ key: "learned.tax_rate", content: `Sales tax on your estimates is usually ${pct(median(taxRates))}.`, evidence: `${taxRates.length} estimates` });
  }

  const deposits = priced.filter((e) => Number(e.total) > 0 && Number(e.deposit_required) > 0).map((e) => Number(e.deposit_required) / Number(e.total));
  if (deposits.length >= minSamples) {
    out.push({ key: "learned.deposit", content: `You usually ask for a ${pct(median(deposits))} deposit.`, evidence: `${deposits.length} estimates` });
  }

  const groups = new Map<string, { label: string; prices: number[]; wonPrices: number[] }>();
  for (const l of input.lines) {
    const price = Number(l.unit_price);
    if (!l.description || !(price > 0) || /needs price/i.test(l.description)) continue;
    const key = lineKey(l.description);
    if (key.length < 4) continue;
    const g = groups.get(key) ?? { label: l.description.replace(/\(needs price\)/gi, "").trim(), prices: [], wonPrices: [] };
    g.prices.push(price);
    if (won.has(l.estimate_id)) g.wonPrices.push(price);
    groups.set(key, g);
  }
  const common = [...groups.entries()].filter(([, g]) => g.prices.length >= minSamples).sort((a, b) => b[1].prices.length - a[1].prices.length).slice(0, 15);
  for (const [key, g] of common) {
    const typical = median(g.wonPrices.length >= minSamples ? g.wonPrices : g.prices);
    out.push({
      key: `learned.price.${slug(key)}`,
      content: `You usually charge ${money(typical)} per unit for "${g.label.slice(0, 80)}".`,
      evidence: `${g.prices.length} estimate lines${g.wonPrices.length ? `, ${g.wonPrices.length} on jobs you won` : ""}`,
    });
  }

  const daysToPay = input.invoices
    .filter((i) => i.status === "paid" && i.issue_date && i.paid_at)
    .map((i) => (Date.parse(String(i.paid_at)) - Date.parse(String(i.issue_date))) / 86_400_000)
    .filter((d) => d >= 0 && d < 365);
  if (daysToPay.length >= minSamples) {
    out.push({ key: "learned.days_to_pay", content: `Customers usually pay you about ${Math.round(median(daysToPay))} days after the invoice.`, evidence: `${daysToPay.length} paid invoices` });
  }
  return out;
}
