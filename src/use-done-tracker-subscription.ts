import { useEffect, useEffectEvent } from "react";
import { DoneTracker } from "./done-tracker-interface";

export const useDoneTrackerSubscription = (
  doneTracker: DoneTracker,
  {
    done,
    error,
    pending,
  }: {
    done?: () => void;
    error?: (err: any, source: DoneTracker) => void;
    pending?: () => void;
  }
) => {
  const onDone = useEffectEvent(() => done?.());
  const onError = useEffectEvent((err: any, source: DoneTracker) =>
    error?.(err, source)
  );
  const onPending = useEffectEvent(() => pending?.());

  useEffect(() => {
    let ignore = false;

    if (doneTracker.done) {
      onDone();
    } else if (doneTracker.errored) {
      onError(doneTracker.error, doneTracker.errorSource!);
    } else if (!doneTracker.aborted) {
      // Wait one microtask so trees that settle immediately in the root flush
      // skip a transient pending notification.
      queueMicrotask(() => {
        if (ignore) return;
        if (doneTracker.aborted || doneTracker.errored || doneTracker.done)
          return;
        onPending();
      });
    }

    const handleDone = () => onDone();
    const handleError = ([err, src]: [any, DoneTracker]) => onError(err, src);
    const handleReset = () => onPending();

    doneTracker.addEventListener("done", handleDone);
    doneTracker.addEventListener("error", handleError);
    doneTracker.addEventListener("reset", handleReset);

    return () => {
      ignore = true;
      doneTracker.removeEventListener("done", handleDone);
      doneTracker.removeEventListener("error", handleError);
      doneTracker.removeEventListener("reset", handleReset);
    };
  }, [doneTracker]);
};
