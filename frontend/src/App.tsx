import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Orbit,
  Grid3X3,
  ListChecks,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Star,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import type {
  HealthInfo,
  LevelSpec,
  PlayerProgress,
  RobotMood,
  RunResult,
} from "./types/game";
import { CURRICULUM_LEVELS } from "./lib/levels";
import {
  getMostFrequentErrorTopic,
  isLastSaveFailed,
  loadProgress,
  recordMistakeTopic,
  saveDraftCode,
  saveLastLevelId,
  SAVE_STATUS_EVENT,
  saveLevelResult,
  setSoundPreference,
} from "./lib/storage";
import { playSfx } from "./lib/sound";
import { clearStudioTutorLocation, getStudioTutorLevel, isPages, openStudio } from "./lib/pages";
import { fetchHealth } from "./lib/api";
import {
  getFrameDelayMs,
  initialPlaybackState,
  playbackReducer,
  type PlaybackSpeed,
} from "./engine/playback";
import { PythonRunner, type EngineStatus } from "./engine/pythonRunner";
import { PixelStage } from "./components/PixelStage";
import { CodeEditor } from "./components/CodeEditor";
import { ThreeBeatPanel } from "./components/ThreeBeatPanel";
import { MentorDock } from "./components/MentorDock";
import { WorkshopModal } from "./components/WorkshopModal";
import { VictoryModal } from "./components/VictoryModal";
import { LevelSelector } from "./components/LevelSelector";
import { SkillTreeDrawer } from "./components/SkillTreeDrawer";

interface AppProps {
  disableAutoInitRunner?: boolean;
}

function resolveInitialLevel(progress: PlayerProgress): LevelSpec {
  if (progress.lastLevelId) {
    const found = CURRICULUM_LEVELS.find((l) => l.id === progress.lastLevelId);
    if (found) return found;
  }
  return CURRICULUM_LEVELS[0];
}

