import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Cpu,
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
import type { HealthInfo, LevelSpec, PlayerProgress, RunResult } from "./types/game";
import { CURRICULUM_LEVELS } from "./lib/levels";
import {
  getRecommendedWeakTopic,
  loadProgress,
  recordMistakeTopic,
  saveDraftCode,
  saveLevelResult,
  setSoundPreference,
} from "./lib/storage";
import { playSfx } from "./lib/sound";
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
import { GuidedWalkthrough } from "./components/GuidedWalkthrough";
import { MentorDock } from "./components/MentorDock";
import { WorkshopModal } from "./components/WorkshopModal";
import { VictoryModal } from "./components/VictoryModal";
import { LevelSelector } from "./components/LevelSelector";
import { SkillTreeDrawer } from "./components/SkillTreeDrawer";

interface AppProps {
  disableAutoInitRunner?: boolean;
}

export default function App({ disableAutoInitRunner = false }: AppProps) {
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [activeLevel, setActiveLevel] = useState<LevelSpec>(() => CURRICULUM_LEVELS[0]);
  const [customSource, setCustomSource] = useState<string | null>(null);
  const [code, setCode] = useState<string>(
    () => loadProgress().drafts[CURRICULUM_LEVELS[0].id] ?? CURRICULUM_LEVELS[0].starterCode
  );

  const [engineStatus, setEngineStatus] = useState<EngineStatus>(
    disableAutoInitRunner ? "ready" : "idle"
  );
  const [engineError, setEngineError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const [playback, dispatchPlayback] = useReducer(playbackReducer, initialPlaybackState);
  const [showCoords, setShowCoords] = useState(true);
  const [showWalkthrough, setShowWalkthrough] = useState(true);
  const [stagePanelOpen, setStagePanelOpen] = useState(true);
  const [mobileTab, setMobileTab] = useState<"code" | "guide" | "stage" | "mentor">("code");

  const [levelModalOpen, setLevelModalOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [skillTreeOpen, setSkillTreeOpen] = useState(false);
  const [victoryOpen, setVictoryOpen] = useState(false);

  const [health, setHealth] = useState<HealthInfo>({
    status: "ok",
    ai_mode: "offline",
    model: "offline-socratic-v1",
    levels_count: 18,
  });

  const runnerRef = useRef<PythonRunner | null>(null);
  const runSeqRef = useRef(0);
  const victoryShownForResultRef = useRef<RunResult | null>(null);

  useEffect(() => {
    void fetchHealth()
      .then(setHealth)
      .catch(() => {});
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
    if (!res || !res.passed) return;
    const lastIdx = Math.max(0, res.frames.length - 1);
    if (
      playback.currentIndex >= lastIdx &&
      victoryShownForResultRef.current !== res
    ) {
      victoryShownForResultRef.current = res;
      playSfx("win", progress.soundEnabled);
      setVictoryOpen(true);
    }
  }, [playback.result, playback.currentIndex, progress.soundEnabled]);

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

  const selectLevel = useCallback(
    (level: LevelSpec, customTag: string | null = null) => {
      runSeqRef.current += 1;
      victoryShownForResultRef.current = null;
      setIsRunning(false);
      setActiveLevel(level);
      setCustomSource(customTag);
      setCode(progress.drafts[level.id] ?? level.starterCode);
      dispatchPlayback({ type: "RESET" });
      setVictoryOpen(false);
      setShowWalkthrough(true);
    },
    [progress.drafts]
  );

  const handleCodeChange = useCallback(
    (next: string) => {
      setCode(next);
      setProgress((prev) => saveDraftCode(prev, activeLevel.id, next));
    },
    [activeLevel.id]
  );

  const handleRun = useCallback(async () => {
    if (isRunning || engineStatus !== "ready" || !runnerRef.current) return;
    const seq = ++runSeqRef.current;
    const targetLevel = activeLevel;
    const targetIsCustom = customSource !== null;
    setIsRunning(true);
    setVictoryOpen(false);
    setStagePanelOpen(true);
    try {
      const res: RunResult = await runnerRef.current.run(targetLevel, code, 4000);
      if (seq !== runSeqRef.current) return;
      victoryShownForResultRef.current = null;
      dispatchPlayback({ type: "LOAD_RESULT", result: res, autoPlay: true });

      if (res.passed) {
        const actionSteps = res.frames.filter(
          (f) => !["start", "line", "finish", "print"].includes(f.action)
        ).length;
        setProgress((prev) =>
          saveLevelResult(prev, targetLevel.id, res.stars, actionSteps, targetIsCustom)
        );
      } else if (res.error) {
        playSfx("error", progress.soundEnabled);
        setProgress((prev) =>
          recordMistakeTopic(prev, res.error?.error_topic || targetLevel.topic)
        );
      }
    } catch (err) {
      if (seq === runSeqRef.current) {
        setEngineError(err instanceof Error ? err.message : "Python 沙箱运行异常");
      }
    } finally {
      if (seq === runSeqRef.current) {
        setIsRunning(false);
      }
    }
  }, [activeLevel, code, customSource, engineStatus, isRunning, progress.soundEnabled]);

  const handleResetCode = () => {
    runSeqRef.current += 1;
    victoryShownForResultRef.current = null;
    setIsRunning(false);
    handleCodeChange(activeLevel.starterCode);
    dispatchPlayback({ type: "RESET" });
  };

  const handleInsertStepHint = useCallback(
    (snippet: string, replacePattern?: string | null) => {
      setCode((prev) => {
        let next: string;
        if (replacePattern) {
          const re = new RegExp(replacePattern);
          if (re.test(prev)) {
            next = prev.replace(re, snippet);
          } else {
            const trimmedEnd = prev.replace(/\s+$/, "");
            next = trimmedEnd ? `${trimmedEnd}\n${snippet}\n` : `${snippet}\n`;
          }
        } else {
          const trimmedEnd = prev.replace(/\s+$/, "");
          next = trimmedEnd ? `${trimmedEnd}\n${snippet}\n` : `${snippet}\n`;
        }
        setProgress((p) => saveDraftCode(p, activeLevel.id, next));
        return next;
      });
    },
    [activeLevel.id]
  );

  const handleRetryEngine = () => {
    setEngineError(null);
    void runnerRef.current?.init().catch(() => {});
  };

  // Global Alt+A run shortcut (works inside & outside editor, safe under Windows Chinese IME)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (e.code === "KeyA" || e.key.toLowerCase() === "a")
      ) {
        if (levelModalOpen || workshopOpen || skillTreeOpen || victoryOpen) return;
        e.preventDefault();
        e.stopPropagation();
        void handleRun();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [handleRun, levelModalOpen, workshopOpen, skillTreeOpen, victoryOpen]);

  const currentIdxInCurriculum = CURRICULUM_LEVELS.findIndex((l) => l.id === activeLevel.id);
  const nextCurriculumLevel =
    currentIdxInCurriculum >= 0 && currentIdxInCurriculum < CURRICULUM_LEVELS.length - 1
      ? CURRICULUM_LEVELS[currentIdxInCurriculum + 1]
      : null;

  const totalStars = Object.values(progress.completed).reduce((sum, r) => sum + r.stars, 0);
  const recommendedWeakTopic = getRecommendedWeakTopic(progress);
  const frames = playback.result?.frames ?? [];
  const activeExecLine =
    playback.result && currentFrame && playback.currentIndex > 0 ? currentFrame.line : null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact Retro HUD Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FFFDF8]/95 backdrop-blur border-b-2 border-[#1E242B] px-3 py-2">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg border-2 border-[#1E242B] bg-[#1F9D8B] flex items-center justify-center shadow-[2px_2px_0_#1E242B] shrink-0">
              <Cpu className="w-4 h-4 text-[#FFFDF8]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-sm tracking-tight truncate">
                  星核工坊 · PyBot Quest
                </span>
                <span
                  className={`hidden sm:inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border border-[#1E242B]/30 ${
                    engineStatus === "ready"
                      ? "bg-[#D9F5EC] text-[#146E61]"
                      : engineStatus === "error"
                        ? "bg-[#DC5342]/15 text-[#DC5342]"
                        : "bg-[#FDECC8] text-[#7D4E09]"
                  }`}
                >
                  {engineStatus === "ready"
                    ? "● Python 沙箱就绪"
                    : engineStatus === "error"
                      ? "● 沙箱加载异常"
                      : "◌ 正在预热真 Python..."}
                </span>
              </div>
              <div className="text-[11px] text-[#555E6B] truncate">
                浏览器内真 Python · 零基础直通 AI 应用开发
              </div>
            </div>
          </div>

          {/* Center Level Pill */}
          <button
            type="button"
            onClick={() => setLevelModalOpen(true)}
            className="pixel-btn px-3 py-1 bg-[#FDECC8] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <ListChecks className="w-3.5 h-3.5 text-[#1E242B]" />
            <span>
              {customSource ? "AI 加练" : `第${activeLevel.chapter}章 ${activeLevel.id}`} ·{" "}
              {activeLevel.title}
            </span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWorkshopOpen(true)}
              className="pixel-btn px-2.5 py-1 bg-[#1F9D8B] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>AI 加练工坊</span>
            </button>
            <button
              type="button"
              onClick={() => setSkillTreeOpen(true)}
              className="pixel-btn px-2.5 py-1 bg-[#FFFDF8] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5 text-[#E89B2D]" />
              <span className="hidden md:inline">能力图谱</span>
              <span className="inline-flex items-center gap-0.5 text-[#B86F0A]">
                <Star className="w-3 h-3 fill-[#E89B2D] text-[#1E242B]" />
                {totalStars}
              </span>
            </button>
            <button
              type="button"
              aria-label={progress.soundEnabled ? "静音" : "开启音效"}
              onClick={() =>
                setProgress((prev) => setSoundPreference(prev, !prev.soundEnabled))
              }
              className="pixel-btn p-1.5 bg-[#FFFDF8] cursor-pointer"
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

      {/* Main Two-Pane Layout: Left = BIG Code Editor + Unified Collapsible Stage/Vars/Console; Right = Step-by-Step Tutorial + AI Mentor */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Mobile Section Switcher */}
        <div className="grid grid-cols-4 lg:hidden gap-1.5">
          {(
            [
              { id: "code" as const, label: "写代码" },
              { id: "guide" as const, label: "看教程" },
              { id: "stage" as const, label: "舞台结果" },
              { id: "mentor" as const, label: "AI 导师" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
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

        {/* LEFT PANE (7 cols): BIG Code Editor ON TOP + Unified Collapsible Stage/Vars/Terminal Panel */}
        <section className="lg:col-span-7 space-y-3.5 min-w-0 flex flex-col">
          {/* TOP: Big Python 3 Code Editor Card */}
          <div
            className={`pixel-card p-4 space-y-3 ${
              mobileTab === "code" ? "flex flex-col" : "hidden lg:flex lg:flex-col"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-[#1E242B]/15">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg font-black leading-snug text-[#1E242B]">
                    {customSource ? "AI 加练" : activeLevel.id} · {activeLevel.title}
                  </h1>
                  {activeLevel.concepts.map((c) => (
                    <span
                      key={c}
                      className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#EAE1CE] border border-[#1E242B]/25"
                    >
                      {c}
                    </span>
                  ))}
                </div>
                <p className="text-sm text-[#3C444F] mt-1 leading-relaxed">
                  {activeLevel.story}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetCode}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-[#1E242B]/30 text-[#555E6B] hover:text-[#DC5342] hover:border-[#DC5342] font-bold cursor-pointer"
                >
                  恢复初始代码
                </button>
                <button
                  type="button"
                  disabled={isRunning || engineStatus !== "ready"}
                  onClick={() => void handleRun()}
                  className="pixel-btn px-4 py-1.5 bg-[#E89B2D] text-[#1E242B] text-sm font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {isRunning ? "执行中..." : "运行 (Alt+A)"}
                </button>
              </div>
            </div>

            <CodeEditor
              key={activeLevel.id}
              value={code}
              onChange={handleCodeChange}
              activeLine={activeExecLine}
              onRunShortcut={() => void handleRun()}
              quickSnippets={activeLevel.quickSnippets}
              commandCards={activeLevel.commandCards}
            />
          </div>

          {/* BELOW EDITOR: Unified Collapsible Stage + Goals + Variable Boxes + Print Terminal */}
          <div
            className={`pixel-card overflow-hidden ${
              mobileTab === "stage" ? "block" : "hidden lg:block"
            }`}
          >
            {/* Collapsible Summary Header */}
            <button
              type="button"
              onClick={() => setStagePanelOpen((v) => !v)}
              className="w-full flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#EAE1CE] hover:bg-[#E1D5BC] border-b-2 border-[#1E242B]/15 text-left cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-black text-sm text-[#1E242B]">
                  🤖 工坊舞台与运行结果
                </span>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#FFFDF8] border border-[#1E242B]/25">
                  目标 {playback.result?.checks.filter((c) => c.passed).length ?? 0}/
                  {activeLevel.goals.length}
                </span>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#FFFDF8] border border-[#1E242B]/25">
                  变量 {Object.keys(currentFrame?.locals ?? {}).length}
                </span>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#FFFDF8] border border-[#1E242B]/25">
                  输出 {playback.result?.stdout.length ?? 0}
                </span>
                {playback.result?.error && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#DC5342] text-white">
                    有报错
                  </span>
                )}
              </div>
              <span className="text-xs font-extrabold text-[#3C444F] flex items-center gap-1 shrink-0">
                {stagePanelOpen ? "收起舞台" : "展开舞台"}
                {stagePanelOpen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>

            {stagePanelOpen && (
              <div className="p-3.5 space-y-3 bg-[#FFFDF8]">
                {/* Friendly Chinese Error Banner (top of stage body if error) */}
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
                  {/* Left sub-col: Pixel Stage + Playback */}
                  <div className="md:col-span-7 space-y-2.5">
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => setShowCoords((v) => !v)}
                        className="text-xs font-bold px-2.5 py-1 rounded-md border border-[#1E242B]/30 hover:bg-[#EAE1CE] flex items-center gap-1 cursor-pointer"
                      >
                        <Grid3X3 className="w-3.5 h-3.5" />
                        坐标
                      </button>
                    </div>

                    <PixelStage
                      level={activeLevel}
                      currentFrame={currentFrame}
                      allFrames={frames}
                      currentIndex={playback.currentIndex}
                      showCoords={showCoords}
                      isError={
                        currentFrame?.action === "error" ||
                        (Boolean(playback.result?.error) &&
                          playback.currentIndex >= Math.max(0, frames.length - 1))
                      }
                    />

                    {/* Playback Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#1E242B]/15">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={frames.length <= 1}
                          onClick={() =>
                            dispatchPlayback({ type: playback.isPlaying ? "PAUSE" : "PLAY" })
                          }
                          aria-label={playback.isPlaying ? "暂停回放" : "继续回放"}
                          className="pixel-btn p-1.5 bg-[#FFFDF8] cursor-pointer"
                        >
                          {playback.isPlaying ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={frames.length <= 1 || playback.currentIndex <= 0}
                          onClick={() => dispatchPlayback({ type: "STEP_PREV" })}
                          aria-label="上一步"
                          className="pixel-btn p-1.5 bg-[#FFFDF8] cursor-pointer"
                        >
                          <SkipBack className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={frames.length <= 1 || playback.currentIndex >= frames.length - 1}
                          onClick={() => dispatchPlayback({ type: "STEP_NEXT" })}
                          aria-label="下一步"
                          className="pixel-btn p-1.5 bg-[#FFFDF8] cursor-pointer"
                        >
                          <SkipForward className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => dispatchPlayback({ type: "RESET" })}
                          aria-label="复位舞台"
                          className="pixel-btn p-1.5 bg-[#F6F1E7] cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1 text-xs">
                        {(["1x", "2x", "instant"] as PlaybackSpeed[]).map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => dispatchPlayback({ type: "SET_SPEED", speed: sp })}
                            className={`px-2 py-0.5 rounded border-2 font-bold cursor-pointer ${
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
                          <span className="px-2 py-0.5 rounded bg-[#E89B2D]/25 font-bold shrink-0">
                            第 {activeExecLine} 行
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right sub-col: Goals + Variable Boxes + Print Terminal */}
                  <div className="md:col-span-5 space-y-3">
                    {/* Goal Checklist */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-extrabold text-[#555E6B]">本关通关目标：</div>
                      {activeLevel.goals.map((g) => {
                        const check = playback.result?.checks.find((c) => c.id === g.id);
                        const passed = check?.passed ?? false;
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
                    </div>

                    {/* Variable Boxes */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-black text-[#1E242B]">
                        📦 实时变量盒子（{Object.keys(currentFrame?.locals ?? {}).length}）
                      </div>
                      {Object.keys(currentFrame?.locals ?? {}).length > 0 ? (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto">
                          {Object.entries(currentFrame?.locals ?? {}).map(([k, v]) => (
                            <div
                              key={k}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#FBF7EE] border-2 border-[#1E242B] shadow-[2px_2px_0_#1E242B] text-xs font-mono"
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
                        <div className="rounded-lg border border-dashed border-[#1E242B]/30 bg-[#FBF7EE] px-2.5 py-2 text-xs text-[#645C4D]">
                          运行后，你的变量会像小盒子一样实时显示在这里。
                        </div>
                      )}
                    </div>

                    {/* Print Output Terminal */}
                    <div className="space-y-1">
                      <div className="text-xs font-black text-[#1E242B]">
                        💻 print() 终端输出
                      </div>
                      <div className="rounded-lg bg-[#232A36] text-[#7CE5C5] font-mono text-xs p-2.5 max-h-32 overflow-y-auto space-y-1 leading-relaxed">
                        {playback.result && playback.result.stdout.length > 0 ? (
                          playback.result.stdout.map((line, i) => <div key={i}>{line}</div>)
                        ) : (
                          <div className="text-[#8291A6]"># print() 输出会打印在这里</div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE (5 cols): Step-by-Step Tutorial ON TOP + Socratic AI Mentor */}
        <section className="lg:col-span-5 space-y-3.5 min-w-0 flex flex-col">
          <div className={mobileTab === "guide" ? "block" : "hidden lg:block"}>
            <GuidedWalkthrough
              level={activeLevel}
              code={code}
              hasPassedRun={Boolean(playback.result?.passed)}
              expanded={showWalkthrough}
              onToggleExpand={() => setShowWalkthrough((v) => !v)}
              onInsertHint={handleInsertStepHint}
              onRunNow={() => void handleRun()}
              canRun={!isRunning && engineStatus === "ready"}
            />
          </div>

          <div className={mobileTab === "mentor" ? "block" : "hidden lg:block"}>
            <MentorDock
              level={activeLevel}
              userCode={code}
              lastResult={playback.result}
              aiMode={health.ai_mode}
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

      <WorkshopModal
        open={workshopOpen}
        recommendedTopic={recommendedWeakTopic}
        mistakesByTopic={progress.mistakesByTopic}
        onClose={() => setWorkshopOpen(false)}
        onLoadCustomLevel={(lv, source) => selectLevel(lv, source)}
      />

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
          setWorkshopOpen(true);
        }}
      />

      <SkillTreeDrawer
        open={skillTreeOpen}
        progress={progress}
        onImportProgress={(next) => setProgress(next)}
        onClose={() => setSkillTreeOpen(false)}
      />
    </div>
  );
}
