import { expect, suite, test, vi } from "vitest";
import { LeafDoneTracker, NodeDoneTracker } from "../src";

suite("Core Tests", () => {
  test("basic example", () => {
    const parent = new NodeDoneTracker("Test");

    let done = false;
    parent.addEventListener("done", () => {
      done = true;
    });

    const child = new LeafDoneTracker("Child");
    parent.add(child);
    child.signalDone();

    expect(done).toBe(true);
    expect(parent.done).toBe(true);
    expect(child.done).toBe(true);
  });

  test("skipping", () => {
    const parent = new NodeDoneTracker("Test");
    parent.skip = true;
    const child = new LeafDoneTracker("Child");
    parent.add(child);
    child.signalDone();
    expect(parent.done).toBe(false);
    parent.skip = false;
    parent.checkAndDispatchState();
    expect(parent.done).toBe(true);
  });

  test("removeEventListener with unregistered listener does not remove existing listeners", () => {
    const doneTracker = new LeafDoneTracker("Done");
    const doneListener = vi.fn();
    const unregisteredDone = vi.fn();
    doneTracker.addEventListener("done", doneListener);
    doneTracker.removeEventListener("done", unregisteredDone);
    doneTracker.signalDone();
    expect(doneListener).toHaveBeenCalledTimes(1);
    expect(unregisteredDone).not.toHaveBeenCalled();

    const abortTracker = new LeafDoneTracker("Abort");
    const abortListener = vi.fn();
    const unregisteredAbort = vi.fn();
    abortTracker.addEventListener("abort", abortListener);
    abortTracker.removeEventListener("abort", unregisteredAbort);
    abortTracker.abort();
    expect(abortListener).toHaveBeenCalledTimes(1);
    expect(unregisteredAbort).not.toHaveBeenCalled();

    const errorTracker = new LeafDoneTracker("Error");
    const errorListener = vi.fn();
    const unregisteredError = vi.fn();
    errorTracker.addEventListener("error", errorListener);
    errorTracker.removeEventListener("error", unregisteredError);
    const err = new Error("boom");
    errorTracker.signalError(err);
    expect(errorListener).toHaveBeenCalledTimes(1);
    expect(errorListener).toHaveBeenCalledWith([err, errorTracker]);
    expect(unregisteredError).not.toHaveBeenCalled();

    const resetTracker = new LeafDoneTracker("Reset");
    const resetListener = vi.fn();
    const unregisteredReset = vi.fn();
    resetTracker.addEventListener("reset", resetListener);
    resetTracker.removeEventListener("reset", unregisteredReset);
    resetTracker.reset();
    expect(resetListener).toHaveBeenCalledTimes(1);
    expect(unregisteredReset).not.toHaveBeenCalled();
  });

  test("removeEventListener called twice with same listener does not remove another listener", () => {
    const tracker = new LeafDoneTracker("DoubleRemove");
    const first = vi.fn();
    const second = vi.fn();

    tracker.addEventListener("done", first);
    tracker.addEventListener("done", second);
    tracker.removeEventListener("done", first);
    tracker.removeEventListener("done", first);

    tracker.signalDone();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  test("removing self during dispatch does not skip subsequent listeners", () => {
    const tracker = new LeafDoneTracker("SelfRemove");
    const calls: string[] = [];

    const first = () => {
      calls.push("first");
      tracker.removeEventListener("done", first);
    };
    const second = () => {
      calls.push("second");
    };
    const third = () => {
      calls.push("third");
    };

    tracker.addEventListener("done", first);
    tracker.addEventListener("done", second);
    tracker.addEventListener("done", third);

    tracker.signalDone();
    expect(calls).toEqual(["first", "second", "third"]);

    // Verify first was actually removed for subsequent dispatches
    calls.length = 0;
    tracker.reset();
    tracker.signalDone();
    expect(calls).toEqual(["second", "third"]);
  });

  test("adding a listener during dispatch does not invoke it mid-dispatch", () => {
    const tracker = new LeafDoneTracker("AddDuringDispatch");
    const addedDuringDispatch = vi.fn();

    tracker.addEventListener("done", () => {
      tracker.addEventListener("done", addedDuringDispatch);
    });

    tracker.signalDone();
    expect(addedDuringDispatch).not.toHaveBeenCalled();

    tracker.reset();
    tracker.signalDone();
    expect(addedDuringDispatch).toHaveBeenCalledTimes(1);
  });

  test("registering the same listener twice deduplicates cleanly", () => {
    const tracker = new LeafDoneTracker("Dedup");
    const listener = vi.fn();

    tracker.addEventListener("done", listener);
    tracker.addEventListener("done", listener);

    tracker.signalDone();
    expect(listener).toHaveBeenCalledTimes(1);

    tracker.removeEventListener("done", listener);
    tracker.reset();
    tracker.signalDone();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("NodeDoneTracker.abort() aborts pending children, does not dispatch done/error, and is idempotent", () => {
    const parent = new NodeDoneTracker("Parent");
    const pendingChild = new LeafDoneTracker("PendingChild");
    const doneChild = new LeafDoneTracker("DoneChild");
    const nestedNode = new NodeDoneTracker("NestedNode");
    const nestedLeaf = new LeafDoneTracker("NestedLeaf");

    nestedNode.add(nestedLeaf);
    parent.add(pendingChild);
    parent.add(doneChild);
    parent.add(nestedNode);
    doneChild.signalDone();

    const onParentAbort = vi.fn();
    const onParentDone = vi.fn();
    const onParentError = vi.fn();
    const onPendingChildAbort = vi.fn();
    const onDoneChildAbort = vi.fn();
    const onNestedNodeAbort = vi.fn();
    const onNestedLeafAbort = vi.fn();

    parent.addEventListener("abort", onParentAbort);
    parent.addEventListener("done", onParentDone);
    parent.addEventListener("error", onParentError);
    pendingChild.addEventListener("abort", onPendingChildAbort);
    doneChild.addEventListener("abort", onDoneChildAbort);
    nestedNode.addEventListener("abort", onNestedNodeAbort);
    nestedLeaf.addEventListener("abort", onNestedLeafAbort);

    parent.abort();

    expect(parent.aborted).toBe(true);
    expect(parent.done).toBe(false);
    expect(parent.errored).toBe(false);
    expect(pendingChild.aborted).toBe(true);
    expect(doneChild.aborted).toBe(false);
    expect(doneChild.done).toBe(true);
    expect(nestedNode.aborted).toBe(true);
    expect(nestedLeaf.aborted).toBe(true);

    expect(onParentAbort).toHaveBeenCalledTimes(1);
    expect(onParentDone).not.toHaveBeenCalled();
    expect(onParentError).not.toHaveBeenCalled();
    expect(onPendingChildAbort).toHaveBeenCalledTimes(1);
    expect(onDoneChildAbort).not.toHaveBeenCalled();
    expect(onNestedNodeAbort).toHaveBeenCalledTimes(1);
    expect(onNestedLeafAbort).toHaveBeenCalledTimes(1);

    // Second abort() is a no-op
    parent.abort();

    expect(onParentAbort).toHaveBeenCalledTimes(1);
    expect(onParentDone).not.toHaveBeenCalled();
    expect(onParentError).not.toHaveBeenCalled();
    expect(onPendingChildAbort).toHaveBeenCalledTimes(1);
    expect(onNestedNodeAbort).toHaveBeenCalledTimes(1);
    expect(onNestedLeafAbort).toHaveBeenCalledTimes(1);
  });

  test("LeafDoneTracker.abort() is idempotent", () => {
    const leaf = new LeafDoneTracker("Leaf");
    const onAbort = vi.fn();
    const onDone = vi.fn();
    const onError = vi.fn();

    leaf.addEventListener("abort", onAbort);
    leaf.addEventListener("done", onDone);
    leaf.addEventListener("error", onError);

    leaf.abort();
    leaf.abort();

    expect(leaf.aborted).toBe(true);
    expect(leaf.done).toBe(false);
    expect(leaf.errored).toBe(false);
    expect(onAbort).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  test("adding a pending sibling to an errored parent preserves error state", () => {
    const parent = new NodeDoneTracker("Parent");
    const erroredChild = new LeafDoneTracker("ErroredChild");
    const pendingSibling = new LeafDoneTracker("PendingSibling");
    const err = new Error("child failed");

    const onReset = vi.fn();
    const onError = vi.fn();
    parent.addEventListener("reset", onReset);
    parent.addEventListener("error", onError);

    parent.add(erroredChild);
    erroredChild.signalError(err);

    expect(parent.errored).toBe(true);
    expect(parent.error).toBe(err);
    expect(parent.errorSource).toBe(erroredChild);
    expect(onError).toHaveBeenCalledTimes(1);

    parent.add(pendingSibling);

    expect(parent.errored).toBe(true);
    expect(parent.done).toBe(false);
    expect(parent.error).toBe(err);
    expect(parent.errorSource).toBe(erroredChild);
    expect(onReset).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("adding a done sibling to an errored parent preserves error state", () => {
    const parent = new NodeDoneTracker("Parent");
    const erroredChild = new LeafDoneTracker("ErroredChild");
    const doneSibling = new LeafDoneTracker("DoneSibling");
    const err = new Error("child failed");

    const onReset = vi.fn();
    const onDone = vi.fn();
    parent.addEventListener("reset", onReset);
    parent.addEventListener("done", onDone);

    parent.add(erroredChild);
    erroredChild.signalError(err);

    doneSibling.signalDone();
    parent.add(doneSibling);

    expect(parent.errored).toBe(true);
    expect(parent.done).toBe(false);
    expect(parent.error).toBe(err);
    expect(parent.errorSource).toBe(erroredChild);
    expect(onReset).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  test("adding an errored sibling to an errored parent preserves original error", () => {
    const parent = new NodeDoneTracker("Parent");
    const firstChild = new LeafDoneTracker("FirstChild");
    const secondChild = new LeafDoneTracker("SecondChild");
    const firstErr = new Error("first error");
    const secondErr = new Error("second error");

    const onReset = vi.fn();
    const onError = vi.fn();
    parent.addEventListener("reset", onReset);
    parent.addEventListener("error", onError);

    parent.add(firstChild);
    firstChild.signalError(firstErr);

    secondChild.signalError(secondErr);
    parent.add(secondChild);

    expect(parent.errored).toBe(true);
    expect(parent.error).toBe(firstErr);
    expect(parent.errorSource).toBe(firstChild);
    expect(onReset).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  test("errored child resetting after pending sibling was added transitions parent to pending then done", () => {
    const parent = new NodeDoneTracker("Parent");
    const erroredChild = new LeafDoneTracker("ErroredChild");
    const pendingSibling = new LeafDoneTracker("PendingSibling");
    const err = new Error("child failed");

    const onReset = vi.fn();
    const onDone = vi.fn();
    parent.addEventListener("reset", onReset);
    parent.addEventListener("done", onDone);

    parent.add(erroredChild);
    erroredChild.signalError(err);
    parent.add(pendingSibling);

    expect(parent.errored).toBe(true);
    expect(onReset).not.toHaveBeenCalled();

    erroredChild.reset();

    expect(parent.errored).toBe(false);
    expect(parent.done).toBe(false);
    expect(parent.error).toBeNull();
    expect(parent.errorSource).toBeUndefined();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();

    erroredChild.signalDone();
    expect(parent.done).toBe(false);
    expect(onDone).not.toHaveBeenCalled();

    pendingSibling.signalDone();
    expect(parent.done).toBe(true);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
