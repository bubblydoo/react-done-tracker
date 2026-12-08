import React, { useEffect, useReducer, useState, use, act } from "react";
import { expect, test, describe, suite, vi } from "vitest";
import { render as origRender } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  useDoneTracker,
  DoneTrackedSuspense,
  DoneTrackerProvider,
  LeafDoneTracker,
  NodeDoneTracker,
  TrackDone,
  useNodeDoneTracker,
  useRootDoneTracker,
  doneTrackSlowHookWithDelay,
  doneTrackSlowHookWithEffectsDelay,
} from "../src";
import { TreeFixedWithEffectsDelay } from "../src/stories/SlowStories";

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

    test("mounting a pending sibling alongside an already-errored sibling keeps parent errored", async () => {
      const error = new Error("sibling error");

      function ErroredSibling() {
        useDoneTracker({
          name: "Errored Sibling",
          error,
        });

        return <div>errored</div>;
      }

      function PendingSibling() {
        useDoneTracker({
          name: "Pending Sibling",
          done: false,
        });

        return <div>pending</div>;
      }

      let setShowPending!: (v: boolean) => void;

      function Tree() {
        const [showPending, _setShowPending] = useState(false);
        setShowPending = _setShowPending;

        return (
          <>
            <ErroredSibling />
            {showPending && <PendingSibling />}
          </>
        );
      }

      const doneTracker = new NodeDoneTracker("Root");
      let resetCount = 0;
      doneTracker.addEventListener("reset", () => {
        resetCount++;
      });

      render(
        <DoneTrackerProvider doneTracker={doneTracker}>
          <Tree />
        </DoneTrackerProvider>
      );

      expect(doneTracker.errored).toBe(true);
      expect(doneTracker.error).toBe(error);

      await act(async () => {
        setShowPending(true);
      });

      expect(doneTracker.errored).toBe(true);
      expect(doneTracker.done).toBe(false);
      expect(doneTracker.error).toBe(error);
      expect(resetCount).toBe(0);
    });

    test("unmounting done leaf and node components does not leak children", async () => {
      const trackedLeaves: ReturnType<typeof useDoneTracker>[] = [];
      const trackedNodes: NodeDoneTracker[] = [];

      function DoneLeaf({ name }: { name: string }) {
        const tracker = useDoneTracker({ name, done: true });
        useEffect(() => {
          if (!trackedLeaves.includes(tracker)) {
            trackedLeaves.push(tracker);
          }
        }, [tracker]);
        return <div>{name}</div>;
      }

      function DoneNode({ name }: { name: string }) {
        const node = useNodeDoneTracker({ name });
        useEffect(() => {
          if (!trackedNodes.includes(node)) {
            trackedNodes.push(node);
          }
        }, [node]);
        return (
          <DoneTrackerProvider doneTracker={node}>
            <DoneLeaf name={`${name}-leaf`} />
          </DoneTrackerProvider>
        );
      }

      function PendingLeaf({ done }: { done: boolean }) {
        useDoneTracker({ name: "PendingLeaf", done });
        return <div>pending: {done ? "yes" : "no"}</div>;
      }

      const root = new NodeDoneTracker("Root");

      const { rerender } = render(
        <DoneTrackerProvider doneTracker={root}>
          <DoneLeaf name="leaf-1" />
          <DoneLeaf name="leaf-2" />
          <DoneNode name="node-1" />
          <DoneNode name="node-2" />
        </DoneTrackerProvider>
      );

      await act(async () => {
        await Promise.resolve();
      });

      expect(root.done).toBe(true);
      expect((root as any).children.size).toBe(4);

      // Unmount all done leaves and nodes
      await act(async () => {
        rerender(
          <DoneTrackerProvider doneTracker={root}>
            <div>empty</div>
          </DoneTrackerProvider>
        );
        await Promise.resolve();
      });

      expect((root as any).children.size).toBe(0);
      expect(root.done).toBe(true);

      for (const leaf of trackedLeaves) {
        expect(leaf.done).toBe(true);
        expect(leaf.aborted).toBe(false);
        expect(leaf.doneListeners).toHaveLength(0);
        expect(leaf.abortListeners).toHaveLength(0);
        expect(leaf.errorListeners).toHaveLength(0);
        expect(leaf.resetListeners).toHaveLength(0);
      }

      for (const node of trackedNodes) {
        expect((node as any).children.size).toBe(0);
        expect(node.done).toBe(true);
        expect(node.aborted).toBe(false);
        expect(node.doneListeners).toHaveLength(0);
        expect(node.abortListeners).toHaveLength(0);
        expect(node.errorListeners).toHaveLength(0);
        expect(node.resetListeners).toHaveLength(0);
      }

      // Mount a new pending child: root should reset to pending and then become done cleanly
      await act(async () => {
        rerender(
          <DoneTrackerProvider doneTracker={root}>
            <PendingLeaf done={false} />
          </DoneTrackerProvider>
        );
        await Promise.resolve();
      });

      expect(root.done).toBe(false);
      expect((root as any).children.size).toBe(1);

      await act(async () => {
        rerender(
          <DoneTrackerProvider doneTracker={root}>
            <PendingLeaf done={true} />
          </DoneTrackerProvider>
        );
        await Promise.resolve();
      });

      expect(root.done).toBe(true);

      await act(async () => {
        rerender(
          <DoneTrackerProvider doneTracker={root}>
            <div>empty again</div>
          </DoneTrackerProvider>
        );
        await Promise.resolve();
      });

      expect((root as any).children.size).toBe(0);
      expect(root.done).toBe(true);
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

    test("attaches only one listener per event type from parent to child", async () => {
      let childTracker: LeafDoneTracker | undefined;

      function Child() {
        childTracker = useDoneTracker({
          name: "Child",
          done: false,
        });

        return <div>Child</div>;
      }

      const doneTracker = new NodeDoneTracker();

      const { unmount } = render(
        <DoneTrackerProvider doneTracker={doneTracker}>
          <Child />
        </DoneTrackerProvider>
      );

      expect(childTracker).toBeDefined();
      expect(childTracker!.doneListeners).toHaveLength(1);
      expect(childTracker!.abortListeners).toHaveLength(1);
      expect(childTracker!.errorListeners).toHaveLength(1);
      expect(childTracker!.resetListeners).toHaveLength(1);

      await act(async () => {
        unmount();
        await Promise.resolve();
      });

      expect(childTracker!.aborted).toBe(true);
      expect(childTracker!.doneListeners).toHaveLength(0);
      expect(childTracker!.abortListeners).toHaveLength(0);
      expect(childTracker!.errorListeners).toHaveLength(0);
      expect(childTracker!.resetListeners).toHaveLength(0);
    });

    test("cancels unsetting skip when skip flips to true before microtask runs", async () => {
      let node!: NodeDoneTracker;

      function SkippableNode({ skip }: { skip: boolean }) {
        node = useNodeDoneTracker({ name: "Skippable", skip });
        return <div>{skip ? "skipped" : "active"}</div>;
      }

      const parent = new NodeDoneTracker("Parent");
      const onParentDone = vi.fn();
      parent.addEventListener("done", onParentDone);

      const { rerender } = render(
        <DoneTrackerProvider doneTracker={parent}>
          <SkippableNode skip={false} />
        </DoneTrackerProvider>
      );

      const onNodeDone = vi.fn();
      node.addEventListener("done", onNodeDone);

      // Microtask from initial render has not run yet
      expect(node.skip).toBe(true);
      expect(node.done).toBe(false);

      // Synchronously flip skip to true before the queued microtask executes
      rerender(
        <DoneTrackerProvider doneTracker={parent}>
          <SkippableNode skip={true} />
        </DoneTrackerProvider>
      );

      await new Promise<void>((resolve) => queueMicrotask(resolve));

      expect(node.skip).toBe(true);
      expect(node.done).toBe(false);
      expect(onNodeDone).not.toHaveBeenCalled();
      expect(parent.done).toBe(false);
      expect(onParentDone).not.toHaveBeenCalled();

      // Flip skip back to false and verify the node unsets skip and becomes done
      rerender(
        <DoneTrackerProvider doneTracker={parent}>
          <SkippableNode skip={false} />
        </DoneTrackerProvider>
      );

      await new Promise<void>((resolve) => queueMicrotask(resolve));

      expect(node.skip).toBe(false);
      expect(node.done).toBe(true);
      expect(onNodeDone).toHaveBeenCalledTimes(1);
      expect(parent.done).toBe(true);
      expect(onParentDone).toHaveBeenCalledTimes(1);
    });

    test("cancels unsetting skip when unmounted before microtask runs", async () => {
      let node!: NodeDoneTracker;

      function SkippableNode({ skip }: { skip: boolean }) {
        node = useNodeDoneTracker({ name: "Skippable", skip });
        return <div>{skip ? "skipped" : "active"}</div>;
      }

      const parent = new NodeDoneTracker("Parent");

      const { unmount } = render(
        <DoneTrackerProvider doneTracker={parent}>
          <SkippableNode skip={false} />
        </DoneTrackerProvider>
      );

      const onNodeDone = vi.fn();
      node.addEventListener("done", onNodeDone);

      expect(node.skip).toBe(true);
      expect(node.done).toBe(false);

      unmount();

      await new Promise<void>((resolve) => queueMicrotask(resolve));

      expect(node.skip).toBe(true);
      expect(node.done).toBe(false);
      expect(onNodeDone).not.toHaveBeenCalled();
      expect(node.aborted).toBe(true);
    });

    test("cancels unsetting skip when doneTracker changes before microtask runs", async () => {
      let currentNode!: NodeDoneTracker;

      function NamedNode({ name }: { name: string }) {
        currentNode = useNodeDoneTracker({ name, skip: false });
        return <div>{name}</div>;
      }

      const parent = new NodeDoneTracker("Parent");

      const { rerender } = render(
        <DoneTrackerProvider doneTracker={parent}>
          <NamedNode name="First" />
        </DoneTrackerProvider>
      );

      const firstNode = currentNode;
      const onFirstDone = vi.fn();
      firstNode.addEventListener("done", onFirstDone);

      expect(firstNode.skip).toBe(true);
      expect(firstNode.done).toBe(false);

      rerender(
        <DoneTrackerProvider doneTracker={parent}>
          <NamedNode name="Second" />
        </DoneTrackerProvider>
      );

      const secondNode = currentNode;
      expect(secondNode).not.toBe(firstNode);

      await new Promise<void>((resolve) => queueMicrotask(resolve));

      expect(firstNode.skip).toBe(true);
      expect(firstNode.done).toBe(false);
      expect(onFirstDone).not.toHaveBeenCalled();
      expect(firstNode.aborted).toBe(true);

      expect(secondNode.skip).toBe(false);
      expect(secondNode.done).toBe(true);
      expect(parent.done).toBe(true);
    });

    describe("doneTrackSlowHookWithDelay", () => {
      test("respects custom options.name and proper fallbacks for named and anonymous hooks", () => {
        function useNamedSlow(value: number) {
          return value;
        }

        const useWithCustomNameOnNamed = doneTrackSlowHookWithDelay(
          useNamedSlow,
          {
            name: "CustomDelayName",
            delay: 50,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );
        const useWithCustomNameOnAnon = doneTrackSlowHookWithDelay(
          (value: number) => value,
          {
            name: "CustomAnonDelayName",
            delay: 50,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );
        const useWithNamedFallback = doneTrackSlowHookWithDelay(useNamedSlow, {
          delay: 50,
          argsEqual: (a, b) => a[0] === b[0],
        });
        const useWithAnonFallback = doneTrackSlowHookWithDelay(
          (value: number) => value,
          {
            delay: 50,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );

        const renderAndGetTrackerName = (useWrapped: (v: number) => number) => {
          const doneTracker = new NodeDoneTracker();
          const addSpy = vi.spyOn(doneTracker, "add");

          function TestComp() {
            useWrapped(1);
            return <div />;
          }

          render(
            <DoneTrackerProvider doneTracker={doneTracker}>
              <TestComp />
            </DoneTrackerProvider>
          );

          expect(addSpy).toHaveBeenCalled();
          return addSpy.mock.calls[0]![0].name;
        };

        expect(renderAndGetTrackerName(useWithCustomNameOnNamed)).toBe(
          "CustomDelayName"
        );
        expect(renderAndGetTrackerName(useWithCustomNameOnAnon)).toBe(
          "CustomAnonDelayName"
        );
        expect(renderAndGetTrackerName(useWithNamedFallback)).toBe(
          "doneTrackSlowHookWithDelay(useNamedSlow)"
        );
        expect(renderAndGetTrackerName(useWithAnonFallback)).toBe(
          "doneTrackSlowHookWithDelay"
        );
      });
    });

    describe("doneTrackSlowHookWithEffectsDelay", () => {
      test("respects custom options.name and proper fallbacks for named and anonymous hooks", () => {
        function useNamedSlow(value: number) {
          return value;
        }

        const useWithCustomNameOnNamed = doneTrackSlowHookWithEffectsDelay(
          useNamedSlow,
          {
            name: "CustomEffectsName",
            waitEffects: 1,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );
        const useWithCustomNameOnAnon = doneTrackSlowHookWithEffectsDelay(
          (value: number) => value,
          {
            name: "CustomAnonEffectsName",
            waitEffects: 1,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );
        const useWithNamedFallback = doneTrackSlowHookWithEffectsDelay(
          useNamedSlow,
          {
            waitEffects: 1,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );
        const useWithAnonFallback = doneTrackSlowHookWithEffectsDelay(
          (value: number) => value,
          {
            waitEffects: 1,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );

        const renderAndGetTrackerName = (useWrapped: (v: number) => number) => {
          const doneTracker = new NodeDoneTracker();
          const addSpy = vi.spyOn(doneTracker, "add");

          function TestComp() {
            useWrapped(1);
            return <div />;
          }

          render(
            <DoneTrackerProvider doneTracker={doneTracker}>
              <TestComp />
            </DoneTrackerProvider>
          );

          expect(addSpy).toHaveBeenCalled();
          return addSpy.mock.calls[0]![0].name;
        };

        expect(renderAndGetTrackerName(useWithCustomNameOnNamed)).toBe(
          "CustomEffectsName"
        );
        expect(renderAndGetTrackerName(useWithCustomNameOnAnon)).toBe(
          "CustomAnonEffectsName"
        );
        expect(renderAndGetTrackerName(useWithNamedFallback)).toBe(
          "doneTrackSlowHookWithEffectsDelay(useNamedSlow)"
        );
        expect(renderAndGetTrackerName(useWithAnonFallback)).toBe(
          "doneTrackSlowHookWithEffectsDelay"
        );
      });

      test.each([0, 1, 2, 3])(
        "resolves to done: true for waitEffects=%i and resets when args change",
        async (waitEffects) => {
          const useWrapped = doneTrackSlowHookWithEffectsDelay(
            (value: number) => value,
            {
              waitEffects,
              argsEqual: (a, b) => a[0] === b[0],
            }
          );

          let rootTracker!: NodeDoneTracker;
          const onDone = vi.fn();
          const onReset = vi.fn();

          function Wrapper({
            value,
            unrelated,
          }: {
            value: number;
            unrelated: number;
          }) {
            const doneTracker = useRootDoneTracker("Root");
            if (rootTracker !== doneTracker) {
              rootTracker = doneTracker;
              doneTracker.addEventListener("done", onDone);
              doneTracker.addEventListener("reset", onReset);
            }
            return (
              <DoneTrackerProvider doneTracker={doneTracker}>
                <TestComp value={value} unrelated={unrelated} />
              </DoneTrackerProvider>
            );
          }

          function TestComp({
            value,
            unrelated,
          }: {
            value: number;
            unrelated: number;
          }) {
            const v = useWrapped(value);
            return (
              <div>
                {v}-{unrelated}
              </div>
            );
          }

          const { rerender } = await act(async () =>
            render(<Wrapper value={1} unrelated={0} />)
          );

          expect(rootTracker.done).toBe(true);
          expect(onDone).toHaveBeenCalledTimes(1);
          expect(onReset).toHaveBeenCalledTimes(0);

          // Rerender with equal args should not reset
          await act(async () => {
            rerender(<Wrapper value={1} unrelated={1} />);
          });

          expect(rootTracker.done).toBe(true);
          expect(onReset).toHaveBeenCalledTimes(0);
          expect(onDone).toHaveBeenCalledTimes(1);

          // Rerender with changed args should reset (when waitEffects > 0) and resolve again
          await act(async () => {
            rerender(<Wrapper value={2} unrelated={1} />);
          });

          expect(rootTracker.done).toBe(true);
          if (waitEffects > 0) {
            expect(onReset).toHaveBeenCalledTimes(1);
            expect(onDone).toHaveBeenCalledTimes(2);
          } else {
            expect(onReset).toHaveBeenCalledTimes(0);
            expect(onDone).toHaveBeenCalledTimes(1);
          }
        }
      );

      test("does not prematurely report done before 1 effect cycle has elapsed", async () => {
        let finishLoading: (() => void) | null = null;
        let rootTracker!: NodeDoneTracker;
        const onDone = vi.fn();

        function useOneEffectSlow(input: number) {
          const [loading, setLoading] = useState(false);

          useEffect(() => {
            setLoading(true);
            finishLoading = () => setLoading(false);
          }, [input]);

          return loading;
        }

        const useWrappedSlow = doneTrackSlowHookWithEffectsDelay(
          useOneEffectSlow,
          {
            waitEffects: 1,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );

        function LoadingConsumer({ loading }: { loading: boolean }) {
          useDoneTracker({ name: "LoadingConsumer", done: !loading });
          return <div>{loading ? "loading" : "idle"}</div>;
        }

        function Parent({ input }: { input: number }) {
          const loading = useWrappedSlow(input);
          return <LoadingConsumer loading={loading} />;
        }

        function Wrapper({ input }: { input: number }) {
          const doneTracker = useRootDoneTracker("Root");
          if (rootTracker !== doneTracker) {
            rootTracker = doneTracker;
            doneTracker.addEventListener("done", onDone);
          }
          return (
            <DoneTrackerProvider doneTracker={doneTracker}>
              <Parent input={input} />
            </DoneTrackerProvider>
          );
        }

        const { rerender } = await act(async () =>
          render(<Wrapper input={1} />)
        );

        // Must still be pending because useOneEffectSlow flipped loading=true on effect 1
        expect(rootTracker.done).toBe(false);
        expect(onDone).toHaveBeenCalledTimes(0);

        await act(async () => {
          finishLoading!();
        });

        expect(rootTracker.done).toBe(true);
        expect(onDone).toHaveBeenCalledTimes(1);

        // Change args: loading is initially false during render before effect 1 runs
        await act(async () => {
          rerender(<Wrapper input={2} />);
        });

        // Must have reset to pending and not prematurely fired done during the 1-effect gap
        expect(rootTracker.done).toBe(false);
        expect(onDone).toHaveBeenCalledTimes(1);

        await act(async () => {
          finishLoading!();
        });

        expect(rootTracker.done).toBe(true);
        expect(onDone).toHaveBeenCalledTimes(2);
      });

      test("does not prematurely report done before 2 effect cycles have elapsed", async () => {
        let finishLoading: (() => void) | null = null;
        let rootTracker!: NodeDoneTracker;
        const onDone = vi.fn();

        function useTwoEffectsSlow(input: number) {
          const [stage, setStage] = useState(0);
          const [loading, setLoading] = useState(false);

          useEffect(() => {
            setStage(1);
          }, [input]);

          useEffect(() => {
            if (stage === 1) {
              setLoading(true);
              setStage(2);
              finishLoading = () => setLoading(false);
            }
          }, [stage]);

          return loading;
        }

        const useWrappedSlow = doneTrackSlowHookWithEffectsDelay(
          useTwoEffectsSlow,
          {
            waitEffects: 2,
            argsEqual: (a, b) => a[0] === b[0],
          }
        );

        function LoadingConsumer({ loading }: { loading: boolean }) {
          useDoneTracker({ name: "LoadingConsumer", done: !loading });
          return <div>{loading ? "loading" : "idle"}</div>;
        }

        function Parent({ input }: { input: number }) {
          const loading = useWrappedSlow(input);
          return <LoadingConsumer loading={loading} />;
        }

        function Wrapper({ input }: { input: number }) {
          const doneTracker = useRootDoneTracker("Root");
          if (rootTracker !== doneTracker) {
            rootTracker = doneTracker;
            doneTracker.addEventListener("done", onDone);
          }
          return (
            <DoneTrackerProvider doneTracker={doneTracker}>
              <Parent input={input} />
            </DoneTrackerProvider>
          );
        }

        const { rerender } = await act(async () =>
          render(<Wrapper input={1} />)
        );

        // Must NOT have fired done on mount (including in StrictMode) or after effect 1
        expect(rootTracker.done).toBe(false);
        expect(onDone).toHaveBeenCalledTimes(0);

        await act(async () => {
          finishLoading!();
        });

        expect(rootTracker.done).toBe(true);
        expect(onDone).toHaveBeenCalledTimes(1);

        // Change args: loading stays false across render 1 and render 2 (after effect 1),
        // only becoming true after effect 2
        await act(async () => {
          rerender(<Wrapper input={2} />);
        });

        expect(rootTracker.done).toBe(false);
        expect(onDone).toHaveBeenCalledTimes(1);

        await act(async () => {
          finishLoading!();
        });

        expect(rootTracker.done).toBe(true);
        expect(onDone).toHaveBeenCalledTimes(2);
      });

      test("works seamlessly with TreeFixedWithEffectsDelay when passed increments", async () => {
        vi.useFakeTimers();
        try {
          let rootTracker!: NodeDoneTracker;
          const onDone = vi.fn();

          function Wrapper() {
            const doneTracker = useRootDoneTracker("Root");
            if (rootTracker !== doneTracker) {
              rootTracker = doneTracker;
              doneTracker.addEventListener("done", onDone);
            }
            return (
              <DoneTrackerProvider doneTracker={doneTracker}>
                <TreeFixedWithEffectsDelay />
              </DoneTrackerProvider>
            );
          }

          const { getByRole } = await act(async () => render(<Wrapper />));

          expect(rootTracker.done).toBe(false);
          expect(onDone).toHaveBeenCalledTimes(0);

          // Advance through first 500ms useSlow timer (slowPassed resolves -> starts verySlow)
          await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
          });

          expect(rootTracker.done).toBe(false);
          expect(onDone).toHaveBeenCalledTimes(0);

          // Advance through second 500ms useSlow timer (verySlow resolves)
          await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
          });

          expect(rootTracker.done).toBe(true);
          expect(onDone).toHaveBeenCalledTimes(1);
          onDone.mockClear();

          await act(async () => {
            getByRole("button", { name: /increment/i }).click();
          });

          expect(rootTracker.done).toBe(false);
          expect(onDone).toHaveBeenCalledTimes(0);

          await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
          });

          expect(rootTracker.done).toBe(false);
          expect(onDone).toHaveBeenCalledTimes(0);

          await act(async () => {
            await vi.advanceTimersByTimeAsync(500);
          });

          expect(rootTracker.done).toBe(true);
          expect(onDone).toHaveBeenCalledTimes(1);
        } finally {
          vi.useRealTimers();
        }
      });
    });

    test("TrackDone root and nested ForkedTrackDone track children and fire onDone", async () => {
      let setLeafADone!: (v: boolean) => void;
      let setLeafBDone!: (v: boolean) => void;

      function LeafA() {
        const [done, setDone] = useState(false);
        setLeafADone = setDone;
        useDoneTracker({ name: "LeafA", done });
        return <div>LeafA</div>;
      }

      function LeafB() {
        const [done, setDone] = useState(false);
        setLeafBDone = setDone;
        useDoneTracker({ name: "LeafB", done });
        return <div>LeafB</div>;
      }

      const onRootDone = vi.fn();
      const onNestedDone = vi.fn();

      await act(async () => {
        render(
          <TrackDone doneTrackerName="Root" onDone={onRootDone}>
            <LeafA />
            <TrackDone doneTrackerName="Nested" onDone={onNestedDone}>
              <LeafB />
            </TrackDone>
          </TrackDone>
        );
      });

      expect(onNestedDone).not.toHaveBeenCalled();
      expect(onRootDone).not.toHaveBeenCalled();

      await act(async () => {
        setLeafBDone(true);
      });

      expect(onNestedDone).toHaveBeenCalledTimes(1);
      expect(onRootDone).not.toHaveBeenCalled();

      await act(async () => {
        setLeafADone(true);
      });

      expect(onRootDone).toHaveBeenCalledTimes(1);
    });

    test("TrackDone root and nested ForkedTrackDone fire onError", async () => {
      let setLeafError!: (err: unknown) => void;

      function ErrorLeaf() {
        const [error, setError] = useState<unknown>(undefined);
        setLeafError = setError;
        useDoneTracker({ name: "ErrorLeaf", done: false, error });
        return <div>ErrorLeaf</div>;
      }

      const onRootError = vi.fn();
      const onNestedError = vi.fn();

      await act(async () => {
        render(
          <TrackDone doneTrackerName="Root" onError={onRootError}>
            <TrackDone doneTrackerName="Nested" onError={onNestedError}>
              <ErrorLeaf />
            </TrackDone>
          </TrackDone>
        );
      });

      expect(onNestedError).not.toHaveBeenCalled();
      expect(onRootError).not.toHaveBeenCalled();

      const err = new Error("nested boom");
      await act(async () => {
        setLeafError(err);
      });

      expect(onNestedError).toHaveBeenCalledTimes(1);
      expect(onNestedError.mock.calls[0][0]).toBe(err);
      expect(onRootError).toHaveBeenCalledTimes(1);
      expect(onRootError.mock.calls[0][0]).toBe(err);
    });

    test("useRootDoneTracker with deps creates a fresh root NodeDoneTracker without unmounting children", async () => {
      let forceRefresh!: () => void;
      let setChildDone!: (v: boolean) => void;
      let incrementChildState!: () => void;
      let currentTracker!: NodeDoneTracker;
      let childUnmountCount = 0;

      function Child() {
        const [done, setDone] = useState(false);
        const [localCount, setLocalCount] = useState(0);
        setChildDone = setDone;
        incrementChildState = () => setLocalCount((c) => c + 1);

        useEffect(() => {
          return () => {
            childUnmountCount++;
          };
        }, []);

        useDoneTracker({ name: "Child", done });

        return <div data-testid="child-count">{localCount}</div>;
      }

      function Root() {
        const [tick, refresh] = useReducer((i: number) => i + 1, 0);
        forceRefresh = refresh;
        const doneTracker = useRootDoneTracker("DynamicRoot", false, [tick]);
        currentTracker = doneTracker;

        return (
          <DoneTrackerProvider doneTracker={doneTracker}>
            <Child />
          </DoneTrackerProvider>
        );
      }

      let rendered!: ReturnType<typeof render>;
      await act(async () => {
        rendered = render(<Root />);
      });

      const firstTracker = currentTracker;
      expect(firstTracker).toBeInstanceOf(NodeDoneTracker);
      expect(firstTracker.done).toBe(false);

      const unmountsAfterMount = childUnmountCount;

      await act(async () => {
        incrementChildState();
        setChildDone(true);
      });

      expect(rendered.getByTestId("child-count")).toHaveTextContent("1");
      expect(firstTracker.done).toBe(true);

      await act(async () => {
        setChildDone(false);
      });
      expect(firstTracker.done).toBe(false);

      await act(async () => {
        forceRefresh();
      });

      const secondTracker = currentTracker;
      expect(secondTracker).toBeInstanceOf(NodeDoneTracker);
      expect(secondTracker).not.toBe(firstTracker);
      expect(childUnmountCount).toBe(unmountsAfterMount);
      expect(rendered.getByTestId("child-count")).toHaveTextContent("1");
      expect(secondTracker.done).toBe(false);

      await act(async () => {
        setChildDone(true);
      });

      expect(secondTracker.done).toBe(true);
    });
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
