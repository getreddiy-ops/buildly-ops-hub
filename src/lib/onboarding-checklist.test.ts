import { describe, expect, it } from "vitest";
import { buildChecklist, checklistComplete, parseSetupNumber, type SetupFacts } from "./onboarding-checklist";

const fresh: SetupFacts = {
  hasLogo: false,
  estimateCount: 0,
  sentEstimateCount: 0,
  customerCount: 0,
  jobCount: 0,
  memberCount: 1,
  paymentsOn: false,
  quickbooksConnected: false,
};

describe("onboarding checklist", () => {
  it("starts with nothing done for a brand-new company", () => {
    expect(buildChecklist(fresh).filter((item) => item.done)).toEqual([]);
    expect(checklistComplete(fresh)).toBe(false);
  });

  it("only counts sent or approved estimates for the first step", () => {
    const draftOnly = { ...fresh, estimateCount: 1 };
    expect(buildChecklist(draftOnly).find((item) => item.key === "estimate")?.done).toBe(false);
    const sent = { ...fresh, estimateCount: 1, sentEstimateCount: 1 };
    expect(buildChecklist(sent).find((item) => item.key === "estimate")?.done).toBe(true);
  });

  it("counts the first job once an estimate becomes one", () => {
    expect(buildChecklist(fresh).find((item) => item.key === "job")?.done).toBe(false);
    expect(buildChecklist({ ...fresh, jobCount: 1 }).find((item) => item.key === "job")?.done).toBe(true);
  });

  it("is complete without QuickBooks, since QuickBooks is optional", () => {
    const allButQuickBooks = {
      ...fresh,
      hasLogo: true,
      estimateCount: 1,
      sentEstimateCount: 1,
      customerCount: 1,
      jobCount: 1,
      memberCount: 2,
      paymentsOn: true,
    };
    expect(checklistComplete(allButQuickBooks)).toBe(true);
  });
});

describe("parseSetupNumber", () => {
  it("reads numbers out of everyday answers", () => {
    expect(parseSetupNumber("$85 an hour", 100, 1000)).toBe(85);
    expect(parseSetupNumber("25%", 20, 200)).toBe(25);
    expect(parseSetupNumber("1,200", 100, 5000)).toBe(1200);
  });

  it("falls back when skipped, blank or out of range", () => {
    expect(parseSetupNumber("Skipped", 100, 1000)).toBe(100);
    expect(parseSetupNumber(undefined, 100, 1000)).toBe(100);
    expect(parseSetupNumber("whatever you think", 20, 200)).toBe(20);
    expect(parseSetupNumber("0", 20, 200)).toBe(20);
    expect(parseSetupNumber("5000", 20, 200)).toBe(20);
  });
});
