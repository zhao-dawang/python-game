import rawLevels from "../../../backend/app/data/levels.json";
import type { LevelSpec, WorkshopTopic } from "../types/game";

export const CURRICULUM_LEVELS: LevelSpec[] = rawLevels as unknown as LevelSpec[];

export const CHAPTER_SUMMARIES = [
  { chapter: 1, title: "开口与计算", subtitle: "print 输出、加减法、数字变量", aiTag: "调模型看输出与参数" },
  { chapter: 2, title: "文字与拼接", subtitle: "字符串、f-string 模板、路线拆解", aiTag: "Prompt 动态模板" },
  { chapter: 3, title: "判断与循环", subtitle: "if 缩进、if/else 绕障、for 循环", aiTag: "路由兜底与批处理" },
  { chapter: 4, title: "列表与字典", subtitle: "list 遍历、dict.get()、list[dict]", aiTag: "LLM messages & JSON" },
  { chapter: 5, title: "函数、防爆与类", subtitle: "def 复用、try/except 容错、class", aiTag: "Agent 工具与防崩服" },
  { chapter: 6, title: "直通 AI 应用开发", subtitle: "迷你 Prompt / RAG / Agent 调度", aiTag: "AI 开发核心三件套" },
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
