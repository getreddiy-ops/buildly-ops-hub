import { describe, expect, it } from "vitest";
import { builtInAiEnabled } from "@/lib/ai-feature";

describe("built-in AI switch", () => {
  it("is off unless the build says on", () => {
    expect(builtInAiEnabled(undefined)).toBe(false);
    expect(builtInAiEnabled("")).toBe(false);
    expect(builtInAiEnabled("off")).toBe(false);
    expect(builtInAiEnabled("on")).toBe(true);
  });
});
