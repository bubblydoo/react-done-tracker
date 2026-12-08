import * as React from "react";
import { useCallback, useInsertionEffect, useRef } from "react";

function useEffectEventFallback<Args extends unknown[], Result>(
  fn: (...args: Args) => Result
): (...args: Args) => Result {
  const ref = useRef(fn);
  useInsertionEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: Args) => ref.current(...args), []);
}

export const useEffectEvent: <Args extends unknown[], Result>(
  fn: (...args: Args) => Result
) => (...args: Args) => Result =
  (React as unknown as { useEffectEvent?: typeof useEffectEventFallback })
    .useEffectEvent ?? useEffectEventFallback;
