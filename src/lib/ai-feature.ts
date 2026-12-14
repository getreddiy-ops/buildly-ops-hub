// The in-app AI (Ask AI, photo estimates) is switched off unless the build sets
// VITE_BUILTIN_AI=on. Owners use FastTract with Claude through the connector instead.
export const builtInAiEnabled = (flag: string | undefined = import.meta.env.VITE_BUILTIN_AI) => flag === "on";
