import { DoneTrackerError } from "./done-tracker-error";
import {
  DoneTracker,
  DoneTrackerEventMap,
  DoneTrackerListener,
} from "./done-tracker-interface";

/** Internal parent hooks used to propagate invalidation and microtask flushes up the tree */
export interface ParentTracker {
  _markPending(): void;
  _scheduleFlush(): void;
  remove(child: DoneTracker): void;
}

export abstract class BaseDoneTracker
  implements Pick<DoneTracker, "addEventListener" | "removeEventListener" | "whenDone">
{
  doneListeners = new Set<DoneTrackerListener<"done">>();
  abortListeners = new Set<DoneTrackerListener<"abort">>();
  errorListeners = new Set<DoneTrackerListener<"error">>();
  resetListeners = new Set<DoneTrackerListener<"reset">>();

  /** @internal */
  readonly _parents = new Set<ParentTracker>();

  private _pendingPromise: Promise<void> | null = null;

  abstract readonly done: boolean;
  abstract readonly aborted: boolean;
  abstract readonly errored: boolean;
  abstract readonly error: unknown;

  addEventListener: DoneTracker["addEventListener"] = (event, listener) => {
    if (event === "done") {
      this.doneListeners.add(listener as any);
    } else if (event === "abort") {
      this.abortListeners.add(listener as any);
    } else if (event === "error") {
      this.errorListeners.add(listener as any);
    } else if (event === "reset") {
      this.resetListeners.add(listener as any);
    }
  };

  removeEventListener: DoneTracker["removeEventListener"] = (
    event,
    listener
  ) => {
    if (event === "done") {
      this.doneListeners.delete(listener as any);
    } else if (event === "abort") {
      this.abortListeners.delete(listener as any);
    } else if (event === "error") {
      this.errorListeners.delete(listener as any);
    } else if (event === "reset") {
      this.resetListeners.delete(listener as any);
    }
  };

  /**
   * Returns a Promise that resolves when this tracker becomes done,
   * or rejects if it errors or is aborted.
   */
  whenDone = (): Promise<void> => {
    if (this.done) return Promise.resolve();
    if (this.errored) return Promise.reject(this.error);
    if (this.aborted) {
      return Promise.reject(new DoneTrackerError("Done tracker was aborted"));
    }
    if (this._pendingPromise) return this._pendingPromise;

    this._pendingPromise = new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        this._pendingPromise = null;
        this.removeEventListener("done", onDone);
        this.removeEventListener("error", onError);
        this.removeEventListener("abort", onAbort);
      };
      const onDone = () => {
        cleanup();
        resolve();
      };
      const onError: DoneTrackerListener<"error"> = ([err]) => {
        cleanup();
        reject(err);
      };
      const onAbort = () => {
        cleanup();
        reject(new DoneTrackerError("Done tracker was aborted"));
      };
      this.addEventListener("done", onDone);
      this.addEventListener("error", onError);
      this.addEventListener("abort", onAbort);
    });

    return this._pendingPromise;
  };

  /** @internal */
  _attachParent(parent: ParentTracker) {
    this._parents.add(parent);
  }

  /** @internal */
  _detachParent(parent: ParentTracker) {
    this._parents.delete(parent);
  }

  protected _notifyParentsPending() {
    for (const parent of this._parents) {
      parent._markPending();
    }
  }

  protected _scheduleParentsFlush() {
    for (const parent of this._parents) {
      parent._scheduleFlush();
    }
  }

  protected dispatchEvent<K extends keyof DoneTrackerEventMap>(
    event: K,
    ...arg: DoneTrackerEventMap[K]
  ) {
    if (event === "done") {
      Array.from(this.doneListeners).forEach((fn) => fn(arg as any));
    } else if (event === "abort") {
      Array.from(this.abortListeners).forEach((fn) => fn(arg as any));
    } else if (event === "error") {
      Array.from(this.errorListeners).forEach((fn) => fn(arg as any));
    } else if (event === "reset") {
      Array.from(this.resetListeners).forEach((fn) => fn(arg as any));
    }
  }
}
