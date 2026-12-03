import { describe, expect, it } from "vitest";
import { initialPlaybackState, playbackReducer } from "./playback";
import type { RunResult } from "../types/game";

const mockResult: RunResult = {
  ok: true,
  passed: true,
  stars: 3,
  star_tip: "ok",
  syntax_badges: {},
  checks: [],
  final_state: { x: 2, y: 1, dir: "E", energy: 96, collected: ["C1"], repaired: [] },
  stdout: [],
  error: null,
  frames: [
    { step: 0, line: 1, action: "start", bot: { x: 0, y: 1, dir: "E", energy: 100, collected: [], repaired: [] }, world_delta: null, locals: {}, stdout: null, speech: null },
    { step: 1, line: 1, action: "move", bot: { x: 1, y: 1, dir: "E", energy: 98, collected: [], repaired: [] }, world_delta: null, locals: { i: "0" }, stdout: null, speech: null },
    { step: 2, line: 2, action: "collect", bot: { x: 2, y: 1, dir: "E", energy: 96, collected: ["C1"], repaired: [] }, world_delta: { collectedCrystalId: "C1" }, locals: { i: "1" }, stdout: null, speech: "+晶石" },
  ],
};

describe("playbackReducer", () => {
  it("loads trace result and clamps step/seek navigation", () => {
    let s = playbackReducer(initialPlaybackState, { type: "LOAD_RESULT", result: mockResult, autoPlay: true });
    expect(s.isPlaying).toBe(true);
    expect(s.currentIndex).toBe(0);

    s = playbackReducer(s, { type: "STEP_NEXT" });
    expect(s.currentIndex).toBe(1);

    s = playbackReducer(s, { type: "SEEK", index: 999 });
    expect(s.currentIndex).toBe(2);
    expect(s.isPlaying).toBe(false);

    s = playbackReducer(s, { type: "STEP_PREV" });
    expect(s.currentIndex).toBe(1);

    s = playbackReducer(s, { type: "SET_SPEED", speed: "instant" });
    expect(s.speed).toBe("instant");
  });
});
