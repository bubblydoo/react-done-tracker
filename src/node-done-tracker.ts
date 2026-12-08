import { BaseDoneTracker, ParentTracker } from "./base-done-tracker";
import { getDebugLevel } from "./debug";
import { DoneTracker } from "./done-tracker-interface";
import { getUniqueId } from "./get-unique-id";
import { log, warn, debug, LOG_PREFIX } from "./log";

export interface NodeDoneTrackerOptions {
  skip?: boolean;
}

/**
 * Keeps track of "doneness" of a component tree.
 * A NodeDoneTracker is done when all of its children are done (and it is not skipped).
 *
 * State invalidation (`done -> pending`) propagates synchronously up the tree so
 * effects in the same commit never observe a stale `done === true`, while
 * completion / error evaluation (`_flushTree`) is coalesced into a single
 * microtask at the root so sibling mounts, StrictMode double-effects, and
 * simultaneous child updates never fire transient bogus "done" events.
 */
export class NodeDoneTracker
  extends BaseDoneTracker
  implements DoneTracker, ParentTracker
{
  private readonly children = new Set<DoneTracker>();
  private readonly _id = getUniqueId();
  private _name: string | undefined;
  private _done = false;
  private _aborted = false;
  private _error: any = null;
  private _errorSource: DoneTracker | undefined;
  private _skip = false;
  private _flushScheduled = false;

  private readonly _createdAt = performance.now();
  private _doneAt: number | null = null;
  private _erroredAt: number | null = null;
  private _pendingAt: number = performance.now();

  get id() {
    return this._name ? `${this._id}:${this._name}` : this._id;
  }

  get done() {
    return this._done;
  }

  get name(): string | undefined {
    return this._name;
  }

  set name(v: string | undefined) {
    this._name = v;
  }

  get aborted() {
    return this._aborted;
  }

  get errored() {
    return !!this._error;
  }

  get error() {
    return this._error;
  }

  get errorSource() {
    return this._errorSource;
  }

  get skip() {
    return this._skip;
  }

  set skip(v: boolean) {
    if (this._skip === v) return;
    this._skip = v;
    if (v) {
      debug("Setting skip because it became true", this.id);
      // Becoming skipped immediately invalidates `done` synchronously
      this._markPending();
      if (this.errored) {
        this._scheduleFlush();
      }
    } else {
      debug("Unsetting skip", this.id);
      this._scheduleFlush();
    }
  }

  get createdAt() {
    return this._createdAt;
  }

  get doneAt() {
    return this._doneAt;
  }

  get erroredAt() {
    return this._erroredAt;
  }

  get pendingAt() {
    return this._pendingAt;
  }

  constructor(name?: string, options?: NodeDoneTrackerOptions) {
    super();
    if (name) this._name = name;
    if (options?.skip) this._skip = true;
    log("🍼 Created", performance.now(), this.id);
  }

  /**
   * Symmetric attach/detach — safe under StrictMode and `<Activity>`.
   * Returns a cleanup function that removes `child` without aborting it.
   */
  attach = (child: DoneTracker): (() => void) => {
    if (this.children.has(child)) {
      debug(
        "Child already added to",
        this.id,
        "ignoring duplicate attach",
        child.id
      );
      return () => this.remove(child);
    }

    this.children.add(child);
    if (child instanceof BaseDoneTracker) {
      child._attachParent(this);
    }
    log("🍴 Added", this.id, "->", child.id);

    // If a non-done child attaches while we were done, invalidate `done` synchronously
    // so effects later in this commit immediately see `done === false`.
    if (this._done && !child.done) {
      this._markPending();
    }

    this._scheduleFlush();
    return () => this.remove(child);
  };

  /** Alias for `attach` kept for backwards compatibility */
  add = (child: DoneTracker) => {
    this.attach(child);
  };

  /**
   * Detaches `child` without aborting or mutating `child`'s state.
   * Schedules a flush so removing a pending or errored child reconciles the parent.
   */
  remove = (child: DoneTracker) => {
    if (child instanceof BaseDoneTracker) {
      child._detachParent(this);
    }
    const removed = this.children.delete(child);
    if (!removed) return;
    debug("Removed", child.id, "from", this.id);
    this._scheduleFlush();
  };

  abort = () => {
    if (this.aborted) {
      debug("Already aborted, not aborting", this.id);
      return;
    }
    if (this.done) {
      warn("Already done, can't abort", this.id);
      return;
    }
    log(
      "🗑 Aborted",
      this.id,
      "after",
      performance.now() - this._createdAt,
      "ms"
    );
    this._aborted = true;
    this.dispatchEvent("abort");
    for (const parent of Array.from(this._parents)) {
      parent.remove(this);
    }
    Array.from(this.children).forEach((child) => !child.done && child.abort());
  };

  reset = () => {
    if (this.aborted) {
      warn("Already aborted, can't reset", this.id);
      return;
    }
    this._pendingAt = performance.now();
    log(
      "🔄 Reset",
      this.id,
      "after",
      this._pendingAt - (this._doneAt || this._erroredAt || this._createdAt),
      "ms"
    );
    this._done = false;
    this._error = null;
    this._errorSource = undefined;
    this.dispatchEvent("reset");
    this._notifyParentsPending();
    this._scheduleParentsFlush();
  };

  /**
   * Synchronously marks this node (and any done ancestors) as not done.
   * Does not clear errors — error recovery is reconciled in `_flushTree` so
   * unrelated sibling additions never wipe an active error.
   * @internal
   */
  _markPending() {
    if (this._aborted || !this._done) return;
    this._done = false;
    this._pendingAt = performance.now();
    log(
      "🔄 Reset",
      this.id,
      "after",
      this._pendingAt - (this._doneAt || this._createdAt),
      "ms"
    );
    this.dispatchEvent("reset");
    this._notifyParentsPending();
  }

  /**
   * Schedules a single microtask flush at the root(s) of this subtree.
   * @internal
   */
  _scheduleFlush() {
    if (this._parents.size > 0) {
      this._scheduleParentsFlush();
      return;
    }
    if (this._flushScheduled) return;
    this._flushScheduled = true;
    queueMicrotask(() => {
      this._flushScheduled = false;
      this._flushTree();
    });
  }

  /**
   * Synchronously flushes the tree from its root(s) right now.
   * Useful in unit tests or imperative callers that want immediate evaluation
   * instead of waiting for the microtask checkpoint.
   */
  flush = () => {
    if (this._parents.size > 0) {
      for (const parent of this._parents) {
        if (parent instanceof NodeDoneTracker) {
          parent.flush();
        }
      }
      return;
    }
    this._flushScheduled = false;
    this._flushTree();
  };

  /**
   * Schedules a coalesced microtask evaluation of this tracker's tree.
   * Kept for backwards compatibility with callers that manually triggered checks.
   */
  checkAndDispatchState = () => {
    this._scheduleFlush();
  };

  /**
   * Evaluates this subtree bottom-up and dispatches at most one state transition
   * per node whose derived state actually changed.
   * @internal
   */
  _flushTree() {
    if (this._aborted) {
      log("🧮 Not checking state because aborted", this.id);
      return;
    }

    // Flush child nodes bottom-up first so their `done` / `errored` state is fresh
    const children = Array.from(this.children);
    for (const child of children) {
      if (child instanceof NodeDoneTracker) {
        child._flushTree();
      }
    }

    if (this._skip) {
      log("🚧 Not checking state because skipped", this.id);
      if (this._done || this._error) {
        this._done = false;
        this._error = null;
        this._errorSource = undefined;
        this._pendingAt = performance.now();
        this.dispatchEvent("reset");
      }
      return;
    }

    const debugLevel = getDebugLevel();
    if (debugLevel === "vvv" || debugLevel === "vv") {
      console.groupCollapsed(LOG_PREFIX, "🧮 Calculating doneness", this.id);
      this.log(debugLevel);
      console.groupEnd();
    } else {
      log("🧮 Calculating doneness", this.id);
    }

    const erroredChild = children.find((child) => child.errored);

    if (erroredChild) {
      const sameError =
        this._error === erroredChild.error &&
        this._errorSource === erroredChild.errorSource;
      if (sameError) return;

      this._done = false;
      this._error = erroredChild.error;
      this._errorSource = erroredChild.errorSource;
      this._erroredAt = performance.now();
      log(
        "❌ Errored",
        this.id,
        "after",
        this._erroredAt - this._pendingAt,
        "ms"
      );
      this.dispatchEvent("error", this._error, this._errorSource!);
      return;
    }

    const allChildrenDone = children.every((child) => child.done);

    if (allChildrenDone) {
      if (this._done && !this._error) return;
      this._error = null;
      this._errorSource = undefined;
      this._done = true;
      this._doneAt = performance.now();
      log(
        "✅ All done",
        this.id,
        "after",
        this._doneAt - this._pendingAt,
        "ms"
      );
      this.dispatchEvent("done");
      return;
    }

    // Pending (at least one child is pending and none are errored)
    if (this._done || this._error) {
      this._done = false;
      this._error = null;
      this._errorSource = undefined;
      this._pendingAt = performance.now();
      log(
        "🔄 Reset",
        this.id,
        "after",
        this._pendingAt - (this._doneAt || this._erroredAt || this._createdAt),
        "ms"
      );
      this.dispatchEvent("reset");
    }
  }

  log = (level: "vvv" | "vv" | "v" = "v") => {
    const nDoneChildren = Array.from(this.children)
      .map((child) => child.done)
      .filter(Boolean).length;

    const mainLog = [
      "Done Tracker:",
      this.id,
      this.done ? "done" : "not done",
      `${nDoneChildren}/${this.children.size}`,
      this.skip ? "(skipped)" : "(not skipped)",
    ];

    if (level === "v") {
      console.log(...mainLog);
      return;
    }

    console.group(...mainLog);

    console.groupCollapsed("Inspect");
    console.log(this);
    console.groupEnd();

    if (level === "vvv") {
      const children = Array.from(this.children).sort(
        (a, b) => a.createdAt - b.createdAt
      );
      for (const child of children) {
        child.log?.();
      }
    }

    console.groupEnd();
  };
}
