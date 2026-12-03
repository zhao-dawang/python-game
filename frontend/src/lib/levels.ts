import rawLevels from "../../../backend/app/data/levels.json";
import type { LevelSpec, WorkshopTopic } from "../types/game";

export const CURRICULUM_LEVELS: LevelSpec[] = rawLevels as unknown as LevelSpec[];

export const CHAPTER_SUMMARIES = [
  {
    chapter: 1,
    title: "开口与计算",
    subtitle: "print 输出、算术、数字变量、+= 累加",
    aiTag: "模型输出与 Token 统计",
    tier: "零基础入门",
  },
  {
    chapter: 2,
    title: "文字与拼接",
    subtitle: "字符串、f-string 模板、.strip()/.upper()、路线拆解",
    aiTag: "Prompt 动态模板与清洗",
    tier: "零基础入门",
  },
  {
    chapter: 3,
    title: "判断与循环",
    subtitle: "if 缩进、if/elif/else、for range、while+break 熔断",
    aiTag: "路由分流与循环防死锁",
    tier: "核心语法",
  },
  {
    chapter: 4,
    title: "列表与字典",
    subtitle: "list.append、sorted+切片 Top-2、dict.get、推导式",
    aiTag: "Top-K 召回与 LLM messages",
    tier: "核心语法",
  },
  {
    chapter: 5,
    title: "函数与契约校验",
    subtitle: "def 复用、return+默认参数、多函数协作、Type Hints 校验",
    aiTag: "Agent 工具函数与参数校验",
    tier: "进阶工程",
  },
  {
    chapter: 6,
    title: "容错与工程稳定性",
    subtitle: "json.loads + try/except、超时重试降级、抗干扰双层清洗",
    aiTag: "JSON 解析与调用重试兜底",
    tier: "进阶工程",
  },
  {
    chapter: 7,
    title: "面向对象与流式",
    subtitle: "class/self 封装、SmartBot 有状态智能体、yield 生成器流",
    aiTag: "有状态 Agent 与 SSE 流式",
    tier: "高阶架构",
  },
  {
    chapter: 8,
    title: "AI 应用开发实战",
    subtitle: "Prompt 构造、迷你 RAG、0 分防幻觉拒答、Agent 安全调度",
    aiTag: "AI 应用核心全链路",
    tier: "AI 实战大关",
  },
] as const;

export const WORKSHOP_TOPIC_META: Record<
  WorkshopTopic,
  { label: string; desc: string; chapterHint: string }
> = {
  variables_fstring: {
    label: "变量与 f-string",
    desc: "动态变量存值与 Prompt 字符串模板插值",
    chapterHint: "第 1~2 章",
  },
  conditionals: {
    label: "if / else 条件避障",
    desc: "状态感知、条件分支与障碍绕行",
    chapterHint: "第 3 章",
  },
  loops: {
    label: "for / while 循环巡检",
    desc: "批量处理重复任务与安全停止条件",
    chapterHint: "第 3 章",
  },
  list_dict: {
    label: "List / Dict 筛选",
    desc: "字典安全读取、列表推导式与工单清洗",
    chapterHint: "第 4 章",
  },
  functions: {
    label: "def 技能函数封装",
    desc: "抽取参数化可复用函数与返回值累加",
    chapterHint: "第 5 章",
  },
  json_try_except: {
    label: "JSON + try/except 容错",
    desc: "捕获损坏数据包与超时异常防崩服",
    chapterHint: "第 6 章",
  },
};
