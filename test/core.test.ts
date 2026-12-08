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
});
