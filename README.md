# 星核工坊 · PyBot Quest

> **在浏览器里运行真实 Python 的像素风星际机器人工坊闯关游戏 —— 从 0 基础玩通 Python，直通 AI 应用开发岗位能力。**

## 为什么做这个项目
- **告别传统刷题的枯燥**：把 B 站主流零基础教程（黑马/尚硅谷/小甲鱼/廖雪峰）、哈佛 CS50P 核心与 **AI 应用开发岗位实战 Python 能力**，融进 6 大章 18 个像素机器人闯关任务里。
- **浏览器内真 CPython（自托管 Pyodide WebAssembly）**：无需安装 Python、无需后端执行用户代码、无外部 CDN 卡顿，国内环境免翻墙秒开，离线模式也能 100% 玩通全部 18 关。
- **真正闭环的 AI 教学与出题工程**：
  1. **状态感知的苏格拉底 AI 导师**：读取关卡目标、玩家代码、真实报错与执行轨迹，提供 3 级递进引导（思路 → 定位 → 类比），把英文报错翻译成大白话，且带**防剧透护栏**。
  2. **AI 动态加练工坊 + 确定性可解性门禁**：针对玩家错题薄弱点生成新地图，后端在**独立子进程 Python 沙箱**里跑通参考解确认 100% 可通关才下发，彻底杜绝“AI 幻觉无解图”。
  3. **10 秒 AI 岗位对照卡**：每关通关弹出“你刚写的游戏代码 vs. 真实 AI 应用开发写法”对比卡，第 6 章更让你亲手用纯 Python 写出 **迷你 Prompt 组装器、迷你 RAG 检索器与迷你 Agent Tool Calling 调度器**！

---

## 6 大章 18 关路线图（零基础 → AI 应用开发）

| 章节 | 关卡 | 核心 Python 语法 | AI 应用开发岗位映射 |
| :--- | :--- | :--- | :--- |
| **第 1 章 · 唤醒星核** | `1-1` ~ `1-3` | 函数调用、变量、`int/str`、`f-string` | 模型参数配置与 **Prompt 动态模板插值** |
| **第 2 章 · 智能巡航** | `2-1` ~ `2-3` | `if/elif/else`、`for range`、`while + break` | 业务路由分支、批量切片与 **Agent 步数熔断** |
| **第 3 章 · 数据仓库** | `3-1` ~ `3-3` | `list`、`dict.get()`、嵌套 `list[dict]`、列表推导式 | 读写 **OpenAI/DeepSeek `messages` 与 RAG Top-K 过滤** |
| **第 4 章 · 技能与防爆** | `4-1` ~ `4-3` | `def`、`json.loads`、`try/except`、超时重试兜底 | **解析大模型畸形 JSON** + 生产级 API 重试降级 |
| **第 5 章 · 造一个智能体** | `5-1` ~ `5-3` | `class/__init__`、类型注解 Type Hints、`yield` 生成器 | **Agent 状态封装 / FastAPI Pydantic 思维 / SSE 流式底层** |
| **第 6 章 · AI 调度中心** | `6-1` ~ `6-3` | 综合实战：Prompt 协议 + 关键词打分检索 + 白名单工具分派 | **亲手实现迷你 Prompt / RAG / Agent Tool Calling 闭环** |

---

## 核心技术架构亮点

```text
Browser (React 19 + TypeScript + Tailwind v4 + CodeMirror 6 + HTML5 Canvas)
  ├── Pyodide Web Worker (/pyodide/* 自托管 WASM, 4s 超时自动重启)
  │     └── 加载单一事实源 sim_engine.py (AST 安全白名单 + 2000 步循环熔断 + sys.settrace 帧录制)
  └── Trace-Then-Replay 回放引擎 → 同步驱动 2D 像素舞台 + 代码执行行高亮 + 实时变量监视 + 8-bit 音效

FastAPI Backend (Python 3.13 + Pydantic v2 + uv, 端口 7860)
  ├── GET  /api/health              → 在线/离线模式状态
  ├── GET  /api/levels              → 18 关主线数据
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
