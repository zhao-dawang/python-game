import { useMemo } from "react";
import {
  ArrowLeft,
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
      title: "第 3 步：按 Alt+A 或点「运行」验证通关",
      instruction: "运行后观察左侧舞台动画和下方变量盒子的实时变化！",
      checkRegex: null,
      insertHint: null,
    },
  ];
}

function stripCommentLines(code: string): string {
  return code
    .split("\n")
    .map((line) => (line.trimStart().startsWith("#") ? "" : line))
    .join("\n");
}

function stepMatchesCode(step: WalkthroughStep, code: string): boolean {
  if (!step.checkRegex) return false;
  try {
    return new RegExp(step.checkRegex, "s").test(stripCommentLines(code));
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
  const steps =
    level.walkthrough && level.walkthrough.length > 0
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
  const visualBoxes = level.syntaxCard.visualBoxes ?? [];

  return (
    <div className="pixel-card overflow-hidden">
      {/* Header strip */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full flex items-center justify-between gap-2 px-4 py-2.5 bg-[#FDECC8] hover:bg-[#FCE0A6] border-b-2 border-[#1E242B]/15 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[#B86F0A] shrink-0" />
          <span className="font-black text-sm text-[#1E242B] truncate">
            小星手把手教学 · {level.syntaxCard.title}
          </span>
          <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#FFFDF8] border border-[#1E242B]/30 shrink-0">
            进度 {completedCount}/{steps.length}
          </span>
        </div>
        <span className="text-xs font-bold text-[#4B5460] flex items-center gap-1 shrink-0">
          {expanded ? "收起教学" : "展开教学"}
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="p-4 space-y-3 bg-[#FBF7EE]">
          {/* Plain-Chinese Micro-Lesson */}
          <div className="rounded-xl border-2 border-[#1E242B]/15 bg-[#FFFDF8] p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-[#146E61]">
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>10 秒先懂这一关的新招</span>
            </div>
            <p className="text-sm text-[#232A36] leading-relaxed">
              {level.syntaxCard.plainZh}
            </p>

            {/* Visual Box Diagram (makes variables, print(), f-string immediately concrete!) */}
            {visualBoxes.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                {visualBoxes.map((box) => (
                  <div
                    key={box.name}
                    className="rounded-lg border-2 border-[#1E242B] bg-[#FBF7EE] p-2.5 space-y-1 shadow-[2px_2px_0_#1E242B]"
                  >
                    <div className="flex items-center gap-1.5 font-mono text-sm">
                      <span className="px-2 py-0.5 rounded bg-[#1F9D8B] text-white font-bold">
                        {box.name}
                      </span>
                      <ArrowLeft className="w-4 h-4 text-[#B86F0A] shrink-0" />
                      <span className="px-2 py-0.5 rounded bg-[#FDECC8] text-[#1E242B] font-bold border border-[#1E242B]/30 truncate">
                        {box.value}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#4B5460]">{box.kind}</div>
                  </div>
                ))}
              </div>
            )}

            <pre className="rounded-lg bg-[#232A36] text-[#F4EFE6] px-3 py-2.5 text-[13.5px] font-mono overflow-x-auto leading-relaxed">
              {level.syntaxCard.snippet}
            </pre>
          </div>

          {/* Interactive 3-Step Live Tracker */}
          <div className="space-y-2">
            {steps.map((step, idx) => {
              const done = stepStates[idx];
              const isCurrent = idx === activeStepIdx && !hasPassedRun;
              const isFinalRunStep = idx === steps.length - 1 && !step.checkRegex;

              return (
                <div
                  key={step.title}
                  className={`rounded-xl border-2 p-3 transition-colors ${
                    done
                      ? "border-[#1F9D8B] bg-[#D9F5EC]/65"
                      : isCurrent
                        ? "border-[#1E242B] bg-[#FDECC8]/80 shadow-[2px_2px_0_#1E242B]"
                        : "border-[#1E242B]/15 bg-[#FFFDF8] opacity-85"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {done ? (
                        <CheckCircle2 className="w-5 h-5 text-[#1F9D8B] shrink-0 mt-0.5" />
                      ) : (
                        <span
                          className={`w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5 border-2 border-[#1E242B] ${
                            isCurrent ? "bg-[#E89B2D] text-[#1E242B]" : "bg-[#EAE1CE] text-[#555E6B]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-[#1E242B] flex flex-wrap items-center gap-1.5">
                          <span>{step.title}</span>
                          {isCurrent && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-[#E89B2D] text-[#1E242B] font-black">
                              当前这一步
                            </span>
                          )}
                          {done && (
                            <span className="text-xs text-[#146E61] font-bold">✓ 已完成</span>
                          )}
                        </div>
                        <p className="text-sm text-[#2E3640] mt-1 leading-relaxed">
                          {step.instruction}
                        </p>
                      </div>
                    </div>

                    {!done && step.insertHint && (
                      <button
                        type="button"
                        onClick={() => onInsertHint(step.insertHint!, step.replacePattern)}
                        className="pixel-btn shrink-0 px-2.5 py-1.5 bg-[#FFFDF8] hover:bg-[#D9F5EC] text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        填入本步
                      </button>
                    )}

                    {isFinalRunStep && isCurrent && (
                      <button
                        type="button"
                        disabled={!canRun}
                        onClick={onRunNow}
                        className="pixel-btn shrink-0 px-3 py-1.5 bg-[#E89B2D] text-[#1E242B] text-xs font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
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
