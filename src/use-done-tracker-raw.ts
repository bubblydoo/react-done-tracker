import { useEffect, useState } from "react";
import { DoneTrackerError } from "./done-tracker-error";
import { DoneTracker } from "./done-tracker-interface";
import { LeafDoneTracker } from "./leaf-done-tracker";
import { NodeDoneTracker } from "./node-done-tracker";

function createTracker(
  type: "node" | "leaf",
  name?: string,
  skip?: boolean
): DoneTracker {
  return type === "node"
    ? new NodeDoneTracker(name, { skip })
    : new LeafDoneTracker(name);
}

export function useDoneTrackerRaw<
  T extends "node" | "leaf",
  D extends DoneTracker = T extends "node" ? NodeDoneTracker : LeafDoneTracker
>(
  doneTracker: NodeDoneTracker,
  type: T,
  name?: string,
  options?: { skip?: boolean }
): D {
  if (!doneTracker) {
    throw new DoneTrackerError(
      "Falsy done tracker passed to useDoneTrackerRaw"
    );
  }

  const [state, setState] = useState(() => ({
    parent: doneTracker,
    type,
    localDoneTracker: createTracker(type, name, options?.skip) as D,
  }));

  let localDoneTracker = state.localDoneTracker;
  // Recreate the local tracker when attached to a new parent tracker (e.g. root refresh)
  if (state.parent !== doneTracker || state.type !== type) {
    localDoneTracker = createTracker(type, name, options?.skip) as D;
    setState({ parent: doneTracker, type, localDoneTracker });
  }

  useEffect(() => {
    localDoneTracker.name = name;
  }, [localDoneTracker, name]);

  // Symmetric attach/detach — safe under StrictMode and <Activity>
  useEffect(() => {
    return doneTracker.attach(localDoneTracker);
  }, [doneTracker, localDoneTracker]);

  return localDoneTracker;
}
