import { useEffect } from "react";
import { DoneTrackerError } from "./done-tracker-error";
import { debug } from "./log";
import { NodeDoneTracker } from "./node-done-tracker";
import { useDoneTrackerRaw } from "./use-done-tracker-raw";

export const useImperativeDoneTracker = (
  doneTracker: NodeDoneTracker,
  {
    name,
    done,
    error,
  }: {
    name?: string;
    done?: boolean;
    error?: any;
  } = {}
) => {
  if (!doneTracker)
    throw new DoneTrackerError(
      "Falsy doneTracker passed to useImperativeDoneTracker"
    );

  const localDoneTracker = useDoneTrackerRaw(doneTracker, "leaf", name);

  // we cannot use useLayoutEffect here because it might run in the same microtask as the render,
  // which would fail the ImmediatelyDoneWithChildren test

  // useEffect is used because the leaf might not be added to the parent yet
  useEffect(() => {
    if (error !== undefined && error !== null) {
      localDoneTracker.signalError(error);
    } else if (done) {
      localDoneTracker.signalDone();
    } else {
      // if pending and already done, reset
      if (localDoneTracker.done || localDoneTracker.errored) {
        debug("Resetting because error and done both falsy", localDoneTracker.id)
        localDoneTracker.reset();
      }
    }
  }, [done, error, localDoneTracker]);

  return localDoneTracker;
};
