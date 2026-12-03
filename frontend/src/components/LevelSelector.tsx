import { useState } from "react";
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
  const [selectedChapter, setSelectedChapter] = useState<number | "all">("all");

  if (!open) return null;

  const visibleChapters =
    selectedChapter === "all"
      ? CHAPTER_SUMMARIES
      : CHAPTER_SUMMARIES.filter((c) => c.chapter === selectedChapter);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="星核工坊全路线关卡列表"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#1E242B]/55 backdrop-blur-[1px] flex items-center justify-center p-3"
    >
      <div className="pixel-card w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Sticky non-scrolling header */}
        <div className="shrink-0 p-4 pb-3 border-b-2 border-[#1E242B]/15 bg-[#FFFDF8] space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-[#1E242B]">
                星核工坊 · {CHAPTER_SUMMARIES.length} 章 {CURRICULUM_LEVELS.length} 关完整渐进路线
              </h2>
              <p className="text-xs text-[#555E6B] mt-0.5">
                第 1~4 章零基础稳扎稳打，第 5~8 章数据结构与工程容错，第 9~10 章面向对象、流式与 AI Agent 实战；全部关卡自由直达！
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭关卡列表"
              className="p-1.5 rounded-lg border border-[#1E242B]/20 hover:bg-[#EAE1CE] cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quick chapter jump filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedChapter("all")}
              className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer transition-colors ${
                selectedChapter === "all"
                  ? "bg-[#1E242B] text-[#FFFDF8] border-[#1E242B]"
                  : "bg-[#FBF7EE] text-[#3C444F] border-[#1E242B]/25 hover:bg-[#EAE1CE]"
              }`}
            >
              全部 {CURRICULUM_LEVELS.length} 关
            </button>
            {CHAPTER_SUMMARIES.map((chap) => {
              const chapLevels = CURRICULUM_LEVELS.filter((l) => l.chapter === chap.chapter);
              const cleared = chapLevels.filter((l) => progress.completed[l.id]).length;
              return (
                <button
                  key={chap.chapter}
                  type="button"
                  onClick={() => setSelectedChapter(chap.chapter)}
                  className={`px-2 py-1 rounded-md text-xs font-bold border cursor-pointer transition-colors ${
                    selectedChapter === chap.chapter
                      ? "bg-[#1F9D8B] text-white border-[#1E242B]"
                      : "bg-[#FBF7EE] text-[#3C444F] border-[#1E242B]/25 hover:bg-[#EAE1CE]"
                  }`}
                >
                  第{chap.chapter}章
                  {cleared > 0 && <span className="ml-1 opacity-80">({cleared}/{chapLevels.length})</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Independently scrollable chapter list body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F6F1E7]/50">
          {visibleChapters.map((chap) => {
            const levels = CURRICULUM_LEVELS.filter((l) => l.chapter === chap.chapter);
            return (
              <div
                key={chap.chapter}
                className="rounded-xl border-2 border-[#1E242B]/20 bg-[#FBF7EE] p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-sm flex flex-wrap items-center gap-1.5 min-w-0">
                    <span>
                      第 {chap.chapter} 章 · {chap.title}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EAE1CE] text-[#3C444F] shrink-0">
                      {chap.tier}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#1F9D8B]/15 text-[#146E61] shrink-0">
                    AI 映射：{chap.aiTag}
                  </span>
                </div>
                <div className="text-xs text-[#555E6B]">{chap.subtitle}</div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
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
                        className={`text-left p-2.5 rounded-lg border-2 cursor-pointer transition-colors flex flex-col justify-between gap-1 ${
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
                        <div className="font-bold text-xs leading-snug flex items-start gap-1">
                          {rec && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1F9D8B] shrink-0 mt-0.5" />
                          )}
                          <span className="line-clamp-2">{lv.title}</span>
                        </div>
                        <div className="text-[11px] text-[#555E6B] truncate">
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
