export type SetupFacts = {
  hasLogo: boolean;
  estimateCount: number;
  sentEstimateCount: number;
  customerCount: number;
  jobCount: number;
  memberCount: number;
  paymentsOn: boolean;
  quickbooksConnected: boolean;
};

export type ChecklistItem = {
  key: string;
  label: string;
  to: string;
  done: boolean;
  optional?: boolean;
};

export function buildChecklist(facts: SetupFacts): ChecklistItem[] {
  return [
    { key: "estimate", label: "Send your first estimate", to: "/app/estimates", done: facts.sentEstimateCount > 0 },
    { key: "job", label: "Turn a won estimate into a job", to: "/app/estimates", done: facts.jobCount > 0 },
    { key: "logo", label: "Add your logo", to: "/app/branding", done: facts.hasLogo },
    { key: "customer", label: "Add a customer", to: "/app/customers", done: facts.customerCount > 0 },
    { key: "crew", label: "Get your crew clocking in", to: "/app/crew", done: facts.memberCount > 1 },
    { key: "payments", label: "Turn on card payments", to: "/app/settings", done: facts.paymentsOn },
    { key: "quickbooks", label: "Connect QuickBooks", to: "/app/settings", done: facts.quickbooksConnected, optional: true },
  ];
}

/** True once every step that isn't optional is done. */
export function checklistComplete(facts: SetupFacts): boolean {
  return buildChecklist(facts).every((item) => item.optional || item.done);
}

/**
 * Reads a number out of a setup answer like "$85 an hour" or "25%".
 * Returns the fallback when the answer was skipped or holds no usable number.
 */
export function parseSetupNumber(answer: string | undefined, fallback: number, max: number): number {
  if (!answer || answer === "Skipped") return fallback;
  const match = answer.replace(/,/g, "").match(/\d+(\.\d+)?/);
  if (!match) return fallback;
  const value = Number(match[0]);
  if (!Number.isFinite(value) || value <= 0 || value > max) return fallback;
  return value;
}
