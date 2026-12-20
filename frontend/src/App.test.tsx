import { act, render, screen, fireEvent } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import App from "./App";
import { CodeEditor } from "./components/CodeEditor";
import { MentorDock } from "./components/MentorDock";
import { PixelStage } from "./components/PixelStage";
import { WorkshopModal } from "./components/WorkshopModal";
import { CURRICULUM_LEVELS } from "./lib/levels";
import { defaultProgress, loadProgress, persistProgress, recordMistakeTopic, saveDraftCode, STORAGE_KEY } from "./lib/storage";
import type { LevelSpec, RunResult } from "./types/game";

// Mock canvas getContext in jsdom cleanly
beforeEach(() => {
  window.localStorage.clear();
  persistProgress(defaultProgress());
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/health")) {
        return new Response(
          JSON.stringify({ status: "ok", ai_mode: "offline", model: "offline-socratic-v1", levels_count: 50 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/mentor/hint")) {
        const body = 'data: {"type":"delta","content":"先数一数离晶石有几格哦！"}\n\ndata: {"type":"done","mode":"offline"}\n\n';
        return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
      }
      return new Response("{}", { status: 200 });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PyBot Quest App Workbench", () => {
  it("opens a lesson in the tutor without changing the workbench or saved progress", async () => {
    saveDraftCode(defaultProgress(), "1-1", 'print("my draft")');
    const before = window.localStorage.getItem(STORAGE_KEY);
    window.history.replaceState(null, "", "/?view=tutor&level=3-4&keep=1");
    await act(async () => { render(<App disableAutoInitRunner />); });
    expect(screen.getByText(/正在查看 3-4 关/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /小星 AI 导师/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "AI 导师" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: /第一行代码/ })).toBeInTheDocument();
    expect(document.querySelector(".cm-content")).toHaveTextContent('print("my draft")');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(before);
    expect(vi.mocked(fetch).mock.calls.some(([request]) => String(request).includes("/api/mentor/hint"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "返回当前关卡" }));
    expect(screen.queryByText(/正在查看 3-4 关/)).not.toBeInTheDocument();
    expect(window.location.search).toBe("?keep=1");
  });

  it("distinguishes missing error history from a locally observed practice suggestion", async () => {
    let app!: ReturnType<typeof render>;
    await act(async () => {
      app = render(<App disableAutoInitRunner />);
    });
    fireEvent.click(screen.getByRole("button", { name: /能力图谱/ }));
    expect(screen.getByText("没有本机报错记录，可按兴趣选题巩固。")).toBeInTheDocument();
    app.unmount();

    let progress = recordMistakeTopic(defaultProgress(), "conditionals");
    progress = recordMistakeTopic(progress, "conditionals");
    recordMistakeTopic(progress, "loops");
    await act(async () => { render(<App disableAutoInitRunner />); });
    fireEvent.click(screen.getByRole("button", { name: /能力图谱/ }));
    expect(screen.getByText(/本机累计报错最多：.*（2 次）/)).toBeInTheDocument();
  });

  it("runs code on Ctrl+Enter, Cmd+Enter, and Alt+A while leaving Ctrl+A and plain Enter native", async () => {
    let runCalls = 0;
    const mockPassResult: RunResult = {
      ok: true,
      passed: false,
      stars: 0,
      star_tip: "",
      syntax_badges: {},
      checks: [{ id: "g1", label: "在终端输出 Hello", passed: false, feedback: "没有 print() 输出。" }],
      frames: [
        { step: 0, line: 1, action: "start", bot: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] }, world_delta: null, locals: {}, stdout: null, speech: null },
      ],
      final_state: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] },
      stdout: [],
      error: null,
    };

    class ShortcutWorkerStub {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      terminate = vi.fn();
      postMessage(msg: { type: string; requestId?: string }) {
        if (msg.type === "init") {
          queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
        } else if (msg.type === "run") {
          runCalls += 1;
          queueMicrotask(() =>
            this.onmessage?.(
              new MessageEvent("message", {
                data: { type: "result", requestId: msg.requestId, resultJson: JSON.stringify(mockPassResult) },
              })
            )
          );
        }
      }
    }
    vi.stubGlobal("Worker", ShortcutWorkerStub);

    await act(async () => {
      render(<App />);
    });

    expect(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "全选代码" })).not.toBeInTheDocument();

    const editor = document.querySelector<HTMLElement>(".cm-content")!;
    const editorView = EditorView.findFromDOM(document.querySelector<HTMLElement>(".cm-editor")!)!;
    const pressEnter = (target: HTMLElement, keys: KeyboardEventInit) =>
      fireEvent.keyDown(target, { key: "Enter", code: "Enter", cancelable: true, ...keys });
    const pressA = (target: HTMLElement, keys: KeyboardEventInit) =>
      fireEvent.keyDown(target, { key: "a", code: "KeyA", cancelable: true, ...keys });

    // Ctrl+A must reach CodeMirror native select-all (not run code) and stay native outside editor
    editorView.dispatch({ selection: { anchor: 0, head: 0 } });
    pressA(editor, { ctrlKey: true });
    expect(editorView.state.selection.main.from).toBe(0);
    expect(editorView.state.selection.main.to).toBe(editorView.state.doc.length);
    expect(pressA(document.body, { ctrlKey: true })).toBe(true);
    expect(pressA(document.body, { metaKey: true })).toBe(true);
    expect(pressEnter(document.body, {})).toBe(true);
    expect(pressEnter(document.body, { shiftKey: true })).toBe(true);
    expect(pressA(editor, { ctrlKey: true, altKey: true })).toBe(true);
    pressEnter(editor, {});
    expect(runCalls).toBe(0);

    // Ctrl+Enter, Cmd+Enter, and Alt+A must run code
    await act(async () => {
      expect(pressEnter(editor, { ctrlKey: true })).toBe(false);
    });
    expect(runCalls).toBe(1);

    await act(async () => {
      expect(pressEnter(editor, { metaKey: true })).toBe(false);
    });
    expect(runCalls).toBe(2);

    await act(async () => {
      expect(pressA(editor, { altKey: true })).toBe(false);
    });
    expect(runCalls).toBe(3);

    // Inputs outside editor and open dialogs must NOT be intercepted
    fireEvent.click(screen.getByRole("button", { name: /小星 AI 导师/ }));
    expect(pressEnter(screen.getByPlaceholderText(/卡壳了/), { ctrlKey: true })).toBe(true);
    expect(pressA(screen.getByPlaceholderText(/卡壳了/), { altKey: true })).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /第1章 1-1/ }));
    expect(pressEnter(document.body, { ctrlKey: true })).toBe(true);
    expect(runCalls).toBe(3);
  });

  it("keeps error/unmet-goal feedback and worker alive while editing code, clearing only on reset or level switch", async () => {
    const terminated = vi.fn();
    let nextResult: RunResult = {
      ok: false,
      passed: false,
      stars: 0,
      star_tip: "",
      syntax_badges: {},
      checks: [{ id: "g1", label: "在终端输出 Hello", passed: false }],
      frames: [
        { step: 0, line: 1, action: "start", bot: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] }, world_delta: null, locals: {}, stdout: null, speech: null },
        { step: 1, line: 1, action: "error", bot: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] }, world_delta: null, locals: { score: "42" }, stdout: null, speech: "出错啦!" },
      ],
      final_state: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] },
      stdout: ["debug line"],
      error: {
        type: "SyntaxError",
        raw_message: "invalid syntax",
        friendly_zh: "第 1 行：语法格式有小笔误",
        lineno: 1,
        error_topic: "variables_fstring",
      },
    };

    class PersistentWorkerStub {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      terminate() {
        terminated();
      }
      postMessage(msg: { type: string; requestId?: string }) {
        if (msg.type === "init") {
          queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
        } else if (msg.type === "run") {
          queueMicrotask(() =>
            this.onmessage?.(
              new MessageEvent("message", {
                data: { type: "result", requestId: msg.requestId, resultJson: JSON.stringify(nextResult) },
              })
            )
          );
        }
      }
    }
    vi.stubGlobal("Worker", PersistentWorkerStub);

    await act(async () => {
      render(<App />);
    });

    // 1. Trigger a failing run with an error
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ }));
    });
    expect(screen.getByText(/第 1 行：语法格式有小笔误/)).toBeInTheDocument();
    expect(screen.getByText("debug line")).toBeInTheDocument();

    // Edit 1 character in CodeMirror: error, stdout, locals, and Worker must remain intact
    const editorEl = document.querySelector<HTMLElement>(".cm-editor")!;
    const view = EditorView.findFromDOM(editorEl)!;
    await act(async () => {
      view.dispatch({ changes: { from: view.state.doc.length, insert: "x" } });
    });

    expect(terminated).not.toHaveBeenCalled();
    expect(screen.getByText(/第 1 行：语法格式有小笔误/)).toBeInTheDocument();
    expect(screen.getByText("debug line")).toBeInTheDocument();
    expect(screen.getByText("score")).toBeInTheDocument();
    expect(screen.getByText("待运行")).toBeInTheDocument();
    expect(screen.getByText(/代码已修改/)).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(document.querySelector(".cm-active-exec-line")).toBeNull();

    // Asking AI Mentor after typing 1 char still sends the preserved error context
    fireEvent.click(screen.getByRole("button", { name: /小星 AI 导师/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Lv\.1 给思路/ }));
    });
    const mentorCall = vi
      .mocked(fetch)
      .mock.calls.find(([req]) => String(req).includes("/api/mentor/hint"));
    expect(mentorCall).toBeTruthy();
    const mentorBody = JSON.parse(String((mentorCall![1] as RequestInit).body));
    expect(mentorBody.error_type).toBe("SyntaxError");
    expect(mentorBody.error_message).toBe("invalid syntax");

    // Clicking "重置" clears the error feedback without destroying an idle Worker
    fireEvent.click(screen.getByRole("button", { name: "重置" }));
    expect(screen.queryByText(/第 1 行：语法格式有小笔误/)).not.toBeInTheDocument();
    expect(terminated).not.toHaveBeenCalled();

    // 2. Trigger an unmet-goal run, edit 1 character, verify feedback stays until level switch
    nextResult = {
      ok: true,
      passed: false,
      stars: 0,
      star_tip: "",
      syntax_badges: {},
      checks: [
        {
          id: "g1",
          label: "在终端输出 Hello",
          passed: false,
          feedback: '最后一条输出："world"。核对 print() 输出的内容。',
        },
      ],
      frames: [
        { step: 0, line: 1, action: "start", bot: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] }, world_delta: null, locals: {}, stdout: null, speech: null },
        { step: 1, line: 1, action: "finish", bot: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] }, world_delta: null, locals: {}, stdout: "world", speech: null },
      ],
      final_state: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] },
      stdout: ["world"],
      error: null,
    };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ }));
    });
    expect(screen.getByText(/核对 print\(\) 输出的内容/)).toBeInTheDocument();

    const viewAfterReset = EditorView.findFromDOM(document.querySelector<HTMLElement>(".cm-editor")!)!;
    await act(async () => {
      viewAfterReset.dispatch({ changes: { from: viewAfterReset.state.doc.length, insert: "!" } });
    });
    expect(terminated).not.toHaveBeenCalled();
    expect(screen.getByText(/核对 print\(\) 输出的内容/)).toBeInTheDocument();

    // Switching level clears unmet-goal feedback
    fireEvent.click(screen.getByRole("button", { name: /第1章 1-1/ }));
    fireEvent.click(screen.getByRole("button", { name: /1-2/ }));
    expect(screen.queryByText(/核对 print\(\) 输出的内容/)).not.toBeInTheDocument();
  });

  it("initializes saveFailed banner when a storage write failed before App mounted", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    try {
      expect(persistProgress(defaultProgress())).toBe(false);
    } finally {
      spy.mockRestore();
    }

    await act(async () => {
      render(<App disableAutoInitRunner />);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("浏览器未能保存进度");
  });

  it("replaces an interrupted mentor reply with the level's offline hint", async () => {
    const body = 'data: {"type":"delta","content":"未完成的在线回复"}\n\n';
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
    ));
    render(
      <MentorDock level={CURRICULUM_LEVELS[0]} userCode="" lastResult={null} aiMode="online" />,
    );
    fireEvent.click(screen.getByRole("button", { name: /小星 AI 导师/ }));
    fireEvent.click(screen.getByRole("button", { name: /Lv\.1 给思路/ }));

    const reply = await screen.findByText(/先看本关离线提示/);
    expect(reply).toHaveTextContent(CURRICULUM_LEVELS[0].offlineHints.lv1.trim());
    expect(reply).not.toHaveTextContent("未完成的在线回复");
    expect(screen.getByRole("button", { name: /小星 AI 导师 离线/ })).toBeInTheDocument();
  });

  it("renders Approach A interactive robot stage, 3-beat quiz reactions, and collapsible stage", async () => {
    await act(async () => {
      render(<App disableAutoInitRunner />);
    });
    expect(screen.getByText("星核工坊 · PyBot Quest")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /第一行代码：print 输出/ })).toBeInTheDocument();

    // Beat 1: Predict Output Quiz triggers robot happy reaction
    expect(screen.getByText(/猜一猜：运行下面这行代码/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hello" }));
    expect(screen.getByText(/引号只是告诉 Python 这是文字/)).toBeInTheDocument();
    expect(screen.getByText(/答对了/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "什么都不输出" }));
    expect(screen.queryByText(/下一拍：找个茬/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hello" }));

    // Move to Beat 2: Spot-the-Bug Drill
    fireEvent.click(screen.getByRole("button", { name: /下一拍：找个茬/ }));
    expect(screen.getByText(/找个茬：下面这行代码会报错/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /忘了加英文引号/ }));
    expect(screen.getByText(/排雷完成！去左边自己写/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "少了冒号 :" }));
    expect(screen.queryByText(/排雷完成！去左边自己写/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /忘了加英文引号/ }));

    // Move to Beat 3: Independent Coding + On-Demand Hint
    fireEvent.click(screen.getByRole("button", { name: /排雷完成！去左边自己写/ }));
    expect(screen.getByText("分级提示")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "思路" }));
    expect(screen.getByText(/只需要写 1 行/)).toBeInTheDocument();

    // Collapsible top-right robot stage panel
    const stageToggle = screen.getByRole("button", { name: /星核舞台/ });
    expect(screen.getByText("收起")).toBeInTheDocument();
    fireEvent.click(stageToggle);
    expect(screen.getByText("展开")).toBeInTheDocument();

    // Expand collapsed Socratic AI Mentor dock and trigger Lv.1 SSE hint
    fireEvent.click(screen.getByRole("button", { name: /小星 AI 导师/ }));
    fireEvent.click(screen.getByRole("button", { name: /Lv\.1 给思路/ }));
    expect(await screen.findByText(/先数一数离晶石有几格/)).toBeInTheDocument();
  });

  it("remembers last visited level across window close and reopen (e.g. 2-3) and supports Escape to close modal", async () => {
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<App disableAutoInitRunner />);
    });
    // Open LevelSelector and test Escape closes it
    fireEvent.click(screen.getByRole("button", { name: /第1章 1-1/ }));
    expect(screen.getByText(/10 章 50 关路线/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText(/10 章 50 关路线/)).not.toBeInTheDocument();

    // Re-open LevelSelector and jump to 2-3
    fireEvent.click(screen.getByRole("button", { name: /第1章 1-1/ }));
    fireEvent.click(screen.getByRole("button", { name: /2-3/ }));
    expect(screen.getByRole("heading", { name: /2-3 · 文本清洗/ })).toBeInTheDocument();

    // Simulate closing and reopening the browser window
    view.unmount();
    await act(async () => {
      render(<App disableAutoInitRunner />);
    });
    expect(screen.getByRole("heading", { name: /2-3 · 文本清洗/ })).toBeInTheDocument();
  });

  it("discards stale run result when editing code mid-run without killing warm worker or opening VictoryModal", async () => {
    const terminated = vi.fn();
    let resolvePendingRun: ((result: RunResult) => void) | null = null;

    class DeferredWorkerStub {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      terminate() {
        terminated();
      }
      postMessage(msg: { type: string; requestId?: string }) {
        if (msg.type === "init") {
          queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
        } else if (msg.type === "run") {
          const reqId = msg.requestId;
          resolvePendingRun = (result: RunResult) => {
            this.onmessage?.(
              new MessageEvent("message", {
                data: { type: "result", requestId: reqId, resultJson: JSON.stringify(result) },
              })
            );
          };
        }
      }
    }
    vi.stubGlobal("Worker", DeferredWorkerStub);

    await act(async () => {
      render(<App />);
    });

    // Start a run; Worker has not responded yet
    fireEvent.click(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ }));
    expect(screen.getByRole("button", { name: /执行中/ })).toBeDisabled();
    expect(resolvePendingRun).not.toBeNull();

    // Edit code in CodeMirror while run is in-flight
    const editorView = EditorView.findFromDOM(document.querySelector<HTMLElement>(".cm-editor")!)!;
    await act(async () => {
      editorView.dispatch({ changes: { from: editorView.state.doc.length, insert: '\nprint("edited")' } });
    });

    // Warm Worker must stay alive
    expect(terminated).not.toHaveBeenCalled();

    // Stale passing run now resolves: must be discarded (no VictoryModal, no stars, isRunning reset)
    const stalePass: RunResult = {
      ok: true,
      passed: true,
      stars: 3,
      star_tip: "完美通关",
      syntax_badges: {},
      checks: [{ id: "g1", label: "在终端输出 Hello", passed: true }],
      frames: [
        { step: 0, line: 1, action: "start", bot: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] }, world_delta: null, locals: {}, stdout: "Hello", speech: null },
      ],
      final_state: { x: 1, y: 1, dir: "E", energy: 100, collected: [], repaired: [] },
      stdout: ["Hello"],
      error: null,
    };
    await act(async () => {
      resolvePendingRun!(stalePass);
    });

    expect(terminated).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: /通关总结/ })).not.toBeInTheDocument();
    expect(loadProgress().completed["1-1"]).toBeUndefined();
    expect(loadProgress().mistakesByTopic).toEqual({});
    expect(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ })).toBeEnabled();
  });

  it("does not record fake loops mistake to localStorage when unmounted mid-run", async () => {
    class HangingRunWorkerStub {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      terminate = vi.fn();
      postMessage(msg: { type: string }) {
        if (msg.type === "init") {
          queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
        }
        // Intentionally hold 'run' pending until unmount calls runner.dispose()
      }
    }
    vi.stubGlobal("Worker", HangingRunWorkerStub);

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<App />);
    });

    fireEvent.click(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ }));
    expect(screen.getByRole("button", { name: /执行中/ })).toBeDisabled();

    await act(async () => {
      view.unmount();
    });
    // Flush any microtasks triggered by runner.dispose() settling pendingRun
    await act(async () => {});

    expect(loadProgress().mistakesByTopic).toEqual({});
  });

  it("resets an in-flight run cleanly via the stage reset button", async () => {
    class HangingRunWorkerStub {
      onmessage: ((e: MessageEvent) => void) | null = null;
      onerror: ((e: ErrorEvent) => void) | null = null;
      terminate = vi.fn();
      postMessage(msg: { type: string }) {
        if (msg.type === "init") {
          queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
        }
      }
    }
    vi.stubGlobal("Worker", HangingRunWorkerStub);

    await act(async () => {
      render(<App />);
    });

    fireEvent.click(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ }));
    expect(screen.getByRole("button", { name: /执行中/ })).toBeDisabled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "复位舞台" }));
    });
    expect(screen.getByRole("button", { name: /运行 \(Ctrl\+Enter\)/ })).toBeEnabled();
    expect(loadProgress().mistakesByTopic).toEqual({});
  });

  it("suppresses onChange echo during external CodeEditor value sync", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <CodeEditor value='print("a")' onChange={onChange} activeLine={null} />
    );
    rerender(<CodeEditor value='print("imported")' onChange={onChange} activeLine={null} />);
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector(".cm-content")).toHaveTextContent('print("imported")');
  });

  it("aborts in-flight workshop generation when WorkshopModal closes", () => {
    let capturedSignal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => {});
      })
    );
    const onClose = vi.fn();
    const { unmount } = render(
      <WorkshopModal
        recommendedTopic={null}
        mistakesByTopic={{}}
        onClose={onClose}
        onLoadCustomLevel={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /生成并验算我的专属加练关/ }));
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    expect(capturedSignal?.aborted).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("tolerates malformed scenarioData.crates in PixelStage without crashing", () => {
    const malformedLevel = {
      ...CURRICULUM_LEVELS[0],
      scenarioData: { crates: "not-an-array" },
    } as unknown as LevelSpec;
    render(
      <PixelStage
        level={malformedLevel}
        currentFrame={null}
        allFrames={[]}
        currentIndex={0}
        showCoords
        isError={false}
      />
    );
    expect(screen.getByLabelText("PyBot 像素工坊舞台")).toBeInTheDocument();
  });
});
