import { useRef, useState, useEffect } from "react";
import { useDoneTracker } from "./use-done-tracker";

export function doneTrackSlowHookWithDelay<
  Hook extends (...args: any[]) => any,
  Args extends Parameters<Hook>
>(
  useHook: Hook,
  options: {
    name?: string;
    delay: number;
    argsEqual: (a: Args, b: Args) => boolean;
  }
) {
  return ((...args: Args) => {
    const result = useHook(...args);
    const inputRef = useRef<number>(0);

    const equalizedArgsRef = useRef<Args>(args);

    if (!options.argsEqual?.(equalizedArgsRef.current, args)) {
      inputRef.current++
      equalizedArgsRef.current = args;
    }

    const input = inputRef.current;
    const [output, setOutput] = useState<number | null>(null);

    useEffect(() => {
      const timeoutId = setTimeout(
        () => setOutput(inputRef.current),
        options.delay
      );
      return () => clearTimeout(timeoutId);
    }, [inputRef.current]);

    useDoneTracker({
      name:
        options.name ||
        (useHook.name
          ? `doneTrackSlowHookWithDelay(${useHook.name})`
          : "doneTrackSlowHookWithDelay"),
      done: input === output,
    });

    return result;
  }) as Hook;
}

export function doneTrackSlowHookWithEffectsDelay<
  Hook extends (...args: any[]) => any,
  Args extends Parameters<Hook>
>(
  useHook: Hook,
  options: {
    name?: string;
    waitEffects: number;
    argsEqual: (a: Args, b: Args) => boolean;
  }
) {
  return ((...args: Args) => {
    const result = useHook(...args);

    const generationRef = useRef(0);
    const equalizedArgsRef = useRef<Args>(args);

    if (!options.argsEqual?.(equalizedArgsRef.current, args)) {
      generationRef.current++;
      equalizedArgsRef.current = args;
    }

    const done = useNEffectsLater(generationRef.current, options.waitEffects);

    useDoneTracker({
      name:
        options.name ||
        (useHook.name
          ? `doneTrackSlowHookWithEffectsDelay(${useHook.name})`
          : "doneTrackSlowHookWithEffectsDelay"),
      done,
    });

    return result;
  }) as Hook;
}

const useNEffectsLater = (generation: number, n: number) => {
  const [state, setState] = useState({ generation, count: 0 });

  const currentCount = state.generation === generation ? state.count : 0;

  useEffect(() => {
    if (currentCount < n) {
      setState({ generation, count: currentCount + 1 });
    }
  }, [generation, currentCount, n]);

  return currentCount >= n;
};
