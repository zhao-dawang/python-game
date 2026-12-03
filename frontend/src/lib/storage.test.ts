import { beforeEach, describe, expect, it } from "vitest";
import {
  STORAGE_KEY,
  exportProgressJson,
  getRecommendedWeakTopic,
  importProgressJson,
  loadProgress,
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
    expect(getRecommendedWeakTopic(p)).toBe("json_try_except");

    const exported = exportProgressJson(p);
    window.localStorage.clear();
    const restored = importProgressJson(exported);
    expect(restored.completed["1-1"].stars).toBe(3);
    expect(getRecommendedWeakTopic(restored)).toBe("json_try_except");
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
});
