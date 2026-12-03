import rawLevels from "../../../backend/app/data/levels.json";
import type { LevelSpec, WorkshopTopic } from "../types/game";

export const CURRICULUM_LEVELS: LevelSpec[] = rawLevels as unknown as LevelSpec[];

export const CHAPTER_SUMMARIES = [
  {
    chapter: 1,
    title: "开口与计算",
    subtitle: "print 输出、顺序执行、算术、数字变量、+= 累加",
    aiTag: "模型输出与 Token 统计",
    tier: "零基础入门",
  },
  {
    chapter: 2,
    title: "文字与拼接",
    subtitle: "字符串、f-string、.strip()/.upper()、.replace()/.split()、多步路线",
    aiTag: "Prompt 模板与文档切片清洗",
    tier: "零基础入门",
  },
  {
    chapter: 3,
    title: "布尔与条件分支",
    subtitle: "布尔比较、if 缩进、if/else、if/elif/else、and/or/not 门禁",
    aiTag: "置信度阈值与安全护栏",
    tier: "核心语法",
  },
  {
    chapter: 4,
    title: "循环与自动化",
    subtitle: "for range、循环累加、while 探路、while+break 熔断、continue 过滤",
    aiTag: "批量处理与 Agent 循环防死锁",
    tier: "核心语法",
  },
  {
    chapter: 5,
    title: "列表与元组",
    subtitle: "正负索引、.append()、切片与 sum/max、sorted Top-2、推导式与元组解包",
    aiTag: "上下文截断与 Top-K 召回",
    tier: "数据结构",
  },
  {
    chapter: 6,
    title: "字典、集合与嵌套",
    subtitle: "dict.get()、.items()、词频统计、set 交集打分、list[dict] 筛选",
    aiTag: "BM25 词频、集合去重与 messages",
    tier: "数据结构",
  },
  {
    chapter: 7,
    title: "函数与契约校验",
    subtitle: "def 复用、return、关键字参数、多函数协作、Type Hints 契约校验",
    aiTag: "Agent 工具函数与 Pydantic 校验",
    tier: "进阶工程",
  },
  {
    chapter: 8,
    title: "异常容错与 JSON",
    subtitle: "try/except 除零、json.loads、json.dumps、超时重试降级、双层清洗",
    aiTag: "JSON 编解码与调用重试兜底",
    tier: "进阶工程",
  },
  {
    chapter: 9,
    title: "类、状态与流式",
    subtitle: "class/self、状态保护方法、SmartBot 类、yield 生成器、流式脱敏管道",
    aiTag: "有状态 Agent 与 SSE 流式中间件",
    tier: "高阶架构",
  },
  {
    chapter: 10,
    title: "AI 应用开发实战",
    subtitle: "Prompt 协议、迷你 RAG、0 分防幻觉拒答、脏 JSON 清洗、Agent 安全调度",
    aiTag: "AI 应用核心全链路闭环",
    tier: "AI 毕业实战",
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
    chapterHint: "第 4 章",
  },
  list_dict: {
    label: "List / Dict 筛选",
    desc: "字典安全读取、列表推导式与工单清洗",
    chapterHint: "第 5~6 章",
  },
  functions: {
    label: "def 技能函数封装",
    desc: "抽取参数化可复用函数与返回值累加",
    chapterHint: "第 7 章",
  },
  json_try_except: {
    label: "JSON + try/except 容错",
    desc: "捕获损坏数据包与超时异常防崩服",
    chapterHint: "第 8 章",
  },
};
