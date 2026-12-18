import { useEffect, useState } from "react";
import { Bot, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import type { LevelSpec, RunResult } from "../types/game";

interface MentorDockProps {
  level: LevelSpec;
  userCode: string;
  lastResult: RunResult | null;
  aiMode: "online" | "offline";
}

export function MentorDock({
  level,
}: MentorDockProps) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState("");
  const [activeTier, setActiveTier] = useState<1 | 2 | 3>(1);

  useEffect(() => {
    setReply("");
    setActiveTier(1);
  }, [level.id]);

  return (
    <div className="pixel-card-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-[#F2EBD9] hover:bg-[#EAE1CE] border-b border-[#1E242B]/15 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#1F9D8B]" />
          <span className="font-bold text-sm">小星 AI 导师</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#555E6B]">
          <span>离线</span>
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </div>
      </button>

      {open && (
        <div className="p-3.5 space-y-3 bg-[#FFFDF8]">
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
                
                onClick={() => {
                  setActiveTier(btn.lv);
                  setReply(level.offlineHints[`lv${btn.lv}`]);
                }}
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

          <a href="https://www.modelscope.cn/studios/zyynoah/Python-Game" target="_blank" rel="noopener noreferrer" className="text-sm font-bold underline">前往魔搭向 AI 导师提问 ↗</a>

          {/* Mentor response well */}
          {reply && (
            <div className="rounded-lg border-2 border-[#1E242B]/20 bg-[#FBF7EE] p-3 text-sm leading-relaxed whitespace-pre-wrap text-[#232A36] max-h-48 overflow-y-auto">
              {reply}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
