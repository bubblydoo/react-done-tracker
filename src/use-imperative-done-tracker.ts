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

  useEffect(() => {
    if (error) {
      if (localDoneTracker.done) {
        localDoneTracker.reset();
      }
      localDoneTracker.signalError(error);
    } else if (done) {
      if (localDoneTracker.errored) {
        localDoneTracker.reset();
      }
      localDoneTracker.signalDone();
    } else {
      // if pending and already done/errored, reset
      if (localDoneTracker.done || localDoneTracker.errored) {
        debug("Resetting because error and done both falsy", localDoneTracker.id);
        localDoneTracker.reset();
      }
    }
  }, [done, error, localDoneTracker]);

  return localDoneTracker;
};
