import React from "react";
import { DoneTrackerProvider } from "../done-tracker-provider";
import { NodeDoneTracker } from "../node-done-tracker";
import { TrackComponentDoneProps } from "../track-component-done";
import { useDoneTrackerSubscription } from "../use-done-tracker-subscription";
import { useRootDoneTracker } from "../use-root-done-tracker";

export function ImperativeTrackDone({
  children,
  doneTrackerName = "Root",
  onDone,
  onError,
  onPending,
}: TrackComponentDoneProps<{
  children: (doneTracker: NodeDoneTracker) => any;
  doneTrackerName?: string;
}>) {
  const doneTracker = useRootDoneTracker(doneTrackerName, false);

  useDoneTrackerSubscription(doneTracker, {
    done: onDone,
    error: onError,
    pending: onPending,
  });

  return (
    <DoneTrackerProvider doneTracker={doneTracker}>
      {children(doneTracker)}
    </DoneTrackerProvider>
  );
}
