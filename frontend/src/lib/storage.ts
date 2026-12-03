import type { PlayerProgress, WorkshopTopic } from "../types/game";

export const STORAGE_KEY = "pybot_quest_progress_v3";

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

export function persistProgress(progress: PlayerProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore quota/private-mode storage errors cleanly
  }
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
  const next: PlayerProgress = {
    ...progress,
    lastLevelId: isCustom ? progress.lastLevelId : levelId,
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

export function getRecommendedWeakTopic(progress: PlayerProgress): WorkshopTopic {
  let best: WorkshopTopic = "loops";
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
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
    throw new Error("备份文件格式不正确（需要 PyBot Quest v1 JSON）");
  }
  const sanitized = sanitizeProgress(parsed);
  if (!sanitized) {
    throw new Error("备份文件字段已损坏（completed 必须为合法对象）");
  }
  persistProgress(sanitized);
  return sanitized;
}
