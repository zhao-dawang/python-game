import { isPages } from "../lib/pages";
import { ArrowRight, Briefcase, RefreshCw, Sparkles, Star, Wand2 } from "lucide-react";
import type { LevelSpec, RunResult } from "../types/game";

interface VictoryModalProps {
  open: boolean;
  level: LevelSpec;
  result: RunResult | null;
  hasNextLevel: boolean;
  isCustomLevel: boolean;
  onNextLevel: () => void;
  onStayOptimize: () => void;
  onOpenWorkshop: () => void;
}

export function VictoryModal({
  open,
  level,
  result,
  hasNextLevel,
  isCustomLevel,
  onNextLevel,
  onStayOptimize,
  onOpenWorkshop,
}: VictoryModalProps) {
  if (!open || !result || !result.passed) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`关卡 ${level.id} 通关总结`}
      className="fixed inset-0 z-50 bg-[#1E242B]/55 backdrop-blur-[1px] flex items-center justify-center p-3"
    >
      <div className="pixel-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
        {/* Celebration Header */}
        <div className="victory-banner text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1F9D8B]/15 text-[#146E61] text-xs font-extrabold">
            <Sparkles className="w-3.5 h-3.5" />
            {isCustomLevel ? "AI 加练关挑战成功！" : `关卡 ${level.id} 通关成功！`}
          </div>
          <h2 className="text-xl font-black text-[#1E242B]">{level.title}</h2>
          <div className="flex items-center justify-center gap-2 py-1">
            {[1, 2, 3].map((n) => (
              <Star
                key={n}
                style={n <= result.stars ? { animationDelay: `${n * 130}ms` } : undefined}
                className={`w-8 h-8 ${
                  n <= result.stars
                    ? "fill-[#E89B2D] text-[#1E242B]"
                    : "fill-[#EAE1CE] text-[#9A9080]"
                }`}
              />
            ))}
          </div>
          <p className="text-xs font-semibold text-[#555E6B]">{result.star_tip}</p>
        </div>

        {/* 10-Second AI Career Mapping Card */}
        <div className="rounded-xl border-2 border-[#1E242B] bg-[#FBF7EE] p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#1E242B]">
            <Briefcase className="w-4 h-4 text-[#1F9D8B]" />
            <span>10 秒 AI 岗位对照卡 · {level.aiMappingCard.title}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-[#1E242B]/30 bg-[#232A36] text-[#F4EFE6] p-2.5">
              <div className="text-[11px] text-[#E89B2D] font-bold mb-1">
                你刚刚写的游戏代码
              </div>
              <pre className="text-xs font-mono whitespace-pre-wrap leading-relaxed">
                {level.aiMappingCard.gameCode}
              </pre>
            </div>
            <div className="rounded-lg border border-[#1F9D8B] bg-[#1C2B2D] text-[#E6FBF6] p-2.5">
              <div className="text-[11px] text-[#5CE1CD] font-bold mb-1">
                真实 AI 应用开发岗位写法
              </div>
              <pre className="text-xs font-mono whitespace-pre-wrap leading-relaxed">
                {level.aiMappingCard.realAiCode}
              </pre>
            </div>
          </div>

          <p className="text-xs text-[#232A36] bg-[#FFFDF8] rounded-md px-2.5 py-2 border border-[#1E242B]/15">
            💡 {level.aiMappingCard.takeaway}
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onStayOptimize}
            className="pixel-btn px-3 py-2 bg-[#F6F1E7] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {result.stars < 3 ? "留下冲 3 星" : "留在本关"}
          </button>
          <button
            type="button"
            onClick={onOpenWorkshop}
            className="pixel-btn px-3 py-2 bg-[#FDECC8] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            {isPages ? "前往魔搭生成加练关 ↗" : "AI 生成强化加练关"}
          </button>
          {hasNextLevel && (
            <button
              type="button"
              onClick={onNextLevel}
              className="pixel-btn px-4 py-2 bg-[#1F9D8B] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              进入下一关
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
