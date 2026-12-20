import json
import pytest

from app.config import Settings
from app.schemas import MentorHintRequest
from app.services.mentor import MentorService, redact_spoiler_if_needed


async def _collect_sse_text(stream):
    chunks = []
    events = []
    async for raw in stream:
        assert raw.startswith("data: ")
        payload = json.loads(raw.removeprefix("data: ").strip())
        events.append(payload)
        if payload["type"] == "delta":
            chunks.append(payload["content"])
    return "".join(chunks), events


@pytest.mark.asyncio
async def test_offline_socratic_mentor_3_levels_and_error_diagnosis():
    service = MentorService(Settings(ai_api_key=""))
    req = MentorHintRequest(
        level_id="4-2",
        level_title="抢修损坏 JSON 包",
        objective="用 try/except 跳过损坏的 JSON 包",
        concepts=["json.loads()", "try / except"],
        user_code="for raw in packets:\n    cmd = json.loads(raw)\n",
        error_type="JSONDecodeError",
        error_message="Expecting value: line 1 column 2",
        error_line=2,
        hint_level=1,
    )
    text, events = await _collect_sse_text(service.stream_hint(req))
    assert any(e["type"] == "done" for e in events)
    assert "JSON" in text or "try" in text
    assert "第 2 行" in text


@pytest.mark.asyncio
async def test_offline_mentor_handles_custom_question_and_levels_2_3():
    service = MentorService(Settings(ai_api_key=""))
    for lv in (2, 3):
        req = MentorHintRequest(
            level_id="2-2",
            level_title="走廊巡检 for range",
            objective="用 for 循环收集 5 枚晶石",
            concepts=["for 循环"],
            user_code="for i in range(1):\n    move()\n",
            hint_level=lv,
            question="range(5) 是从 0 开始还是 1 开始？",
        )
        text, events = await _collect_sse_text(service.stream_hint(req))
        assert events[-1]["type"] == "done"
        assert len(text) > 15


def test_anti_spoiler_guard_softens_exact_reference_solution_dump():
    ref = "for i in range(5):\n    move()\n    collect()\n"
    spoiling_reply = "直接抄下面这段代码就能过：\n```python\nfor i in range(5):\n    move()\n    collect()\n```"
    safe = redact_spoiler_if_needed(spoiling_reply, ref)
    assert "for i in range(5):\n    move()\n    collect()" not in safe
    assert "苏格拉底防剧透" in safe

    good_reply = "提示：看看走廊上一共有几枚晶石，调整一下 range() 括号里的数字即可。"
    assert redact_spoiler_if_needed(good_reply, ref) == good_reply


@pytest.mark.asyncio
async def test_online_mentor_mock_applies_spoiler_guard(monkeypatch):
    class _Delta:
        def __init__(self, content):
            self.content = content

    class _Choice:
        def __init__(self, content):
            self.delta = _Delta(content)

    class _Chunk:
        def __init__(self, content):
            self.choices = [_Choice(content)]

    async def _fake_create(*args, **kwargs):
        async def _gen():
            yield _Chunk("直接抄：\n```python\nfor i in range(5):\n    move()\n    collect()\n```")
        return _gen()

    class _FakeCompletions:
        create = staticmethod(_fake_create)

    class _FakeChat:
        completions = _FakeCompletions()

    closed = {"n": 0}

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            self.chat = _FakeChat()

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            closed["n"] += 1
            return False

    monkeypatch.setattr("app.services.mentor.AsyncOpenAI", _FakeClient)
    service = MentorService(Settings(ai_api_key="sk-test-fake"))
    req = MentorHintRequest(
        level_id="4-1",
        level_title="一行顶十行：for 循环",
        objective="采集 5 枚晶石",
        concepts=["for 循环"],
        user_code="move()",
        hint_level=1,
    )
    text, events = await _collect_sse_text(service.stream_hint(req))
    assert events[-1] == {"type": "done", "mode": "online"}
    assert "苏格拉底防剧透" in text
    assert "for i in range(5):\n    move()\n    collect()" not in text
    assert closed["n"] == 1


@pytest.mark.asyncio
async def test_online_mentor_empty_reply_falls_back_to_offline_and_closes_client(monkeypatch):
    closed = {"n": 0}

    class _Delta:
        def __init__(self, content):
            self.content = content

    class _Choice:
        def __init__(self, content):
            self.delta = _Delta(content)

    class _Chunk:
        def __init__(self, content):
            self.choices = [_Choice(content)]

    async def _fake_create(*args, **kwargs):
        async def _gen():
            yield _Chunk("   \n")
        return _gen()

    class _FakeCompletions:
        create = staticmethod(_fake_create)

    class _FakeChat:
        completions = _FakeCompletions()

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            self.chat = _FakeChat()

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            closed["n"] += 1
            return False

    monkeypatch.setattr("app.services.mentor.AsyncOpenAI", _FakeClient)
    service = MentorService(Settings(ai_api_key="sk-test-fake"))
    req = MentorHintRequest(
        level_id="1-1",
        level_title="第一行代码",
        objective="输出 Hello",
        concepts=["print"],
        user_code="",
        hint_level=1,
    )
    text, events = await _collect_sse_text(service.stream_hint(req))
    assert events[-1] == {"type": "done", "mode": "offline_fallback"}
    assert "离线苏格拉底导师" in text
    assert "Lv.1" in text
    assert closed["n"] == 1
