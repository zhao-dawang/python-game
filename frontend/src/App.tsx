import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronDown,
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
  const [inspectorTab, setInspectorTab] = useState<"vars" | "console">("vars");
  const [mobileTab, setMobileTab] = useState<"code" | "inspect" | "mentor">("code");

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
        setInspectorTab("console");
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

      {/* Main Two-Pane Responsive Game Workbench */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-3 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* LEFT PANE: Pixel Stage + Playback + Live Variable/Console Inspector */}
        <section className="lg:col-span-6 space-y-3 min-w-0">
          <div className="pixel-card p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {activeLevel.concepts.map((c) => (
                  <span
                    key={c}
                    className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#EAE1CE] border border-[#1E242B]/25"
                  >
                    {c}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowCoords((v) => !v)}
                className="text-xs font-semibold px-2 py-0.5 rounded border border-[#1E242B]/30 hover:bg-[#EAE1CE] flex items-center gap-1 cursor-pointer"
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

            {/* Playback & Run Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#1E242B]/15">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isRunning || engineStatus !== "ready"}
                  onClick={() => void handleRun()}
                  className="pixel-btn px-3.5 py-1.5 bg-[#E89B2D] text-[#1E242B] text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {isRunning ? "执行中..." : "运行 (Alt+A)"}
                </button>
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

              <div className="flex items-center gap-1.5 text-xs">
                {(["1x", "2x", "instant"] as PlaybackSpeed[]).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => dispatchPlayback({ type: "SET_SPEED", speed: sp })}
                    className={`px-2 py-0.5 rounded border font-bold cursor-pointer ${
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

            {/* Frame Scrubber */}
            {frames.length > 1 && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="text-[#555E6B] shrink-0">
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

            {/* Friendly Chinese Error Banner */}
            {(playback.result?.error || engineError) && (
              <div className="rounded-lg border-2 border-[#DC5342] bg-[#DC5342]/10 p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-[#B83828]">
                    ⚠ {playback.result?.error?.friendly_zh || engineError}
                  </div>
                  {engineStatus === "error" && (
                    <button
                      type="button"
                      onClick={handleRetryEngine}
                      className="pixel-btn px-2 py-0.5 bg-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      重试加载
                    </button>
                  )}
                </div>
                {playback.result?.error?.raw_message && (
                  <div className="font-mono text-[11px] text-[#6E251B] break-all">
                    原始报错 ({playback.result.error.type}): {playback.result.error.raw_message}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Variable Inspector & Console Output (visible on desktop; tab-switched on mobile) */}
          <div
            className={`pixel-card p-3 space-y-2 ${
              mobileTab === "inspect" ? "block" : "hidden lg:block"
            }`}
          >
            <div className="flex items-center justify-between border-b border-[#1E242B]/15 pb-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setInspectorTab("vars")}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    inspectorTab === "vars"
                      ? "bg-[#1E242B] text-[#FFFDF8]"
                      : "bg-[#EAE1CE]/60 text-[#1E242B]"
                  }`}
                >
                  实时变量监视 ({Object.keys(currentFrame?.locals ?? {}).length})
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab("console")}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    inspectorTab === "console"
                      ? "bg-[#1E242B] text-[#FFFDF8]"
                      : "bg-[#EAE1CE]/60 text-[#1E242B]"
                  }`}
                >
                  工坊终端 ({playback.result?.stdout.length ?? 0})
                </button>
              </div>
              <span className="text-[11px] text-[#645C4D]">
                像透视镜一样看每行代码如何改变变量
              </span>
            </div>

            {inspectorTab === "vars" ? (
              Object.keys(currentFrame?.locals ?? {}).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                  {Object.entries(currentFrame?.locals ?? {}).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-[#FBF7EE] border border-[#1E242B]/20 text-xs font-mono"
                    >
                      <span className="font-bold text-[#1F9D8B]">{k}</span>
                      <span className="truncate text-[#232A36]" title={v}>
                        {v}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#7A7162] py-2">
                  点击「运行」后，你创建的变量（如 steps、item、messages）会在这里实时跳动显示。
                </p>
              )
            ) : (
              <div className="rounded-lg bg-[#232A36] text-[#7CE5C5] font-mono text-xs p-2.5 max-h-36 overflow-y-auto space-y-1">
                {playback.result && playback.result.stdout.length > 0 ? (
                  playback.result.stdout.map((line, i) => <div key={i}>{line}</div>)
                ) : (
                  <div className="text-[#8291A6]"># print() 与 say() 的输出将显示在这里</div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Mobile Section Switcher */}
        <div className="flex lg:hidden gap-1.5">
          {(
            [
              { id: "code" as const, label: "写 Python" },
              { id: "inspect" as const, label: "变量与输出" },
              { id: "mentor" as const, label: "小星 AI 导师" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMobileTab(t.id)}
              className={`pixel-btn flex-1 py-1.5 text-xs font-bold cursor-pointer ${
                mobileTab === t.id ? "bg-[#E89B2D] text-[#1E242B]" : "bg-[#FFFDF8]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* RIGHT PANE: Mission + Live Guided Walkthrough + CodeMirror 6 + Socratic AI Mentor */}
        <section className="lg:col-span-6 space-y-3 min-w-0 flex flex-col">
          {/* Mission & Goals Card */}
          <div className="pixel-card p-3.5 space-y-2.5">
            <div>
              <h1 className="text-base font-black leading-snug">
                {activeLevel.title}
              </h1>
              <p className="text-xs text-[#3C444F] mt-1 leading-relaxed">
                {activeLevel.story}
              </p>
            </div>

            {/* Interactive Step-by-Step Guide (OPEN by default for 0-base learners!) */}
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

            {/* Goal Checklist */}
            <div className="space-y-1">
              {activeLevel.goals.map((g) => {
                const check = playback.result?.checks.find((c) => c.id === g.id);
                const passed = check?.passed ?? false;
                return (
                  <div
                    key={g.id}
                    className={`flex items-center gap-2 text-xs px-2 py-1 rounded-md border ${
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
          </div>

          {/* Code Editor Panel */}
          <div
            className={`pixel-card p-3 space-y-2 ${
              mobileTab === "code" ? "flex flex-col" : "hidden lg:flex lg:flex-col"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#1E242B]">
                Python 3 编辑器（浏览器内真 CPython 执行）
              </span>
              <button
                type="button"
                onClick={handleResetCode}
                className="text-xs text-[#555E6B] hover:text-[#DC5342] font-semibold cursor-pointer"
              >
                恢复初始代码
              </button>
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

          {/* Socratic AI Mentor Dock */}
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
