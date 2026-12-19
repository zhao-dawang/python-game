import { getStudioTutorUrl, isPages } from "../lib/pages";
import { useEffect, useRef, useState } from "react";
import { Bot, ChevronDown, ChevronUp, Send, Sparkles } from "lucide-react";
import type { LevelSpec, RunResult } from "../types/game";
import { streamMentorHint } from "../lib/api";

interface MentorDockProps {
  level: LevelSpec;
  userCode: string;
  lastResult: RunResult | null;
  aiMode: "online" | "offline";
  initiallyOpen?: boolean;
  onReturnToCurrentLevel?: () => void;
}

export function MentorDock({
  level,
  userCode,
  lastResult,
  aiMode,
  initiallyOpen = false,
  onReturnToCurrentLevel,
}: MentorDockProps) {
  const [open, setOpen] = useState(initiallyOpen);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeTier, setActiveTier] = useState<1 | 2 | 3>(1);
  const [question, setQuestion] = useState("");
  const [replyMode, setReplyMode] = useState<string>(aiMode);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!initiallyOpen) return;
    const toggle = toggleRef.current;
    toggle?.focus({ preventScroll: true });
    toggle?.scrollIntoView?.({ block: "nearest" });
  }, [initiallyOpen]);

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
    if (isPages) {
      setReply(level.offlineHints[`lv${hintLevel}`]);
      return;
    }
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
        setReplyMode("offline");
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
        ref={toggleRef}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-[#F2EBD9] hover:bg-[#EAE1CE] border-b border-[#1E242B]/15 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Bot className="mentor-bot w-7 h-7 p-1" />
          <span className="font-bold text-sm">小星 AI 导师</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#555E6B]">
          <span>{replyMode === "online" ? "在线" : "离线"}</span>
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </div>
      </button>

      {open && (
        <div className="p-3.5 space-y-3 bg-[#FFFDF8]">
          {onReturnToCurrentLevel && (
            <div className="flex flex-wrap justify-between gap-1 text-xs">
              <p className="font-bold">正在查看 {level.id} 关 · {level.title}</p>
              <button type="button" onClick={onReturnToCurrentLevel} className="underline cursor-pointer">
                返回当前关卡
              </button>
            </div>
          )}
          {/* 3-level progressive hint buttons */}
          <div className="flex flex-wrap gap-2">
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
                className={`pixel-btn px-3 py-1.5 text-xs font-bold cursor-pointer flex items-center gap-1 ${
                  activeTier === btn.lv && reply
                    ? "bg-[#E89B2D] text-[#1E242B]"
                    : "bg-[#F6F1E7] hover:bg-[#FDECC8]"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {btn.label}
              </button>
            ))}
          </div>

          {/* Free question input */}
          {isPages ? (
            <div className="space-y-1">
              <a href={getStudioTutorUrl(level.id)} target="_blank" rel="noopener noreferrer" className="text-sm font-bold underline">
                在魔搭打开本关导师 ↗
              </a>
              <p className="text-xs text-[#555E6B]">新开标签页，只带关卡编号，不同步代码或进度。</p>
            </div>
          ) : <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!question.trim() || loading) return;
              const q = question.trim();
              setQuestion("");
              void askMentor(activeTier, q);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              aria-label="给小星的问题"
              placeholder="卡壳了？直接问小星..."
              className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border-2 border-[#1E242B]/60 bg-white focus:outline-none focus:border-[#1F9D8B]"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="pixel-btn px-3.5 py-2 bg-[#1F9D8B] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              提问
            </button>
          </form>}

          {/* Mentor response well */}
          {(reply || loading) && (
            <div className="rounded-lg border-2 border-[#1E242B]/20 bg-[#FBF7EE] p-3 text-sm leading-relaxed whitespace-pre-wrap text-[#232A36] max-h-48 overflow-y-auto">
              {reply || "小星正在结合你的代码和报错思考引导思路..."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
