import type { LevelSpec, RunResult } from "../types/game";

export type EngineStatus = "idle" | "loading" | "ready" | "error";

type WorkerFactory = () => Worker;

const defaultWorkerFactory: WorkerFactory = () =>
  new Worker(new URL("./pyodide.worker.ts", import.meta.url), {
    type: "module",
  });

export class PythonRunner {
  private worker: Worker | null = null;
  private factory: WorkerFactory;
  private status: EngineStatus = "idle";
  private statusListeners = new Set<(s: EngineStatus, detail?: string) => void>();
  private readyPromise: Promise<void> | null = null;
  private pendingRun: {
    requestId: string;
    resolve: (res: RunResult) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  constructor(factory: WorkerFactory = defaultWorkerFactory) {
    this.factory = factory;
  }

  public getStatus(): EngineStatus {
    return this.status;
  }

  public onStatusChange(cb: (s: EngineStatus, detail?: string) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  private setStatus(s: EngineStatus, detail?: string): void {
    this.status = s;
    this.statusListeners.forEach((cb) => cb(s, detail));
  }

  private spawnWorker(): Promise<void> {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.setStatus("loading");
    const w = this.factory();
    this.worker = w;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      w.onmessage = (event: MessageEvent) => {
        if (w !== this.worker) return;
        const data = event.data as
          | { type: "loading" }
          | { type: "ready" }
          | { type: "init_error"; message: string }
          | { type: "result"; requestId: string; resultJson: string }
          | { type: "run_error"; requestId: string; message: string };

        if (data.type === "loading") {
          this.setStatus("loading");
          return;
        }
        if (data.type === "ready") {
          this.setStatus("ready");
          resolve();
          return;
        }
        if (data.type === "init_error") {
          this.setStatus("error", data.message);
          reject(new Error(data.message));
          return;
        }
        if (
          (data.type === "result" || data.type === "run_error") &&
          this.pendingRun &&
          this.pendingRun.requestId === data.requestId
        ) {
          const pending = this.pendingRun;
          this.pendingRun = null;
          clearTimeout(pending.timer);

          if (data.type === "result") {
            try {
              pending.resolve(JSON.parse(data.resultJson) as RunResult);
            } catch {
              pending.resolve(
                this.makeSystemErrorResult("PyBotRuntimeError", "沙箱返回结果解析失败")
              );
            }
          } else {
            pending.resolve(this.makeSystemErrorResult("PyBotRuntimeError", data.message));
          }
        }
      };

      w.onerror = (err: ErrorEvent) => {
        if (w !== this.worker) return;
        const msg = err.message || "Python Web Worker 发生异常";
        this.setStatus("error", msg);
        if (this.pendingRun) {
          const pending = this.pendingRun;
          this.pendingRun = null;
          clearTimeout(pending.timer);
          pending.resolve(this.makeSystemErrorResult("PyBotWorkerError", msg));
        }
        reject(new Error(msg));
      };

      w.postMessage({ type: "init" });
    });

    return this.readyPromise;
  }

  public async init(): Promise<void> {
    if (this.status === "ready" && this.worker) return;
    if (this.readyPromise && this.status === "loading") return this.readyPromise;
    return this.spawnWorker();
  }

  public async run(
    level: LevelSpec,
    code: string,
    timeoutMs = 4000
  ): Promise<RunResult> {
    if (this.status !== "ready") await this.init();
    if (this.pendingRun) {
      return this.makeSystemErrorResult("PyBotBusyError", "上次运行尚未结束，请稍后重试");
    }
    if (!this.worker) {
      return this.makeSystemErrorResult("PyBotWorkerError", "Python 引擎未就绪");
    }

    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return new Promise<RunResult>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingRun?.requestId !== requestId) return;
        this.pendingRun = null;
        // Hard kill hung worker and respawn a clean one so browser never freezes
        void this.spawnWorker().catch(() => {});
        resolve(
          this.makeSystemErrorResult(
            "PyBotTimeoutError",
            `代码执行超过 ${timeoutMs}ms 强行超时！可能触发了死循环或超大计算，引擎已自动重置保护浏览器。`
          )
        );
      }, timeoutMs);

      this.pendingRun = { requestId, resolve, timer };
      this.worker!.postMessage({
        type: "run",
        requestId,
        levelJson: JSON.stringify(level),
        code,
      });
    });
  }

  private makeSystemErrorResult(type: string, friendlyZh: string): RunResult {
    return {
      ok: false,
      passed: false,
      stars: 0,
      star_tip: "",
      syntax_badges: {},
      checks: [],
      frames: [],
      final_state: { x: 0, y: 0, dir: "E", energy: 0, collected: [], repaired: [] },
      stdout: [],
      error: {
        type,
        raw_message: friendlyZh,
        friendly_zh: friendlyZh,
        lineno: null,
        error_topic: "loops",
      },
    };
  }

  public cancelRun(): void {
    if (!this.pendingRun) return;
    this.dispose();
    void this.init().catch(() => {});
  }

  public dispose(): void {
    if (this.pendingRun) {
      const pending = this.pendingRun;
      clearTimeout(pending.timer);
      this.pendingRun = null;
      pending.resolve(this.makeSystemErrorResult("PyBotCancelledError", "执行已取消"));
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.status = "idle";
    this.readyPromise = null;
  }
}
