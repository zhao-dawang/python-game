# 星核工坊 · PyBot Quest

> **在浏览器里运行真实 Python 的像素风星际机器人工坊闯关游戏 —— 从 0 基础玩通 Python，直通 AI 应用开发岗位能力。**

## 为什么做这个项目
- **告别传统刷题的枯燥**：把 B 站主流零基础教程、哈佛 CS50P 核心与 **AI 应用开发岗位实战 Python 能力**，融进 **8 大章 30 个渐进式像素机器人闯关任务** 里；每关采用多邻国式 **「① 猜结果 → ② 找个茬 → ③ 自己写」三拍节奏**，拒绝长篇大论刷屏，并支持浏览器本地**断点续玩**。
- **浏览器内真 CPython（自托管 Pyodide WebAssembly）**：无需安装 Python、无需后端执行用户代码、无外部 CDN 卡顿，国内环境免翻墙秒开，离线模式也能 100% 玩通全部 30 关。
- **真正闭环的 AI 教学与出题工程**：
  1. **状态感知的苏格拉底 AI 导师**：读取关卡目标、玩家代码、真实报错与执行轨迹，提供 3 级递进引导（思路 → 定位 → 类比），把英文报错翻译成大白话，且带**防剧透护栏**。
  2. **AI 动态加练工坊 + 确定性可解性门禁**：针对玩家错题薄弱点生成新地图，后端在**独立子进程 Python 沙箱**里跑通参考解确认 100% 可通关才下发，彻底杜绝“AI 幻觉无解图”。
  3. **10 秒 AI 岗位对照卡**：每关通关弹出“你刚写的游戏代码 vs. 真实 AI 应用开发写法”对比卡，第 8 章更让你亲手用纯 Python 写出 **Prompt 协议构造器、迷你 RAG 检索器、0 分防幻觉拒答门禁与迷你 Agent 安全调度器**！

---

## 8 大章 30 关渐进路线图（零基础 → AI 应用开发）

| 章节 | 难度层级 | 关卡 | 核心 Python 语法 | AI 应用开发岗位映射 |
| :--- | :--- | :--- | :--- | :--- |
| **第 1 章 · 开口与计算** | 零基础入门 | `1-1` ~ `1-4` | `print()`、加减法、数字变量、`+=` 累加 | 调模型看输出与 Token 累计统计 |
| **第 2 章 · 文字与拼接** | 零基础入门 | `2-1` ~ `2-4` | 字符串、`f-string`、`.strip()/.upper()`、多步路线 | **Prompt 动态模板与用户输入清洗** |
| **第 3 章 · 判断与循环** | 核心语法 | `3-1` ~ `3-4` | `if` 缩进、`if/elif/else`、`for range`、`while + break` | 业务路由分流与 **Agent 循环防死锁熔断** |
| **第 4 章 · 列表与字典** | 核心语法 | `4-1` ~ `4-4` | `list.append`、`sorted`+切片 Top-2、`dict.get()`、推导式 | **RAG Top-K 召回与 OpenAI `messages` 结构** |
| **第 5 章 · 函数与契约校验** | 进阶工程 | `5-1` ~ `5-4` | `def`、`return`+默认参数、多函数协作、Type Hints + `isinstance` | **Agent 工具函数封装与 Pydantic 校验思维** |
| **第 6 章 · 容错与工程稳定性** | 进阶工程 | `6-1` ~ `6-3` | `json.loads`、`try/except`、超时重试降级、抗干扰双层清洗 | **解析大模型畸形 JSON** + 生产级 API 重试兜底 |
| **第 7 章 · 面向对象与流式** | 高阶架构 | `7-1` ~ `7-3` | `class/__init__/self`、有状态 `SmartBot`、`yield` 生成器 | **有状态 Agent 封装与 SSE 流式打字机底层** |
| **第 8 章 · AI 应用开发实战** | AI 实战大关 | `8-1` ~ `8-4` | Prompt 协议、迷你 RAG 检索、0 分拒答门禁、Agent 安全调度 | **端到端迷你 Prompt / RAG / Agent 工程闭环** |

---

## 核心技术架构亮点

```text
Browser (React 19 + TypeScript + Tailwind v4 + CodeMirror 6 + HTML5 Canvas)
  ├── Pyodide Web Worker (/pyodide/* 自托管 WASM, 4s 超时自动重启)
  │     └── 加载单一事实源 sim_engine.py (AST 安全白名单 + 2000 步循环熔断 + sys.settrace 帧录制)
  └── Trace-Then-Replay 回放引擎 → 同步驱动 2D 像素舞台 + 代码执行行高亮 + 实时变量监视 + 8-bit 音效

FastAPI Backend (Python 3.13 + Pydantic v2 + uv, 端口 7860)
  ├── GET  /api/health              → 在线/离线模式状态
  ├── GET  /api/levels              → 30 关主线数据
  ├── POST /api/mentor/hint         → SSE 苏格拉底 AI 导师（在线 LLM + 离线规则中文导师 + 防剧透护栏）
  ├── POST /api/workshop/generate   → AI 动态加练工坊（Pydantic 严格校验 + 子进程 sim_engine 可解性门禁）
  └── Static + GZip                 → 托管前端与自托管 Pyodide WASM（防路径穿越校验）
```

---

## 本地启动与验证

### 1. 环境准备
- Python `>=3.13` + `uv`
- Node.js `>=22` + `pnpm`
- （可选）复制 `.env.example` 为 `.env` 填入 `AI_API_KEY` 解锁在线大模型导师与 AI 现场出图；**不填也能 100% 离线演示游玩**。

### 2. 运行后端与测试
```powershell
cd backend
uv sync
uv run pytest -v
uv run uvicorn app.main:app --host 127.0.0.1 --port 7860
```

### 3. 运行前端与构建
```powershell
cd frontend
pnpm install
pnpm typecheck
pnpm test
pnpm build
```
构建完成后，访问 `http://127.0.0.1:7860` 即可体验完整单服务版（含自托管 Pyodide）。

### 4. Docker 单容器部署（适配魔搭创空间端口 7860）
```bash
docker build -t pybot-quest .
docker run -p 7860:7860 -e AI_API_KEY=your_key_optional pybot-quest
```
