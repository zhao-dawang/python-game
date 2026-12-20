import type { PlayerProgress, WorkshopTopic } from "../types/game";

export const STORAGE_KEY = "pybot_quest_progress_v4";

const VALID_WORKSHOP_TOPICS = new Set<WorkshopTopic>([
  "variables_fstring",
  "conditionals",
  "loops",
  "list_dict",
  "functions",
  "json_try_except",
]);

export function defaultProgress(): PlayerProgress {
  return {
    version: 1,
    completed: {},
    drafts: {},
    mistakesByTopic: {},
    customCleared: 0,
    xp: 0,
    soundEnabled: true,
  };
}

function sanitizeProgress(raw: unknown): PlayerProgress | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const base = defaultProgress();

  const completed: PlayerProgress["completed"] = {};
  if (obj.completed !== undefined) {
    if (!obj.completed || typeof obj.completed !== "object" || Array.isArray(obj.completed)) {
      return null;
    }
    for (const [k, v] of Object.entries(obj.completed as Record<string, unknown>)) {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const rec = v as Record<string, unknown>;
        if (typeof rec.stars === "number" && Number.isFinite(rec.stars)) {
          completed[k] = {
            stars: Math.max(0, Math.min(3, Math.round(rec.stars))),
            bestSteps:
              typeof rec.bestSteps === "number" && Number.isFinite(rec.bestSteps)
                ? rec.bestSteps
                : 0,
            updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : "",
          };
        }
      }
    }
  }

  const drafts: Record<string, string> = {};
  if (obj.drafts && typeof obj.drafts === "object" && !Array.isArray(obj.drafts)) {
    for (const [k, v] of Object.entries(obj.drafts as Record<string, unknown>)) {
      if (typeof v === "string") drafts[k] = v;
    }
  }

  const mistakesByTopic: Record<string, number> = {};
  if (
    obj.mistakesByTopic &&
    typeof obj.mistakesByTopic === "object" &&
    !Array.isArray(obj.mistakesByTopic)
  ) {
    for (const [k, v] of Object.entries(obj.mistakesByTopic as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
        mistakesByTopic[k] = Math.round(v);
      }
    }
  }

  return {
    version: 1,
    lastLevelId:
      typeof obj.lastLevelId === "string" && obj.lastLevelId.trim().length > 0
        ? obj.lastLevelId.trim()
        : undefined,
    completed,
    drafts,
    mistakesByTopic,
    customCleared:
      typeof obj.customCleared === "number" && Number.isFinite(obj.customCleared)
        ? Math.max(0, Math.round(obj.customCleared))
        : base.customCleared,
    xp:
      typeof obj.xp === "number" && Number.isFinite(obj.xp)
        ? Math.max(0, Math.round(obj.xp))
        : base.xp,
    soundEnabled:
      typeof obj.soundEnabled === "boolean" ? obj.soundEnabled : base.soundEnabled,
  };
}

export function loadProgress(): PlayerProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProgress();
    const parsed = JSON.parse(raw);
    return sanitizeProgress(parsed) ?? defaultProgress();
  } catch {
    return defaultProgress();
  }
}

export const SAVE_STATUS_EVENT = "pybot-save-status";
let lastSaveFailed = false;

export function isLastSaveFailed(): boolean {
  return lastSaveFailed;
}

export function persistProgress(progress: PlayerProgress): boolean {
  let failed = false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    failed = true;
  }
  if (lastSaveFailed !== failed && typeof window !== "undefined") {
    lastSaveFailed = failed;
    queueMicrotask(() => window.dispatchEvent(new CustomEvent(SAVE_STATUS_EVENT, { detail: failed })));
  }
  return !failed;
}

export function saveLastLevelId(
  progress: PlayerProgress,
  levelId: string
): PlayerProgress {
  if (progress.lastLevelId === levelId) return progress;
  const next: PlayerProgress = {
    ...progress,
    lastLevelId: levelId,
  };
  persistProgress(next);
  return next;
}

export function saveDraftCode(
  progress: PlayerProgress,
  levelId: string,
  code: string,
  isCustom = false
): PlayerProgress {
  if (isCustom) return progress;
  const next: PlayerProgress = {
    ...progress,
    lastLevelId: levelId,
    drafts: { ...progress.drafts, [levelId]: code },
  };
  persistProgress(next);
  return next;
}

export function saveLevelResult(
  progress: PlayerProgress,
  levelId: string,
  stars: number,
  steps: number,
  isCustom: boolean
): PlayerProgress {
  const prev = progress.completed[levelId];
  const bestStars = Math.max(prev?.stars ?? 0, stars);
  const bestSteps = prev ? Math.min(prev.bestSteps, steps) : steps;
  const gainedXp = prev ? Math.max(0, (bestStars - prev.stars) * 20) : 50 + stars * 15;

  const next: PlayerProgress = {
    ...progress,
    lastLevelId: isCustom ? progress.lastLevelId : levelId,
    completed: isCustom
      ? progress.completed
      : {
          ...progress.completed,
          [levelId]: {
            stars: bestStars,
            bestSteps,
            updatedAt: new Date().toISOString(),
          },
        },
    customCleared: isCustom ? progress.customCleared + 1 : progress.customCleared,
    xp: progress.xp + (isCustom ? 40 : gainedXp),
  };
  persistProgress(next);
  return next;
}

export function recordMistakeTopic(
  progress: PlayerProgress,
  topic: string
): PlayerProgress {
  if (!VALID_WORKSHOP_TOPICS.has(topic as WorkshopTopic)) return progress;
  const next: PlayerProgress = {
    ...progress,
    mistakesByTopic: {
      ...progress.mistakesByTopic,
      [topic]: (progress.mistakesByTopic[topic] ?? 0) + 1,
    },
  };
  persistProgress(next);
  return next;
}

export function setSoundPreference(
  progress: PlayerProgress,
  enabled: boolean
): PlayerProgress {
  const next: PlayerProgress = { ...progress, soundEnabled: enabled };
  persistProgress(next);
  return next;
}

export function getMostFrequentErrorTopic(progress: PlayerProgress): WorkshopTopic | null {
  let best: WorkshopTopic | null = null;
  let highest = 0;
  for (const [topic, count] of Object.entries(progress.mistakesByTopic)) {
    if (VALID_WORKSHOP_TOPICS.has(topic as WorkshopTopic) && count > highest) {
      highest = count;
      best = topic as WorkshopTopic;
    }
  }
  return best;
}

export function exportProgressJson(progress: PlayerProgress): string {
  return JSON.stringify(progress, null, 2);
}

export function importProgressJson(raw: string): PlayerProgress {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("无法读取备份，请选择从能力图谱导出的 JSON 文件。");
  }
  if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
    throw new Error("备份文件格式不正确（需要 PyBot Quest v1 JSON）");
  }
  const sanitized = sanitizeProgress(parsed);
  if (
    !sanitized ||
    !parsed.completed ||
    !parsed.drafts ||
    typeof parsed.drafts !== "object" ||
    Array.isArray(parsed.drafts) ||
    Object.keys(parsed.completed).length !== Object.keys(sanitized.completed).length ||
    Object.keys(parsed.drafts).length !== Object.keys(sanitized.drafts).length
  ) {
    throw new Error("备份中的通关记录或草稿不完整，请选择完整备份。原进度已保留。");
  }
  if (!persistProgress(sanitized)) {
    throw new Error("恢复失败，请检查浏览器存储权限或释放空间后重试。原进度已保留。");
  }
  return sanitized;
}
