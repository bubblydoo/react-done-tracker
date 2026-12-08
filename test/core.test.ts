import { describe, expect, suite, test, vi } from "vitest";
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

  describe.each(["", 0, false])("falsy error %j", (falsyError) => {
    test("LeafDoneTracker handles falsy error and resets properly", () => {
      const leaf = new LeafDoneTracker("Leaf");
      const onError = vi.fn();
      const onDone = vi.fn();
      leaf.addEventListener("error", onError);
      leaf.addEventListener("done", onDone);

      leaf.signalError(falsyError);

      expect(leaf.errored).toBe(true);
      expect(leaf.error).toBe(falsyError);
      expect(leaf.errorSource).toBe(leaf);
      expect(leaf.done).toBe(false);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith([falsyError, leaf]);

      // Subsequent signalDone or signalError should be ignored while errored
      leaf.signalDone();
      leaf.signalError("another error");
      expect(leaf.done).toBe(false);
      expect(leaf.errored).toBe(true);
      expect(leaf.error).toBe(falsyError);
      expect(onDone).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);

      leaf.reset();

      expect(leaf.errored).toBe(false);
      expect(leaf.error).toBeNull();
      expect(leaf.errorSource).toBeUndefined();
      expect(leaf.done).toBe(false);
    });

    test("NodeDoneTracker propagates falsy error from child and resets properly", () => {
      const parent = new NodeDoneTracker("Parent");
      const child = new LeafDoneTracker("Child");
      const sibling = new LeafDoneTracker("Sibling");
      const onError = vi.fn();
      const onDone = vi.fn();
      parent.addEventListener("error", onError);
      parent.addEventListener("done", onDone);

      parent.add(child);
      parent.add(sibling);

      child.signalError(falsyError);

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(falsyError);
      expect(parent.errorSource).toBe(child);
      expect(parent.done).toBe(false);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith([falsyError, child]);

      // Sibling finishing or checkAndDispatchState should not override errored state
      sibling.signalDone();
      parent.checkAndDispatchState();
      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(falsyError);
      expect(parent.done).toBe(false);
      expect(onDone).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalledTimes(1);

      parent.reset();

      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.errorSource).toBeUndefined();
      expect(parent.done).toBe(false);
    });

    test("NodeDoneTracker detects already-errored child with falsy error when added", () => {
      const parent = new NodeDoneTracker("Parent");
      const child = new LeafDoneTracker("Child");
      const onError = vi.fn();
      parent.addEventListener("error", onError);

      child.signalError(falsyError);
      parent.add(child);

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(falsyError);
      expect(parent.errorSource).toBe(child);
      expect(parent.done).toBe(false);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith([falsyError, child]);
    });

    test("resetting a child that had a falsy error resets the parent", () => {
      const parent = new NodeDoneTracker("Parent");
      const child = new LeafDoneTracker("Child");
      const onReset = vi.fn();
      parent.addEventListener("reset", onReset);

      parent.add(child);
      child.signalError(falsyError);

      expect(parent.errored).toBe(true);
      expect(parent.error).toBe(falsyError);

      child.reset();

      expect(onReset).toHaveBeenCalledTimes(1);
      expect(parent.errored).toBe(false);
      expect(parent.error).toBeNull();
      expect(parent.errorSource).toBeUndefined();
      expect(parent.done).toBe(false);

      child.signalDone();
      expect(parent.done).toBe(true);
      expect(parent.errored).toBe(false);
    });
  });
});
