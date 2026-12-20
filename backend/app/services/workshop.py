"""AI Dynamic Workshop level generator with deterministic solvability gate."""

from __future__ import annotations

import asyncio
import json
import os
import random
import re
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any, Literal

from openai import AsyncOpenAI
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.config import Settings
from app.engine.sim_engine import run_level, validate_and_instrument_code
from app.schemas import (
    OfflineHints,
    WorkshopGenerateRequest,
    WorkshopGenerateResponse,
    WorkshopTopic,
    WorkshopVerificationInfo,
)

WORKSHOP_TOPICS: tuple[WorkshopTopic, ...] = (
    "variables_fstring",
    "conditionals",
    "loops",
    "list_dict",
    "functions",
    "json_try_except",
)

TOPIC_LABELS: dict[WorkshopTopic, str] = {
    "variables_fstring": "变量与 f-string",
    "conditionals": "if / else 条件避障",
    "loops": "for / while 循环巡检",
    "list_dict": "List / Dict 数据筛选",
    "functions": "def 技能函数封装",
    "json_try_except": "JSON 解析与 try/except 容错",
}

_BACKEND_DIR = Path(__file__).resolve().parents[2]


def _reject_bool_value(v: Any) -> Any:
    if isinstance(v, bool):
        raise ValueError("布尔值不能作为数值字段")
    return v


class _StrictGrid(BaseModel):
    model_config = ConfigDict(extra="ignore")
    width: int = Field(..., ge=5, le=8)
    height: int = Field(..., ge=5, le=8)
    walls: list[list[int]] = Field(default_factory=list)

    @field_validator("width", "height", mode="before")
    @classmethod
    def _reject_bool_dims(cls, v: Any) -> Any:
        if isinstance(v, bool):
            raise ValueError("布尔值不能作为坐标尺寸")
        return v

    @field_validator("walls")
    @classmethod
    def _validate_walls(cls, walls: list[list[int]]) -> list[list[int]]:
        for w in walls:
            if len(w) != 2 or any(isinstance(c, bool) for c in w):
                raise ValueError("障碍坐标必须为 [x, y] 整数对")
        return walls


class _StrictBotStart(BaseModel):
    model_config = ConfigDict(extra="ignore")
    x: int = Field(..., ge=0, le=7)
    y: int = Field(..., ge=0, le=7)
    dir: Literal["N", "E", "S", "W"] = "E"
    energy: int = Field(default=100, ge=10, le=200)

    @field_validator("x", "y", "energy", mode="before")
    @classmethod
    def _reject_bool(cls, v: Any) -> Any:
        return _reject_bool_value(v)


