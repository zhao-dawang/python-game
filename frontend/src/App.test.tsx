import { act, render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import App from "./App";
import { MentorDock } from "./components/MentorDock";
import { CURRICULUM_LEVELS } from "./lib/levels";

// Mock canvas getContext in jsdom cleanly
beforeEach(() => {
  window.localStorage.clear();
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

describe("PyBot Quest App Workbench", () => {
  it("reserves Ctrl+A and Alt+A for running code without intercepting inputs or dialogs", async () => {
    await act(async () => {
      render(<App disableAutoInitRunner />);
    });
    const editor = document.querySelector<HTMLElement>(".cm-content")!;
    const pressA = (target: HTMLElement, keys: KeyboardEventInit) =>
      fireEvent.keyDown(target, { key: "a", code: "KeyA", cancelable: true, ...keys });

    expect(pressA(editor, { ctrlKey: true })).toBe(false);
    expect(pressA(editor, { altKey: true })).toBe(false);
    expect(pressA(editor, { ctrlKey: true, altKey: true })).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /小星 AI 导师/ }));
    expect(pressA(screen.getByPlaceholderText(/卡壳了/), { ctrlKey: true })).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /第1章 1-1/ }));
    expect(pressA(document.body, { ctrlKey: true })).toBe(true);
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
    render(<App disableAutoInitRunner />);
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

  it("remembers last visited level across window close and reopen (e.g. 2-3) and supports Escape to close modal", () => {
    const { unmount } = render(<App disableAutoInitRunner />);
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
    unmount();
    render(<App disableAutoInitRunner />);
    expect(screen.getByRole("heading", { name: /2-3 · 文本清洗/ })).toBeInTheDocument();
  });
});
