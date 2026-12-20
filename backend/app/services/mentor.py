"""Socratic AI Mentor service with 3-tier anti-spoiler guardrails & SSE streaming."""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import AsyncIterator
from functools import lru_cache
from typing import Any

from openai import AsyncOpenAI

from app.config import DATA_DIR, Settings
from app.engine.sim_engine import translate_python_error
from app.schemas import MentorHintRequest


@lru_cache(maxsize=1)
def _load_curriculum_map() -> dict[str, dict[str, Any]]:
    levels_path = DATA_DIR / "levels.json"
    if not levels_path.exists():
        return {}
    levels = json.loads(levels_path.read_text(encoding="utf-8"))
    return {str(lv["id"]): lv for lv in levels}


def _normalize_code(code: str) -> str:
    lines = [
        line.strip()
        for line in code.splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    return "\n".join(lines)


def redact_spoiler_if_needed(reply: str, reference_solution: str) -> str:
    """Prevent AI mentor from dumping exact multi-line reference solution code."""
    ref_norm = _normalize_code(reference_solution)
    if not ref_norm or len(ref_norm) < 12:
        return reply
    reply_norm = _normalize_code(reply)
    if ref_norm in reply_norm:
        cleaned = re.sub(
            r"```[\s\S]*?```",
            "（此处代码因触碰【苏格拉底防剧透】护栏已折叠——试试自己按思路补写那几行！）",
            reply,
        )
        if cleaned == reply:
            return (
                "【苏格拉底防剧透提醒】我差点把整段通关答案直接说出来了！"
                "不如先只改关键的那一行，跑一次看看机器人走到哪一步，再回来问我。"
            )
        return cleaned
    return reply


def _sse_event(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _build_offline_reply(req: MentorHintRequest) -> str:
    level = _load_curriculum_map().get(req.level_id, {})
    hints = (
        req.offline_hints.model_dump()
        if req.offline_hints
        else level.get("offlineHints", {})
    )
    parts: list[str] = []

    if req.error_type:
        translated = translate_python_error(
            req.error_type, req.error_message or "", req.error_line
        )
        parts.append(f"**错误翻译**：{translated['friendly_zh']}")

    if req.question:
        q = req.question.strip()
        if "range" in q:
            parts.append(
                "**关于 `range(n)`**：Python 从 `0` 开始数数，`range(5)` 会依次产生 `0, 1, 2, 3, 4`，刚好循环 **5 次**。"
            )
        elif "缩进" in q or "空格" in q:
            parts.append(
                "**关于缩进**：遇到 `if` / `for` / `while` / `def` / `class` 末尾的英文冒号 `:`，下一行属于它的代码必须统一向右缩进 **4 个空格**。"
            )
        elif "dict" in q or "字典" in q or "get" in q:
            parts.append(
                "**关于字典**：用 `d.get('键', 默认值)` 可以安全读取字段，就算键不存在也不会抛 `KeyError`。"
            )
        elif "yield" in q or "生成器" in q:
            parts.append(
                "**关于 `yield`**：普通 `return` 会立刻结束函数；`yield` 会吐出一个结果后暂停，等外层继续要下一条时再接着跑，这就是流式输出的秘密。"
            )
        elif "try" in q or "except" in q or "json" in q.lower():
            parts.append(
                "**关于 `try/except`**：把可能解析失败的 `json.loads(...)` 放进 `try:` 里，一旦报错就会安全跳进 `except json.JSONDecodeError:` 而不崩服。"
            )
        else:
            parts.append(
                f"针对你的提问「{q[:60]}」：结合本关目标（{req.objective or req.level_title}），建议先运行一次观察右侧实时变量面板，看看哪一步状态和预期不一致。"
            )

    tier_label = {1: "Lv.1 思路方向", 2: "Lv.2 关键排查定位", 3: "Lv.3 相似小例子"}[
        req.hint_level
    ]
    tier_text = hints.get(f"lv{req.hint_level}")
    if tier_text:
        parts.append(f"**{tier_label}**：\n{tier_text}")
    else:
        parts.append(
            f"**{tier_label}**：先对照本关目标拆解成 2～3 个小步骤，每次只改 1～2 行并点击「单步」观察 PyBot 的坐标和变量变化。"
        )

    if req.trace_summary:
        parts.append(f"**当前回放观察**：{req.trace_summary}")

    return "\n\n".join(parts)


class MentorService:
    """Streams Socratic Python coaching via online LLM or deterministic offline engine."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def stream_hint(self, req: MentorHintRequest) -> AsyncIterator[str]:
        level = _load_curriculum_map().get(req.level_id, {})
        reference_solution = str(level.get("referenceSolution", ""))

        if self.settings.ai_mode == "online":
            try:
                async for event in self._stream_online(req, reference_solution):
                    yield event
                return
            except Exception:
                # Graceful degradation to offline Socratic engine on network/API issues
                fallback = (
                    "（在线模型暂时不可达，已自动切换为离线苏格拉底导师）\n\n"
                    + _build_offline_reply(req)
                )
                async for event in self._stream_text(fallback, mode="offline_fallback"):
                    yield event
                return

        reply = _build_offline_reply(req)
        async for event in self._stream_text(reply, mode="offline"):
            yield event

    async def _stream_text(self, text: str, mode: str) -> AsyncIterator[str]:
        chunk_size = 18
        for i in range(0, len(text), chunk_size):
            yield _sse_event({"type": "delta", "content": text[i : i + chunk_size]})
            await asyncio.sleep(0)
        yield _sse_event({"type": "done", "mode": mode})

    async def _stream_online(
        self, req: MentorHintRequest, reference_solution: str
    ) -> AsyncIterator[str]:
        tier_rule = {
            1: "只给大方向思路与 1 个引导性小问题，禁止出现本关完整代码。",
            2: "明确指出玩家代码可能的错误行或逻辑漏洞，用大白话翻译报错，但不直接给完整答案代码。",
            3: "给出一个【不同场景】的 2～4 行 Python 语法类比小例子，绝不直接照抄当前关卡通关代码。",
        }[req.hint_level]

        system_prompt = (
            "你是星核工坊（PyBot Quest）的苏格拉底 Python 零基础导师「小星」。"
            "语言温暖、简练、说人话，把英文报错翻译成零基础秒懂的中文。"
            f"当前提示等级：Lv.{req.hint_level}。硬性规则：{tier_rule}"
            "严格控制回复在 180 字以内。"
        )
        user_payload = (
            f"关卡：{req.level_id} {req.level_title}\n"
            f"目标：{req.objective}\n"
            f"核心知识点：{', '.join(req.concepts)}\n"
            f"玩家当前代码：\n```python\n{req.user_code}\n```\n"
            f"报错：{req.error_type or '无'} (行 {req.error_line or '-'}): {req.error_message or '无'}\n"
            f"执行轨迹摘要：{req.trace_summary or '无'}\n"
            f"玩家追问：{req.question or '请给我当前等级的引导提示'}\n"
        )

        collected: list[str] = []
        async with AsyncOpenAI(
            api_key=self.settings.ai_api_key,
            base_url=self.settings.ai_base_url,
            timeout=25.0,
        ) as client:
            stream = await client.chat.completions.create(
                model=self.settings.ai_model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_payload},
                ],
                temperature=0.4,
                max_tokens=320,
                stream=True,
            )

            async for chunk in stream:
                delta = chunk.choices[0].delta.content if chunk.choices else None
                if delta:
                    collected.append(delta)

        full_text = "".join(collected)
        if not full_text.strip():
            fallback = (
                "（在线模型暂时未返回有效内容，已自动切换为离线苏格拉底导师）\n\n"
                + _build_offline_reply(req)
            )
            async for event in self._stream_text(fallback, mode="offline_fallback"):
                yield event
            return

        safe_text = redact_spoiler_if_needed(full_text, reference_solution)
        async for event in self._stream_text(safe_text, mode="online"):
            yield event
