# PyBot Quest（星核工坊）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **星核工坊（PyBot Quest）**, a warm retro pixel-art browser Python learning game (self-hosted Pyodide WASM + Trace-Then-Replay 2D Canvas + 6-chapter/18-level zero-to-AI-dev curriculum + Socratic AI Mentor + Solvability-Verified AI Dynamic Workshop) ready for GitHub and ModelScope Studio Docker deployment.

**Architecture:** Single-source-of-truth pure Python simulation & AST grading engine (`backend/app/engine/sim_engine.py`) and 18-level curriculum (`backend/app/data/levels.json`) shared directly by both the frontend Pyodide Web Worker (imported via Vite `?raw`/JSON at build time, zero drift) and the FastAPI backend (used to deterministically verify AI-generated workshop levels). Execution follows a Trace-Then-Replay architecture: Python runs once inside a sandboxed Web Worker (with AST loop-tick guard + 4s worker timeout), returning immutable `TraceFrame[]` that synchronously drive the HTML5 Canvas pixel sprites, CodeMirror 6 active-line highlight, and live variable inspector.

**Tech Stack:** Python 3.13, FastAPI, Pydantic v2, `openai` SDK, `uv`, `pytest`; React 19, TypeScript, Vite 6, Tailwind CSS v4, CodeMirror 6, self-hosted `pyodide` + `vite-plugin-static-copy`, HTML5 Canvas, Web Audio API, Vitest, `pnpm`; two-stage single-container Docker (port `7860`).

