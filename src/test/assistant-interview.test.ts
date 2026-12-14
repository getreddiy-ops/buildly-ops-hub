import { describe, expect, it } from "vitest";
import { INTERVIEW_RULES, VOICE_CONFIRMABLE } from "../../supabase/functions/_shared/assistant-coach";

describe("assistant interview and photo measuring rules", () => {
  it("asks one question at a time and fills records as it goes", () => {
    expect(INTERVIEW_RULES).toMatch(/ONE short question at a time/);
    expect(INTERVIEW_RULES).toMatch(/propose create_customer/);
    expect(INTERVIEW_RULES).toMatch(/propose draft_estimate_for_customer/);
    expect(INTERVIEW_RULES).toMatch(/never invent a price/);
  });

  it("measures from known objects and labels photo measurements as estimates", () => {
    expect(INTERVIEW_RULES).toMatch(/80 in tall x 36 in wide/);
    expect(INTERVIEW_RULES).toMatch(/\(est\. from photo\)/);
    expect(INTERVIEW_RULES).toMatch(/check with a tape/);
  });

  it("keeps customer records and bids behind a tap, not a spoken yes", () => {
    expect(VOICE_CONFIRMABLE.has("create_customer")).toBe(false);
    expect(VOICE_CONFIRMABLE.has("draft_estimate_for_customer")).toBe(false);
  });
});
