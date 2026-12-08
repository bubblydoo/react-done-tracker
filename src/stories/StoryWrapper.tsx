import { Decorator } from "@storybook/react-vite";
import React, { useCallback, useEffect, useReducer, useState } from "react";
import { DoneTracker } from "../done-tracker-interface";
import { DoneTrackerProvider } from "../done-tracker-provider";
import { NodeDoneTracker } from "../node-done-tracker";
import { TrackComponentDoneProps } from "../track-component-done";
import { useDoneTrackerSubscription } from "../use-done-tracker-subscription";
import { useRootDoneTracker } from "../use-root-done-tracker";

type StoryWrapperProps = TrackComponentDoneProps<{
  children: any;
  storyArgs: any;
  storyViewMode: string;
  recreateDoneTrackerOnPropsChange?: boolean;
  hideForceRefresh?: boolean;
  disableStrictMode?: boolean;
  imperative?: boolean;
}>;

function StoryWrapperInner({
  tick,
  imperative,
  onDone,
  onError,
  onPending,
  setStatus,
  children,
}: {
  tick: number;
  imperative?: boolean;
  onDone?: () => void;
  onError?: (err: any, errSrc: DoneTracker) => void;
  onPending?: () => void;
  setStatus: (status: string) => void;
  children: any;
}) {
  const doneTracker = useRootDoneTracker("StoryWrapperRoot", false, [tick]);

  useDoneTrackerSubscription(doneTracker, {
    done: useCallback(() => {
      console.log("Story wrapper status", "done");
      onDone?.();
      setStatus("done");
    }, [onDone, setStatus]),
    error: useCallback(
      (err: any, errSrc: DoneTracker) => {
        console.log("Story wrapper status", "error");
        onError?.(err, errSrc);
        setStatus("error");
      },
      [onError, setStatus]
    ),
    pending: useCallback(() => {
      console.log("Story wrapper status", "pending");
      onPending?.();
      setStatus("pending");
    }, [onPending, setStatus]),
  });

  if (imperative) {
    return children(doneTracker);
  }

  return (
    <DoneTrackerProvider doneTracker={doneTracker}>
      {children}
    </DoneTrackerProvider>
  );
}

export default function StoryWrapper(props: StoryWrapperProps) {
  const [status, setStatus] = useState("pending");
  const [tick, forceRefresh] = useReducer((i: number) => i + 1, 0);

  const {
    onDone,
    onError,
    onPending,
    disableStrictMode,
    recreateDoneTrackerOnPropsChange,
    hideForceRefresh,
    imperative,
    children,
    storyArgs,
    storyViewMode,
  } = props;

  const backgroundColor = {
    pending: "lightgray",
    done: "green",
    error: "red",
    aborted: "orange",
  }[status]!;

  useEffect(() => {
    if (storyViewMode !== "story") return;
    const body = document.querySelector<HTMLElement>(".sb-show-main");
    if (!body) return;
    const prevColor = body.style.backgroundColor;
    body.style.backgroundColor = backgroundColor;
    return () => {
      body.style.backgroundColor = prevColor;
    };
  }, [backgroundColor, storyViewMode]);

  // reset done tracker when component args change
  useEffect(() => {
    if (!recreateDoneTrackerOnPropsChange) return;
    forceRefresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, Object.entries(storyArgs).flat());

  const wrapper = (
    <div style={{ padding: 16, backgroundColor }}>
      {!hideForceRefresh && (
        <div>
          <div
            style={{
              marginBottom: 8,
              padding: 8,
              backgroundColor: "#ffffffaa",
              borderRadius: 5,
              display: "inline-block",
            }}
          >
            <span style={{ marginRight: 4, fontSize: 14 }}>
              Root state: <span data-testid="root-state">{status}</span>
            </span>
            <button
              onClick={() => forceRefresh()}
              data-testid="new-root-done-tracker"
            >
              🔄 New done tracker
            </button>
          </div>
        </div>
      )}
      <StoryWrapperInner
        tick={tick}
        imperative={imperative}
        onDone={onDone}
        onError={onError}
        onPending={onPending}
        setStatus={setStatus}
      >
        {children}
      </StoryWrapperInner>
    </div>
  );

  return disableStrictMode ? (
    wrapper
  ) : (
    <React.StrictMode>{wrapper}</React.StrictMode>
  );
}

export const ContextualStoryDecorator = (
  wrapperProps: Omit<
    StoryWrapperProps,
    "children" | "storyArgs" | "storyViewMode"
  >
): Decorator =>
  function ContextualStoryWrapped(Story, { args, viewMode }) {
    return (
      <StoryWrapper {...wrapperProps} storyArgs={args} storyViewMode={viewMode}>
        {Story()}
      </StoryWrapper>
    );
  };

export const ImperativeStoryDecorator = (
  wrapperProps: Omit<
    StoryWrapperProps,
    "children" | "storyArgs" | "storyViewMode"
  >
): Decorator =>
  function ImperativeStoryWrapped(Story, { args, viewMode }) {
    return (
      <StoryWrapper
        {...wrapperProps}
        storyArgs={args}
        storyViewMode={viewMode}
        imperative={true}
      >
        {(doneTracker: NodeDoneTracker) =>
          // pass doneTracker as an extra arg to Story
          Story({ args: { ...args, doneTracker } })
        }
      </StoryWrapper>
    );
  };

export const RunBeforeRenderDecorator = (fn: () => void): Decorator =>
  function RunBeforeRenderDecoratorWrapped(Story) {
    fn();
    return Story();
  };
