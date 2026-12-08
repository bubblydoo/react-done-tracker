import React, { useEffect, useState, use, act } from "react";
import { expect, test, describe, suite, vi } from "vitest";
import { render as origRender } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  useDoneTracker,
  useDoneTrackerSubscription,
  DoneTrackedSuspense,
  DoneTrackerProvider,
  LeafDoneTracker,
  NodeDoneTracker,
  useNodeDoneTracker,
} from "../src";

suite("React Tests", () => {
  describe.each([true, false])("strict mode %s", (reactStrictMode) => {
    const render = (...args: Parameters<typeof origRender>) => {
      args[1] ??= {};
      args[1].reactStrictMode = reactStrictMode;
      return origRender(...args);
    };

    test("it is immediately done", () => {
      function ImmediatelyDone() {
        useDoneTracker({
          name: "Immediately Done",
          done: true,
        });

        return <div>done</div>;
      }

      const doneTracker = new NodeDoneTracker();

      render(
        <DoneTrackerProvider doneTracker={doneTracker}>
          <ImmediatelyDone />
        </DoneTrackerProvider>
      );

      expect(doneTracker.done).toBe(true);
    });

    test("is done after 1 effect", () => {
      function DoneAfter1Effect() {
        const [done, setDone] = useState(false);

        useEffect(() => {
          setDone(true);
        }, []);

        useDoneTracker({
          name: "Done After 1 Effect",
          done,
        });

        return <div>done</div>;
      }

      const doneTracker = new NodeDoneTracker();

      render(
        <DoneTrackerProvider doneTracker={doneTracker}>
          <DoneAfter1Effect />
        </DoneTrackerProvider>
      );

      expect(doneTracker.done).toBe(true);
    });

    test("it errors immediately", () => {
      const error = new Error("error");

      function ImmediatelyErroring() {
        useDoneTracker({
          name: "Immediately Erroring",
          error,
        });

        return <div>oops</div>;
      }

      const doneTracker = new NodeDoneTracker();

      render(
        <DoneTrackerProvider doneTracker={doneTracker}>
          <ImmediatelyErroring />
        </DoneTrackerProvider>
      );

      expect(doneTracker.error).toBe(error);
    });

    test("just pending", () => {
      function JustPending() {
        useDoneTracker({
          name: "Just Pending",
          done: false,
        });

        return <div>pending</div>;
      }

      const doneTracker = new NodeDoneTracker();

      render(
        <DoneTrackerProvider doneTracker={doneTracker}>
          <JustPending />
        </DoneTrackerProvider>
      );

      expect(doneTracker.done).toBe(false);
      expect(doneTracker.error).toBeFalsy();
    });

    test("is pending and then done", async () => {
      let testSetDone: (v: boolean) => void;

      function PendingThenDone() {
        const [done, setDone] = useState(false);

        useDoneTracker({
          name: "Pending Then Done",
          done,
        });

        testSetDone = setDone;

        return <div>done: {done ? "yes" : "no"}</div>;
      }

      const doneTracker = new NodeDoneTracker();

      render(
        <DoneTrackerProvider doneTracker={doneTracker}>
          <PendingThenDone />
        </DoneTrackerProvider>
      );

      expect(doneTracker.done).toBe(false);

      await act(async () => {
        testSetDone(true);
      });

      expect(doneTracker.done).toBe(true);

      await act(async () => {
        testSetDone(false);
      });

      expect(doneTracker.done).toBe(false);
    });

    test("done tracked suspense", async () => {
      const doneTracker = new NodeDoneTracker();

      function Test({ promise }: { promise: Promise<void> }) {
        return (
          <DoneTrackerProvider doneTracker={doneTracker}>
            <DoneTrackedSuspense fallback={<div>Loading...</div>}>
              <PromiseUse promise={promise} />
            </DoneTrackedSuspense>
          </DoneTrackerProvider>
        );
      }

      const pwr1 = promiseWithResolvers<void>();

      function PromiseUse({ promise }: { promise: Promise<void> }) {
        use(promise);

        return <div>Promise resolved</div>;
      }

      await act(async () => {
        render(<Test promise={pwr1.promise} />);
      });

      expect(doneTracker.done).toBe(false);

      await act(async () => {
        pwr1.resolve();
      });

      expect(doneTracker.done).toBe(true);

      await act(async () => {
        render(<Test promise={pwr1.promise} />);
      });

      expect(doneTracker.done).toBe(true);

      const pwr2 = promiseWithResolvers<void>();

      await act(async () => {
        render(<Test promise={pwr2.promise} />);
      });

      expect(doneTracker.done).toBe(false);

      await act(async () => {
        pwr2.resolve();
      });

      expect(doneTracker.done).toBe(true);
    });

    test("immediately done with children", async () => {
      const Done = () => {
        useDoneTracker({
          name: "Done",
          done: true,
        });
        return <div>Done</div>;
      };
      const NotDone = () => {
        useDoneTracker({
          name: "Not Done",
          done: false,
        });
        return <div>Not Done</div>;
      };

      const Tree = () => {
        const parent = useNodeDoneTracker({ name: "Parent" });

        return (
          <DoneTrackerProvider doneTracker={parent}>
            <Done />
            <NotDone />
          </DoneTrackerProvider>
        );
      };

      const doneTracker = new NodeDoneTracker();

      await act(async () => {
        render(
          <DoneTrackerProvider doneTracker={doneTracker}>
            <Tree />
          </DoneTrackerProvider>
        );
      });

      expect(doneTracker.done).toBe(false);
    });

    test("meta test that effects are called twice in strict mode", async () => {
      let effectCount = 0;

      function DoubleEffect() {
        useEffect(() => {
          effectCount++;
        }, []);

        return <div>Double Effect</div>;
      }

      render(<DoubleEffect />);

      expect(effectCount).toBe(reactStrictMode ? 2 : 1);
    });

    test.each(["", 0, false])(
      "useDoneTracker signals falsy error %j and resets when cleared",
      async (falsyError) => {
        let testSetError: (v: any) => void;

        function FalsyErrorComponent() {
          const [error, setError] = useState<any>(falsyError);

          useDoneTracker({
            name: "Falsy Error",
            error,
          });

          testSetError = setError;

          return <div>falsy error</div>;
        }

        const doneTracker = new NodeDoneTracker();
        const onError = vi.fn();
        doneTracker.addEventListener("error", onError);

        render(
          <DoneTrackerProvider doneTracker={doneTracker}>
            <FalsyErrorComponent />
          </DoneTrackerProvider>
        );

        expect(doneTracker.errored).toBe(true);
        expect(doneTracker.error).toBe(falsyError);
        expect(doneTracker.done).toBe(false);
        expect(onError).toHaveBeenCalledWith([falsyError, expect.anything()]);

        await act(async () => {
          testSetError(null);
        });

        expect(doneTracker.errored).toBe(false);
        expect(doneTracker.error).toBeNull();
        expect(doneTracker.done).toBe(false);
      }
    );

    test.each([undefined, null])(
      "useDoneTracker does not trigger errored when error is %s",
      (noError) => {
        function NoErrorPending() {
          useDoneTracker({
            name: "No Error Pending",
            error: noError,
          });

          return <div>pending</div>;
        }

        const pendingTracker = new NodeDoneTracker();

        render(
          <DoneTrackerProvider doneTracker={pendingTracker}>
            <NoErrorPending />
          </DoneTrackerProvider>
        );

        expect(pendingTracker.errored).toBe(false);
        expect(pendingTracker.error).toBeNull();
        expect(pendingTracker.done).toBe(false);

        function NoErrorDone() {
          useDoneTracker({
            name: "No Error Done",
            done: true,
            error: noError,
          });

          return <div>done</div>;
        }

        const doneTracker = new NodeDoneTracker();

        render(
          <DoneTrackerProvider doneTracker={doneTracker}>
            <NoErrorDone />
          </DoneTrackerProvider>
        );

        expect(doneTracker.errored).toBe(false);
        expect(doneTracker.error).toBeNull();
        expect(doneTracker.done).toBe(true);
      }
    );

    test.each(["", 0, false])(
      "useDoneTrackerSubscription fires error callback for already-errored falsy error %j",
      (falsyError) => {
        const leaf = new LeafDoneTracker("Already Errored");
        leaf.signalError(falsyError);

        const onError = vi.fn();

        function Subscriber() {
          useDoneTrackerSubscription(leaf, {
            error: onError,
          });

          return <div>subscriber</div>;
        }

        render(<Subscriber />);

        expect(onError).toHaveBeenCalledWith(falsyError, leaf);
      }
    );
  });
});

/** Polyfill for Promise.withResolvers() */
function promiseWithResolvers<T>() {
  let resolve: (value: T) => void;
  let reject: (reason?: any) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve: resolve!, reject: reject! };
}
