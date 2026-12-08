import React, {
  Suspense as OrigSuspense,
  SuspenseProps,
  useCallback,
  useLayoutEffect,
  useState,
} from "react";
import { DoneTrackerProvider } from "../done-tracker-provider";
import { useNodeDoneTracker } from "../use-node-done-tracker";

function LayoutSignal({ onMount }: { onMount: () => void }) {
  // have to use useLayoutEffect because useEffect doesn't run when unsuspended
  // e.g. rendered (useEffect fires) -> suspended -> rendered (useEffect does not fire)
  // (React's Suspense Offscreen fiber only disconnects/reconnects layout effects, not passive effects)
  useLayoutEffect(() => {
    onMount();
  }, [onMount]);
  return null;
}

export function DoneTrackedSuspense({ fallback, children }: SuspenseProps) {
  const [loaded, setLoaded] = useState(false);

  const onFallback = useCallback(() => setLoaded(false), []);
  const onResolved = useCallback(() => setLoaded(true), []);

  // Model the Suspense boundary as a skipped node while suspended so any
  // done-tracked children inside it also finish before the parent becomes done.
  const doneTracker = useNodeDoneTracker({
    name: "DoneTrackedSuspense",
    skip: !loaded,
  });

  return (
    <DoneTrackerProvider doneTracker={doneTracker}>
      <OrigSuspense
        fallback={
          <>
            <LayoutSignal onMount={onFallback} />
            {fallback}
          </>
        }
      >
        <LayoutSignal onMount={onResolved} />
        {children}
      </OrigSuspense>
    </DoneTrackerProvider>
  );
}