export default function App({ disableAutoInitRunner = false }: AppProps) {
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [saveFailed, setSaveFailed] = useState<boolean>(() => isLastSaveFailed());
  useEffect(() => {
    setSaveFailed(isLastSaveFailed());
    const onSaveStatus = (event: Event) => setSaveFailed((event as CustomEvent<boolean>).detail);
    window.addEventListener(SAVE_STATUS_EVENT, onSaveStatus);
    return () => window.removeEventListener(SAVE_STATUS_EVENT, onSaveStatus);
  }, []);
  const [activeLevel, setActiveLevel] = useState<LevelSpec>(() => resolveInitialLevel(progress));
  const [tutorPreview, setTutorPreview] = useState<LevelSpec | null>(
    () => isPages ? null : getStudioTutorLevel(window.location.search)
  );
  const [customSource, setCustomSource] = useState<string | null>(null);
  const [code, setCode] = useState<string>(
    () => progress.drafts[activeLevel.id] ?? activeLevel.starterCode
  );

  const [engineStatus, setEngineStatus] = useState<EngineStatus>(
    disableAutoInitRunner ? "ready" : "idle"
  );
  const [engineError, setEngineError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const [playback, dispatchPlayback] = useReducer(playbackReducer, initialPlaybackState);
  const [showCoords, setShowCoords] = useState(true);
  const [stagePanelOpen, setStagePanelOpen] = useState(true);
  const [robotMood, setRobotMood] = useState<RobotMood>("idle");
  const [robotSpeech, setRobotSpeech] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"code" | "guide" | "stage" | "mentor">(
    tutorPreview ? "mentor" : "code"
  );

  const [levelModalOpen, setLevelModalOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [skillTreeOpen, setSkillTreeOpen] = useState(false);
  const [victoryOpen, setVictoryOpen] = useState(false);

  const [health, setHealth] = useState<HealthInfo>({
    status: "ok",
    ai_mode: "offline",
    model: "offline-socratic-v1",
    levels_count: 50,
  });

  const runnerRef = useRef<PythonRunner | null>(null);
  const runSeqRef = useRef(0);
  const codeVersionRef = useRef(0);
  const victoryShownForResultRef = useRef<RunResult | null>(null);

  useEffect(() => {
    if (isPages) return;
    let cancelled = false;
    void fetchHealth()
      .then((info) => {
        if (!cancelled) setHealth(info);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (disableAutoInitRunner) return;
    const runner = new PythonRunner();
    runnerRef.current = runner;
    const unsub = runner.onStatusChange((status, detail) => {
      setEngineStatus(status);
      setEngineError(detail ?? null);
    });
    void runner.init().catch(() => {});
    return () => {
      runSeqRef.current += 1;
      unsub();
      runner.dispose();
      runnerRef.current = null;
    };
  }, [disableAutoInitRunner]);

  const currentFrame = useMemo(() => {
    const frames = playback.result?.frames;
    if (!frames || frames.length === 0) return null;
    return frames[Math.min(playback.currentIndex, frames.length - 1)] ?? null;
  }, [playback.result, playback.currentIndex]);

  // Trigger VictoryModal once when playback reaches final frame (works for 1x, 2x, and mid-run switch to instant)
  useEffect(() => {
    const res = playback.result;
    if (!res || !res.passed || playback.isStale) return;
    const lastIdx = Math.max(0, res.frames.length - 1);
    if (
      playback.currentIndex >= lastIdx &&
      victoryShownForResultRef.current !== res
    ) {
      victoryShownForResultRef.current = res;
      playSfx("win", progress.soundEnabled);
      setVictoryOpen(true);
    }
  }, [playback.result, playback.currentIndex, playback.isStale, progress.soundEnabled]);

  // Playback timer & tactile SFX
  useEffect(() => {
    if (!playback.isPlaying || !playback.result) return;
    const frames = playback.result.frames;
    const frame = frames[playback.currentIndex];
    if (!frame) return;

    if (frame.action === "move") playSfx("move", progress.soundEnabled);
    else if (frame.action === "collect") playSfx("collect", progress.soundEnabled);
    else if (frame.action === "repair" || frame.action === "charge") {
      playSfx("repair", progress.soundEnabled);
    } else if (frame.action === "error") {
      playSfx("error", progress.soundEnabled);
    }

    if (playback.currentIndex >= frames.length - 1) {
      dispatchPlayback({ type: "PAUSE" });
      return;
    }

    const delay = getFrameDelayMs(playback.speed, frame);
    const timer = window.setTimeout(() => {
      dispatchPlayback({ type: "STEP_NEXT" });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [playback.isPlaying, playback.currentIndex, playback.result, playback.speed, progress.soundEnabled]);

  const resetRun = useCallback(() => {
    runSeqRef.current += 1;
    runnerRef.current?.cancelRun();
    victoryShownForResultRef.current = null;
    setIsRunning(false);
    setRobotMood("idle");
    setRobotSpeech(null);
    dispatchPlayback({ type: "RESET" });
    setVictoryOpen(false);
  }, []);

  const closeTutorPreview = useCallback(() => {
    if (tutorPreview) clearStudioTutorLocation();
    setTutorPreview(null);
  }, [tutorPreview]);

  const selectLevel = useCallback(
    (level: LevelSpec, customTag: string | null = null) => {
      resetRun();
      closeTutorPreview();
      setActiveLevel(level);
      setCustomSource(customTag);
      setCode(customTag === null ? progress.drafts[level.id] ?? level.starterCode : level.starterCode);
      if (customTag === null) {
        setProgress((prev) => saveLastLevelId(prev, level.id));
      }
    },
    [closeTutorPreview, progress.drafts, resetRun]
  );

  const handleCodeChange = useCallback(
    (next: string) => {
      codeVersionRef.current += 1;
      setCode(next);
      setRobotMood("idle");
      setRobotSpeech(null);
      dispatchPlayback({ type: "MARK_STALE" });
      setProgress((prev) => saveDraftCode(prev, activeLevel.id, next, customSource !== null));
    },
    [activeLevel.id, customSource]
  );

  const handleQuizReaction = useCallback(
    (mood: "happy" | "confused", speech: string) => {
      setRobotMood(mood);
      setRobotSpeech(speech);
      if (mood === "happy") playSfx("collect", progress.soundEnabled);
      else playSfx("error", progress.soundEnabled);
    },
    [progress.soundEnabled]
  );

  const handleRun = useCallback(async () => {
    if (isRunning || engineStatus !== "ready" || !runnerRef.current) return;
    resetRun();
    const seq = runSeqRef.current;
    const startCodeVersion = codeVersionRef.current;
    const targetLevel = activeLevel;
    const targetIsCustom = customSource !== null;
    setIsRunning(true);
    setStagePanelOpen(true);
    try {
      const res: RunResult = await runnerRef.current.run(targetLevel, code, 4000);
      if (seq !== runSeqRef.current || codeVersionRef.current !== startCodeVersion) return;
      victoryShownForResultRef.current = null;
      dispatchPlayback({ type: "LOAD_RESULT", result: res, autoPlay: true });

      if (res.passed) {
        setRobotMood("happy");
        setRobotSpeech("太棒了，通关！");
        const actionSteps = res.frames.filter(
          (f) => !["start", "line", "finish", "print"].includes(f.action)
        ).length;
        setProgress((prev) =>
          saveLevelResult(prev, targetLevel.id, res.stars, actionSteps, targetIsCustom)
        );
      } else if (res.error) {
        setRobotMood("confused");
        setRobotSpeech("报错啦，看左下提示！");
        playSfx("error", progress.soundEnabled);
        setProgress((prev) =>
          recordMistakeTopic(prev, res.error?.error_topic || targetLevel.topic)
        );
      }
    } catch (err) {
      if (seq === runSeqRef.current && codeVersionRef.current === startCodeVersion) {
        setEngineError(err instanceof Error ? err.message : "Python 沙箱运行异常");
      }
    } finally {
      if (seq === runSeqRef.current) {
        setIsRunning(false);
      }
    }
  }, [activeLevel, code, customSource, engineStatus, isRunning, progress.soundEnabled, resetRun]);

  const openWorkshop = () => {
    if (isPages) return openStudio();
    setWorkshopOpen(true);
  };

  const handleResetCode = () => {
    resetRun();
    setCode(activeLevel.starterCode);
    setProgress((prev) =>
      saveDraftCode(prev, activeLevel.id, activeLevel.starterCode, customSource !== null)
    );
  };

  const handleRetryEngine = () => {
    setEngineError(null);
    void runnerRef.current?.init().catch(() => {});
  };

  // Remove editor focus when opening a modal or drawer.
  const anyModalOpen = levelModalOpen || workshopOpen || skillTreeOpen || victoryOpen;
  useEffect(() => {
    if (anyModalOpen && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [anyModalOpen]);

  // Handle run shortcuts (Ctrl/Cmd+Enter, Alt+A) and Escape for modals.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (levelModalOpen) {
          e.preventDefault();
          setLevelModalOpen(false);
          return;
        }
        if (workshopOpen) {
          e.preventDefault();
          setWorkshopOpen(false);
          return;
        }
        if (skillTreeOpen) {
          e.preventDefault();
          setSkillTreeOpen(false);
          return;
        }
        if (victoryOpen) {
          e.preventDefault();
          setVictoryOpen(false);
          return;
        }
      }
      if (anyModalOpen || e.isComposing || e.shiftKey) return;
      const isCtrlOrCmdEnter =
        (e.key === "Enter" || e.code === "Enter" || e.code === "NumpadEnter") &&
        (e.ctrlKey || e.metaKey) &&
        !e.altKey;
      const isAltA =
        (e.code === "KeyA" || e.key.toLowerCase() === "a") &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey;
      if (!isCtrlOrCmdEnter && !isAltA) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        !target.closest(".cm-editor") &&
        (target.isContentEditable || target.closest("input, textarea, select"))
      ) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) void handleRun();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [anyModalOpen, handleRun, levelModalOpen, workshopOpen, skillTreeOpen, victoryOpen]);

  const currentIdxInCurriculum = CURRICULUM_LEVELS.findIndex((l) => l.id === activeLevel.id);
  const nextCurriculumLevel =
    currentIdxInCurriculum >= 0 && currentIdxInCurriculum < CURRICULUM_LEVELS.length - 1
      ? CURRICULUM_LEVELS[currentIdxInCurriculum + 1]
      : null;

  const totalStars = CURRICULUM_LEVELS.reduce(
    (sum, level) => sum + (progress.completed[level.id]?.stars ?? 0), 0
  );
  const recommendedTopic = getMostFrequentErrorTopic(progress);
  const frames = playback.result?.frames ?? [];
  const firstUnmetGoal = playback.result?.ok && !playback.result.passed
    ? playback.result.checks.find((check) => !check.passed && check.feedback)
    : undefined;
  const activeExecLine =
    playback.result && !playback.isStale && currentFrame && playback.currentIndex > 0
      ? currentFrame.line
      : null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact Retro HUD Top Bar */}
      <header className="cockpit sticky top-0 z-30 border-b-2 border-[#1E242B]">
        <div className="cockpit-inner max-w-[1440px] mx-auto flex flex-wrap items-center gap-2">
          <div className="cockpit-brand flex items-center gap-2.5 min-w-0">
            <div className="cockpit-logo w-8 h-8 rounded-lg border-2 border-[#1E242B] flex items-center justify-center shrink-0">
              <Orbit className="w-5 h-5 text-[#FFFDF8]" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="game-brand font-black tracking-tight truncate text-white">
                星核工坊 · PyBot Quest
              </span>
              {engineStatus === "ready" ? (
                <span
                  title="Python 沙箱已就绪"
                  aria-label="Python 沙箱已就绪"
                  className="w-2 h-2 rounded-full bg-[#1F9D8B] shrink-0"
                />
              ) : engineStatus === "error" ? (
                <button
                  type="button"
                  onClick={handleRetryEngine}
                  title="点击重试加载 Python 沙箱"
                  className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#FDE2DF] text-[#991B1B] border border-[#DC5342]/40 hover:bg-[#FBCBC6] shrink-0 cursor-pointer"
                >
                  沙箱异常
                </button>
              ) : (
                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#FDECC8] text-[#7D4E09] shrink-0">
                  预热中...
                </span>
              )}
            </div>
          </div>

          {/* Center Level Pill */}
          <button
            type="button"
            onClick={() => setLevelModalOpen(true)}
            className="mission-select pixel-btn px-3 py-1 font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <ListChecks className="w-3.5 h-3.5 text-[#1E242B]" />
            <span>
              {customSource ? "AI 加练" : `第${activeLevel.chapter}章 ${activeLevel.id}`} ·{" "}
              {activeLevel.title}
            </span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {/* Right Action Controls */}
          <div className="cockpit-actions flex items-center">
            <button
              type="button"
              onClick={openWorkshop}
              className="workshop-btn pixel-btn text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{isPages ? "魔搭加练 ↗" : "AI 加练工坊"}</span>
            </button>
            <button
              type="button"
              onClick={() => setSkillTreeOpen(true)}
              className="pixel-btn bg-[#FFFDF8] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5 text-[#E89B2D]" />
              <span className="hidden md:inline">能力图谱</span>
              <span className="inline-flex items-center gap-0.5 text-[#B86F0A]">
                <Star className="w-3 h-3 fill-[#E89B2D] text-[#1E242B]" />
                <span key={totalStars} className="star-total">{totalStars}</span>
              </span>
            </button>
            <button
              type="button"
              aria-label={progress.soundEnabled ? "静音" : "开启音效"}
              onClick={() =>
                setProgress((prev) => setSoundPreference(prev, !prev.soundEnabled))
              }
              className="sound-btn pixel-btn bg-[#FFFDF8] cursor-pointer"
            >
              {progress.soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#8C8270]" />
              )}
            </button>
          </div>
        </div>
      </header>

      {saveFailed && (
        <div role="alert" className="bg-[#FDECC8] p-3 text-center text-sm">
          浏览器未能保存进度，刷新前请先
          <button className="font-bold underline" onClick={() => setSkillTreeOpen(true)}>
            打开能力图谱导出 JSON
          </button>。
        </div>
      )}

      {/* Approach A Symmetric Layout: Left & Right columns stretch to exact matching height on desktop */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 content-start lg:content-normal items-start lg:items-stretch">
        {/* Mobile Section Switcher */}
        <div className="grid grid-cols-4 lg:hidden gap-1.5">
          {(
            [
              { id: "code" as const, label: "写代码" },
              { id: "guide" as const, label: "3拍闯关" },
              { id: "stage" as const, label: "小机器人" },
              { id: "mentor" as const, label: "AI 导师" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={mobileTab === t.id}
              onClick={() => {
                setMobileTab(t.id);
                if (t.id === "stage") setStagePanelOpen(true);
              }}
              className={`pixel-btn py-2 text-xs font-extrabold cursor-pointer ${
                mobileTab === t.id ? "bg-[#E89B2D] text-[#1E242B]" : "bg-[#FFFDF8]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* LEFT PANE (7 cols): BIG Code Editor ON TOP + Compact Goals / Variable Boxes / Print Output */}
        <section
          className={`lg:col-span-7 space-y-3.5 min-w-0 ${
            mobileTab === "code" ? "flex flex-col" : "hidden lg:flex lg:flex-col"
          }`}
        >
          {/* TOP: Big Python 3 Code Editor Card (stretches on desktop to align cleanly with right pane) */}
          <div
            className={`mission-panel pixel-card p-4 space-y-3 lg:flex-1 ${
              mobileTab === "code" ? "flex flex-col" : "hidden lg:flex lg:flex-col"
            }`}
          >
            <div className="flex flex-col items-stretch gap-2 pb-2 border-b border-[#1E242B]/15 sm:flex-row sm:items-start">
              <div className="min-w-0 sm:flex-1">
                <h1 className="font-black leading-snug">
                  {customSource ? "AI 加练" : activeLevel.id} · {activeLevel.title}
                </h1>
                <p className="text-sm text-[#3C444F] mt-0.5 leading-relaxed">
                  {activeLevel.story}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetCode}
                  title="恢复本关初始代码"
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-[#1E242B]/30 text-[#555E6B] hover:text-[#DC5342] hover:border-[#DC5342] font-bold cursor-pointer"
                >
                  重置
                </button>
                <button
                  type="button"
                  disabled={isRunning || engineStatus !== "ready"}
                  aria-keyshortcuts="Control+Enter Meta+Enter Alt+A"
                  title="运行代码（Ctrl+Enter 或 Alt+A）"
                  onClick={() => void handleRun()}
                  className="launch pixel-btn text-[#1E242B] text-sm font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {isRunning ? "执行中..." : "运行 (Ctrl+Enter)"}
                </button>
              </div>
            </div>

            <CodeEditor
              key={activeLevel.id}
              value={code}
              onChange={handleCodeChange}
              activeLine={activeExecLine}
            />
          </div>

          {/* BELOW EDITOR: Compact Goals + Variable Boxes + Print Terminal + Friendly Errors */}
          <div
            className={`pixel-card p-3.5 space-y-3 bg-[#FFFDF8] ${
              mobileTab === "code" ? "block" : "hidden lg:block"
            }`}
          >
            {playback.isStale && (
              <p role="status" className="text-sm font-bold text-[#785317]">
                代码已修改。下方是上次运行的结果，重新运行可检查新代码。
              </p>
            )}
            {/* Friendly Chinese Error Banner */}
            {(playback.result?.error || engineError) && (
              <div className="rounded-lg border-2 border-[#DC5342] bg-[#DC5342]/10 p-3 text-sm space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-[#B83828]">
                    ⚠ {playback.result?.error?.friendly_zh || engineError}
                  </div>
                  {engineStatus === "error" && (
                    <button
                      type="button"
                      onClick={handleRetryEngine}
                      className="pixel-btn px-2.5 py-1 bg-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      重试加载
                    </button>
                  )}
                </div>
                {playback.result?.error?.raw_message && (
                  <div className="font-mono text-xs text-[#6E251B] break-all">
                    原始报错 ({playback.result.error.type}): {playback.result.error.raw_message}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
              {/* Goals */}
              <div className="md:col-span-5 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-[#1E242B]">通关目标</span>
                  <span className="text-[11px] font-mono font-bold text-[#555E6B]">
                    {playback.isStale ? "待运行" :
                      `${playback.result?.checks.filter((c) => c.passed).length ?? 0}/${activeLevel.goals.length}`}
                  </span>
                </div>
                {activeLevel.goals.map((g) => {
                  const check = playback.result?.checks.find((c) => c.id === g.id);
                  const passed = !playback.isStale && check?.passed;
                  return (
                    <div
                      key={g.id}
                      className={`flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-lg border-2 ${
                        passed
                          ? "bg-[#D9F5EC] border-[#1F9D8B] text-[#146E61] font-bold"
                          : "bg-[#FBF7EE] border-[#1E242B]/15 text-[#232A36]"
                      }`}
                    >
                      {passed ? (
                        <CheckCircle2 className="w-4 h-4 text-[#1F9D8B] shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-[#9A9080] shrink-0" />
                      )}
                      <span>{g.label}</span>
                    </div>
                  );
                })}
                <div role="status" aria-label="通关反馈">
                  {firstUnmetGoal && (
                    <p className="rounded-lg border border-[#E89B2D] bg-[#FDECC8]/50 px-2.5 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]">
                      <span className="font-bold">未达标：{firstUnmetGoal.label}。</span>
                      {" "}{firstUnmetGoal.feedback}
                    </p>
                  )}
                </div>
              </div>

              {/* Variable Boxes */}
              <div className="md:col-span-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-[#1E242B]">变量</span>
                  {Object.keys(currentFrame?.locals ?? {}).length > 0 && (
                    <span className="text-[11px] font-mono font-bold text-[#555E6B]">
                      {Object.keys(currentFrame?.locals ?? {}).length}
                    </span>
                  )}
                </div>
                {Object.keys(currentFrame?.locals ?? {}).length > 0 ? (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {Object.entries(currentFrame?.locals ?? {}).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-[#FBF7EE] border-2 border-[#1E242B] shadow-[2px_2px_0_#1E242B] text-xs font-mono"
                      >
                        <span className="font-black text-[#146E61]">{k}</span>
                        <span className="text-[#8C8270]">=</span>
                        <span className="truncate font-bold text-[#1E242B]" title={v}>
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#1E242B]/25 bg-[#FBF7EE]/60 px-2.5 py-2.5 min-h-[104px] flex items-center justify-center text-xs text-[#8C8270]">
                    暂无变量
                  </div>
                )}
              </div>

              {/* Print Output Terminal */}
              <div className="md:col-span-4 min-w-0 space-y-1.5">
                <div className="text-xs font-black text-[#1E242B]">输出</div>
                <div className="rounded-lg bg-[#232A36] text-[#7CE5C5] font-mono text-xs p-2.5 min-h-[104px] max-h-40 overflow-y-auto space-y-1 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {playback.result && playback.result.stdout.length > 0 ? (
                    playback.result.stdout.map((line, i) => <div key={i}>{line}</div>)
                  ) : (
                    <div className="text-[#5B687A]">&gt; _</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT PANE (5 cols): Approach A — Compact Interactive Robot Stage ON TOP + 3-Beat Panel + AI Mentor */}
        <section
          className={`lg:col-span-5 space-y-3.5 min-w-0 ${
            mobileTab !== "code" ? "flex flex-col" : "hidden lg:flex lg:flex-col"
          }`}
        >
          {/* TOP OF RIGHT PANE: Interactive Pixel Robot Companion Stage */}
          <div
            className={`stage-panel pixel-card overflow-hidden ${
              mobileTab === "stage" ? "block" : "hidden lg:block"
            }`}
          >
            <button
              type="button"
              onClick={() => setStagePanelOpen((v) => !v)}
              className="stage-toggle w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b-2 border-[#1E242B]/15 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="stage-title font-black text-sm">星核舞台</span>
                {(robotMood !== "idle" || frames.length > 1) && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded border border-[#1E242B]/25 ${
                      robotMood === "happy"
                        ? "bg-[#D9F5EC] text-[#146E61]"
                        : robotMood === "confused"
                          ? "bg-[#FDECC8] text-[#9A5708]"
                          : "bg-[#FFFDF8] text-[#3C444F]"
                    }`}
                  >
                    {robotMood === "happy"
                      ? "✨ 答对了"
                      : robotMood === "confused"
                        ? "🤔 再想想"
                        : `帧 ${playback.currentIndex}/${frames.length - 1}`}
                  </span>
                )}
              </div>
              <span className="text-xs font-bold flex items-center gap-1 shrink-0">
                {stagePanelOpen ? "收起" : "展开"}
                {stagePanelOpen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>

            {stagePanelOpen && (
              <div className="stage-body space-y-2">
                <PixelStage
                  level={activeLevel}
                  currentFrame={currentFrame}
                  allFrames={frames}
                  currentIndex={playback.currentIndex}
                  showCoords={showCoords}
                  mood={robotMood}
                  reactionSpeech={robotSpeech}
                  compact
                  isError={
                    currentFrame?.action === "error" ||
                    (Boolean(playback.result?.error) &&
                      playback.currentIndex >= Math.max(0, frames.length - 1))
                  }
                />

                {/* Compact Playback + Coords Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-t border-[#1E242B]/15">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={frames.length <= 1}
                      onClick={() =>
                        dispatchPlayback({ type: playback.isPlaying ? "PAUSE" : "PLAY" })
                      }
                      aria-label={playback.isPlaying ? "暂停回放" : "继续回放"}
                      className="pixel-btn p-1 bg-[#FFFDF8] cursor-pointer"
                    >
                      {playback.isPlaying ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={frames.length <= 1 || playback.currentIndex <= 0}
                      onClick={() => dispatchPlayback({ type: "STEP_PREV" })}
                      aria-label="上一步"
                      className="pixel-btn p-1 bg-[#FFFDF8] cursor-pointer"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={frames.length <= 1 || playback.currentIndex >= frames.length - 1}
                      onClick={() => dispatchPlayback({ type: "STEP_NEXT" })}
                      aria-label="下一步"
                      className="pixel-btn p-1 bg-[#FFFDF8] cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={resetRun}
                      aria-label="复位舞台"
                      className="pixel-btn p-1 bg-[#F6F1E7] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCoords((v) => !v)}
                      className="text-[11px] font-bold px-2 py-1 rounded-md border border-[#1E242B]/30 hover:bg-[#EAE1CE] flex items-center gap-1 cursor-pointer ml-1"
                    >
                      <Grid3X3 className="w-3 h-3" />
                      坐标
                    </button>
                  </div>

                  <div className="flex items-center gap-1 text-[11px]">
                    {(["1x", "2x", "instant"] as PlaybackSpeed[]).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => dispatchPlayback({ type: "SET_SPEED", speed: sp })}
                        className={`px-1.5 py-0.5 rounded border-2 font-bold cursor-pointer ${
                          playback.speed === sp
                            ? "border-[#1E242B] bg-[#1E242B] text-[#FFFDF8]"
                            : "border-[#1E242B]/30 bg-white"
                        }`}
                      >
                        {sp === "instant" ? "极速" : sp}
                      </button>
                    ))}
                  </div>
                </div>

                {frames.length > 1 && (
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span className="text-[#555E6B] shrink-0 font-bold">
                      帧 {playback.currentIndex}/{frames.length - 1}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={frames.length - 1}
                      value={playback.currentIndex}
                      onChange={(e) =>
                        dispatchPlayback({ type: "SEEK", index: Number(e.target.value) })
                      }
                      aria-label="执行进度条"
                      className="flex-1 accent-[#1F9D8B] cursor-pointer"
                    />
                    {activeExecLine && (
                      <span className="px-1.5 py-0.5 rounded bg-[#E89B2D]/25 font-bold shrink-0">
                        第 {activeExecLine} 行
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={mobileTab === "guide" ? "block" : "hidden lg:block"}>
            <ThreeBeatPanel
              level={activeLevel}
              hasPassedRun={Boolean(playback.result?.passed && !playback.isStale)}
              onQuizReaction={handleQuizReaction}
            />
          </div>

          <div className={mobileTab === "mentor" ? "block" : "hidden lg:block"}>
            <MentorDock
              level={tutorPreview ?? activeLevel}
              userCode={tutorPreview ? progress.drafts[tutorPreview.id] ?? "" : code}
              lastResult={tutorPreview ? null : playback.result}
              aiMode={health.ai_mode}
              initiallyOpen={Boolean(tutorPreview)}
              onReturnToCurrentLevel={tutorPreview ? closeTutorPreview : undefined}
            />
          </div>
        </section>
      </main>

      {/* Modals & Drawers */}
      <LevelSelector
        open={levelModalOpen}
        currentLevelId={activeLevel.id}
        progress={progress}
        onSelect={(lv) => selectLevel(lv, null)}
        onClose={() => setLevelModalOpen(false)}
      />

      {workshopOpen && (
        <WorkshopModal
          recommendedTopic={recommendedTopic}
          mistakesByTopic={progress.mistakesByTopic}
          onClose={() => setWorkshopOpen(false)}
          onLoadCustomLevel={(lv, source) => selectLevel(lv, source)}
        />
      )}

      <VictoryModal
        open={victoryOpen}
        level={activeLevel}
        result={playback.result}
        hasNextLevel={Boolean(nextCurriculumLevel)}
        isCustomLevel={customSource !== null}
        onNextLevel={() => {
          if (nextCurriculumLevel) selectLevel(nextCurriculumLevel, null);
        }}
        onStayOptimize={() => setVictoryOpen(false)}
        onOpenWorkshop={() => {
          setVictoryOpen(false);
          openWorkshop();
        }}
      />

      <SkillTreeDrawer
        open={skillTreeOpen}
        progress={progress}
        onImportProgress={(next) => {
          resetRun();
          closeTutorPreview();
          setProgress(next);
          const target =
            (next.lastLevelId
              ? CURRICULUM_LEVELS.find((l) => l.id === next.lastLevelId)
              : undefined) ??
            (customSource === null ? activeLevel : CURRICULUM_LEVELS[0]);
          setActiveLevel(target);
          setCustomSource(null);
          setCode(next.drafts[target.id] ?? target.starterCode);
        }}
        onClose={() => setSkillTreeOpen(false)}
      />
    </div>
  );
}
