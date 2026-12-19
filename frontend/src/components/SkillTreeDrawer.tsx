import { useRef, useState } from "react";
import { Award, Download, Upload, X } from "lucide-react";
import type { PlayerProgress } from "../types/game";
import { CHAPTER_SUMMARIES, CURRICULUM_LEVELS, WORKSHOP_TOPIC_META } from "../lib/levels";
import { exportProgressJson, getMostFrequentErrorTopic, importProgressJson } from "../lib/storage";

interface SkillTreeDrawerProps {
  open: boolean;
  progress: PlayerProgress;
  onImportProgress: (next: PlayerProgress) => void;
  onClose: () => void;
}

export function SkillTreeDrawer({
  open,
  progress,
  onImportProgress,
  onClose,
}: SkillTreeDrawerProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const importSequence = useRef(0);

  if (!open) return null;

  const totalLevels = CURRICULUM_LEVELS.length;
  const maxStars = totalLevels * 3;
  const validIds = new Set(CURRICULUM_LEVELS.map((l) => l.id));
  const validEntries = Object.entries(progress.completed).filter(([id]) => validIds.has(id));
  const totalCleared = validEntries.length;
  const totalStars = validEntries.reduce((acc, [, v]) => acc + v.stars, 0);
  const errorTopic = getMostFrequentErrorTopic(progress);

  const handleExport = () => {
    const json = exportProgressJson(progress);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pybot-quest-progress.json";
    a.click();
    URL.revokeObjectURL(url);
    setNotice("已导出学习进度备份 JSON！");
  };

  const handleImportFile = async (file: File) => {
    const sequence = ++importSequence.current;
    const input = fileRef.current;
    try {
      const text = await file.text();
      if (sequence !== importSequence.current || input !== fileRef.current) return;
      const restored = importProgressJson(text);
      onImportProgress(restored);
      setNotice("进度恢复成功！");
    } catch (err) {
      if (sequence !== importSequence.current || input !== fileRef.current) return;
      setNotice(err instanceof Error ? err.message : "导入失败");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI 应用开发 Python 能力图谱"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#1E242B]/55 backdrop-blur-[1px] flex justify-end"
    >
      <div className="w-full max-w-md bg-[#FFFDF8] border-l-2 border-[#1E242B] h-full overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-[#E89B2D]" />
            <h2 className="text-base font-black">AI 应用开发 Python 能力图谱</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭图谱"
            className="p-1.5 rounded-lg hover:bg-[#EAE1CE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="pixel-card-sm p-2.5 bg-[#FBF7EE]">
            <div className="text-lg font-black text-[#1F9D8B]">
              {totalCleared}/{totalLevels}
            </div>
            <div className="text-[11px] text-[#555E6B]">主线通关</div>
          </div>
          <div className="pixel-card-sm p-2.5 bg-[#FBF7EE]">
            <div className="text-lg font-black text-[#E89B2D]">
              {totalStars}/{maxStars}
            </div>
            <div className="text-[11px] text-[#555E6B]">语法满星</div>
          </div>
          <div className="pixel-card-sm p-2.5 bg-[#FBF7EE]">
            <div className="text-lg font-black text-[#1E242B]">{progress.xp}</div>
            <div className="text-[11px] text-[#555E6B]">工坊 XP</div>
          </div>
        </div>

        {/* Chapter mastery bars */}
        <div className="space-y-2.5">
          {CHAPTER_SUMMARIES.map((c) => {
            const chapLevels = CURRICULUM_LEVELS.filter((l) => l.chapter === c.chapter);
            const cleared = chapLevels.filter((l) => progress.completed[l.id]).length;
            const pct = Math.round((cleared / chapLevels.length) * 100);
            return (
              <div key={c.chapter} className="rounded-lg border border-[#1E242B]/20 p-2.5 bg-[#FBF7EE]">
                <div className="flex justify-between text-xs font-bold">
                  <span>
                    第 {c.chapter} 章 · {c.title}
                  </span>
                  <span className="text-[#1F9D8B]">{cleared}/{chapLevels.length}</span>
                </div>
                <div className="text-[11px] text-[#555E6B] mt-0.5">{c.aiTag}</div>
                <div className="mt-1.5 h-2 rounded-full bg-[#EAE1CE] overflow-hidden border border-[#1E242B]/20">
                  <div
                    className="skill-charge h-full bg-[#1F9D8B] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border-2 border-[#E89B2D] bg-[#FDECC8]/50 p-3 text-xs space-y-1">
          <div className="font-extrabold">加练建议</div>
          <div className="text-[#232A36]">
            {errorTopic
              ? <>本机累计报错最多：{WORKSHOP_TOPIC_META[errorTopic].label}（{progress.mistakesByTopic[errorTopic]} 次）</>
              : "没有本机报错记录，可按兴趣选题巩固。"}
          </div>
          <div className="text-[11px] text-[#555E6B]">
            已通关 AI 加练关：{progress.customCleared} 关
          </div>
        </div>

        {/* Local backup/restore */}
        <div className="pt-2 border-t border-[#1E242B]/15 space-y-2">
          <div className="text-xs font-bold">进度备份</div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="pixel-btn flex-1 py-1.5 bg-[#F6F1E7] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              导出 JSON
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="pixel-btn flex-1 py-1.5 bg-[#F6F1E7] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              导入恢复
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
                e.target.value = "";
              }}
            />
          </div>
          {notice && <p role="status" className="text-xs text-[#232A36] font-semibold">{notice}</p>}
        </div>
      </div>
    </div>
  );
}
