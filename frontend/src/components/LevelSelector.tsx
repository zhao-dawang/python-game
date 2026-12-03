import { CheckCircle2, Star, X } from "lucide-react";
import type { LevelSpec, PlayerProgress } from "../types/game";
import { CHAPTER_SUMMARIES, CURRICULUM_LEVELS } from "../lib/levels";

interface LevelSelectorProps {
  open: boolean;
  currentLevelId: string;
  progress: PlayerProgress;
  onSelect: (level: LevelSpec) => void;
  onClose: () => void;
}

export function LevelSelector({
  open,
  currentLevelId,
  progress,
  onSelect,
  onClose,
}: LevelSelectorProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#1E242B]/55 backdrop-blur-[1px] flex items-center justify-center p-3">
      <div className="pixel-card w-full max-w-3xl max-h-[88vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black">
              星核工坊 · {CHAPTER_SUMMARIES.length} 章 {CURRICULUM_LEVELS.length} 关渐进路线
            </h2>
            <p className="text-xs text-[#555E6B]">
              第 1~4 章零基础稳扎稳打，第 5~8 章难度逐步拉升到工程容错、类、流式与 AI Agent 实战；全部关卡自由直达！
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭关卡列表"
            className="p-1.5 rounded-lg hover:bg-[#EAE1CE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          {CHAPTER_SUMMARIES.map((chap) => {
            const levels = CURRICULUM_LEVELS.filter((l) => l.chapter === chap.chapter);
            return (
              <div
                key={chap.chapter}
                className="rounded-xl border-2 border-[#1E242B]/20 bg-[#FBF7EE] p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-sm flex flex-wrap items-center gap-1.5">
                    <span>
                      第 {chap.chapter} 章 · {chap.title}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EAE1CE] text-[#3C444F]">
                      {chap.tier}
                    </span>
                    <span className="font-normal text-xs text-[#555E6B]">
                      {chap.subtitle}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#1F9D8B]/15 text-[#146E61]">
                    AI 映射：{chap.aiTag}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                  {levels.map((lv) => {
                    const rec = progress.completed[lv.id];
                    const active = lv.id === currentLevelId;
                    return (
                      <button
                        key={lv.id}
                        type="button"
                        onClick={() => {
                          onSelect(lv);
                          onClose();
                        }}
                        className={`text-left p-2.5 rounded-lg border-2 cursor-pointer transition-colors ${
                          active
                            ? "border-[#1E242B] bg-[#FDECC8] shadow-[2px_2px_0_#1E242B]"
                            : "border-[#1E242B]/25 bg-white hover:border-[#1E242B]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-mono font-bold text-[#1F9D8B]">
                            {lv.id}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {rec ? (
                              [1, 2, 3].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-3.5 h-3.5 ${
                                    n <= rec.stars
                                      ? "fill-[#E89B2D] text-[#1E242B]"
                                      : "fill-[#EAE1CE] text-[#9A9080]"
                                  }`}
                                />
                              ))
                            ) : (
                              <span className="text-[10px] text-[#8C8270]">未通关</span>
                            )}
                          </div>
                        </div>
                        <div className="font-bold text-xs mt-1 flex items-center gap-1">
                          {rec && <CheckCircle2 className="w-3.5 h-3.5 text-[#1F9D8B] shrink-0" />}
                          <span className="truncate">{lv.title}</span>
                        </div>
                        <div className="text-[11px] text-[#555E6B] truncate mt-0.5">
                          {lv.concepts.join(" · ")}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
