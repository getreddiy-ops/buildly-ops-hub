import { describe, expect, it } from "vitest";
import { friendlyVoiceError } from "./useVoice";

const httpError = (status: number, body: unknown = {}) => ({
  name: "FunctionsHttpError",
  message: "Edge Function returned a non-2xx status code",
  context: new Response(JSON.stringify(body), { status }),
});

describe("friendlyVoiceError", () => {
  it("hides the raw fetch error when the voice function can't be reached", async () => {
    const msg = await friendlyVoiceError(
      { name: "FunctionsFetchError", message: "Failed to send a request to the Edge Function" },
      "fallback",
    );
    expect(msg).toBe("Voice isn't switched on yet. You can keep typing.");
  });

  it("says voice is off when the voice key isn't set (503)", async () => {
    expect(await friendlyVoiceError(httpError(503, { error: "ElevenLabs voice is not configured." }), "fallback"))
      .toBe("Voice isn't switched on yet. You can keep typing.");
  });

  it("passes on a plain server message", async () => {
    expect(await friendlyVoiceError(httpError(413, { error: "Recording is too large." }), "fallback"))
      .toBe("Recording is too large.");
  });

  it("falls back for unknown errors", async () => {
    expect(await friendlyVoiceError(new Error("Failed to fetch"), "fallback")).toBe("fallback");
  });
});
