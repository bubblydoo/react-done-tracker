import React, { useContext } from "react";
import { DoneTrackerProvider } from "../done-tracker-provider";
import { TrackComponentDoneProps } from "../track-component-done";
import { useDoneTrackerSubscription } from "../use-done-tracker-subscription";
import { useRootDoneTracker } from "../use-root-done-tracker";
import { DoneTrackerContext } from "../done-tracker-context";
import { useNodeDoneTracker } from "../use-node-done-tracker";

export function TrackDoneRoot({
  children,
  doneTrackerName = "Root",
  onDone,
  onError,
  onPending,
}: TrackComponentDoneProps<{
  children: any;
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
      {children}
    </DoneTrackerProvider>
  );
}

export function ForkedTrackDone({
  name,
  children,
  onDone,
  onError,
  onPending,
}: TrackComponentDoneProps<{
  name: string;
  children: any;
}>) {
  const doneTracker = useNodeDoneTracker({ name });

  useDoneTrackerSubscription(doneTracker, {
    done: onDone,
    error: onError,
    pending: onPending,
  });

  return (
    <DoneTrackerProvider doneTracker={doneTracker}>
      {children}
    </DoneTrackerProvider>
  );
}

export function TrackDone({
  children,
  forceRoot = false,
  doneTrackerName = "Root",
  onDone,
  onError,
  onPending,
}: TrackComponentDoneProps<{
  children: any;
  forceRoot?: boolean;
  doneTrackerName?: string;
}>) {
  const hasDoneTrackerParent = !!useContext(DoneTrackerContext);

  if (hasDoneTrackerParent && !forceRoot) {
    return (
      <ForkedTrackDone
        name={doneTrackerName}
        onDone={onDone}
        onError={onError}
        onPending={onPending}
      >
        {children}
      </ForkedTrackDone>
    );
  }

  return (
    <TrackDoneRoot
      doneTrackerName={doneTrackerName}
      onDone={onDone}
      onError={onError}
      onPending={onPending}
    >
      {children}
    </TrackDoneRoot>
  );
}
