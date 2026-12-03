# 星核工坊（PyBot Quest）开发学习日志（LEARNING_LOG）

> 记录小y 和小a 从 0 打造作品集第 3 弹时踩过的真实工程坑、核心架构取舍与面试可以直接讲的硬核知识点（全大白话版）。

---

## 1. 为什么在浏览器里跑真 Python（Pyodide WebAssembly），而不是丢给后端跑？
- **痛点**：如果把玩家在网页里写的 Python 发给后端服务器用 `exec()` 执行，只要有网友写一行 `import os; os.system("rm -rf /")` 或读 `.env`，你的公网服务器当场被端掉！
- **解法**：用 **Pyodide**（把真正的 CPython 解释器编译成 WebAssembly `.wasm` 文件），直接运行在用户自己的浏览器 **Web Worker** 后台线程里——既跑的是真 Python，又对服务器 0 安全风险，而且不配 API Key 的离线模式也能完整运行！
- **国内免翻墙细节**：默认 Pyodide 从国外 CDN（jsDelivr）拉取，国内用户经常白屏。我们在 Vite 打包时用 `vite-plugin-static-copy` 把 `node_modules/pyodide/*` 拷贝到 `dist/pyodide/`，交给 FastAPI 开 GZip 压缩一起托管（从 ~13MB 压到 ~4MB 且浏览器强缓存），在国内魔搭创空间也能几秒就绪。

## 2. 怎么防止新手写一个 `while True:` 把网页彻底卡死？
- **双保险熔断设计**：
  1. **AST 语法树插桩（第一道）**：执行用户代码前，先用 Python 标准库 `ast` 扫描所有 `for`、`while`、列表推导式和生成器表达式，自动在循环头塞入一个计数器 `_pybot_tick()`；超过 `2000` 步立刻抛 `PyBotLoopLimitError`，弹出中文大白话提醒。同时拦截 `10 ** 10 ** 7` 这类超大乘方。
  2. **Web Worker 4 秒硬超时重启（第二道）**：万一遇到其他极端卡顿，前端 4 秒一到直接 `worker.terminate()` 强杀并自动重建一个干净的 Worker，页面按钮永远不会假死。

## 3. 什么是「Trace-Then-Replay（先录帧，再回放）」架构？
- **为什么不边跑 Python 边画动画**：Python 在 Worker 里跑得极快（几毫秒跑完 50 步），如果每走一步停下来等浏览器动画播完，跨线程通信极复杂，而且没办法暂停、倒退或单步看变量。
- **更聪明的做法**：Python 在沙箱里利用 `sys.settrace` 几毫秒跑完整段代码，把每一步的**行号、机器人坐标、电量、地图变化、局部变量快照**录成一份有序帧数组 `TraceFrame[]` 返回给前端。前端拿到帧数组后，想 `1x` 播、`2x` 播、`极速`、暂停、拖进度条倒回第 3 步看变量变化，全都轻而易举！

## 4. 前后端同构「单一事实源」+ AI 出题可解性门禁
- **AI 自己出游戏关卡最大的坑**：大模型经常画出一张“晶石被墙围死、机器人根本走不到”的无解图，或者给出的参考答案根本跑不通！
- **工程破局**：我们只写了一份纯 Python 的核心模拟引擎 `backend/app/engine/sim_engine.py`：
  - 前端 Vite 构建时直接把这份 `.py` 塞进 Pyodide Worker；
  - 后端 FastAPI 直接 `import` 同一份引擎，在 `POST /api/workshop/generate` 里启动**独立子进程**实测大模型生成的参考答案——只有 100% 通过严格 Pydantic 校验 + AST 安全检查 + 沙箱实测通关且步数 ≤ 120 才允许发给玩家；不合格自动重试或降级到已验算的程序化模板。

## 5. 独立安全审核帮我们抓出的 4 个真实高危漏洞（面试超加分复盘！）
项目写完后，我们专门做了一次独立分支安全审计，现场挖出并修复了 4 个教科书级实战漏洞：
1. **SPA 静态路由路径穿越**：最初 `FRONTEND_DIST / full_path` 没做 `.resolve().is_relative_to(dist_root)` 校验，用 `/%2e%2e/%2e%2e/backend/.env` 竟然能直接读到容器里的任意文件！立刻补上了严格路径归属校验与回归测试。
2. **Python 沙箱链式逃逸**：最初把原生 `re` / `json` 模块直接放进沙箱，结果竟然可以通过 `re.enum.sys.modules['os']` 或生成器帧属性 `gi_frame.f_back.f_globals` 绕过 import 白名单！我们立刻改用最小化 `SimpleNamespace` 安全包装，并禁止访问帧/私有属性与内置符号别名引用。
3. **LLM 不可信代码阻塞主事件循环**：将后端加练关验证改到了独立 `subprocess` 子进程（2.5 秒硬超时）+ `asyncio.to_thread` 异步调度，确保恶意或坏代码绝不拖垮主服务。
4. **手机端 Canvas 纵横比微拉伸**：通过真浏览器 `390×844` 截图目视检查，发现内联固定 `style.height` 覆盖了 `h-auto` 导致方格略拉长，改为 `aspectRatio + maxWidth` 后彻底保持 1:1 像素清晰度。
