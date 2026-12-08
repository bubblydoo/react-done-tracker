import { expect, suite, test, vi } from "vitest";
import { DoneTrackerError, LeafDoneTracker, NodeDoneTracker } from "../src";

const flushMicrotasks = () => new Promise<void>((resolve) => queueMicrotask(resolve));

suite("Core Tests", () => {
  test("basic example (microtask-coalesced flush)", async () => {
    const parent = new NodeDoneTracker("Test");

    let done = false;
    parent.addEventListener("done", () => {
      done = true;
    });

    const child = new LeafDoneTracker("Child");
    parent.attach(child);
    child.signalDone();

    expect(child.done).toBe(true);
    // Parent evaluates in a single coalesced microtask
    expect(parent.done).toBe(false);

    await flushMicrotasks();

    expect(done).toBe(true);
    expect(parent.done).toBe(true);
  });

  test("basic example (explicit synchronous flush)", () => {
    const parent = new NodeDoneTracker("Test");
    const child = new LeafDoneTracker("Child");
    parent.add(child);
    child.signalDone();
    parent.flush();

    expect(parent.done).toBe(true);
    expect(child.done).toBe(true);
  });

  test("coalesces sibling attach + signalDone in the same tick without bogus done", async () => {
    const parent = new NodeDoneTracker("Parent");
    const onDone = vi.fn();
    parent.addEventListener("done", onDone);

    const child1 = new LeafDoneTracker("Child1");
    const child2 = new LeafDoneTracker("Child2");

    parent.attach(child1);
    child1.signalDone();
    parent.attach(child2); // pending sibling attached in same tick

    await flushMicrotasks();

    expect(parent.done).toBe(false);
    expect(onDone).not.toHaveBeenCalled();

    child2.signalDone();
    await flushMicrotasks();

    expect(parent.done).toBe(true);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test("skipping", async () => {
    const parent = new NodeDoneTracker("Test");
    parent.skip = true;
    const child = new LeafDoneTracker("Child");
    parent.add(child);
    child.signalDone();
    await flushMicrotasks();
    expect(parent.done).toBe(false);

    parent.skip = false;
    await flushMicrotasks();
    expect(parent.done).toBe(true);

    // Flipping skip back to true invalidates done synchronously
    parent.skip = true;
    expect(parent.done).toBe(false);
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
    parent.flush();

    expect(parent.errored).toBe(true);
    expect(parent.error).toBe(err);
    expect(parent.errorSource).toBe(erroredChild);
    expect(onError).toHaveBeenCalledTimes(1);

    parent.add(pendingSibling);
    parent.flush();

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
    parent.flush();

    doneSibling.signalDone();
    parent.add(doneSibling);
    parent.flush();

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
    parent.flush();

    secondChild.signalError(secondErr);
    parent.add(secondChild);
    parent.flush();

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
    parent.flush();

    expect(parent.errored).toBe(true);
    expect(onReset).not.toHaveBeenCalled();

    erroredChild.reset();
    parent.flush();

    expect(parent.errored).toBe(false);
    expect(parent.done).toBe(false);
    expect(parent.error).toBeNull();
    expect(parent.errorSource).toBeUndefined();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();

    erroredChild.signalDone();
    parent.flush();
    expect(parent.done).toBe(false);
    expect(onDone).not.toHaveBeenCalled();

    pendingSibling.signalDone();
    parent.flush();
    expect(parent.done).toBe(true);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test("attaching the same child twice deduplicates cleanly", async () => {
    const parent = new NodeDoneTracker("Parent");
    const child = new LeafDoneTracker("Child");

    parent.attach(child);
    parent.attach(child);

    expect((parent as any).children.size).toBe(1);
    expect(child._parents.size).toBe(1);

    const onDone = vi.fn();
    parent.addEventListener("done", onDone);

    child.signalDone();
    await flushMicrotasks();

    expect(onDone).toHaveBeenCalledTimes(1);
    expect(parent.done).toBe(true);
  });

  test("re-attaching an already-added child does not spuriously reset a done or errored parent", () => {
    const doneParent = new NodeDoneTracker("DoneParent");
    const doneChild = new LeafDoneTracker("DoneChild");
    doneParent.attach(doneChild);
    doneChild.signalDone();
    doneParent.flush();
    expect(doneParent.done).toBe(true);

    const onDoneParentReset = vi.fn();
    doneParent.addEventListener("reset", onDoneParentReset);

    doneParent.attach(doneChild);
    doneParent.flush();
    expect(doneParent.done).toBe(true);
    expect(onDoneParentReset).not.toHaveBeenCalled();

    const erroredParent = new NodeDoneTracker("ErroredParent");
    const erroredChild = new LeafDoneTracker("ErroredChild");
    erroredParent.attach(erroredChild);
    erroredChild.signalError(new Error("boom"));
    erroredParent.flush();
    expect(erroredParent.errored).toBe(true);

    const onErroredParentReset = vi.fn();
    erroredParent.addEventListener("reset", onErroredParentReset);

    erroredParent.attach(erroredChild);
    erroredParent.flush();
    expect(erroredParent.errored).toBe(true);
    expect(onErroredParentReset).not.toHaveBeenCalled();
  });

  test("symmetric attach/detach removes child and parent link without aborting", () => {
    const parent = new NodeDoneTracker("Parent");
    const doneChild = new LeafDoneTracker("DoneChild");

    const detach = parent.attach(doneChild);
    doneChild.signalDone();
    parent.flush();

    expect(parent.done).toBe(true);
    expect((parent as any).children.size).toBe(1);
    expect(doneChild._parents.size).toBe(1);

    detach();
    parent.flush();

    expect((parent as any).children.size).toBe(0);
    expect(doneChild._parents.size).toBe(0);
    expect(doneChild.done).toBe(true);
    expect(doneChild.aborted).toBe(false);
    expect(parent.done).toBe(true);

    // Calling detach twice is a safe no-op
    detach();
    expect((parent as any).children.size).toBe(0);

    // Resetting the detached child does not affect the parent
    doneChild.reset();
    parent.flush();
    expect(parent.done).toBe(true);
  });

  test("remove updates pending parent state appropriately", () => {
    const parent = new NodeDoneTracker("Parent");
    const doneChild = new LeafDoneTracker("DoneChild");
    const pendingChild = new LeafDoneTracker("PendingChild");

    parent.add(doneChild);
    parent.add(pendingChild);
    doneChild.signalDone();
    parent.flush();

    expect(parent.done).toBe(false);

    parent.remove(doneChild);
    parent.flush();
    expect((parent as any).children.size).toBe(1);
    expect(doneChild.done).toBe(true);
    expect(doneChild.aborted).toBe(false);
    expect(parent.done).toBe(false);

    pendingChild.signalDone();
    parent.flush();
    expect(parent.done).toBe(true);
  });

  test("synchronous done -> pending invalidation when child resets or pending child attaches", () => {
    const grandparent = new NodeDoneTracker("Grandparent");
    const parent = new NodeDoneTracker("Parent");
    const child = new LeafDoneTracker("Child");

    grandparent.attach(parent);
    parent.attach(child);
    child.signalDone();
    grandparent.flush();

    expect(parent.done).toBe(true);
    expect(grandparent.done).toBe(true);

    // Child reset must immediately invalidate parent.done & grandparent.done synchronously
    child.reset();
    expect(parent.done).toBe(false);
    expect(grandparent.done).toBe(false);

    child.signalDone();
    grandparent.flush();
    expect(grandparent.done).toBe(true);

    // Attaching a pending sibling must also immediately invalidate done synchronously
    const pending = new LeafDoneTracker("Pending");
    parent.attach(pending);
    expect(parent.done).toBe(false);
    expect(grandparent.done).toBe(false);
  });

  suite("aborting / removing errored children", () => {
    test("errored child aborts while remaining child is done -> parent recovers to done", () => {
      const parent = new NodeDoneTracker("Parent");
      const doneChild = new LeafDoneTracker("DoneChild");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      parent.add(doneChild);
      parent.add(erroredChild);

      doneChild.signalDone();
      const err = new Error("boom");
      erroredChild.signalError(err);
      parent.flush();

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err);
      expect(parent.done).toBe(false);

      const onDone = vi.fn();
      parent.addEventListener("done", onDone);

      erroredChild.abort();
      parent.flush();

      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.errorSource).toBeUndefined();
      expect(parent.done).toBe(true);
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    test("errored child aborts while remaining child is pending -> parent recovers to pending then done", () => {
      const parent = new NodeDoneTracker("Parent");
      const pendingChild = new LeafDoneTracker("PendingChild");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      parent.add(pendingChild);
      parent.add(erroredChild);

      erroredChild.signalError(new Error("boom"));
      parent.flush();
      expect(parent.errored).toBe(true);

      const onReset = vi.fn();
      const onDone = vi.fn();
      parent.addEventListener("reset", onReset);
      parent.addEventListener("done", onDone);

      erroredChild.abort();
      parent.flush();

      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.done).toBe(false);
      expect(onReset).toHaveBeenCalledTimes(1);
      expect(onDone).not.toHaveBeenCalled();

      pendingChild.signalDone();
      parent.flush();

      expect(parent.done).toBe(true);
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    test("errored child aborts when no children remain -> parent becomes done unless skipped", () => {
      const parent = new NodeDoneTracker("Parent");
      const erroredChild = new LeafDoneTracker("ErroredChild");
      parent.add(erroredChild);
      erroredChild.signalError(new Error("boom"));
      parent.flush();
      expect(parent.errored).toBe(true);

      erroredChild.abort();
      parent.flush();
      expect(parent.errored).toBe(false);
      expect(parent.done).toBe(true);

      const skippedParent = new NodeDoneTracker("SkippedParent");
      const erroredChild2 = new LeafDoneTracker("ErroredChild2");
      skippedParent.add(erroredChild2);
      erroredChild2.signalError(new Error("boom2"));
      skippedParent.flush();
      expect(skippedParent.errored).toBe(true);

      skippedParent.skip = true;
      erroredChild2.abort();
      skippedParent.flush();
      expect(skippedParent.errored).toBe(false);
      expect(skippedParent.done).toBe(false);
    });

    test("errored child aborts while another sibling is also errored -> parent transitions to remaining sibling error", () => {
      const parent = new NodeDoneTracker("Parent");
      const erroredChild1 = new LeafDoneTracker("ErroredChild1");
      const erroredChild2 = new LeafDoneTracker("ErroredChild2");

      parent.add(erroredChild1);
      parent.add(erroredChild2);

      const err1 = new Error("first error");
      const err2 = new Error("second error");
      erroredChild1.signalError(err1);
      erroredChild2.signalError(err2);
      parent.flush();

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err1);
      expect(parent.errorSource).toBe(erroredChild1);

      const onError = vi.fn();
      parent.addEventListener("error", onError);

      erroredChild1.abort();
      parent.flush();

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err2);
      expect(parent.errorSource).toBe(erroredChild2);
      expect(parent.done).toBe(false);
      expect(onError).toHaveBeenCalledWith([err2, erroredChild2]);
    });

    test("non-source errored sibling or pending sibling aborts while primary errored sibling remains -> no spurious reset", () => {
      const parent = new NodeDoneTracker("Parent");
      const erroredChild1 = new LeafDoneTracker("ErroredChild1");
      const erroredChild2 = new LeafDoneTracker("ErroredChild2");
      const pendingChild = new LeafDoneTracker("PendingChild");

      parent.add(erroredChild1);
      parent.add(erroredChild2);
      parent.add(pendingChild);

      const err1 = new Error("first error");
      const err2 = new Error("second error");
      erroredChild1.signalError(err1);
      erroredChild2.signalError(err2);
      parent.flush();

      const onReset = vi.fn();
      const onError = vi.fn();
      parent.addEventListener("reset", onReset);
      parent.addEventListener("error", onError);

      erroredChild2.abort();
      pendingChild.abort();
      parent.flush();

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(err1);
      expect(parent.errorSource).toBe(erroredChild1);
      expect(onReset).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
    });

    test("nested NodeDoneTracker: errored grandchild aborts -> parent and grandparent recover", () => {
      const grandparent = new NodeDoneTracker("Grandparent");
      const parent = new NodeDoneTracker("Parent");
      const doneSibling = new LeafDoneTracker("DoneSibling");
      const erroredGrandchild = new LeafDoneTracker("ErroredGrandchild");

      grandparent.add(parent);
      grandparent.add(doneSibling);
      parent.add(erroredGrandchild);

      doneSibling.signalDone();
      erroredGrandchild.signalError(new Error("grandchild boom"));
      grandparent.flush();

      expect(parent.errored).toBe(true);
      expect(grandparent.errored).toBe(true);

      erroredGrandchild.abort();
      grandparent.flush();

      expect(parent.errored).toBe(false);
      expect(parent.done).toBe(true);
      expect(grandparent.errored).toBe(false);
      expect(grandparent.done).toBe(true);
    });

    test("removing errored child via parent.remove() recovers parent cleanly", () => {
      const parent = new NodeDoneTracker("Parent");
      const doneChild = new LeafDoneTracker("DoneChild");
      const erroredChild = new LeafDoneTracker("ErroredChild");

      parent.attach(doneChild);
      parent.attach(erroredChild);

      doneChild.signalDone();
      erroredChild.signalError(new Error("boom"));
      parent.flush();
      expect(parent.errored).toBe(true);

      parent.remove(erroredChild);
      parent.flush();

      expect(parent.errored).toBe(false);
      expect(parent.done).toBe(true);
      expect(erroredChild.aborted).toBe(false);
    });
  });

  suite("whenDone()", () => {
    test("resolves when tracker finishes and immediately when already done", async () => {
      const parent = new NodeDoneTracker("Parent");
      const child = new LeafDoneTracker("Child");
      parent.attach(child);

      const p1 = parent.whenDone();
      const p2 = parent.whenDone();
      // Caches the same promise while pending
      expect(p1).toBe(p2);

      child.signalDone();
      await expect(p1).resolves.toBeUndefined();

      // Already done -> resolves immediately
      await expect(parent.whenDone()).resolves.toBeUndefined();
    });

    test("rejects with error when tracker errors", async () => {
      const parent = new NodeDoneTracker("Parent");
      const child = new LeafDoneTracker("Child");
      parent.attach(child);

      const err = new Error("render failed");
      const p = parent.whenDone();
      child.signalError(err);

      await expect(p).rejects.toBe(err);
      // Already errored -> rejects immediately
      await expect(parent.whenDone()).rejects.toBe(err);
    });

    test("rejects with DoneTrackerError when tracker is aborted", async () => {
      const parent = new NodeDoneTracker("Parent");
      const p = parent.whenDone();
      parent.abort();

      await expect(p).rejects.toBeInstanceOf(DoneTrackerError);
      await expect(parent.whenDone()).rejects.toBeInstanceOf(DoneTrackerError);
    });
  });
});
