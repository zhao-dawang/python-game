import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STORAGE_KEY,
  exportProgressJson,
  defaultProgress,
  getMostFrequentErrorTopic,
  importProgressJson,
  isLastSaveFailed,
  loadProgress,
  persistProgress,
  recordMistakeTopic,
  saveDraftCode,
  saveLastLevelId,
  saveLevelResult,
} from "./storage";

describe("storage persistence and weak-topic tracker", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("recovers gracefully from corrupted localStorage JSON", () => {
    window.localStorage.setItem(STORAGE_KEY, "{broken-json!!");
    const prog = loadProgress();
    expect(prog.version).toBe(1);
    expect(prog.xp).toBe(0);
  });

  it("tracks completed stars, drafts, mistakes, and export/import backup", () => {
    let p = loadProgress();
    p = saveDraftCode(p, "1-1", "move()\nmove()\n");
    p = saveLevelResult(p, "1-1", 2, 5, false);
    p = saveLevelResult(p, "1-1", 3, 4, false);
    expect(p.completed["1-1"].stars).toBe(3);
    expect(p.drafts["1-1"]).toBe("move()\nmove()\n");

    p = recordMistakeTopic(p, "json_try_except");
    p = recordMistakeTopic(p, "json_try_except");
    p = recordMistakeTopic(p, "loops");
    expect(getMostFrequentErrorTopic(p)).toBe("json_try_except");

    const exported = exportProgressJson(p);
    window.localStorage.clear();
    const restored = importProgressJson(exported);
    expect(restored.completed["1-1"].stars).toBe(3);
    expect(getMostFrequentErrorTopic(restored)).toBe("json_try_except");
  });

  it("persists and restores lastLevelId across reloads and backups", () => {
    let p = loadProgress();
    expect(p.lastLevelId).toBeUndefined();
    p = saveLastLevelId(p, "2-3");
    expect(loadProgress().lastLevelId).toBe("2-3");

    const exported = exportProgressJson(p);
    window.localStorage.clear();
    const restored = importProgressJson(exported);
    expect(restored.lastLevelId).toBe("2-3");
  });

  it("rejects malformed importProgressJson with null completed field safely", () => {
    expect(() => importProgressJson('{"version": 1, "completed": null}')).toThrow();
    const prog = loadProgress();
    expect(prog.completed).toEqual({});
  });

  it("keeps the live save when an import is incomplete or cannot be written", () => {
    const saved = saveDraftCode(loadProgress(), "1-1", "print('hello')");
    expect(() => importProgressJson('{"version":1}')).toThrow();
    expect(() => importProgressJson('{"version":1,"completed":{},"drafts":{"1-1":5}}')).toThrow();
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    try {
      expect(() => importProgressJson(JSON.stringify({ ...saved, drafts: {} }))).toThrow(/恢复失败/);
    } finally {
      spy.mockRestore();
    }
    expect(loadProgress()).toEqual(saved);
  });

  it("does not infer a weakness from no errors, unknown topics or zero counts", () => {
    const progress = defaultProgress();
    expect(getMostFrequentErrorTopic(progress)).toBeNull();
    expect(getMostFrequentErrorTopic({
      ...progress,
      mistakesByTopic: { loops: 0, unexpected: 200 },
    })).toBeNull();
  });

  it("preserves previously earned 3-4 stars and XP when replaying an older solution", () => {
    const previous = saveLevelResult(defaultProgress(), "3-4", 3, 8, false);
    const replayed = saveLevelResult(loadProgress(), "3-4", 2, 8, false);
    expect(replayed.completed["3-4"].stars).toBe(3);
    expect(replayed.xp).toBe(previous.xp);
  });

  it("exposes isLastSaveFailed() in sync with localStorage write failures and recovery", () => {
    expect(persistProgress(defaultProgress())).toBe(true);
    expect(isLastSaveFailed()).toBe(false);

    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    try {
      expect(persistProgress(defaultProgress())).toBe(false);
      expect(isLastSaveFailed()).toBe(true);
    } finally {
      spy.mockRestore();
    }

    expect(persistProgress(defaultProgress())).toBe(true);
    expect(isLastSaveFailed()).toBe(false);
  });
});
