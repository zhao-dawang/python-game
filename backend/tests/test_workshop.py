import json
import pytest

from app.config import Settings
from app.schemas import WorkshopGenerateRequest
from app.services.workshop import WORKSHOP_TOPICS, WorkshopService, verify_generated_level


@pytest.mark.asyncio
async def test_offline_workshop_generates_verified_solvable_levels_for_all_6_topics():
    service = WorkshopService(Settings(ai_api_key=""))
    for topic in WORKSHOP_TOPICS:
        for difficulty in ("easy", "normal"):
            res = await service.generate_level(
                WorkshopGenerateRequest(topic=topic, difficulty=difficulty)
            )
            assert res.source == "procedural_fallback"
            assert res.verification.verified is True
            assert res.verification.stars == 3
            assert res.verification.action_steps <= 120
            ok, reason, _ = verify_generated_level(res.level)
            assert ok is True, f"{topic}/{difficulty} failed: {reason}"


def test_solvability_gate_rejects_unsolvable_and_unsafe_candidates():
    # 1. Crystal walled off completely -> unsolvable
    walled_off = {
        "id": "ai-bad-1",
        "title": "无解测试",
        "story": "晶石被围死了",
        "topic": "loops",
        "concepts": ["for"],
        "grid": {"width": 5, "height": 5, "walls": [[1, 0], [1, 1], [1, 2], [0, 2]]},
        "botStart": {"x": 0, "y": 0, "dir": "E", "energy": 100},
        "entities": {"crystals": [{"id": "C1", "x": 3, "y": 0, "energy": 30, "kind": "amber"}]},
        "scenarioData": {},
        "starterCode": "move()",
        "referenceSolution": "move(3)\ncollect()\n",
        "goals": [{"id": "g1", "type": "collect_all", "label": "采集"}],
        "starRule": {"requiredBadge": None, "tip": ""},
        "syntaxCard": {"title": "t", "plainZh": "p", "snippet": "s"},
        "offlineHints": {"lv1": "1", "lv2": "2", "lv3": "3"},
        "aiMappingCard": {"title": "t", "gameCode": "g", "realAiCode": "r", "takeaway": "k"},
        "quickSnippets": ["move()", "collect()"],
    }
    ok, reason, _ = verify_generated_level(walled_off)
    assert ok is False
    assert reason

    # 2. Out-of-bounds grid size (12x12)
    oversized = dict(walled_off, grid={"width": 12, "height": 12, "walls": []})
    ok2, _, _ = verify_generated_level(oversized)
    assert ok2 is False

    # 3. Dangerous import in referenceSolution
    unsafe = dict(
        walled_off,
        grid={"width": 5, "height": 5, "walls": []},
        referenceSolution="import os\nmove(3)\ncollect()\n",
    )
    ok3, _, _ = verify_generated_level(unsafe)
    assert ok3 is False


@pytest.mark.asyncio
async def test_online_workshop_retries_on_unsolvable_then_falls_back(monkeypatch):
    calls = {"n": 0}

    class _Msg:
        def __init__(self, content):
            self.content = content

    class _Choice:
        def __init__(self, content):
            self.message = _Msg(content)

    class _Resp:
        def __init__(self, content):
            self.choices = [_Choice(content)]

    async def _fake_create(*args, **kwargs):
        calls["n"] += 1
        # Intentionally return an unsolvable broken JSON level
        bad_payload = json.dumps({"title": "坏图", "grid": {"width": 20, "height": 20}})
        return _Resp(bad_payload)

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

    monkeypatch.setattr("app.services.workshop.AsyncOpenAI", _FakeClient)
    service = WorkshopService(Settings(ai_api_key="sk-test-fake"))
    res = await service.generate_level(
        WorkshopGenerateRequest(topic="loops", difficulty="easy")
    )
    assert calls["n"] == 2  # initial try + 1 retry
    assert closed["n"] == 2
    assert res.source == "procedural_fallback"
    assert res.verification.verified is True


