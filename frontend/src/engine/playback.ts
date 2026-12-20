import type { RunResult, TraceFrame } from "../types/game";

export type PlaybackSpeed = "1x" | "2x" | "instant";

export interface PlaybackState {
  result: RunResult | null;
  currentIndex: number;
  isPlaying: boolean;
  isStale: boolean;
  speed: PlaybackSpeed;
}

export type PlaybackAction =
  | { type: "LOAD_RESULT"; result: RunResult; autoPlay: boolean }
  | { type: "PLAY" }
  | { type: "PAUSE" }
  | { type: "STEP_NEXT" }
  | { type: "STEP_PREV" }
  | { type: "SEEK"; index: number }
  | { type: "SET_SPEED"; speed: PlaybackSpeed }
  | { type: "MARK_STALE" }
  | { type: "RESET" };

export const initialPlaybackState: PlaybackState = {
  result: null,
  currentIndex: 0,
  isPlaying: false,
  isStale: false,
  speed: "1x",
};

export function getFrameDelayMs(speed: PlaybackSpeed, frame?: TraceFrame): number {
  if (speed === "instant") return 0;
  const base = frame?.action === "line" ? 130 : 320;
  return speed === "2x" ? Math.round(base * 0.5) : base;
}

export function playbackReducer(
  state: PlaybackState,
  action: PlaybackAction
): PlaybackState {
  const frames = state.result?.frames ?? [];
  const lastIdx = Math.max(0, frames.length - 1);

  switch (action.type) {
    case "LOAD_RESULT": {
      const nextLast = Math.max(0, action.result.frames.length - 1);
      if (state.speed === "instant") {
        return {
          ...state,
          result: action.result,
          currentIndex: nextLast,
          isPlaying: false,
          isStale: false,
        };
      }
      return {
        ...state,
        result: action.result,
        currentIndex: 0,
        isPlaying: action.autoPlay && nextLast > 0,
        isStale: false,
      };
    }
    case "PLAY": {
      if (frames.length <= 1) return { ...state, isPlaying: false };
      const restartFromZero = state.currentIndex >= lastIdx ? 0 : state.currentIndex;
      return { ...state, currentIndex: restartFromZero, isPlaying: true };
    }
    case "PAUSE":
      return { ...state, isPlaying: false };
    case "STEP_NEXT": {
      if (state.currentIndex >= lastIdx) {
        return { ...state, currentIndex: lastIdx, isPlaying: false };
      }
      const nextIdx = state.currentIndex + 1;
      return {
        ...state,
        currentIndex: nextIdx,
        isPlaying: state.isPlaying && nextIdx < lastIdx,
      };
    }
    case "STEP_PREV":
      return {
        ...state,
        currentIndex: Math.max(0, state.currentIndex - 1),
        isPlaying: false,
      };
    case "SEEK": {
      const clamped = Math.max(0, Math.min(lastIdx, action.index));
      return {
        ...state,
        currentIndex: clamped,
        isPlaying: false,
      };
    }
    case "SET_SPEED": {
      if (action.speed === "instant" && state.isPlaying) {
        return { ...state, speed: action.speed, currentIndex: lastIdx, isPlaying: false };
      }
      return { ...state, speed: action.speed };
    }
    case "MARK_STALE": {
      if (!state.result || (!state.isPlaying && state.isStale)) return state;
      return {
        ...state,
        currentIndex: state.isPlaying ? lastIdx : state.currentIndex,
        isPlaying: false,
        isStale: true,
      };
    }
    case "RESET":
      return { ...state, result: null, currentIndex: 0, isPlaying: false, isStale: false };
    default:
      return state;
  }
}
