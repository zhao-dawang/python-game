/// <reference lib="webworker" />
import simEngineSource from "../../../backend/app/engine/sim_engine.py?raw";

interface PyodideRuntime {
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: {
    set: (key: string, value: unknown) => void;
    get: (key: string) => unknown;
  };
}

type LoadPyodideFn = (opts: { indexURL: string }) => Promise<PyodideRuntime>;

let pyodidePromise: Promise<PyodideRuntime> | null = null;

async function ensurePyodide(): Promise<PyodideRuntime> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const base = (import.meta.env.BASE_URL || "/").replace(/\/?$/, "/");
      const baseUrl = new URL(base, self.location.href);
      const pyodideUrl = new URL("pyodide/pyodide.mjs", baseUrl).href;
      const pyodideIndexUrl = new URL("pyodide/", baseUrl).href;
      const mod = (await import(/* @vite-ignore */ pyodideUrl)) as {
        loadPyodide: LoadPyodideFn;
      };
      const py = await mod.loadPyodide({ indexURL: pyodideIndexUrl });
      // Load canonical sim_engine.py into Pyodide memory once
      py.globals.set("_SIM_ENGINE_SRC", simEngineSource);
      await py.runPythonAsync(`
import types, sys
_mod = types.ModuleType("sim_engine")
exec(_SIM_ENGINE_SRC, _mod.__dict__)
sys.modules["sim_engine"] = _mod
import json
def _run_level_json(level_json: str, user_code: str) -> str:
    level = json.loads(level_json)
    result = _mod.run_level(level, user_code)
    return json.dumps(result, ensure_ascii=False)
`);
      return py;
    })();
  }
  return pyodidePromise;
}

self.onmessage = async (event: MessageEvent) => {
  const msg = event.data as
    | { type: "init" }
    | { type: "run"; requestId: string; levelJson: string; code: string };

  if (msg.type === "init") {
    try {
      self.postMessage({ type: "loading" });
      await ensurePyodide();
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({
        type: "init_error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === "run") {
    try {
      const py = await ensurePyodide();
      py.globals.set("_REQ_LEVEL_JSON", msg.levelJson);
      py.globals.set("_REQ_USER_CODE", msg.code);
      const outJson = (await py.runPythonAsync(
        "_run_level_json(_REQ_LEVEL_JSON, _REQ_USER_CODE)"
      )) as string;
      self.postMessage({
        type: "result",
        requestId: msg.requestId,
        resultJson: outJson,
      });
    } catch (err) {
      self.postMessage({
        type: "run_error",
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
};
