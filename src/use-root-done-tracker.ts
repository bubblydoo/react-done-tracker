import { useEffect, useState } from "react";
import { NodeDoneTracker } from "./node-done-tracker";

function areDepsEqual(a: readonly unknown[], b: readonly unknown[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false;
  }
  return true;
}

export const useRootDoneTracker = (
  name = "Root",
  skip = false,
  deps: readonly unknown[] = []
) => {
  const [state, setState] = useState(() => ({
    deps,
    doneTracker: new NodeDoneTracker(name, { skip }),
  }));

  let doneTracker = state.doneTracker;
  if (!areDepsEqual(state.deps, deps)) {
    // Recreate the root tracker when deps change (e.g. a refresh counter)
    doneTracker = new NodeDoneTracker(name, { skip });
    setState({ deps, doneTracker });
  }

  useEffect(() => {
    doneTracker.name = name;
  }, [doneTracker, name]);

  useEffect(() => {
    doneTracker.skip = skip;
    // Ensure an empty root tracker still evaluates and settles to `done`
    if (!skip) {
      doneTracker._scheduleFlush();
    }
  }, [doneTracker, skip]);

  return doneTracker;
};
