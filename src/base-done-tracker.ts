import {
  DoneTracker,
  DoneTrackerEventMap,
  DoneTrackerListener,
} from "./done-tracker-interface";

export class BaseDoneTracker
  implements Pick<DoneTracker, "addEventListener" | "removeEventListener">
{
  doneListeners = new Set<DoneTrackerListener<"done">>();
  abortListeners = new Set<DoneTrackerListener<"abort">>();
  errorListeners = new Set<DoneTrackerListener<"error">>();
  resetListeners = new Set<DoneTrackerListener<"reset">>();

  addEventListener: DoneTracker["addEventListener"] = (event, listener) => {
    if (event === "done") {
      this.doneListeners.add(listener as DoneTrackerListener<"done">);
    } else if (event === "abort") {
      this.abortListeners.add(listener as DoneTrackerListener<"abort">);
    } else if (event === "error") {
      this.errorListeners.add(listener as DoneTrackerListener<"error">);
    } else if (event === "reset") {
      this.resetListeners.add(listener as DoneTrackerListener<"reset">);
    }
  };

  removeEventListener: DoneTracker["removeEventListener"] = (
    event,
    listener
  ) => {
    if (event === "done") {
      this.doneListeners.delete(listener as DoneTrackerListener<"done">);
    } else if (event === "abort") {
      this.abortListeners.delete(listener as DoneTrackerListener<"abort">);
    } else if (event === "error") {
      this.errorListeners.delete(listener as DoneTrackerListener<"error">);
    } else if (event === "reset") {
      this.resetListeners.delete(listener as DoneTrackerListener<"reset">);
    }
  };

  protected dispatchEvent<K extends keyof DoneTrackerEventMap>(
    event: K,
    ...arg: DoneTrackerEventMap[K]
  ) {
    if (event === "done") {
      for (const fn of Array.from(this.doneListeners)) {
        fn(arg as DoneTrackerEventMap["done"]);
      }
    } else if (event === "abort") {
      for (const fn of Array.from(this.abortListeners)) {
        fn(arg as DoneTrackerEventMap["abort"]);
      }
    } else if (event === "error") {
      for (const fn of Array.from(this.errorListeners)) {
        fn(arg as DoneTrackerEventMap["error"]);
      }
    } else if (event === "reset") {
      for (const fn of Array.from(this.resetListeners)) {
        fn(arg as DoneTrackerEventMap["reset"]);
      }
    }
  }
}
