import { useEffect, useState } from "react";
import { ArrowRight, Bug, CheckCircle2, HelpCircle, Lightbulb, PenTool } from "lucide-react";
import type { LevelSpec } from "../types/game";

interface ThreeBeatPanelProps {
  level: LevelSpec;
  hasPassedRun: boolean;
  onQuizReaction?: (mood: "happy" | "confused", speech: string) => void;
}

type BeatId = 1 | 2 | 3;

export function ThreeBeatPanel({
  level,
  hasPassedRun,
  onQuizReaction,
}: ThreeBeatPanelProps) {
  const hasInteractiveBeats = Boolean(level.beat1Quiz && level.beat2Debug);
  const [activeBeat, setActiveBeat] = useState<BeatId>(hasInteractiveBeats ? 1 : 3);
  const [beat1Solved, setBeat1Solved] = useState(false);
  const [beat1Picked, setBeat1Picked] = useState<number | null>(null);
  const [beat2Solved, setBeat2Solved] = useState(false);
  const [beat2Picked, setBeat2Picked] = useState<number | null>(null);
  const [openHintTier, setOpenHintTier] = useState<1 | 2 | 3 | null>(null);

  useEffect(() => {
    setActiveBeat(level.beat1Quiz && level.beat2Debug ? 1 : 3);
    setBeat1Solved(false);
    setBeat1Picked(null);
    setBeat2Solved(false);
    setBeat2Picked(null);
    setOpenHintTier(null);
  }, [level.id, level.beat1Quiz, level.beat2Debug]);

  const quiz1 = level.beat1Quiz;
  const drill2 = level.beat2Debug;

  return (
    <div className="pixel-card overflow-hidden">
      {/* Clean 3-Beat Stepper Bar */}
      <div className="grid grid-cols-3 border-b-2 border-[#1E242B] bg-[#F2EBD9] text-xs font-extrabold">
        {hasInteractiveBeats && (
          <>
            <button
              type="button"
              onClick={() => setActiveBeat(1)}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 border-r border-[#1E242B]/20 cursor-pointer transition-colors ${
                activeBeat === 1
                  ? "bg-[#FDECC8] text-[#1E242B]"
                  : beat1Solved
                    ? "bg-[#D9F5EC]/70 text-[#146E61]"
                    : "text-[#555E6B] hover:bg-[#EAE1CE]"
              }`}
            >
              {beat1Solved ? (
                <CheckCircle2 className="w-4 h-4 text-[#1F9D8B]" />
              ) : (
                <HelpCircle className="w-4 h-4" />
              )}
              <span>① 猜结果</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveBeat(2)}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 border-r border-[#1E242B]/20 cursor-pointer transition-colors ${
                activeBeat === 2
                  ? "bg-[#FDECC8] text-[#1E242B]"
                  : beat2Solved
                    ? "bg-[#D9F5EC]/70 text-[#146E61]"
                    : "text-[#555E6B] hover:bg-[#EAE1CE]"
              }`}
            >
              {beat2Solved ? (
                <CheckCircle2 className="w-4 h-4 text-[#1F9D8B]" />
              ) : (
                <Bug className="w-4 h-4" />
              )}
              <span>② 找个茬</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setActiveBeat(3)}
          className={`py-2.5 px-2 flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            !hasInteractiveBeats ? "col-span-3" : ""
          } ${
            activeBeat === 3
              ? "bg-[#FDECC8] text-[#1E242B]"
              : hasPassedRun
                ? "bg-[#D9F5EC]/70 text-[#146E61]"
                : "text-[#555E6B] hover:bg-[#EAE1CE]"
          }`}
        >
          {hasPassedRun ? (
            <CheckCircle2 className="w-4 h-4 text-[#1F9D8B]" />
          ) : (
            <PenTool className="w-4 h-4" />
          )}
          <span>③ 自己写</span>
        </button>
      </div>

      {/* Body: ONLY ONE focused beat visible at a time */}
      <div className="p-4 bg-[#FFFDF8] space-y-3.5">
        {/* BEAT 1: 5-Second Output Prediction */}
        {activeBeat === 1 && quiz1 && (
          <div className="space-y-3">
            <div className="text-[15px] font-black text-[#1E242B] leading-snug">
              {quiz1.prompt}
            </div>
            <pre className="rounded-lg bg-[#232A36] text-[#F4EFE6] px-3.5 py-3 text-[15px] font-mono overflow-x-auto leading-relaxed">
              {quiz1.code}
            </pre>
            <div className="space-y-2">
              {quiz1.options.map((opt, idx) => {
                const picked = beat1Picked === idx;
                const isCorrect = idx === quiz1.answerIndex;
                let cls = "border-[#1E242B]/30 bg-[#FBF7EE] hover:border-[#1E242B] hover:bg-[#FDECC8]/50";
                if (picked && isCorrect) {
                  cls = "border-[#1F9D8B] bg-[#D9F5EC] text-[#146E61] font-bold";
                } else if (picked && !isCorrect) {
                  cls = "border-[#DC5342] bg-[#DC5342]/10 text-[#B83828]";
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setBeat1Picked(idx);
                      if (idx === quiz1.answerIndex) {
                        setBeat1Solved(true);
                        onQuizReaction?.("happy", "赞！猜对了！");
                      } else {
                        onQuizReaction?.("confused", "唔…再看一眼？");
                      }
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border-2 text-sm cursor-pointer transition-colors ${cls}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {beat1Picked !== null && (
              <div
                className={`rounded-lg p-3 text-sm leading-relaxed border-2 ${
                  beat1Solved
                    ? "border-[#1F9D8B] bg-[#D9F5EC]/60 text-[#146E61]"
                    : "border-[#DC5342] bg-[#DC5342]/10 text-[#B83828]"
                }`}
              >
                {beat1Solved ? `✓ ${quiz1.explain}` : "不对哦，再仔细看一下代码再选一次！"}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setActiveBeat(3)}
                className="text-xs text-[#645C4D] hover:text-[#1E242B] underline cursor-pointer"
              >
                跳过热身，直接写代码
              </button>
              {beat1Solved && (
                <button
                  type="button"
                  onClick={() => setActiveBeat(2)}
                  className="pixel-btn px-4 py-2 bg-[#1F9D8B] text-white text-sm font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  下一拍：找个茬
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* BEAT 2: 10-Second Spot-the-Bug Drill */}
        {activeBeat === 2 && drill2 && (
          <div className="space-y-3">
            <div className="text-[15px] font-black text-[#1E242B] leading-snug">
              {drill2.prompt}
            </div>
            <pre className="rounded-lg bg-[#2B2024] border-2 border-[#DC5342]/60 text-[#FFD8D3] px-3.5 py-3 text-[15px] font-mono overflow-x-auto leading-relaxed">
              {drill2.buggyCode}
            </pre>
            <div className="space-y-2">
              {drill2.options.map((opt, idx) => {
                const picked = beat2Picked === idx;
                const isCorrect = idx === drill2.answerIndex;
                let cls = "border-[#1E242B]/30 bg-[#FBF7EE] hover:border-[#1E242B] hover:bg-[#FDECC8]/50";
                if (picked && isCorrect) {
                  cls = "border-[#1F9D8B] bg-[#D9F5EC] text-[#146E61] font-bold";
                } else if (picked && !isCorrect) {
                  cls = "border-[#DC5342] bg-[#DC5342]/10 text-[#B83828]";
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setBeat2Picked(idx);
                      if (idx === drill2.answerIndex) {
                        setBeat2Solved(true);
                        onQuizReaction?.("happy", "火眼金睛！排雷成功！");
                      } else {
                        onQuizReaction?.("confused", "坑不在这，再找找！");
                      }
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border-2 text-sm cursor-pointer transition-colors ${cls}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {beat2Picked !== null && (
              <div
                className={`rounded-lg p-3 text-sm leading-relaxed border-2 ${
                  beat2Solved
                    ? "border-[#1F9D8B] bg-[#D9F5EC]/60 text-[#146E61]"
                    : "border-[#DC5342] bg-[#DC5342]/10 text-[#B83828]"
                }`}
              >
                {beat2Solved ? `✓ ${drill2.explain}` : "再看仔细一点，坑就在这几行里！"}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setActiveBeat(3)}
                className="text-xs text-[#645C4D] hover:text-[#1E242B] underline cursor-pointer"
              >
                直接去写代码
              </button>
              {beat2Solved && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveBeat(3);
                    onQuizReaction?.("happy", "去左边写完按 Alt+A！");
                  }}
                  className="pixel-btn px-4 py-2 bg-[#E89B2D] text-[#1E242B] text-sm font-black flex items-center gap-1.5 cursor-pointer"
                >
                  排雷完成！去左边自己写
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* BEAT 3: Independent Coding Reference & On-Demand Hints (NO spoilers!) */}
        {activeBeat === 3 && (
          <div className="space-y-4">
            {/* Concise one-liner concept recap */}
            <div className="rounded-lg bg-[#FBF7EE] border-2 border-[#1E242B]/20 p-3 space-y-1">
              <div className="text-xs font-extrabold text-[#146E61]">
                本关要点 · {level.syntaxCard.title}
              </div>
              <p className="text-sm text-[#1E242B] leading-relaxed">
                {level.syntaxCard.plainZh}
              </p>
            </div>

            {/* Read-only Command Reference Dictionary (no auto-paste spoilers!) */}
            {level.commandCards && level.commandCards.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-[#555E6B]">
                  本关可用指令（参考格式，请在左边亲手敲写）：
                </div>
                <div className="space-y-1.5">
                  {level.commandCards.map((c) => (
                    <div
                      key={c.code}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F6F1E7] border border-[#1E242B]/20 text-sm"
                    >
                      <code className="font-mono font-bold text-[#1E242B]">{c.code}</code>
                      <span className="text-xs text-[#4B5460]">{c.zh}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* On-demand Progressive Hints (collapsed until clicked!) */}
            <div className="space-y-2 pt-2 border-t border-[#1E242B]/15">
              <div className="text-xs font-extrabold text-[#555E6B] flex items-center gap-1">
                <Lightbulb className="w-3.5 h-3.5 text-[#E89B2D]" />
                <span>想不起来？按需点开提示：</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { tier: 1 as const, label: "提示 1 · 思路" },
                    { tier: 2 as const, label: "提示 2 · 避坑" },
                    { tier: 3 as const, label: "提示 3 · 相似例子" },
                  ] as const
                ).map((h) => (
                  <button
                    key={h.tier}
                    type="button"
                    onClick={() =>
                      setOpenHintTier((cur) => (cur === h.tier ? null : h.tier))
                    }
                    className={`pixel-btn px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      openHintTier === h.tier
                        ? "bg-[#FDECC8] text-[#1E242B]"
                        : "bg-white hover:bg-[#F6F1E7]"
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>

              {openHintTier && (
                <div className="rounded-lg border-2 border-[#E89B2D] bg-[#FBF7EE] p-3 text-sm text-[#232A36] whitespace-pre-wrap leading-relaxed">
                  {level.offlineHints[`lv${openHintTier}`]}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
