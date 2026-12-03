import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import App from "./App";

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
          JSON.stringify({ status: "ok", ai_mode: "offline", model: "offline-socratic-v1", levels_count: 18 }),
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
  it("renders level 1-1 print() lesson, big editor on left, simplified guide on right, and Mentor hint", async () => {
    render(<App disableAutoInitRunner />);
    expect(screen.getByText("星核工坊 · PyBot Quest")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /第一行代码：print 输出/ })).toBeInTheDocument();

    // Clean simplified guide visible BY DEFAULT
    expect(screen.getByText('写一行 print("Hello")')).toBeInTheDocument();
    expect(screen.getByText("输出文字")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /运行 \(Alt\+A\)/ }).length).toBeGreaterThanOrEqual(1);

    // Collapsible unified stage/results panel can collapse & expand cleanly
    const stageToggle = screen.getByRole("button", { name: /工坊舞台与运行结果/ });
    expect(screen.getByText("收起舞台")).toBeInTheDocument();
    fireEvent.click(stageToggle);
    expect(screen.getByText("展开舞台")).toBeInTheDocument();
    fireEvent.click(stageToggle);
    expect(screen.getByText("收起舞台")).toBeInTheDocument();

    // Clicking "填入本步" on step 1 inserts print("Hello") and updates progress to 1/2
    const fillBtns = screen.getAllByRole("button", { name: /填入本步/ });
    fireEvent.click(fillBtns[0]);
    expect(screen.getByText("进度 1/2")).toBeInTheDocument();

    // Expand collapsed Socratic AI Mentor dock and trigger Lv.1 SSE hint
    fireEvent.click(screen.getByRole("button", { name: /小星 · 苏格拉底 AI 导师/ }));
    const hintBtn = screen.getByRole("button", { name: /Lv\.1 给思路/ });
    fireEvent.click(hintBtn);
    expect(await screen.findByText(/先数一数离晶石有几格/)).toBeInTheDocument();

    // Open AI Dynamic Workshop modal
    const workshopBtn = screen.getByRole("button", { name: /AI 加练工坊/ });
    fireEvent.click(workshopBtn);
    expect(screen.getByText(/沙箱验算 100% 可通关/)).toBeInTheDocument();
  });
});
