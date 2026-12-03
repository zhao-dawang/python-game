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
  it("renders level 1-1 workbench with open step-by-step guide, live auto-tick, bilingual command chips, and Mentor hint", async () => {
    render(<App disableAutoInitRunner />);
    expect(screen.getByText("星核工坊 · PyBot Quest")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "初次启动" })).toBeInTheDocument();

    // Guided walkthrough + 10-second plain-Chinese lesson are visible BY DEFAULT (no click needed!)
    expect(screen.getByText(/函数就像遥控器按钮/)).toBeInTheDocument();
    expect(screen.getByText(/第 1 步：再往前走 1 格/)).toBeInTheDocument();
    expect(screen.getByText("往前走 1 格")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /运行 \(Alt\+A\)/ })).toBeInTheDocument();

    // Clicking "填入本步" on step 1 inserts move() and auto-completes step 1!
    const fillBtns = screen.getAllByRole("button", { name: /填入本步/ });
    fireEvent.click(fillBtns[0]);
    expect(screen.getByText("进度 1/3")).toBeInTheDocument();

    // Trigger Socratic AI Mentor Lv.1 SSE hint
    const hintBtn = screen.getByRole("button", { name: /Lv\.1 给思路/ });
    fireEvent.click(hintBtn);
    expect(await screen.findByText(/先数一数离晶石有几格/)).toBeInTheDocument();

    // Open AI Dynamic Workshop modal
    const workshopBtn = screen.getByRole("button", { name: /AI 加练工坊/ });
    fireEvent.click(workshopBtn);
    expect(screen.getByText(/沙箱验算 100% 可通关/)).toBeInTheDocument();
  });
});
