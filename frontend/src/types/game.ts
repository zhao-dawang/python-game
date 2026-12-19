export type Direction = "N" | "E" | "S" | "W";

export type RobotMood = "idle" | "happy" | "confused";

export type WorkshopTopic =
  | "variables_fstring"
  | "conditionals"
  | "loops"
  | "list_dict"
  | "functions"
  | "json_try_except";

export type LevelTopic = WorkshopTopic | "oop_typing_stream" | "ai_pipeline";

export interface CrystalEntity {
  id: string;
  x: number;
  y: number;
  energy: number;
  kind?: "amber" | "teal";
}

export interface BrokenNodeEntity {
  id: string;
  x: number;
  y: number;
  code: string;
  requiredAction?: string;
}

export interface ChargerEntity {
  x: number;
  y: number;
}

export interface BeaconEntity {
  id: string;
  x: number;
  y: number;
}

export interface LevelGoal {
  id: string;
  type: string;
  label: string;
  [key: string]: unknown;
}

export interface BeatQuiz {
  prompt: string;
  code: string;
  options: string[];
  answerIndex: number;
  explain: string;
}

export interface BeatDebugDrill {
  prompt: string;
  buggyCode: string;
  options: string[];
  answerIndex: number;
  explain: string;
}

export interface CommandCard {
  code: string;
  zh: string;
}

export interface LevelSpec {
  id: string;
  chapter: number;
  chapterTitle: string;
  order: number;
  title: string;
  story: string;
  topic: LevelTopic;
  concepts: string[];
  grid: {
    width: number;
    height: number;
    walls: [number, number][];
  };
  botStart: {
    x: number;
    y: number;
    dir: Direction;
    energy: number;
  };
  entities: {
    crystals?: CrystalEntity[];
    brokenNodes?: BrokenNodeEntity[];
    chargers?: ChargerEntity[];
    beacons?: BeaconEntity[];
  };
  scenarioData?: Record<string, unknown>;
  starterCode: string;
  referenceSolution: string;
  goals: LevelGoal[];
  starRule?: {
    requiredBadge: string | null;
    tip: string;
  };
  syntaxCard: {
    title: string;
    plainZh: string;
    snippet: string;
    visualBoxes?: { name: string; value: string; kind: string }[];
  };
  beat1Quiz?: BeatQuiz;
  beat2Debug?: BeatDebugDrill;
  commandCards?: CommandCard[];
  offlineHints: {
    lv1: string;
    lv2: string;
    lv3: string;
  };
  aiMappingCard: {
    title: string;
    gameCode: string;
    realAiCode: string;
    takeaway: string;
  };
  quickSnippets: string[];
}

export interface BotSnapshot {
  x: number;
  y: number;
  dir: Direction;
  energy: number;
  collected: string[];
  repaired: string[];
}

export interface TraceFrame {
  step: number;
  line: number;
  action: string;
  bot: BotSnapshot;
  world_delta: Record<string, unknown> | null;
  locals: Record<string, string>;
  stdout: string | null;
  speech: string | null;
}

export interface GoalCheckResult {
  id: string;
  label: string;
  passed: boolean;
  feedback?: string;
}

export interface RunErrorInfo {
  type: string;
  raw_message: string;
  friendly_zh: string;
  lineno: number | null;
  error_topic: string;
}

export interface RunResult {
  ok: boolean;
  passed: boolean;
  stars: number;
  star_tip: string;
  syntax_badges: Record<string, boolean>;
  checks: GoalCheckResult[];
  frames: TraceFrame[];
  final_state: BotSnapshot;
  stdout: string[];
  error: RunErrorInfo | null;
}

export interface HealthInfo {
  status: "ok";
  ai_mode: "online" | "offline";
  model: string;
  levels_count: number;
}

export interface WorkshopGenerateResponse {
  level: LevelSpec;
  source: "ai_generated" | "procedural_fallback";
  verification: {
    verified: boolean;
    action_steps: number;
    stars: number;
    reason: string;
  };
}

export interface PlayerProgress {
  version: 1;
  lastLevelId?: string;
  completed: Record<string, { stars: number; bestSteps: number; updatedAt: string }>;
  drafts: Record<string, string>;
  mistakesByTopic: Record<string, number>;
  customCleared: number;
  xp: number;
  soundEnabled: boolean;
}
