import { describe, expect, it, vi } from "vitest";
import { PythonRunner } from "./pythonRunner";
import type { LevelSpec } from "../types/game";

const dummyLevel = {
  id: "1-1",
  grid: { width: 5, height: 3, walls: [] },
  botStart: { x: 0, y: 1, dir: "E", energy: 100 },
  entities: {},
  goals: [],
} as unknown as LevelSpec;

describe("PythonRunner timeout & respawn safety", () => {
  it("settles cancelled runs and accepts a new run after restarting", async () => {
    let workerCount = 0;
    class WorkerStub {
      onmessage: ((event: MessageEvent) => void) | null = null;
      terminate() {}
      postMessage(msg: { type: string; requestId: string }) {
        if (msg.type === "init") {
          queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
        } else if (workerCount > 1) {
          const data = { type: "result", requestId: msg.requestId, resultJson: '{"passed":true}' };
          this.onmessage?.(new MessageEvent("message", { data }));
        }
      }
    }
    const runner = new PythonRunner(() => {
      workerCount++;
      return new WorkerStub() as unknown as Worker;
    });
    await runner.init();
    const first = runner.run(dummyLevel, "print(1)");
    runner.cancelRun();
    expect((await first).error?.type).toBe("PyBotCancelledError");
    expect((await runner.run(dummyLevel, "print(2)")).passed).toBe(true);
    runner.dispose();
  });

  it("terminates a hung worker after timeoutMs and returns friendly timeout error", async () => {
    const terminated = vi.fn();
    let createdCount = 0;

    class HangingWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      constructor() {
        createdCount += 1;
      }
      postMessage(msg: { type: string }) {
        if (msg.type === "init") {
          setTimeout(() => this.onmessage?.({ data: { type: "ready" } } as MessageEvent), 5);
        }
        // Intentionally never responds to 'run' to simulate infinite hang
      }
      terminate() {
        terminated();
      }
    }

    const runner = new PythonRunner(() => new HangingWorker() as unknown as Worker);
    await runner.init();
    const res = await runner.run(dummyLevel, "10 ** 10 ** 7", 60);
    expect(res.ok).toBe(false);
    expect(res.error?.type).toBe("PyBotTimeoutError");
    expect(res.error?.friendly_zh).toContain("超时");
    expect(terminated).toHaveBeenCalledTimes(1);
    expect(createdCount).toBe(2); // respawned cleanly!
    runner.dispose();
  });
});
