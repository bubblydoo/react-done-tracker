import { useEffect, useMemo } from "react";
import { DoneTrackerError } from "./done-tracker-error";
import { DoneTracker } from "./done-tracker-interface";
import { LeafDoneTracker } from "./leaf-done-tracker";
import { NodeDoneTracker } from "./node-done-tracker";
import { queueMicrotaskOrAsap } from "./queue-microtask-or-asap";

/**
 * Keeps track of number of how many times a done tracker has been added in an effect.
 * A done tracker can only be aborted when references = 0.
 * This is needed because of strict mode.
 */
const referenceCounter = new WeakMap<DoneTracker, number>();

const decreaseRefs = (doneTracker: DoneTracker) => {
  const count = (referenceCounter.get(doneTracker) || 0) - 1;
  referenceCounter.set(doneTracker, count);
  return count;
};

const increaseRefs = (doneTracker: DoneTracker) => {
  const count = (referenceCounter.get(doneTracker) || 0) + 1;
  referenceCounter.set(doneTracker, count);
  return count;
};

export function useDoneTrackerRaw<
  T extends "node" | "leaf",
  D extends DoneTracker = T extends "node" ? NodeDoneTracker : LeafDoneTracker
>(doneTracker: NodeDoneTracker, type: T, name?: string): D {
  if (!doneTracker) {
    throw new DoneTrackerError(
      "Falsy done tracker passed to useDoneTrackerRaw"
    );
  }

  const localDoneTracker = useMemo<D>(
    () => {
      const localDoneTracker =
        type === "node" ? new NodeDoneTracker(name) : new LeafDoneTracker(name);
      return localDoneTracker as any as D;
    },
    // doneTracker needs to be in here!
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, type, doneTracker]
  );

  // we also cannot use useLayoutEffect here, because it is too fast!
  // it fails many of the tests when calculateDoneness is run on every render
  // (to test, uncomment the "calculate doneness excessively" lines)
  useEffect(() => {
    increaseRefs(localDoneTracker);
    doneTracker.add(localDoneTracker);

    return () => {
      // In strict mode, this effect will be called twice with the same done tracker
      //
      // This is the order we want:
      // 1. parent.add(child) -> first render
      // 2. parent.add(child) -> double render
      // 3. check references and abort() if needed
      //
      // Without queueMicrotask, step 2 and 3 would be switched.
      // We add reference counting to make sure abort can really be called.
      //
      // 1. parent.add(child) -> references = 1
      // 2. parent.add(child) -> references = 2
      // 3. effect teardown -> references = 1
      // 4. effect teardown -> references = 0 -> child.abort()
      //
      // Double-renders in React run in the same microtask, so queueMicrotask should be enough
      // https://github.dev/facebook/react/blob/645ae2686b157c9f80193e1ada75b7e00ef49acf/packages/react-reconciler/src/ReactFiberHooks.js#L527
      // and https://stackblitz.com/edit/react-gwohwc?file=src%2FApp.js
      queueMicrotaskOrAsap(() => {
        const references = decreaseRefs(localDoneTracker);

        if (references <= 0) {
          if (!localDoneTracker.done) {
            localDoneTracker.abort();
          } else {
            doneTracker.remove(localDoneTracker);
          }
        }
      });
    };
  }, [doneTracker, localDoneTracker]);

  return localDoneTracker;
}
