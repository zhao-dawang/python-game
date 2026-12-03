import { useEffect, useRef, useState } from "react";
import { Bot, ChevronDown, ChevronUp, Send, Sparkles } from "lucide-react";
import type { LevelSpec, RunResult } from "../types/game";
import { streamMentorHint } from "../lib/api";

interface MentorDockProps {
  level: LevelSpec;
  userCode: string;
  lastResult: RunResult | null;
  aiMode: "online" | "offline";
}

export function MentorDock({
  level,
  userCode,
  lastResult,
  aiMode,
}: MentorDockProps) {
  const [open, setOpen] = useState(true);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeTier, setActiveTier] = useState<1 | 2 | 3>(1);
  const [question, setQuestion] = useState("");
  const [replyMode, setReplyMode] = useState<string>(aiMode);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!reply) setReplyMode(aiMode);
  }, [aiMode, reply]);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setReply("");
    setLoading(false);
    setQuestion("");
    setReplyMode(aiMode);
    return () => {
      abortRef.current?.abort();
    };
  }, [level.id, aiMode]);

  const askMentor = async (hintLevel: 1 | 2 | 3, customQuestion?: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setOpen(true);
    setActiveTier(hintLevel);
    setLoading(true);
    setReply("");

    const traceSummary = lastResult
      ? lastResult.passed
        ? `已通过（${lastResult.stars}星）`
        : `执行 ${lastResult.frames.length} 帧，停在 (${lastResult.final_state.x},${lastResult.final_state.y})，电量 ${lastResult.final_state.energy}%`
      : "尚未运行代码";

    try {
      const { mode } = await streamMentorHint(
        {
          level,
          userCode,
          errorType: lastResult?.error?.type,
          errorMessage: lastResult?.error?.raw_message,
          errorLine: lastResult?.error?.lineno,
          traceSummary,
          hintLevel,
          question: customQuestion,
        },
        (chunk) => {
          if (abortRef.current === ctrl) setReply((prev) => prev + chunk);
        },
        ctrl.signal
      );
      if (abortRef.current === ctrl) setReplyMode(mode);
    } catch (err) {
      if ((err as Error).name !== "AbortError" && abortRef.current === ctrl) {
        setReply(
          `（网络开小差了，先看本关离线提示）\n\n${level.offlineHints[`lv${hintLevel}`]}`
        );
      }
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  };

  return (
    <div className="pixel-card-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 bg-[#F2EBD9] hover:bg-[#EAE1CE] border-b border-[#1E242B]/15 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#1F9D8B]" />
          <span className="font-bold text-sm">小星 · 苏格拉底 AI 导师</span>
          <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#FFFDF8] border border-[#1E242B]/30 text-[#555E6B]">
            {replyMode === "online" ? "在线模型" : "离线规则"} · 不直接剧透答案
          </span>
        </div>
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
      </button>

      {open && (
        <div className="p-3 space-y-2.5 bg-[#FFFDF8]">
          {/* 3-level progressive hint buttons */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { lv: 1 as const, label: "Lv.1 给思路" },
                { lv: 2 as const, label: "Lv.2 定位哪行错" },
                { lv: 3 as const, label: "Lv.3 相似小例子" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.lv}
                type="button"
                disabled={loading}
                onClick={() => void askMentor(btn.lv)}
                className={`pixel-btn px-2.5 py-1 text-xs font-bold cursor-pointer flex items-center gap-1 ${
                  activeTier === btn.lv && reply
                    ? "bg-[#E89B2D] text-[#1E242B]"
                    : "bg-[#F6F1E7] hover:bg-[#FDECC8]"
                }`}
              >
                <Sparkles className="w-3 h-3" />
                {btn.label}
              </button>
            ))}
          </div>

          {/* Free question input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!question.trim() || loading) return;
              const q = question.trim();
              setQuestion("");
              void askMentor(activeTier, q);
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="卡壳了？直接问小星（如：range(5) 从几开始？报错啥意思？）"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md border-2 border-[#1E242B]/60 bg-white focus:outline-none focus:border-[#1F9D8B]"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="pixel-btn px-3 py-1.5 bg-[#1F9D8B] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              提问
            </button>
          </form>

          {/* Mentor response well */}
          {(reply || loading) && (
            <div className="rounded-lg border border-[#1E242B]/25 bg-[#FBF7EE] p-2.5 text-xs leading-relaxed whitespace-pre-wrap text-[#232A36] max-h-40 overflow-y-auto">
              {reply || "小星正在结合你的代码和报错思考引导思路..."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