class _StrictCrystal(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(..., min_length=1)
    x: int = Field(..., ge=0, le=7)
    y: int = Field(..., ge=0, le=7)
    energy: int = Field(default=50, ge=0, le=500)
    kind: Literal["amber", "teal"] = "amber"

    @field_validator("x", "y", "energy", mode="before")
    @classmethod
    def _reject_bool(cls, v: Any) -> Any:
        return _reject_bool_value(v)


class _StrictBrokenNode(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(..., min_length=1)
    x: int = Field(..., ge=0, le=7)
    y: int = Field(..., ge=0, le=7)
    code: str = Field(default="ERR")
    requiredAction: str | None = None

    @field_validator("x", "y", mode="before")
    @classmethod
    def _reject_bool(cls, v: Any) -> Any:
        return _reject_bool_value(v)


class _StrictCharger(BaseModel):
    model_config = ConfigDict(extra="ignore")
    x: int = Field(..., ge=0, le=7)
    y: int = Field(..., ge=0, le=7)

    @field_validator("x", "y", mode="before")
    @classmethod
    def _reject_bool(cls, v: Any) -> Any:
        return _reject_bool_value(v)


class _StrictBeacon(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(..., min_length=1)
    x: int = Field(..., ge=0, le=7)
    y: int = Field(..., ge=0, le=7)

    @field_validator("x", "y", mode="before")
    @classmethod
    def _reject_bool(cls, v: Any) -> Any:
        return _reject_bool_value(v)


class _StrictEntities(BaseModel):
    model_config = ConfigDict(extra="ignore")
    crystals: list[_StrictCrystal] = Field(default_factory=list)
    brokenNodes: list[_StrictBrokenNode] = Field(default_factory=list)
    chargers: list[_StrictCharger] = Field(default_factory=list)
    beacons: list[_StrictBeacon] = Field(default_factory=list)


class _StrictGoal(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: str = Field(..., min_length=1)
    type: str = Field(..., min_length=1)
    label: str = Field(..., min_length=1)


class _StrictStarRule(BaseModel):
    model_config = ConfigDict(extra="ignore")
    requiredBadge: str | None = None
    tip: str = ""


class _StrictSyntaxCard(BaseModel):
    model_config = ConfigDict(extra="ignore")
    title: str = Field(..., min_length=1)
    plainZh: str = Field(..., min_length=1)
    snippet: str = Field(..., min_length=1)


class _StrictAiMappingCard(BaseModel):
    model_config = ConfigDict(extra="ignore")
    title: str = Field(..., min_length=1)
    gameCode: str = Field(..., min_length=1)
    realAiCode: str = Field(..., min_length=1)
    takeaway: str = Field(..., min_length=1)


class _StrictGeneratedLevel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(..., min_length=1)
    chapter: int = 0
    chapterTitle: str = "AI 加练工坊"
    order: int = 99
    title: str = Field(..., min_length=1)
    story: str = Field(..., min_length=1)
    topic: WorkshopTopic
    concepts: list[str] = Field(..., min_length=1)
    grid: _StrictGrid
    botStart: _StrictBotStart
    entities: _StrictEntities = Field(default_factory=_StrictEntities)
    scenarioData: dict[str, Any] = Field(default_factory=dict)
    starterCode: str
    referenceSolution: str = Field(..., min_length=1)
    goals: list[_StrictGoal] = Field(..., min_length=1)
    starRule: _StrictStarRule | None = None
    syntaxCard: _StrictSyntaxCard
    offlineHints: OfflineHints
    aiMappingCard: _StrictAiMappingCard
    quickSnippets: list[str] = Field(..., min_length=1)


def _run_level_isolated(
    level: dict[str, Any], code: str, max_ticks: int, max_actions: int
) -> dict[str, Any]:
    """Execute untrusted candidate code in an isolated child Python process with hard timeout."""
    runner_script = (
        "import json, sys\n"
        "from app.engine.sim_engine import run_level\n"
        "payload = json.loads(sys.stdin.read())\n"
        "res = run_level(payload['level'], payload['code'], "
        "max_ticks=payload['max_ticks'], max_actions=payload['max_actions'])\n"
        "sys.stdout.write(json.dumps(res, ensure_ascii=False))\n"
    )
    clean_env = {
        k: v
        for k, v in os.environ.items()
        if k.upper()
        in {
            "PATH",
            "SYSTEMROOT",
            "WINDIR",
            "TEMP",
            "TMP",
            "HOME",
            "PYTHONPATH",
            "PYTHONUTF8",
            "LANG",
            "LC_ALL",
        }
    }
    clean_env["PYTHONUTF8"] = "1"
    proc = subprocess.run(
        [sys.executable, "-c", runner_script],
        input=json.dumps(
            {
                "level": level,
                "code": code,
                "max_ticks": max_ticks,
                "max_actions": max_actions,
            },
            ensure_ascii=False,
        ),
        cwd=str(_BACKEND_DIR),
        env=clean_env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=2.5,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        raise RuntimeError(proc.stderr.strip() or "子进程沙箱校验失败")
    return json.loads(proc.stdout)


def _sanitize_and_verify_level(
    candidate: dict[str, Any],
    *,
    isolated: bool = False,
) -> tuple[bool, str, WorkshopVerificationInfo, dict[str, Any] | None]:
    """Deterministically validate, whitelist-sanitize, and verify solvability of a generated level."""
    fail_info = WorkshopVerificationInfo(verified=False, action_steps=0, stars=0)
    if not isinstance(candidate, dict):
        return False, "关卡不是合法对象", fail_info, None

    # Gate 1: Strict Pydantic schema (prevents backend 500 & frontend white-screen)
    try:
        parsed = _StrictGeneratedLevel.model_validate(candidate)
    except (ValidationError, ValueError, TypeError) as exc:
        return False, f"关卡结构校验不通过：{exc}", fail_info, None

    width = parsed.grid.width
    height = parsed.grid.height
    bx, by = parsed.botStart.x, parsed.botStart.y
    if not (0 <= bx < width and 0 <= by < height):
        return False, "机器人起始坐标越界", fail_info, None
    walls = {(w[0], w[1]) for w in parsed.grid.walls}
    if (bx, by) in walls:
        return False, "机器人起点不能落在障碍墙上", fail_info, None

    for entity in (
        *parsed.entities.crystals,
        *parsed.entities.brokenNodes,
        *parsed.entities.chargers,
        *parsed.entities.beacons,
    ):
        if not (0 <= entity.x < width and 0 <= entity.y < height):
            return False, "关卡实体坐标越界", fail_info, None

    sanitized = parsed.model_dump()

    # Gate 2: AST safety check on both referenceSolution and starterCode
    try:
        validate_and_instrument_code(parsed.referenceSolution)
        if parsed.starterCode.strip():
            validate_and_instrument_code(parsed.starterCode)
    except Exception as exc:
        return False, f"代码未通过 AST 安全检查：{exc}", fail_info, None

    # Gate 3: Deterministic sandbox execution of reference solution (isolated child process for LLM output)
    executor = _run_level_isolated if isolated else run_level
    try:
        sim_res = executor(sanitized, parsed.referenceSolution, max_ticks=1200, max_actions=120)
    except Exception as exc:
        return False, f"沙箱校验异常或超时：{exc}", fail_info, None

    if not sim_res.get("ok"):
        err = sim_res.get("error") or {}
        return False, f"参考答案执行报错：{err.get('friendly_zh', '未知错误')}", fail_info, None
    if not sim_res.get("passed"):
        return False, "参考答案未能满足全部通关目标", fail_info, None

    action_steps = int(sim_res.get("action_count", 0))
    if action_steps > 120:
        return False, f"参考答案动作步数超限 ({action_steps} > 120)", fail_info, None

    # Ensure starter code doesn't already pass trivially
    try:
        starter_res = executor(sanitized, parsed.starterCode, max_ticks=600, max_actions=60)
    except Exception:
        starter_res = {"passed": False}
    if starter_res.get("passed"):
        return False, "初始代码未修改即直接通关", fail_info, None

    return (
        True,
        "ok",
        WorkshopVerificationInfo(
            verified=True,
            action_steps=action_steps,
            stars=int(sim_res.get("stars", 0)),
            reason="sim_engine_verified",
        ),
        sanitized,
    )


def verify_generated_level(
    candidate: dict[str, Any],
    *,
    isolated: bool = False,
) -> tuple[bool, str, WorkshopVerificationInfo]:
    """Deterministically verify full UI schema, AST safety, and solvability of a generated level."""
    ok, reason, info, _ = _sanitize_and_verify_level(candidate, isolated=isolated)
    return ok, reason, info


def _make_procedural_level(
    topic: WorkshopTopic, difficulty: str, theme_hint: str | None = None
) -> dict[str, Any]:
    uid = uuid.uuid4().hex[:6].upper()
    hint_suffix = f"（{theme_hint.strip()[:16]}）" if theme_hint and theme_hint.strip() else ""

    if topic == "variables_fstring":
        steps = random.randint(2, 3) if difficulty == "easy" else random.randint(3, 4)
        crystal_id = f"W-{uid[:3]}"
        remaining_energy = 100 - steps * 2
        return {
            "id": f"ai-{uid}",
            "chapter": 0,
            "chapterTitle": "AI 加练工坊",
            "order": 99,
            "title": f"特训 · 动态星核播报{hint_suffix}",
            "story": f"工坊新矿区刷出一枚晶石 {crystal_id}（距离前方 {steps} 格）。用变量存步数并采集，再用 f-string 播报编号与剩余电量！",
            "topic": topic,
            "concepts": ["变量", "f-string"],
            "grid": {"width": 7, "height": 5, "walls": [[0, 0], [6, 4], [2, 0]]},
            "botStart": {"x": 1, "y": 2, "dir": "E", "energy": 100},
            "entities": {
                "crystals": [{"id": crystal_id, "x": 1 + steps, "y": 2, "energy": 75, "kind": "teal"}],
                "brokenNodes": [],
                "chargers": [],
                "beacons": [],
            },
            "scenarioData": {},
            "starterCode": f"# 晶石在前方 {steps} 格，补全步数并用 f-string 播报 item['id'] 与 energy\nsteps = 1\nmove(steps)\n",
            "referenceSolution": (
                f"steps = {steps}\n"
                "move(steps)\n"
                "item = collect()\n"
                "energy = get_energy()\n"
                "say(f\"采集:{item['id']} 电量:{energy}\")\n"
            ),
            "goals": [
                {"id": "g1", "type": "collect_all", "label": f"采集晶石 {crystal_id}"},
                {
                    "id": "g2",
                    "type": "say_contains",
                    "substrings": [crystal_id, str(remaining_energy)],
                    "label": f"用 f-string 播报 {crystal_id} 与剩余电量 {remaining_energy}",
                },
            ],
            "starRule": {"requiredBadge": "has_fstring", "tip": "使用 f-string 拼接变量拿满 3 星"},
            "syntaxCard": {
                "title": "变量 + f-string 速查",
                "plainZh": "先用变量存步数和采集结果，再写 f\"...{变量}...\" 动态填入文字。",
                "snippet": "item = collect()\nsay(f\"完成:{item['id']} 电量:{get_energy()}\")",
            },
            "offlineHints": {
                "lv1": f"数清楚晶石在前方第 {steps} 格，采集后把 item['id'] 和 get_energy() 拼进 f-string。",
                "lv2": f"把 steps 改为 {steps}，调用 item = collect() 与 energy = get_energy() 后 say(f\"...\")。",
                "lv3": "类比：msg = f\"名称:{obj['id']} 值:{val}\"\nsay(msg)",
            },
            "aiMappingCard": {
                "title": "AI 岗位映射：动态 Prompt 参数组装",
                "gameCode": "say(f\"采集:{item['id']} 电量:{energy}\")",
                "realAiCode": "prompt = f\"文档ID:{doc_id}\\n内容:{chunk}\"",
                "takeaway": "把运行态变量精准拼入字符串，是所有 Prompt 工程的肌肉记忆。",
            },
            "quickSnippets": [f"steps = {steps}", "item = collect()", "say(f\"{item['id']}:{get_energy()}\")"],
        }

    if topic == "conditionals":
        detour = 1 if difficulty == "easy" else 2
        return {
            "id": f"ai-{uid}",
            "chapter": 0,
            "chapterTitle": "AI 加练工坊",
            "order": 99,
            "title": f"特训 · 激光挡板绕行{hint_suffix}",
            "story": "前方通道出现激光墙！用 if front_is_clear() 判断通道，被挡住时向下绕行修复右侧故障节点。",
            "topic": topic,
            "concepts": ["if / else", "front_is_clear()"],
            "grid": {
                "width": 6,
                "height": 5,
                "walls": [[2, 1], [2, 0]] + ([[2, 2]] if detour == 2 else []),
            },
            "botStart": {"x": 1, "y": 1, "dir": "E", "energy": 100},
            "entities": {
                "crystals": [],
                "brokenNodes": [{"id": f"N-{uid[:3]}", "x": 4, "y": 1 + detour, "code": "WALL_BYPASS"}],
                "chargers": [],
                "beacons": [],
            },
            "scenarioData": {},
            "starterCode": "# 如果前方受阻，右转绕开挡板再去修复故障节点\nif front_is_clear():\n    move()\nelse:\n    turn_right()\n",
            "referenceSolution": (
                "if front_is_clear():\n"
                "    move()\n"
                "else:\n"
                "    turn_right()\n"
                f"    move({detour})\n"
                "    turn_left()\n"
                "    move(3)\n"
                "    repair()\n"
            ),
            "goals": [{"id": "g1", "type": "repair_all", "label": "绕过挡板并修复故障节点"}],
            "starRule": {"requiredBadge": "has_if", "tip": "用 if / else 条件分支探路拿满 3 星"},
            "syntaxCard": {
                "title": "if / else 分支速查",
                "plainZh": "条件为真走 if 块，为假走 else 块，注意冒号与 4 格缩进。",
                "snippet": "if front_is_clear():\n    move()\nelse:\n    turn_right()",
            },
            "offlineHints": {
                "lv1": f"在 else 分支里先右转向下走 {detour} 格，再左转面向东就能直达故障节点！",
                "lv2": f"else 内部顺序：turn_right() → move({detour}) → turn_left() → move(3) → repair()。",
                "lv3": "类比：绕障动作组：\nelse:\n    turn_right()\n    move(1)\n    turn_left()",
            },
            "aiMappingCard": {
                "title": "AI 岗位映射：模型异常与多分支路由",
                "gameCode": "if front_is_clear(): ...\nelse: ...",
                "realAiCode": "if intent == 'search': run_rag(q)\nelse: run_chat(q)",
                "takeaway": "清晰的条件分支决定了 AI Agent 在遇到阻碍时能否优雅切换备用路径。",
            },
            "quickSnippets": ["if front_is_clear():", "else:", "turn_right()", "turn_left()", "repair()"],
        }

    if topic == "loops":
        count = 4 if difficulty == "easy" else 5
        crystals = [
            {"id": f"LC-{i+1}", "x": 1 + i, "y": 2, "energy": 25, "kind": "amber"}
            for i in range(count)
        ]
        return {
            "id": f"ai-{uid}",
            "chapter": 0,
            "chapterTitle": "AI 加练工坊",
            "order": 99,
            "title": f"特训 · {count} 格长廊批处理{hint_suffix}",
            "story": f"新矿脉排开 {count} 枚连续晶石！用 for i in range({count}): 写一个干净的循环一口气全收走。",
            "topic": topic,
            "concepts": ["for 循环", "range()"],
            "grid": {"width": 7, "height": 5, "walls": [[0, 0], [6, 4]]},
            "botStart": {"x": 0, "y": 2, "dir": "E", "energy": 100},
            "entities": {"crystals": crystals, "brokenNodes": [], "chargers": [], "beacons": []},
            "scenarioData": {},
            "starterCode": "# 调整 range() 次数，在循环里完成前进与采集\nfor i in range(1):\n    move()\n",
            "referenceSolution": f"for i in range({count}):\n    move()\n    collect()\n",
            "goals": [{"id": "g1", "type": "collect_all", "label": f"收集长廊全部 {count} 枚晶石"}],
            "starRule": {"requiredBadge": "has_for", "tip": "用 for 循环替代手写重复指令即可拿满 3 星"},
            "syntaxCard": {
                "title": "for 循环速查",
                "plainZh": "重复做 n 件事，用 for i in range(n): 把动作缩进 4 格放进去。",
                "snippet": f"for i in range({count}):\n    move()\n    collect()",
            },
            "offlineHints": {
                "lv1": f"走廊上有 {count} 枚晶石，每往前走 1 格就采集 1 次。",
                "lv2": f"把 range(1) 改成 range({count})，并在 move() 下面对齐补一行 collect()。",
                "lv3": "类比：for _ in range(3):\n    move()\n    collect()",
            },
            "aiMappingCard": {
                "title": "AI 岗位映射：批量 Embedding 与评测遍历",
                "gameCode": f"for i in range({count}):\n    move()\n    collect()",
                "realAiCode": "for sample in eval_dataset:\n    score = evaluate(sample)",
                "takeaway": "循环让你用 3 行代码稳定处理几千条文档切片与评测用例。",
            },
            "quickSnippets": [f"for i in range({count}):", "move()", "collect()"],
        }

    if topic == "list_dict":
        threshold = 50 if difficulty == "easy" else 60
        orders = [
            {"id": f"T-{uid[:2]}1", "score": 30},
            {"id": f"T-{uid[:2]}2", "score": 85},
            {"id": f"T-{uid[:2]}3", "score": 45},
            {"id": f"T-{uid[:2]}4", "score": 92},
        ]
        expected_ids = [o["id"] for o in orders if o["score"] >= threshold]
        return {
            "id": f"ai-{uid}",
            "chapter": 0,
            "chapterTitle": "AI 加练工坊",
            "order": 99,
            "title": f"特训 · 高分工单筛选{hint_suffix}",
            "story": f"中控发来一批带 score 字段的工单列表！用列表推导式提取 score >= {threshold} 的工单编号提交，并前进 2 格拾取晶石。",
            "topic": topic,
            "concepts": ["list[dict]", "列表推导式"],
            "grid": {"width": 6, "height": 5, "walls": [[0, 0], [5, 4]]},
            "botStart": {"x": 1, "y": 2, "dir": "E", "energy": 100},
            "entities": {
                "crystals": [{"id": f"C-{uid[:3]}", "x": 3, "y": 2, "energy": 80, "kind": "teal"}],
                "brokenNodes": [],
                "chargers": [],
                "beacons": [],
            },
            "scenarioData": {"orders": orders},
            "starterCode": f"orders = get_orders()\n# 筛出 o['score'] >= {threshold} 的 o['id']，调用 submit_orders(...) 再向前走 2 格 collect()\n",
            "referenceSolution": (
                "orders = get_orders()\n"
                f"picked = [o['id'] for o in orders if o.get('score', 0) >= {threshold}]\n"
                "submit_orders(picked)\n"
                "move(2)\n"
                "collect()\n"
            ),
            "goals": [
                {"id": "g1", "type": "submitted_orders_ids", "expectedIds": expected_ids, "label": f"提交高分工单 {expected_ids}"},
                {"id": "g2", "type": "collect_all", "label": "采集前方奖励晶石"},
            ],
            "starRule": {"requiredBadge": "has_listcomp", "tip": "用列表推导式一行筛出结果即可拿满 3 星"},
            "syntaxCard": {
                "title": "list[dict] + 列表推导式速查",
                "plainZh": "用 [o['id'] for o in orders if 条件] 从字典列表里一键筛出想要的字段。",
                "snippet": f"picked = [o['id'] for o in orders if o['score'] >= {threshold}]\nsubmit_orders(picked)",
            },
            "offlineHints": {
                "lv1": f"遍历 orders 列表，只保留 o.get('score', 0) >= {threshold} 的工单 ID。",
                "lv2": "把筛选后的列表传给 submit_orders(picked)，然后 move(2) + collect()。",
                "lv3": "类比：res = [x['id'] for x in items if x['score'] >= 60]",
            },
            "aiMappingCard": {
                "title": "AI 岗位映射：RAG 相关性过滤与字段抽取",
                "gameCode": f"picked = [o['id'] for o in orders if o['score'] >= {threshold}]",
                "realAiCode": "hits = [c['text'] for c in chunks if c['score'] >= 0.75]",
                "takeaway": "清洗和过滤 list[dict] 是 AI 后端工程师每天写得最多的 Python 表达式。",
            },
            "quickSnippets": [f"[o['id'] for o in orders if o['score'] >= {threshold}]", "submit_orders(picked)", "move(2)", "collect()"],
        }

    if topic == "functions":
        seg = 2 if difficulty == "easy" else 3
        return {
            "id": f"ai-{uid}",
            "chapter": 0,
            "chapterTitle": "AI 加练工坊",
            "order": 99,
            "title": f"特训 · 封装 L 型巡修函数{hint_suffix}",
            "story": f"两段完全对称的 {seg} 格通道各有一枚晶石！用 def 封装一个 grab_line(n) 函数，调两次加一次右转轻松收工。",
            "topic": topic,
            "concepts": ["def 函数定义", "参数复用"],
            "grid": {"width": 6, "height": 6, "walls": [[0, 5], [5, 0]]},
            "botStart": {"x": 1, "y": 1, "dir": "E", "energy": 100},
            "entities": {
                "crystals": [
                    {"id": "F-1", "x": 1 + seg, "y": 1, "energy": 50, "kind": "amber"},
                    {"id": "F-2", "x": 1 + seg, "y": 1 + seg, "energy": 50, "kind": "amber"},
                ],
                "brokenNodes": [],
                "chargers": [],
                "beacons": [],
            },
            "scenarioData": {},
            "starterCode": f"# 定义一个函数 grab_line(n)：前进 n 格并 collect()，然后调用两次（中间 turn_right()）\ndef grab_line(n):\n    pass\n",
            "referenceSolution": (
                "def grab_line(n: int) -> None:\n"
                "    move(n)\n"
                "    collect()\n\n"
                f"grab_line({seg})\n"
                "turn_right()\n"
                f"grab_line({seg})\n"
            ),
            "goals": [{"id": "g1", "type": "collect_all", "label": "利用自定义函数采集全部 2 枚晶石"}],
            "starRule": {"requiredBadge": "has_def", "tip": "用 def 封装并复用函数即可拿满 3 星"},
            "syntaxCard": {
                "title": "函数 def 封装速查",
                "plainZh": "把会重复用到的步骤放进 def 函数名(参数): 里，需要时传参数调用。",
                "snippet": "def grab_line(n):\n    move(n)\n    collect()",
            },
            "offlineHints": {
                "lv1": "把 pass 替换成 move(n) 和 collect()，再在函数外面调用两次 grab_line()。",
                "lv2": f"调用顺序：grab_line({seg}) → turn_right() → grab_line({seg})。",
                "lv3": "类比：\ndef step_and_say(n):\n    move(n)\n    say('到站')",
            },
            "aiMappingCard": {
                "title": "AI 岗位映射：封装 Agent Tool 函数",
                "gameCode": "def grab_line(n):\n    move(n)\n    collect()",
                "realAiCode": "def fetch_weather(city: str) -> dict:\n    return api.get(city)",
                "takeaway": "把动作封装成边界清晰的函数，就是给大模型打造工具箱的第一步。",
            },
            "quickSnippets": ["move(n)", "collect()", f"grab_line({seg})", "turn_right()"],
        }

    # json_try_except
    bad_count = 1 if difficulty == "easy" else 2
    packets = ['{"action": "move", "steps": 1}', "{broken_json_1"]
    if bad_count == 2:
        packets.append("???not_json")
    packets.extend(['{"action": "move", "steps": 1}', '{"action": "collect"}'])
    return {
        "id": f"ai-{uid}",
        "chapter": 0,
        "chapterTitle": "AI 加练工坊",
        "order": 99,
        "title": f"特训 · 信号包容错护盾{hint_suffix}",
        "story": f"收到 {len(packets)} 条无线指令包，其中混入了 {bad_count} 条残缺乱码！用 try/except json.JSONDecodeError 安全跳过坏包并完成采集。",
        "topic": topic,
        "concepts": ["json.loads", "try / except"],
        "grid": {"width": 6, "height": 5, "walls": [[0, 0], [5, 4]]},
        "botStart": {"x": 1, "y": 2, "dir": "E", "energy": 100},
        "entities": {
            "crystals": [{"id": f"J-{uid[:3]}", "x": 3, "y": 2, "energy": 70, "kind": "teal"}],
            "brokenNodes": [],
            "chargers": [],
            "beacons": [],
        },
        "scenarioData": {"signalPackets": packets},
        "starterCode": "import json\n\nfor raw in get_signal_packets():\n    cmd = json.loads(raw)\n    apply_signal(cmd)\n",
        "referenceSolution": (
            "import json\n\n"
            "for raw in get_signal_packets():\n"
            "    try:\n"
            "        cmd = json.loads(raw)\n"
            "        apply_signal(cmd)\n"
            "    except json.JSONDecodeError:\n"
            "        continue\n"
        ),
        "goals": [
            {"id": "g1", "type": "signals_applied_min", "count": 3, "label": "安全执行全部 3 条合法指令"},
            {"id": "g2", "type": "collect_all", "label": "成功采集目标晶石"},
        ],
        "starRule": {"requiredBadge": "has_try_except", "tip": "用 try / except 捕获损坏 JSON 即可拿满 3 星"},
        "syntaxCard": {
            "title": "json.loads + try/except 速查",
            "plainZh": "把 json.loads(raw) 放进 try: 里，坏包触发 JSONDecodeError 时在 except 里 continue 跳过。",
            "snippet": "try:\n    cmd = json.loads(raw)\n    apply_signal(cmd)\nexcept json.JSONDecodeError:\n    continue",
        },
        "offlineHints": {
            "lv1": "直接跑会死在损坏包上，把 json.loads 和 apply_signal 缩进放进 try: 代码块里。",
            "lv2": "紧接 try: 块写 except json.JSONDecodeError:，里面写 continue 就能跳过乱码继续执行。",
            "lv3": "类比：\ntry:\n    obj = json.loads(s)\nexcept json.JSONDecodeError:\n    continue",
        },
        "aiMappingCard": {
            "title": "AI 岗位映射：大模型 JSON 输出防崩溃解析",
            "gameCode": "try:\n    cmd = json.loads(raw)\nexcept json.JSONDecodeError:\n    continue",
            "realAiCode": "try:\n    data = json.loads(model_text)\nexcept json.JSONDecodeError:\n    data = safe_default()",
            "takeaway": "永远不要盲信外部数据或模型输出一定是完美 JSON，try/except 是线上稳定性底线。",
        },
        "quickSnippets": ["try:", "except json.JSONDecodeError:", "continue", "apply_signal(cmd)"],
    }


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    text = raw_text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        return None


class WorkshopService:
    """Generates custom Python practice levels with deterministic solvability verification."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def generate_level(
        self, req: WorkshopGenerateRequest
    ) -> WorkshopGenerateResponse:
        if self.settings.ai_mode == "online":
            for attempt in range(2):
                candidate = await self._try_online_generate(req, attempt)
                if candidate is not None:
                    ok, _, verification, sanitized = await asyncio.to_thread(
                        _sanitize_and_verify_level, candidate, isolated=True
                    )
                    if ok and sanitized is not None:
                        return WorkshopGenerateResponse(
                            level=sanitized,
                            source="ai_generated",
                            verification=verification,
                        )

        # Deterministic verified procedural fallback (also powers offline demo mode)
        fallback = _make_procedural_level(req.topic, req.difficulty, req.theme_hint)
        ok, reason, verification, sanitized = _sanitize_and_verify_level(
            fallback, isolated=False
        )
        if not ok or sanitized is None:
            raise RuntimeError(f"内置加练模板校验异常: {reason}")
        return WorkshopGenerateResponse(
            level=sanitized,
            source="procedural_fallback",
            verification=verification,
        )

    async def _try_online_generate(
        self, req: WorkshopGenerateRequest, attempt: int
    ) -> dict[str, Any] | None:
        try:
            safe_hint = re.sub(r"[\r\n`{}\[\]]", "", (req.theme_hint or "").strip())[:40]
            template_example = _make_procedural_level(req.topic, req.difficulty, safe_hint)
            system_prompt = (
                "你是星核工坊（PyBot Quest）关卡设计师。只输出一个合法 JSON 对象，不要多余解释。"
                "规则：grid 宽高在 5..8，botStart 坐标在边界内且不能在 walls 上，"
                "referenceSolution 必须仅用沙箱内置函数（move, turn_left, turn_right, front_is_clear, front_is_wall, scan, collect, repair, say, get_energy, get_orders, submit_orders, get_signal_packets, apply_signal）且 100% 满足全部 goals，"
                "starterCode 必须给新手留出练习空间且不能未修改就通关。"
            )
            user_prompt = (
                f"请围绕知识点「{TOPIC_LABELS[req.topic]}」（topic={req.topic}）、难度 {req.difficulty}、"
                f"主题彩蛋「{safe_hint or '星际机器人工坊'}」设计一个全新小关卡（第 {attempt + 1} 次尝试）。"
                f"字段结构严格参考示例 JSON：\n{json.dumps(template_example, ensure_ascii=False)}"
            )
            async with AsyncOpenAI(
                api_key=self.settings.ai_api_key,
                base_url=self.settings.ai_base_url,
                timeout=30.0,
            ) as client:
                resp = await client.chat.completions.create(
                    model=self.settings.ai_model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=0.6,
                    max_tokens=1500,
                )
            content = (resp.choices[0].message.content if resp.choices else "") or ""
            parsed = _extract_json_object(content)
            if parsed:
                parsed["id"] = f"ai-{uuid.uuid4().hex[:6].upper()}"
                parsed["chapter"] = 0
                parsed["chapterTitle"] = "AI 加练工坊"
                parsed["order"] = 99
                parsed["topic"] = req.topic
            return parsed
        except Exception:
            return None
