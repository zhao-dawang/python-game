import { useMemo } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  Sparkles,
} from "lucide-react";
import type { LevelSpec, WalkthroughStep } from "../types/game";

interface GuidedWalkthroughProps {
  level: LevelSpec;
  code: string;
  hasPassedRun: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onInsertHint: (snippet: string, replacePattern?: string | null) => void;
  onRunNow: () => void;
  canRun: boolean;
}

function buildFallbackSteps(level: LevelSpec): WalkthroughStep[] {
  return [
    {
      title: "第 1 步：看懂本关新招",
      instruction: level.syntaxCard.plainZh,
      checkRegex: null,
      insertHint: null,
    },
    {
      title: "第 2 步：参照思路补全代码",
      instruction: level.offlineHints.lv1,
      checkRegex: null,
      insertHint: null,
    },
    {
      title: "第 3 步：点击「运行」验证通关",
      instruction: "点左侧黄色「运行」按钮看小机器人按你的代码行动！",
      checkRegex: null,
      insertHint: null,
    },
  ];
}

function stepMatchesCode(step: WalkthroughStep, code: string): boolean {
  if (!step.checkRegex) return false;
  try {
    return new RegExp(step.checkRegex, "s").test(code);
  } catch {
    return false;
  }
}

export function GuidedWalkthrough({
  level,
  code,
  hasPassedRun,
  expanded,
  onToggleExpand,
  onInsertHint,
  onRunNow,
  canRun,
}: GuidedWalkthroughProps) {
  const steps = level.walkthrough && level.walkthrough.length > 0
    ? level.walkthrough
    : buildFallbackSteps(level);

  const stepStates = useMemo(() => {
    return steps.map((s, idx) => {
      if (hasPassedRun) return true;
      if (idx === steps.length - 1 && !s.checkRegex) return false;
      return stepMatchesCode(s, code);
    });
  }, [steps, code, hasPassedRun]);

  const activeStepIdx = useMemo(() => {
    const firstIncomplete = stepStates.findIndex((done) => !done);
    return firstIncomplete === -1 ? steps.length - 1 : firstIncomplete;
  }, [stepStates, steps.length]);

  const completedCount = stepStates.filter(Boolean).length;

  return (
    <div className="rounded-xl border-2 border-[#1E242B] bg-[#FBF7EE] overflow-hidden">
      {/* Header strip */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-[#FDECC8] hover:bg-[#FCE0A6] border-b border-[#1E242B]/20 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[#B86F0A] shrink-0" />
          <span className="font-black text-xs text-[#1E242B] truncate">
            小星手把手教学 · {level.syntaxCard.title}
          </span>
          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#FFFDF8] border border-[#1E242B]/30 shrink-0">
            进度 {completedCount}/{steps.length}
          </span>
        </div>
        <span className="text-[11px] font-bold text-[#555E6B] flex items-center gap-0.5 shrink-0">
          {expanded ? "收起教学" : "展开教学"}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {expanded && (
        <div className="p-3 space-y-2.5">
          {/* 10-second plain-Chinese syntax micro-lesson (always visible, zero jargon) */}
          <div className="rounded-lg border border-[#1E242B]/20 bg-[#FFFDF8] p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#146E61]">
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>10 秒先懂这一关的新招</span>
            </div>
            <p className="text-xs text-[#232A36] leading-relaxed">
              {level.syntaxCard.plainZh}
            </p>
            <pre className="rounded bg-[#232A36] text-[#F4EFE6] px-2.5 py-1.5 text-[11.5px] font-mono overflow-x-auto leading-relaxed">
              {level.syntaxCard.snippet}
            </pre>
          </div>

          {/* Interactive 3-step live tracker */}
          <div className="space-y-1.5">
            {steps.map((step, idx) => {
              const done = stepStates[idx];
              const isCurrent = idx === activeStepIdx && !hasPassedRun;
              const isFinalRunStep = idx === steps.length - 1 && !step.checkRegex;

              return (
                <div
                  key={step.title}
                  className={`rounded-lg border-2 p-2.5 transition-colors ${
                    done
                      ? "border-[#1F9D8B] bg-[#D9F5EC]/60"
                      : isCurrent
                        ? "border-[#1E242B] bg-[#FDECC8]/75 shadow-[2px_2px_0_#1E242B]"
                        : "border-[#1E242B]/15 bg-[#FFFDF8]/75 opacity-80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-[#1F9D8B] shrink-0 mt-0.5" />
                      ) : (
                        <span
                          className={`w-4 h-4 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5 border border-[#1E242B] ${
                            isCurrent ? "bg-[#E89B2D] text-[#1E242B]" : "bg-[#EAE1CE] text-[#555E6B]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#1E242B] flex items-center gap-1.5">
                          <span>{step.title}</span>
                          {isCurrent && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#E89B2D] text-[#1E242B] font-black">
                              当前这一步
                            </span>
                          )}
                          {done && (
                            <span className="text-[10px] text-[#146E61] font-bold">✓ 已完成</span>
                          )}
                        </div>
                        <p className="text-xs text-[#2E3640] mt-0.5 leading-relaxed">
                          {step.instruction}
                        </p>
                      </div>
                    </div>

                    {/* Action helper right on the active step */}
                    {!done && step.insertHint && (
                      <button
                        type="button"
                        onClick={() => onInsertHint(step.insertHint!, step.replacePattern)}
                        className="pixel-btn shrink-0 px-2 py-1 bg-[#FFFDF8] hover:bg-[#D9F5EC] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        填入本步
                      </button>
                    )}

                    {isFinalRunStep && isCurrent && (
                      <button
                        type="button"
                        disabled={!canRun}
                        onClick={onRunNow}
                        className="pixel-btn shrink-0 px-2.5 py-1 bg-[#E89B2D] text-[#1E242B] text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        立即运行
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