@pytest.mark.asyncio
async def test_online_workshop_sanitizes_malformed_optional_fields_and_rejects_bad_entities_or_goals(
    monkeypatch,
):
    captured_prompts: list[str] = []
    closed = {"n": 0}

    valid_with_junk = {
        "id": "ai-raw",
        "title": "AI 清洗测试关",
        "story": "沿路采集 2 枚晶石",
        "topic": "loops",
        "concepts": ["for 循环"],
        "grid": {"width": 6, "height": 5, "walls": [[0, 0]]},
        "botStart": {"x": 0, "y": 2, "dir": "E", "energy": 100},
        "entities": {
            "crystals": [
                {"id": "C1", "x": 1, "y": 2, "energy": 30, "kind": "amber"},
                {"id": "C2", "x": 2, "y": 2, "energy": 30, "kind": "teal"},
            ],
        },
        "scenarioData": {},
        "starterCode": "for i in range(1):\n    move()\n",
        "referenceSolution": "for i in range(2):\n    move()\n    collect()\n",
        "goals": [{"id": "g1", "type": "collect_all", "label": "采集全部晶石"}],
        "starRule": {"requiredBadge": "has_for", "tip": "用 for 循环拿满 3 星"},
        "syntaxCard": {"title": "for", "plainZh": "重复执行", "snippet": "for i in range(2):"},
        "offlineHints": {"lv1": "提示1", "lv2": "提示2", "lv3": "提示3"},
        "aiMappingCard": {
            "title": "批量处理",
            "gameCode": "for i in range(2):",
            "realAiCode": "for x in batch:",
            "takeaway": "循环批处理",
        },
        "quickSnippets": ["for i in range(2):", "move()", "collect()"],
        # Malformed optional UI fields that would crash ThreeBeatPanel if leaked raw
        "beat1Quiz": {"prompt": "残缺测验"},
        "beat2Debug": "broken-debug",
        "commandCards": "not-a-list",
        "unknownExtra": {"danger": True},
    }

    class _Msg:
        def __init__(self, content):
            self.content = content

    class _Choice:
        def __init__(self, content):
            self.message = _Msg(content)

    class _Resp:
        def __init__(self, content):
            self.choices = [_Choice(content)]

    async def _fake_create(*args, **kwargs):
        messages = kwargs.get("messages") or []
        if messages:
            captured_prompts.append(messages[0]["content"])
        return _Resp(json.dumps(valid_with_junk, ensure_ascii=False))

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

    monkeypatch.setattr("app.services.workshop.AsyncOpenAI", _FakeClient)
    service = WorkshopService(Settings(ai_api_key="sk-test-fake"))
    res = await service.generate_level(
        WorkshopGenerateRequest(topic="loops", difficulty="easy")
    )
    assert res.source == "ai_generated"
    assert res.verification.verified is True
    assert closed["n"] == 1
    assert captured_prompts and "front_is_wall" in captured_prompts[0]
    assert "beat1Quiz" not in res.level
    assert "beat2Debug" not in res.level
    assert "commandCards" not in res.level
    assert "unknownExtra" not in res.level
    assert res.level["entities"]["chargers"] == []
    assert res.level["entities"]["beacons"] == []
    assert res.level["entities"]["brokenNodes"] == []

    # Malformed entities & goals must be rejected by strict schema
    bad_chargers = dict(
        valid_with_junk,
        entities={**valid_with_junk["entities"], "chargers": "not-a-list"},
    )
    ok_c, _, _ = verify_generated_level(bad_chargers)
    assert ok_c is False

    bad_charger_item = dict(
        valid_with_junk,
        entities={**valid_with_junk["entities"], "chargers": [{"x": "oops", "y": 1}]},
    )
    ok_ci, _, _ = verify_generated_level(bad_charger_item)
    assert ok_ci is False

    oob_entity = dict(
        valid_with_junk,
        entities={**valid_with_junk["entities"], "chargers": [{"x": 7, "y": 2}]},
    )
    ok_oob, _, _ = verify_generated_level(oob_entity)
    assert ok_oob is False

    missing_goal_label = dict(
        valid_with_junk,
        goals=[{"id": "g1", "type": "collect_all"}],
    )
    ok_gl, _, _ = verify_generated_level(missing_goal_label)
    assert ok_gl is False

    bad_goal_id = dict(
        valid_with_junk,
        goals=[{"id": 123, "type": "collect_all", "label": "采集"}],
    )
    ok_gid, _, _ = verify_generated_level(bad_goal_id)
    assert ok_gid is False