**Spec:** [2026-12-03-pybot-quest-design.md](file:///D:/agent.deepseek/Gemini/AI应用开发/pybot-quest/docs/superpowers/specs/2026-12-03-pybot-quest-design.md)

## Global Constraints

- Frontend package manager MUST be `pnpm` (never `npm` on Windows PowerShell).
- Backend package manager MUST be `uv` (`uv sync`, `uv run pytest`, `uv run uvicorn`) on Python `>=3.13`.
- Self-hosted Pyodide ONLY: copy `node_modules/pyodide/*` to `dist/pyodide/` via `vite-plugin-static-copy`; zero external CDN dependency for domestic ModelScope users; FastAPI serves static assets with `GZipMiddleware`.
- Dual infinite-loop protection: AST tick guard (`2000` ticks / `300` actions max) + JS Web Worker `4000ms` hard timeout with automatic worker respawn.
- Offline demo mode (`AI_API_KEY` unset) MUST be 100% playable: real browser Python, all 18 levels, rule-based SSE Socratic mentor, and verified procedural AI Workshop templates.
- Zero secrets in Git/docs: API keys only in `.env` (gitignored); provide `.env.example`.
- Single-container Docker exposes port `7860`; desktop (`1440×900`) and mobile (`390×844`) must have 0 console errors and 0 horizontal overflow.

## Review Focus

1. **Infinite loop / runaway recursion or huge memory expression** (`while True: pass`, `def f(): f()`, `10 ** 10 ** 7`): AST tick guard catches loop hangs (`PyBotLoopLimitError`), recursion raises friendly error, and Worker 4s timeout terminates & respawns Worker so UI never freezes.
2. **Dangerous code / sandbox escape attempts** (`import os`, `__import__('os')`, `open('/etc/passwd')`, `eval(...)`, `exec(...)`): AST import/call whitelist rejects before execution in both frontend Pyodide and backend workshop verifier with a friendly Chinese message.
3. **Unserializable or huge local variables in `sys.settrace`** (cyclic lists, generator objects, 100k-char strings, custom class instances): snapshot serializer safely truncates values (`<=120` chars) and caps variable count (`<=16`) without raising exceptions during tracing.
4. **AI-generated unsolvable or malformed workshop levels** (crystal behind walls, out-of-bounds bot start, broken `referenceSolution`, invalid JSON): `verify_generated_level()` rejects 100% of bad candidates, retries once online, and cleanly falls back to a verified procedural template with honest `source` tag.
5. **Pyodide slow cold-start or missing `localStorage`/corrupted save JSON**: UI displays non-blocking Python engine readiness state, guards `Run` cleanly until ready, and safely recovers from malformed `localStorage` JSON without white-screening.

---

## File Structure Map

```text
pybot-quest/
├── .gitignore
├── .dockerignore
├── .env.example
├── Dockerfile
├── README.md
├── LEARNING_LOG.md
├── .github/workflows/ci.yml
├── docs/superpowers/
│   ├── specs/2026-12-03-pybot-quest-design.md
│   └── plans/2026-12-03-pybot-quest.md
├── backend/
│   ├── pyproject.toml
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   ├── schemas.py
│   │   ├── main.py
│   │   ├── data/
│   │   │   └── levels.json
│   │   ├── engine/
│   │   │   ├── __init__.py
│   │   │   └── sim_engine.py
│   │   └── services/
│   │       ├── __init__.py
│   │       ├── mentor.py
│   │       └── workshop.py
│   └── tests/
│       ├── test_sim_engine.py
│       ├── test_levels_curriculum.py
│       ├── test_mentor.py
│       ├── test_workshop.py
│       └── test_api.py
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── vitest.config.ts
    ├── index.html
    └── src/
        ├── main.tsx
        ├── index.css
        ├── vite-env.d.ts
        ├── types/game.ts
        ├── engine/
        │   ├── pyodide.worker.ts
        │   ├── pythonRunner.ts
        │   └── playback.ts
        ├── lib/
        │   ├── levels.ts
        │   ├── storage.ts
        │   ├── sound.ts
        │   └── api.ts
        ├── components/
        │   ├── PixelStage.tsx
        │   ├── CodeEditor.tsx
        │   ├── MentorDock.tsx
        │   ├── WorkshopModal.tsx
        │   ├── VictoryModal.tsx
        │   ├── SkillTreeDrawer.tsx
        │   └── LevelSelector.tsx
        └── App.tsx
```

---

### Task 1: Project Scaffold & Canonical Python Simulation Engine (`sim_engine.py`)

**Files:**
- Create: `pybot-quest/.gitignore`, `pybot-quest/.env.example`, `pybot-quest/backend/pyproject.toml`
- Create: `pybot-quest/backend/app/__init__.py`, `pybot-quest/backend/app/engine/__init__.py`, `pybot-quest/backend/app/engine/sim_engine.py`
- Test: `pybot-quest/backend/tests/test_sim_engine.py`

**Interfaces:**
- Produces (in `backend/app/engine/sim_engine.py`, pure Python stdlib ONLY so it runs identically in CPython 3.13 & Pyodide):
  - `validate_and_instrument_code(code: str, max_ticks: int = 2000) -> tuple[ast.Module, dict[str, bool]]` (returns instrumented AST + detected syntax badges: `has_for`, `has_while`, `has_if`, `has_fstring`, `has_listcomp`, `has_def`, `has_try_except`, `has_class`, `has_type_hints`, `has_yield`)
  - `translate_python_error(exc_type: str, message: str, lineno: int | None = None) -> dict[str, Any]` (`{ type, raw_message, friendly_zh, lineno, error_topic }`)
  - `run_level(level: dict[str, Any], user_code: str, max_ticks: int = 2000, max_actions: int = 300, max_frames: int = 400) -> dict[str, Any]`
    - Return shape: `{ ok: bool, passed: bool, stars: int, star_tip: str, syntax_badges: dict[str, bool], checks: list[{ id, label, passed }], frames: list[TraceFrame], final_state: dict, stdout: list[str], error: dict | None }`
    - `TraceFrame`: `{ step: int, line: int, action: str, bot: { x, y, dir, energy, collected, repaired }, world_delta: dict | None, locals: dict[str, str], stdout: str | None, speech: str | None }`
    - Supported Bot/Workshop globals inside user code: `move(steps=1)`, `turn_left()`, `turn_right()`, `front_is_clear()`, `scan()`, `scan_all()`, `collect()`, `repair()`, `charge()`, `say(text)`, `get_pos()`, `get_energy()`, `get_stock()`, `deliver(item, count=1)`, `get_orders()`, `submit_orders(items)`, `get_signal_packets()`, `read_sensor(beacon_id)`, `get_crates()`, `route_crate(crate_id, accepted)`, `stream_report(gen)`, `get_manual_docs()`, `submit_prompt(messages)`, `execute_tool_plan(plan)`

- [ ] **Step 1: Initialize `pybot-quest` git repo, `.gitignore`, `.env.example`, and `backend/pyproject.toml`**

Create `backend/pyproject.toml` with Python `>=3.13`, `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `httpx`, `openai`, and dev group `pytest`, `pytest-asyncio`. Run `uv sync` in `pybot-quest/backend`.

- [ ] **Step 2: Write failing tests in `backend/tests/test_sim_engine.py`**

```python
from app.engine.sim_engine import run_level

def test_basic_move_collect_pass_and_trace():
    level = {
        "id": "t-1",
        "grid": {"width": 4, "height": 3, "walls": [[2, 0]]},
        "botStart": {"x": 0, "y": 1, "dir": "E", "energy": 100},
        "entities": {"crystals": [{"id": "c1", "x": 2, "y": 1, "energy": 50}]},
        "goals": [{"id": "g1", "type": "collect_all", "label": "采集全部晶石"}],
        "starRule": {"requiredBadge": "has_for", "tip": "用 for 循环拿满 3 星"},
    }
    res_no_for = run_level(level, "move()\nmove()\ncollect()\n")
    assert res_no_for["ok"] is True
    assert res_no_for["passed"] is True
    assert res_no_for["stars"] == 2
    assert len(res_no_for["frames"]) >= 3

    res_with_for = run_level(level, "for _ in range(2):\n    move()\ncollect()\n")
    assert res_with_for["passed"] is True
    assert res_with_for["stars"] == 3

def test_infinite_loop_and_sandbox_escape_blocked():
    level = {
        "id": "t-2",
        "grid": {"width": 3, "height": 3, "walls": []},
        "botStart": {"x": 0, "y": 0, "dir": "E", "energy": 100},
        "entities": {},
        "goals": [{"id": "g1", "type": "reach", "x": 2, "y": 0, "label": "到达终点"}],
    }
    loop_res = run_level(level, "while True:\n    pass\n", max_ticks=200)
    assert loop_res["ok"] is False
    assert loop_res["error"]["type"] == "PyBotLoopLimitError"
    assert "死循环" in loop_res["error"]["friendly_zh"]

    for bad_code in ["import os\n", "__import__('os')\n", "open('x')\n", "eval('1+1')\n"]:
        bad_res = run_level(level, bad_code)
        assert bad_res["ok"] is False
        assert bad_res["error"]["type"] == "PyBotSecurityError"

def test_locals_truncation_handles_cyclic_and_huge_values():
    level = {
        "id": "t-3",
        "grid": {"width": 3, "height": 3, "walls": []},
        "botStart": {"x": 0, "y": 0, "dir": "E", "energy": 100},
        "entities": {},
        "goals": [{"id": "g1", "type": "reach", "x": 1, "y": 0, "label": "前进一格"}],
    }
    code = "a = []\na.append(a)\nbig = 'x' * 5000\nmove()\n"
    res = run_level(level, code)
    assert res["ok"] is True
    assert res["passed"] is True
    last_locals = res["frames"][-1]["locals"]
    assert len(last_locals["big"]) <= 125

def test_scenario_apis_sensor_retry_crates_stream_and_tools():
    # Exercises Ch4-6 deterministic scenario payloads (flaky beacon, crates, yield stream, tool plan)
    ...
```

- [ ] **Step 3: Run pytest to verify failure**

Run: `uv run pytest tests/test_sim_engine.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'app.engine.sim_engine'`)

- [ ] **Step 4: Implement `backend/app/engine/sim_engine.py`**

Pure Python stdlib implementation: AST security & badge visitor, loop-tick transformer, world state & deterministic Ch1–6 scenario APIs, `<user_code>`-scoped `sys.settrace` with safe repr truncation (`<=120` chars, `<=16` vars), declarative goal evaluator, 1–3 star calculator, and plain-Chinese error translator.

- [ ] **Step 5: Run tests to verify pass and commit**

Run: `uv run pytest tests/test_sim_engine.py -v`
Expected: All PASS.

---

### Task 2: Complete 6-Chapter 18-Level Curriculum (`levels.json`)

**Files:**
- Create: `pybot-quest/backend/app/data/levels.json`
- Test: `pybot-quest/backend/tests/test_levels_curriculum.py`

**Interfaces:**
- Consumes: `app.engine.sim_engine.run_level`
- Produces: `backend/app/data/levels.json` containing 18 level objects (`1-1`..`1-3`, `2-1`..`2-3`, `3-1`..`3-3`, `4-1`..`4-3`, `5-1`..`5-3`, `6-1`..`6-3`) with fields: `id`, `chapter`, `chapterTitle`, `order`, `title`, `story`, `topic`, `concepts`, `grid`, `botStart`, `entities`, `scenarioData`, `starterCode`, `referenceSolution`, `goals`, `starRule`, `syntaxCard` (`{ title, plainZh, snippet }`), `offlineHints` (`{ lv1, lv2, lv3 }`), `aiMappingCard` (`{ title, gameCode, realAiCode, takeaway }`), `quickSnippets`.

- [ ] **Step 1: Write failing tests in `backend/tests/test_levels_curriculum.py`**

```python
import json
from pathlib import Path
from app.engine.sim_engine import run_level

LEVELS_PATH = Path(__file__).resolve().parents[1] / "app" / "data" / "levels.json"

def test_all_18_levels_exist_and_have_required_curriculum_metadata():
    levels = json.loads(LEVELS_PATH.read_text(encoding="utf-8"))
    assert len(levels) == 18
    ids = [lv["id"] for lv in levels]
    expected_ids = [f"{c}-{n}" for c in range(1, 7) for n in range(1, 4)]
    assert ids == expected_ids
    for lv in levels:
        assert lv["syntaxCard"]["plainZh"]
        assert lv["aiMappingCard"]["realAiCode"]
        assert lv["offlineHints"]["lv1"] and lv["offlineHints"]["lv2"] and lv["offlineHints"]["lv3"]

def test_every_reference_solution_earns_3_stars_and_starter_does_not_pass():
    levels = json.loads(LEVELS_PATH.read_text(encoding="utf-8"))
    for lv in levels:
        ref = run_level(lv, lv["referenceSolution"])
        assert ref["ok"] is True, f"{lv['id']} failed: {ref['error']}"
        assert ref["passed"] is True, f"{lv['id']} checks failed: {ref['checks']}"
        assert ref["stars"] == 3, f"{lv['id']} got {ref['stars']} stars: {ref['star_tip']}"

        starter = run_level(lv, lv["starterCode"])
        assert starter["passed"] is False, f"{lv['id']} starterCode unexpectedly passed"
```

- [ ] **Step 2: Run test to verify failure**

Run: `uv run pytest tests/test_levels_curriculum.py -v`
Expected: FAIL (`FileNotFoundError`)

- [ ] **Step 3: Author all 18 handcrafted levels in `backend/app/data/levels.json`**

Craft each chapter's 3 levels strictly matching Section 4 of the design spec, ensuring every level produces crisp, satisfying visual animations on the 2D Pixel Workshop Canvas (including Ch 4–6 beacons, crates, streaming console, RAG manual repair, and Tool Calling execution).

- [ ] **Step 4: Run test to verify all 18 levels pass with 3 stars**

Run: `uv run pytest tests/test_levels_curriculum.py -v`
Expected: PASS (18/18 reference solutions = 3 stars, 18/18 starter codes = not passed).

---

### Task 3: Socratic AI Mentor Service (`backend/app/services/mentor.py`)

**Files:**
- Create: `pybot-quest/backend/app/config.py`, `pybot-quest/backend/app/schemas.py`
- Create: `pybot-quest/backend/app/services/__init__.py`, `pybot-quest/backend/app/services/mentor.py`
- Test: `pybot-quest/backend/tests/test_mentor.py`

**Interfaces:**
- Consumes: `backend/app/data/levels.json`, `app.config.Settings`
- Produces:
  - `MentorHintRequest` (Pydantic): `{ level_id, level_title, objective, concepts, user_code, error_type?, error_message?, error_line?, trace_summary?, hint_level: 1|2|3, question?, offline_hints? }`
  - `MentorService.stream_hint(req: MentorHintRequest) -> AsyncIterator[str]` (yields SSE-formatted `data: {"type":"delta"|"done","content":...}\n\n` events)
  - `redact_spoiler_if_needed(reply: str, reference_solution: str) -> str`

- [ ] **Step 1: Write failing tests in `backend/tests/test_mentor.py`**

Tests cover:
- Offline Lv.1 / Lv.2 / Lv.3 responses include error diagnosis for `IndentationError` / `KeyError` / `PyBotLoopLimitError` and never leak `referenceSolution`.
- `redact_spoiler_if_needed()` catches and softens replies containing exact multi-line reference solution blocks.
- Mocked online OpenAI-compatible async stream emits `delta` chunks followed by `done`.

- [ ] **Step 2: Run test to verify failure**

Run: `uv run pytest tests/test_mentor.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `config.py`, `schemas.py`, and `services/mentor.py`**

Support `AI_API_KEY`, `AI_BASE_URL` (default DeepSeek-compatible), `AI_MODEL` via `pydantic-settings`; clean offline rule+error-aware Socratic generator + online OpenAI streaming client + anti-spoiler check.

- [ ] **Step 4: Run test to verify pass**

Run: `uv run pytest tests/test_mentor.py -v`
Expected: PASS.

---

### Task 4: AI Dynamic Workshop Generator + Deterministic Solvability Gate (`backend/app/services/workshop.py`)

**Files:**
- Create: `pybot-quest/backend/app/services/workshop.py`
- Test: `pybot-quest/backend/tests/test_workshop.py`

**Interfaces:**
- Consumes: `app.engine.sim_engine.run_level`, `app.config.Settings`, `app.schemas`
- Produces:
  - `WORKSHOP_TOPICS = ("variables_fstring", "conditionals", "loops", "list_dict", "functions", "json_try_except")`
  - `WorkshopGenerateRequest`: `{ topic: Literal[...], difficulty: Literal["easy", "normal"], theme_hint: str | None = None }`
  - `verify_generated_level(candidate: dict[str, Any]) -> tuple[bool, str]`
  - `WorkshopService.generate_level(req: WorkshopGenerateRequest) -> WorkshopGenerateResponse` (`{ level, source: "ai_generated" | "procedural_fallback", verification: { verified: True, action_steps: int, stars: int } }`)

- [ ] **Step 1: Write failing tests in `backend/tests/test_workshop.py`**

Tests cover:
- All 6 topics × 2 difficulties generate valid levels in offline mode and pass `verify_generated_level()`.
- Adversarial unsolvable map (crystal boxed in by walls), out-of-bounds grid (`12×12`), dangerous `import os` in `referenceSolution`, and wrong `referenceSolution` are 100% rejected by `verify_generated_level()`.
- Online mock returning an unsolvable map triggers retry; double failure cleanly falls back to verified procedural template with `source == "procedural_fallback"`.

- [ ] **Step 2: Run test to verify failure**

Run: `uv run pytest tests/test_workshop.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `backend/app/services/workshop.py`**

Implement strict grid/entity schema checks (`5×5`..`8×8`), `sim_engine.run_level()` solvability gate (`passed == True`, `action_steps <= 120`), rich randomized procedural templates for all 6 topics, and online LLM JSON generation with 1 retry + verified fallback.

- [ ] **Step 4: Run test to verify pass**

Run: `uv run pytest tests/test_workshop.py -v`
Expected: PASS.

---

### Task 5: FastAPI Application & Static/Pyodide Serving (`backend/app/main.py`)

**Files:**
- Create: `pybot-quest/backend/app/main.py`
- Test: `pybot-quest/backend/tests/test_api.py`

**Interfaces:**
- Consumes: `app.config`, `app.schemas`, `app.services.mentor.MentorService`, `app.services.workshop.WorkshopService`, `backend/app/data/levels.json`
- Produces HTTP API:
  - `GET /api/health` → `{ status: "ok", ai_mode: "online"|"offline", model: str, levels_count: 18 }`
  - `GET /api/levels` → `{ levels: list[Level] }`
  - `POST /api/mentor/hint` → `StreamingResponse(..., media_type="text/event-stream")`
  - `POST /api/workshop/generate` → `WorkshopGenerateResponse`
  - Static mount for `frontend/dist` (including `/pyodide/` with `application/wasm` MIME registration and `GZipMiddleware(minimum_size=500)`).

- [ ] **Step 1: Write failing tests in `backend/tests/test_api.py`**

Use `fastapi.testclient.TestClient` to test `/api/health`, `/api/levels` (length 18), `/api/mentor/hint` SSE stream, `/api/workshop/generate` (valid + invalid topic 422).

- [ ] **Step 2: Run test to verify failure**

Run: `uv run pytest tests/test_api.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `backend/app/main.py`**

Register `mimetypes.add_type("application/wasm", ".wasm")`, add `GZipMiddleware`, mount CORS for local Vite dev, wire endpoints and SPA static fallback.

- [ ] **Step 4: Run full backend test suite**

Run: `uv run pytest -v`
Expected: All backend tests PASS (0 warnings, 0 failures).

---

### Task 6: Frontend Scaffold, Self-Hosted Pyodide Worker & Core Engine Modules

**Files:**
- Create: `pybot-quest/frontend/package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/vite-env.d.ts`, `src/index.css`, `src/main.tsx`
- Create: `src/types/game.ts`, `src/lib/levels.ts`, `src/lib/storage.ts`, `src/lib/sound.ts`, `src/lib/api.ts`
- Create: `src/engine/pyodide.worker.ts`, `src/engine/pythonRunner.ts`, `src/engine/playback.ts`
- Test: `src/engine/playback.test.ts`, `src/lib/storage.test.ts`, `src/engine/pythonRunner.test.ts`

**Interfaces:**
- Consumes: `../../../backend/app/engine/sim_engine.py?raw`, `../../../backend/app/data/levels.json`, FastAPI `/api/*`
- Produces:
  - `PythonRunner` class (`init()`, `run(level, code, timeoutMs = 4000): Promise<RunResult>`, `dispose()`, `onStatusChange`)
  - `playbackReducer(state, action)` (`LOAD_RESULT`, `PLAY`, `PAUSE`, `STEP_NEXT`, `STEP_PREV`, `SEEK`, `SET_SPEED`, `RESET`)
  - `loadProgress()`, `saveLevelResult()`, `saveDraftCode()`, `recordMistakeTopic()`, `getRecommendedWeakTopic()`, `exportProgressJson()`, `importProgressJson()`
  - `playSfx(kind: "move"|"collect"|"repair"|"error"|"win", enabled: boolean)`
  - `fetchHealth()`, `streamMentorHint(req, onDelta, signal)`, `generateWorkshopLevel(req)`

- [ ] **Step 1: Initialize `frontend/` dependencies via `pnpm`**

Install `react`, `react-dom`, `lucide-react`, `pyodide`, `@codemirror/view`, `@codemirror/state`, `@codemirror/lang-python`, `@codemirror/language`, `@codemirror/commands`, `@lezer/highlight`; devDeps: `vite`, `@vitejs/plugin-react`, `vite-plugin-static-copy`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`.
Configure `vite.config.ts` with `viteStaticCopy` copying `node_modules/pyodide/*` to `pyodide/`, plus dev proxy `/api` → `http://127.0.0.1:8000` and dev middleware serving `/pyodide/` from `node_modules/pyodide/` so local `vite dev` also loads self-hosted Pyodide cleanly!

- [ ] **Step 2: Write failing unit tests for `playback.ts`, `storage.ts`, and `pythonRunner.ts`**

Test playback step/seek/pause clamping, `localStorage` corruption recovery (`"{broken json"` does not crash), weak-topic recommendation ranking, and `PythonRunner` 4s timeout terminating + respawning worker with friendly Chinese timeout error.

- [ ] **Step 3: Run vitest to verify failure**

Run: `pnpm test`
Expected: FAIL

- [ ] **Step 4: Implement core types, Pyodide worker/runner, playback reducer, storage, sound, and API client**

- [ ] **Step 5: Run `pnpm typecheck` and `pnpm test`**

Expected: 0 TS errors, all unit tests PASS.

---

### Task 7: Retro Pixel Workshop Canvas, CodeMirror 6 Editor & Full Game Workbench UI

**Files:**
- Create: `src/components/PixelStage.tsx`, `src/components/CodeEditor.tsx`, `src/components/MentorDock.tsx`, `src/components/WorkshopModal.tsx`, `src/components/VictoryModal.tsx`, `src/components/SkillTreeDrawer.tsx`, `src/components/LevelSelector.tsx`
- Create: `src/App.tsx`
- Test: `src/App.test.tsx`

**Interfaces:**
- Consumes: Task 6 `types/game.ts`, `engine/pythonRunner.ts`, `engine/playback.ts`, `lib/levels.ts`, `lib/storage.ts`, `lib/sound.ts`, `lib/api.ts`
- Produces: Complete playable Warm Sunlit Retro Pixel Workshop web app (`1440×900` desktop two-pane + `390×844` mobile tabbed compact view).

- [ ] **Step 1: Write failing component/integration tests in `src/App.test.tsx`**

Verify: renders Level `1-1` mission & syntax card toggle, quick snippet insertion updates editor, playback controls render, victory modal shows 10-second AI job mapping card, workshop modal opens and renders 6 topics, mentor drawer triggers Lv.1 hint stream.

- [ ] **Step 2: Implement Warm Retro Pixel Workshop styling (`src/index.css`) and all UI components**

- `PixelStage.tsx`: DPR-scaled HTML5 Canvas pixel-art renderer (`imageSmoothingEnabled = false`) drawing grid tiles, glowing crystals, sparking broken circuit nodes, laser/wall hazards, signal beacons, conveyor crates, charging pads, 4-direction animated PyBot with antenna LED & floating speech bubbles, plus coordinate toggle.
- `CodeEditor.tsx`: CodeMirror 6 Python editor with synchronized active execution-line highlight decoration, `Ctrl+Enter` shortcut, and beginner quick-insert chips.
- `MentorDock.tsx`: Collapsible Socratic AI Mentor drawer (Lv.1 / Lv.2 / Lv.3 + free question + live SSE output).
- `WorkshopModal.tsx`: AI Dynamic Practice Workshop with auto-recommended weak topic badge, topic/difficulty picker, live verified-badge display, and one-click "载入工坊开始挑战".
- `VictoryModal.tsx`: 1–3 star celebration + **「10 秒 AI 岗位对照卡」** side-by-side comparison + next level / AI workshop buttons.
- `SkillTreeDrawer.tsx` & `LevelSelector.tsx`: 6-chapter mastery tracker + JSON export/import backup.
- `App.tsx`: Desktop two-pane & mobile responsive layout, live variable inspector + stdout + plain-Chinese error banner, Python engine warm-up status pill.

- [ ] **Step 3: Run `pnpm typecheck`, `pnpm test`, and `pnpm build`**

Verify `dist/pyodide/pyodide.asm.wasm` exists in build output and all checks pass with 0 errors.

---

### Task 8: Single-Container Docker, GitHub CI, Documentation & Dual-Viewport Browser Verification

**Files:**
- Create: `pybot-quest/Dockerfile`, `pybot-quest/.dockerignore`, `pybot-quest/.github/workflows/ci.yml`
- Create: `pybot-quest/README.md`, `pybot-quest/LEARNING_LOG.md`
- Modify: `d:\agent.deepseek\Gemini\AI应用开发\PROJECT_STATUS.md`

- [ ] **Step 1: Create `Dockerfile`, `.dockerignore`, and `.github/workflows/ci.yml`**

Two-stage Docker (Node 22 Alpine + `pnpm` copying `backend/app/engine/sim_engine.py` & `backend/app/data/levels.json` for single-source frontend build → Python 3.13-slim + `uv` serving port `7860`). CI runs backend `uv run pytest -v` and frontend `pnpm typecheck && pnpm test && pnpm build`.

- [ ] **Step 2: Run full automated test suites**

Run:
- `cd pybot-quest/backend && uv run pytest -v`
- `cd pybot-quest/frontend && pnpm typecheck && pnpm test && pnpm build`

- [ ] **Step 3: Live local full-stack + real browser verification (Desktop `1440×900` & Mobile `390×844`)**

Start `uv run uvicorn app.main:app --port 7860` serving the built frontend + self-hosted Pyodide, then verify via browser subagent:
1. Page loads cleanly with 0 console errors and Pyodide transitions to ready from self-hosted `/pyodide/`;
2. Actually run valid Python code on Level `1-1` → pixel animation plays, Victory Modal + AI Job Mapping Card appear;
3. Test Level `6-3` (Mini Agent Tool Calling) and infinite-loop protection (`while True: pass`) → friendly Chinese error displayed without freezing;
4. Test Socratic AI Mentor Lv.1 SSE hint & AI Dynamic Workshop generation → custom verified level loads and plays;
5. Verify Mobile `390×844` layout has 0 horizontal overflow and touch-friendly controls.

- [ ] **Step 4: Write `README.md`, `LEARNING_LOG.md`, update root `PROJECT_STATUS.md`, and make clean git commit**

Document architecture, beginner-friendly engineering takeaways in `LEARNING_LOG.md` (Pyodide WASM, Web Worker + AST loop guard, Trace-Then-Replay, AI Solvability Gate), and update workspace `PROJECT_STATUS.md`.
