import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Sparkles, Wand2, X } from "lucide-react";
import type { LevelSpec, WorkshopGenerateResponse, WorkshopTopic } from "../types/game";
import { WORKSHOP_TOPIC_META } from "../lib/levels";
import { generateWorkshopLevel } from "../lib/api";

interface WorkshopModalProps {
  open: boolean;
  recommendedTopic: WorkshopTopic;
  mistakesByTopic: Record<string, number>;
  onClose: () => void;
  onLoadCustomLevel: (level: LevelSpec, source: string) => void;
}

const TOPICS: WorkshopTopic[] = [
  "variables_fstring",
  "conditionals",
  "loops",
  "list_dict",
  "functions",
  "json_try_except",
];

export function WorkshopModal({
  open,
  recommendedTopic,
  mistakesByTopic,
  onClose,
  onLoadCustomLevel,
}: WorkshopModalProps) {
  const [topic, setTopic] = useState<WorkshopTopic>(recommendedTopic);
  const [difficulty, setDifficulty] = useState<"easy" | "normal">("easy");
  const [themeHint, setThemeHint] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<WorkshopGenerateResponse | null>(null);

  useEffect(() => {
    if (open) {
      setTopic(recommendedTopic);
      setError(null);
      setGenerated(null);
    }
  }, [open, recommendedTopic]);

  if (!open) return null;

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setGenerated(null);
    try {
      const res = await generateWorkshopLevel(topic, difficulty, themeHint);
      setGenerated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成失败，请重试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI 动态加练工坊"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#1E242B]/55 backdrop-blur-[1px] flex items-center justify-center p-3"
    >
      <div className="pixel-card w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold px-2 py-0.5 rounded bg-[#1F9D8B]/15 text-[#146E61] mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              沙箱验算 100% 可通关门禁
            </div>
            <h2 className="text-lg font-extrabold">AI 动态加练工坊</h2>
            <p className="text-xs text-[#555E6B] mt-0.5">
              针对你的薄弱语法现场出新图，后端会在 Python 沙箱里先跑通参考解，确认无死图才交给你玩。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1.5 rounded-lg hover:bg-[#EAE1CE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Topic grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {TOPICS.map((t) => {
            const meta = WORKSHOP_TOPIC_META[t];
            const mistakes = mistakesByTopic[t] ?? 0;
            const isRec = t === recommendedTopic;
            const selected = t === topic;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTopic(t)}
                className={`text-left p-2.5 rounded-lg border-2 cursor-pointer transition-colors ${
                  selected
                    ? "border-[#1E242B] bg-[#FDECC8] shadow-[2px_2px_0_#1E242B]"
                    : "border-[#1E242B]/25 bg-[#FBF7EE] hover:border-[#1E242B]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-xs">{meta.label}</span>
                  {isRec && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#DC5342] text-white">
                      {mistakes > 0 ? `错 ${mistakes} 次 · 推荐` : "推荐加练"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#555E6B] mt-1">{meta.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Difficulty + optional theme */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <span>难度：</span>
            {(["easy", "normal"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDifficulty(d)}
                className={`px-2.5 py-1 rounded-md border-2 cursor-pointer ${
                  difficulty === d
                    ? "border-[#1E242B] bg-[#E89B2D] text-[#1E242B]"
                    : "border-[#1E242B]/30 bg-white"
                }`}
              >
                {d === "easy" ? "轻松入门" : "进阶实战"}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={themeHint}
            onChange={(e) => setThemeHint(e.target.value)}
            placeholder="可选剧情彩蛋（如：火星维修站）"
            className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-md border-2 border-[#1E242B]/40 bg-white"
          />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGenerate()}
          className="pixel-btn w-full py-2.5 bg-[#1F9D8B] text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              正在生成新地图并执行沙箱可解性验算...
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              生成并验算我的专属加练关
            </>
          )}
        </button>

        {error && (
          <div className="p-2.5 rounded-lg bg-[#DC5342]/10 border border-[#DC5342] text-xs text-[#DC5342] font-semibold">
            {error}
          </div>
        )}

        {generated && (
          <div className="rounded-lg border-2 border-[#1F9D8B] bg-[#D9F5EC]/50 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-sm text-[#1E242B]">
                {generated.level.title}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-[#1F9D8B] text-white">
                <CheckCircle2 className="w-3.5 h-3.5" />
                沙箱实测可通关 · {generated.verification.action_steps} 步 ·{" "}
                {generated.source === "ai_generated" ? "AI 现场设计" : "验算程序化模板"}
              </span>
            </div>
            <p className="text-xs text-[#232A36]">{generated.level.story}</p>
            <button
              type="button"
              onClick={() => {
                onLoadCustomLevel(generated.level, generated.source);
                onClose();
              }}
              className="pixel-btn w-full py-2 bg-[#E89B2D] text-[#1E242B] font-extrabold text-xs cursor-pointer"
            >
              载入工坊舞台，立即挑战！
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
