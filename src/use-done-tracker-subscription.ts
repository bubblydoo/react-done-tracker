import { useEffect } from "react";
import { DoneTracker } from "./done-tracker-interface";
import { queueMicrotaskOrAsap } from "./queue-microtask-or-asap";
import { useEffectEvent } from "./use-effect-event";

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
  const onDone = useEffectEvent(() => {
    done?.();
  });
  const onError = useEffectEvent((err: any, source: DoneTracker) => {
    error?.(err, source);
  });
  const onPending = useEffectEvent(() => {
    pending?.();
  });

  // we cannot use useLayoutEffect here because
  // it has to be the same as in useImperativeDoneTracker
  useEffect(() => {
    let ignore = false;

    const handleDone = () => onDone();
    const handleError = ([err, src]: [any, DoneTracker]) => onError(err, src);
    const handleReset = () => onPending();

    doneTracker.addEventListener("done", handleDone);
    doneTracker.addEventListener("error", handleError);
    doneTracker.addEventListener("reset", handleReset);

    if (doneTracker.done) {
      onDone();
    } else if (doneTracker.errored) {
      onError(doneTracker.error, doneTracker.errorSource!);
    } else if (!doneTracker.aborted) {
      // this queueMicrotask is needed because in Strict Mode
      // we sometimes see pending -> done -> pending -> done
      // (e.g. rarely in the ImmediatelyDone story)
      // (this also occurs with useLayoutEffect)
      // also it skips pending when it's within 1 microtask which
      // can be desirable
      queueMicrotaskOrAsap(() => {
        if (ignore) return;
        if (doneTracker.aborted || doneTracker.errored || doneTracker.done)
          return;
        onPending();
      });
    }

    return () => {
      ignore = true;
      doneTracker.removeEventListener("done", handleDone);
      doneTracker.removeEventListener("error", handleError);
      doneTracker.removeEventListener("reset", handleReset);
    };
  }, [doneTracker]);
};
