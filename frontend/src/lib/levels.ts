import rawLevels from "../../../backend/app/data/levels.json";
import type { LevelSpec, WorkshopTopic } from "../types/game";

export const CURRICULUM_LEVELS: LevelSpec[] = rawLevels as unknown as LevelSpec[];

export const CHAPTER_SUMMARIES = [
  { chapter: 1, title: "唤醒星核", subtitle: "变量、基本类型与 f-string", aiTag: "Prompt 模板插值" },
  { chapter: 2, title: "智能巡航", subtitle: "if / else、for 与 while 熔断", aiTag: "路由决策与重试循环" },
  { chapter: 3, title: "数据仓库", subtitle: "List、Dict 与嵌套 list[dict]", aiTag: "LLM messages & JSON" },
  { chapter: 4, title: "技能与防爆", subtitle: "def 函数、json.loads 与 try/except", aiTag: "API 容错与工具封装" },
  { chapter: 5, title: "造一个智能体", subtitle: "Class、Type Hints 与 yield 流", aiTag: "Agent 状态 / FastAPI / SSE" },
  { chapter: 6, title: "AI 调度中心", subtitle: "手写迷你 Prompt / RAG / Tool Calling", aiTag: "直通 AI 应用开发实战" },
] as const;

export const WORKSHOP_TOPIC_META: Record<
  WorkshopTopic,
  { label: string; desc: string; chapterHint: string }
> = {
  variables_fstring: {
    label: "变量与 f-string",
    desc: "动态变量存值与 Prompt 字符串模板插值",
    chapterHint: "第 1 章",
  },
  conditionals: {
    label: "if / else 条件避障",
    desc: "状态感知、条件分支与障碍绕行",
    chapterHint: "第 2 章",
  },
  loops: {
    label: "for / while 循环巡检",
    desc: "批量处理重复任务与安全停止条件",
    chapterHint: "第 2 章",
  },
  list_dict: {
    label: "List / Dict 筛选",
    desc: "字典安全读取、列表推导式与工单清洗",
    chapterHint: "第 3 章",
  },
  functions: {
    label: "def 技能函数封装",
    desc: "抽取参数化可复用函数与返回值累加",
    chapterHint: "第 4 章",
  },
  json_try_except: {
    label: "JSON + try/except 容错",
    desc: "捕获损坏数据包与超时异常防崩服",
    chapterHint: "第 4 章",
  },
};
