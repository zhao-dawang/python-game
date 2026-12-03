import type { PlayerProgress, WorkshopTopic } from "../types/game";

export const STORAGE_KEY = "pybot_quest_progress_v1";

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

export function loadProgress(): PlayerProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    if (!parsed || typeof parsed !== "object") return defaultProgress();
    return {
      version: 1,
      completed: parsed.completed && typeof parsed.completed === "object" ? parsed.completed : {},
      drafts: parsed.drafts && typeof parsed.drafts === "object" ? parsed.drafts : {},
      mistakesByTopic:
        parsed.mistakesByTopic && typeof parsed.mistakesByTopic === "object"
          ? parsed.mistakesByTopic
          : {},
      customCleared: typeof parsed.customCleared === "number" ? parsed.customCleared : 0,
      xp: typeof parsed.xp === "number" ? parsed.xp : 0,
      soundEnabled: typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true,
    };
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

export function saveDraftCode(
  progress: PlayerProgress,
  levelId: string,
  code: string
): PlayerProgress {
  const next: PlayerProgress = {
    ...progress,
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
  const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
  if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
    throw new Error("备份文件格式不正确（需要 PyBot Quest v1 JSON）");
  }
  const merged: PlayerProgress = {
    ...defaultProgress(),
    ...parsed,
    version: 1,
  };
  persistProgress(merged);
  return merged;
}
