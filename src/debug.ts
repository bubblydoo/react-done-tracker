export type DebugLevel = boolean | "vvv" | "vv" | "v";

declare global {
  var __debug_react_done_tracker: DebugLevel | undefined;
}

export function getDebugLevel(): DebugLevel {
  return (
    (typeof globalThis === "object" && globalThis.__debug_react_done_tracker) ||
    false
  );
}
