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
  it("renders level 1-1 workbench, toggles 30s syntax card, opens AI Workshop, and streams Mentor hint", async () => {
    render(<App disableAutoInitRunner />);
    expect(screen.getByText("星核工坊 · PyBot Quest")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "初次启动" })).toBeInTheDocument();

    // Toggle 30-second syntax card
    const cardBtn = screen.getByRole("button", { name: /30 秒语法速查卡/ });
    fireEvent.click(cardBtn);
    expect(screen.getByText(/函数就像遥控器按钮/)).toBeInTheDocument();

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
