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

  test("adding the same child twice does not attach duplicate listeners or duplicate handling", () => {
    const parent = new NodeDoneTracker("Parent");
    const child = new LeafDoneTracker("Child");

    parent.add(child);
    parent.add(child);

    expect(child.doneListeners).toHaveLength(1);
    expect(child.abortListeners).toHaveLength(1);
    expect(child.errorListeners).toHaveLength(1);
    expect(child.resetListeners).toHaveLength(1);

    const checkSpy = vi.spyOn(parent, "checkAndDispatchState");
    let parentDoneCount = 0;
    parent.addEventListener("done", () => {
      parentDoneCount++;
    });

    child.signalDone();

    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(parentDoneCount).toBe(1);
    expect(parent.done).toBe(true);
  });

  test("re-adding an already-added child does not spuriously reset a done or errored parent", () => {
    const doneParent = new NodeDoneTracker("DoneParent");
    const doneChild = new LeafDoneTracker("DoneChild");
    doneParent.add(doneChild);
    doneChild.signalDone();
    expect(doneParent.done).toBe(true);

    let doneParentResets = 0;
    doneParent.addEventListener("reset", () => {
      doneParentResets++;
    });

    doneParent.add(doneChild);
    expect(doneParent.done).toBe(true);
    expect(doneParentResets).toBe(0);
    expect(doneChild.doneListeners).toHaveLength(1);
    expect(doneChild.abortListeners).toHaveLength(1);
    expect(doneChild.errorListeners).toHaveLength(1);
    expect(doneChild.resetListeners).toHaveLength(1);

    const erroredParent = new NodeDoneTracker("ErroredParent");
    const erroredChild = new LeafDoneTracker("ErroredChild");
    erroredParent.add(erroredChild);
    erroredChild.signalError(new Error("boom"));
    expect(erroredParent.errored).toBe(true);

    let erroredParentResets = 0;
    erroredParent.addEventListener("reset", () => {
      erroredParentResets++;
    });

    erroredParent.add(erroredChild);
    expect(erroredParent.errored).toBe(true);
    expect(erroredParentResets).toBe(0);
    expect(erroredChild.doneListeners).toHaveLength(1);
    expect(erroredChild.abortListeners).toHaveLength(1);
    expect(erroredChild.errorListeners).toHaveLength(1);
    expect(erroredChild.resetListeners).toHaveLength(1);
  });

  test("aborting a child removes parent listeners from the child", () => {
    const parent = new NodeDoneTracker("Parent");
    const child = new LeafDoneTracker("Child");

    parent.add(child);
    expect(child.doneListeners).toHaveLength(1);
    expect(child.abortListeners).toHaveLength(1);
    expect(child.errorListeners).toHaveLength(1);
    expect(child.resetListeners).toHaveLength(1);

    child.abort();

    expect(child.doneListeners).toHaveLength(0);
    expect(child.abortListeners).toHaveLength(0);
    expect(child.errorListeners).toHaveLength(0);
    expect(child.resetListeners).toHaveLength(0);
  });

  test("aborting a child removes only parent listeners and never removes unrelated listeners", () => {
    const parent = new NodeDoneTracker("Parent");
    const child = new LeafDoneTracker("Child");

    const otherDone = vi.fn();
    const otherAbort = vi.fn();
    const otherError = vi.fn();
    const otherReset = vi.fn();

    child.addEventListener("done", otherDone);
    child.addEventListener("abort", otherAbort);
    child.addEventListener("error", otherError);
    child.addEventListener("reset", otherReset);

    parent.add(child);
    expect(child.doneListeners).toHaveLength(2);
    expect(child.abortListeners).toHaveLength(2);
    expect(child.errorListeners).toHaveLength(2);
    expect(child.resetListeners).toHaveLength(2);

    child.abort();

    expect(child.doneListeners).toEqual(new Set([otherDone]));
    expect(child.abortListeners).toEqual(new Set([otherAbort]));
    expect(child.errorListeners).toEqual(new Set([otherError]));
    expect(child.resetListeners).toEqual(new Set([otherReset]));
    expect(otherAbort).toHaveBeenCalledTimes(1);

    // Aborting again must not call removeEventListener a second time
    child.abort();
    expect(child.doneListeners).toEqual(new Set([otherDone]));
    expect(child.abortListeners).toEqual(new Set([otherAbort]));
    expect(child.errorListeners).toEqual(new Set([otherError]));
    expect(child.resetListeners).toEqual(new Set([otherReset]));
  });

  test("remove detaches done child and listeners without aborting or mutating state", () => {
    const parent = new NodeDoneTracker("Parent");
    const doneChild = new LeafDoneTracker("DoneChild");

    parent.add(doneChild);
    doneChild.signalDone();

    expect(parent.done).toBe(true);
    expect(doneChild.done).toBe(true);
    expect((parent as any).children.size).toBe(1);

    let externalResetCount = 0;
    doneChild.addEventListener("reset", () => {
      externalResetCount++;
    });

    parent.remove(doneChild);

    expect((parent as any).children.size).toBe(0);
    expect(doneChild.done).toBe(true);
    expect(doneChild.aborted).toBe(false);
    expect(parent.done).toBe(true);
    expect(doneChild.doneListeners).toHaveLength(0);
    expect(doneChild.abortListeners).toHaveLength(0);
    expect(doneChild.errorListeners).toHaveLength(0);
    expect(doneChild.resetListeners).toHaveLength(1);

    // Calling remove twice should be a no-op and must not detach unrelated listeners
    parent.remove(doneChild);
    expect(doneChild.resetListeners).toHaveLength(1);

    // Resetting the removed child must not affect the parent
    doneChild.reset();
    expect(externalResetCount).toBe(1);
    expect(parent.done).toBe(true);
  });

  test("remove updates pending parent state appropriately", () => {
    const parent = new NodeDoneTracker("Parent");
    const doneChild = new LeafDoneTracker("DoneChild");
    const pendingChild = new LeafDoneTracker("PendingChild");

    parent.add(doneChild);
    parent.add(pendingChild);
    doneChild.signalDone();

    expect(parent.done).toBe(false);

    parent.remove(doneChild);
    expect((parent as any).children.size).toBe(1);
    expect(doneChild.done).toBe(true);
    expect(doneChild.aborted).toBe(false);
    expect(parent.done).toBe(false);

    pendingChild.signalDone();
    expect(parent.done).toBe(true);
  });

  suite("aborting errored children", () => {
    test("errored child aborts while remaining child is done -> parent resets and becomes done", () => {
      const parent = new NodeDoneTracker("Parent");
      const doneChild = new LeafDoneTracker("DoneChild");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      const events: string[] = [];
      parent.addEventListener("reset", () => events.push("reset"));
      parent.addEventListener("done", () => events.push("done"));
      parent.addEventListener("error", () => events.push("error"));

      parent.add(doneChild);
      parent.add(erroredChild);

      doneChild.signalDone();
      const err = new Error("boom");
      erroredChild.signalError(err);

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err);
      expect(parent.errorSource).toBe(erroredChild);
      expect(parent.done).toBe(false);

      erroredChild.abort();

      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.errorSource).toBeUndefined();
      expect(parent.done).toBe(true);
      expect(events).toEqual(["error", "reset", "done"]);
    });

    test("errored child aborts while remaining child is pending -> parent resets to pending then becomes done", () => {
      const parent = new NodeDoneTracker("Parent");
      const pendingChild = new LeafDoneTracker("PendingChild");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      const events: string[] = [];
      parent.addEventListener("reset", () => events.push("reset"));
      parent.addEventListener("done", () => events.push("done"));
      parent.addEventListener("error", () => events.push("error"));

      parent.add(pendingChild);
      parent.add(erroredChild);

      const err = new Error("boom");
      erroredChild.signalError(err);
      expect(parent.errored).toBe(true);

      erroredChild.abort();

      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.errorSource).toBeUndefined();
      expect(parent.done).toBe(false);
      expect(events).toEqual(["error", "reset"]);

      pendingChild.signalDone();

      expect(parent.done).toBe(true);
      expect(parent.errored).toBe(false);
      expect(events).toEqual(["error", "reset", "done"]);
    });

    test("errored child aborts when no children remain -> parent resets and becomes done unless skipped", () => {
      const parent = new NodeDoneTracker("Parent");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      parent.add(erroredChild);
      erroredChild.signalError(new Error("boom"));
      expect(parent.errored).toBe(true);

      erroredChild.abort();

      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.errorSource).toBeUndefined();
      expect(parent.done).toBe(true);

      // When skipped, parent resets to pending and stays not done until unskipped
      const skippedParent = new NodeDoneTracker("SkippedParent");
      const erroredChild2 = new LeafDoneTracker("ErroredChild2");

      skippedParent.add(erroredChild2);
      erroredChild2.signalError(new Error("boom 2"));
      expect(skippedParent.errored).toBe(true);

      skippedParent.skip = true;
      erroredChild2.abort();

      expect(skippedParent.errored).toBe(false);
      expect(skippedParent.error).toBeNull();
      expect(skippedParent.errorSource).toBeUndefined();
      expect(skippedParent.done).toBe(false);

      skippedParent.skip = false;
      skippedParent.checkAndDispatchState();
      expect(skippedParent.done).toBe(true);
    });

    test("errored child aborts while another sibling is also errored -> parent transitions to remaining sibling error", () => {
      const parent = new NodeDoneTracker("Parent");
      const erroredChild1 = new LeafDoneTracker("ErroredChild1");
      const erroredChild2 = new LeafDoneTracker("ErroredChild2");

      const errors: Array<[unknown, unknown]> = [];
      const onReset = vi.fn();
      parent.addEventListener("reset", onReset);
      parent.addEventListener("error", ([err, source]) =>
        errors.push([err, source])
      );

      parent.add(erroredChild1);
      parent.add(erroredChild2);

      const err1 = new Error("error 1");
      const err2 = new Error("error 2");
      erroredChild1.signalError(err1);
      erroredChild2.signalError(err2);

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err1);
      expect(parent.errorSource).toBe(erroredChild1);
      expect(onReset).toHaveBeenCalledTimes(0);

      erroredChild1.abort();

      expect(onReset).toHaveBeenCalledTimes(1);
      expect(parent.errored).toBe(true);
      expect(parent.done).toBe(false);
      expect(parent.error).toBe(err2);
      expect(parent.errorSource).toBe(erroredChild2);
      expect(errors).toEqual([
        [err1, erroredChild1],
        [err2, erroredChild2],
      ]);
    });

    test("non-source errored sibling aborts while primary errored sibling remains -> no spurious reset", () => {
      const parent = new NodeDoneTracker("Parent");
      const erroredChild1 = new LeafDoneTracker("ErroredChild1");
      const erroredChild2 = new LeafDoneTracker("ErroredChild2");

      const onReset = vi.fn();
      const onError = vi.fn();
      parent.addEventListener("reset", onReset);
      parent.addEventListener("error", onError);

      parent.add(erroredChild1);
      parent.add(erroredChild2);

      const err1 = new Error("error 1");
      const err2 = new Error("error 2");
      erroredChild1.signalError(err1);
      erroredChild2.signalError(err2);

      expect(onError).toHaveBeenCalledTimes(1);

      erroredChild2.abort();

      expect(onReset).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err1);
      expect(parent.errorSource).toBe(erroredChild1);
    });

    test("pending child aborts while another child is errored -> parent stays errored with no spurious reset", () => {
      const parent = new NodeDoneTracker("Parent");
      const erroredChild = new LeafDoneTracker("ErroredChild");
      const pendingChild = new LeafDoneTracker("PendingChild");

      const onReset = vi.fn();
      const onError = vi.fn();
      const onDone = vi.fn();
      parent.addEventListener("reset", onReset);
      parent.addEventListener("error", onError);
      parent.addEventListener("done", onDone);

      parent.add(erroredChild);
      parent.add(pendingChild);

      const err = new Error("boom");
      erroredChild.signalError(err);
      expect(parent.errored).toBe(true);
      expect(onError).toHaveBeenCalledTimes(1);

      pendingChild.abort();

      expect(onReset).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onDone).not.toHaveBeenCalled();
      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err);
      expect(parent.errorSource).toBe(erroredChild);
      expect(parent.done).toBe(false);
    });

    test("nested NodeDoneTracker: errored grandchild aborts -> parent and grandparent recover", () => {
      const grandparent = new NodeDoneTracker("Grandparent");
      const parent = new NodeDoneTracker("Parent");
      const doneSibling = new LeafDoneTracker("DoneSibling");
      const erroredGrandchild = new LeafDoneTracker("ErroredGrandchild");
      const pendingGrandchild = new LeafDoneTracker("PendingGrandchild");

      grandparent.add(parent);
      grandparent.add(doneSibling);
      parent.add(erroredGrandchild);
      parent.add(pendingGrandchild);

      doneSibling.signalDone();
      const err = new Error("grandchild boom");
      erroredGrandchild.signalError(err);

      expect(parent.errored).toBe(true);
      expect(parent.errorSource).toBe(erroredGrandchild);
      expect(grandparent.errored).toBe(true);
      expect(grandparent.errorSource).toBe(erroredGrandchild);

      erroredGrandchild.abort();

      expect(parent.errored).toBe(false);
      expect(parent.done).toBe(false);
      expect(grandparent.errored).toBe(false);
      expect(grandparent.done).toBe(false);

      pendingGrandchild.signalDone();

      expect(parent.done).toBe(true);
      expect(parent.errored).toBe(false);
      expect(grandparent.done).toBe(true);
      expect(grandparent.errored).toBe(false);
    });

    test("nested NodeDoneTracker: errored child NodeDoneTracker itself aborts -> grandparent recovers", () => {
      const grandparent = new NodeDoneTracker("Grandparent");
      const parent = new NodeDoneTracker("Parent");
      const doneSibling = new LeafDoneTracker("DoneSibling");
      const erroredGrandchild = new LeafDoneTracker("ErroredGrandchild");

      grandparent.add(parent);
      grandparent.add(doneSibling);
      parent.add(erroredGrandchild);

      doneSibling.signalDone();
      const err = new Error("grandchild boom");
      erroredGrandchild.signalError(err);

      expect(parent.errored).toBe(true);
      expect(parent.errorSource).toBe(erroredGrandchild);
      expect(grandparent.errored).toBe(true);
      expect(grandparent.errorSource).toBe(erroredGrandchild);

      parent.abort();

      expect(parent.aborted).toBe(true);
      expect(erroredGrandchild.aborted).toBe(true);
      expect(grandparent.errored).toBe(false);
      expect(grandparent.error).toBeNull();
      expect(grandparent.errorSource).toBeUndefined();
      expect(grandparent.done).toBe(true);
    });
  });

  suite("removing errored children", () => {
    test("removing errored child recovers parent to done when remaining sibling is done", () => {
      const parent = new NodeDoneTracker("Parent");
      const doneChild = new LeafDoneTracker("DoneChild");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      parent.add(doneChild);
      parent.add(erroredChild);

      doneChild.signalDone();
      erroredChild.signalError(new Error("boom"));

      expect(parent.errored).toBe(true);
      expect(parent.done).toBe(false);

      parent.remove(erroredChild);

      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.errorSource).toBeUndefined();
      expect(parent.done).toBe(true);
      expect(erroredChild.aborted).toBe(false);
    });

    test("removing errored child recovers parent to pending when pending sibling remains", () => {
      const parent = new NodeDoneTracker("Parent");
      const pendingChild = new LeafDoneTracker("PendingChild");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      parent.add(pendingChild);
      parent.add(erroredChild);

      erroredChild.signalError(new Error("boom"));
      expect(parent.errored).toBe(true);

      parent.remove(erroredChild);

      expect(parent.errored).toBe(false);
      expect(parent.done).toBe(false);

      pendingChild.signalDone();
      expect(parent.done).toBe(true);
    });

    test("removing errored child picks up remaining errored sibling error", () => {
      const parent = new NodeDoneTracker("Parent");
      const errored1 = new LeafDoneTracker("Errored1");
      const errored2 = new LeafDoneTracker("Errored2");

      parent.add(errored1);
      parent.add(errored2);

      const err1 = new Error("first");
      const err2 = new Error("second");
      errored1.signalError(err1);
      errored2.signalError(err2);

      expect(parent.error).toBe(err1);
      expect(parent.errorSource).toBe(errored1);

      parent.remove(errored1);

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err2);
      expect(parent.errorSource).toBe(errored2);
    });
  });
});
