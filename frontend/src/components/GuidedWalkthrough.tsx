import { useMemo } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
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
      title: "按上方示例补全代码",
      instruction: level.offlineHints.lv1,
      checkRegex: null,
      insertHint: null,
    },
    {
      title: "按 Alt+A 运行通关",
      instruction: "看机器人执行效果。",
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
      {/* Clean single-line header */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full flex items-center justify-between gap-2 px-4 py-2.5 bg-[#FDECC8] hover:bg-[#FCE0A6] border-b-2 border-[#1E242B]/15 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-black text-base text-[#1E242B] truncate">
            {level.syntaxCard.title}
          </span>
          <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#FFFDF8] border border-[#1E242B]/25 shrink-0">
            进度 {completedCount}/{steps.length}
          </span>
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
      </button>

      {expanded && (
        <div className="p-4 space-y-4 bg-[#FFFDF8]">
          {/* 1. One crisp plain-Chinese sentence + tiny 2-line code example */}
          <div className="space-y-2.5">
            <p className="text-[15px] font-medium text-[#1E242B] leading-relaxed">
              {level.syntaxCard.plainZh}
            </p>

            {visualBoxes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {visualBoxes.map((box) => (
                  <div
                    key={box.name}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg border-2 border-[#1E242B] bg-[#FBF7EE] text-sm"
                  >
                    <span className="font-mono font-black text-[#146E61]">{box.name}</span>
                    <ArrowLeft className="w-4 h-4 text-[#B86F0A]" />
                    <span className="font-mono font-bold bg-[#FDECC8] px-2 py-0.5 rounded">
                      {box.value}
                    </span>
                    <span className="text-xs text-[#555E6B]">({box.kind})</span>
                  </div>
                ))}
              </div>
            )}

            <pre className="rounded-lg bg-[#232A36] text-[#F4EFE6] px-3.5 py-2.5 text-[14.5px] font-mono overflow-x-auto leading-relaxed">
              {level.syntaxCard.snippet}
            </pre>
          </div>

          {/* 2. Ultra-clean step checklist (zero nested clutter) */}
          <div className="space-y-2 pt-2 border-t border-[#1E242B]/15">
            {steps.map((step, idx) => {
              const done = stepStates[idx];
              const isCurrent = idx === activeStepIdx && !hasPassedRun;
              const isFinalRunStep = idx === steps.length - 1 && !step.checkRegex;

              return (
                <div
                  key={step.title}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg border-2 transition-colors ${
                    done
                      ? "border-[#1F9D8B] bg-[#D9F5EC]/60"
                      : isCurrent
                        ? "border-[#1E242B] bg-[#FDECC8]/75 shadow-[2px_2px_0_#1E242B]"
                        : "border-transparent bg-[#F6F1E7]/70 opacity-70"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {done ? (
                      <CheckCircle2 className="w-5 h-5 text-[#1F9D8B] shrink-0 mt-0.5" />
                    ) : (
                      <span
                        className={`w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5 border-2 border-[#1E242B] ${
                          isCurrent ? "bg-[#E89B2D]" : "bg-white text-[#555E6B]"
                        }`}
                      >
                        {idx + 1}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-[#1E242B]">
                        {step.title}
                      </div>
                      <div className="text-xs text-[#4B5460] mt-0.5">{step.instruction}</div>
                    </div>
                  </div>

                  {!done && step.insertHint && (
                    <button
                      type="button"
                      onClick={() => onInsertHint(step.insertHint!, step.replacePattern)}
                      className="pixel-btn shrink-0 px-2.5 py-1 bg-white hover:bg-[#D9F5EC] text-xs font-extrabold flex items-center gap-1 cursor-pointer"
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
                      className="pixel-btn shrink-0 px-3 py-1 bg-[#E89B2D] text-[#1E242B] text-xs font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      运行
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
