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

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            self.chat = _FakeChat()

    monkeypatch.setattr("app.services.workshop.AsyncOpenAI", _FakeClient)
    service = WorkshopService(Settings(ai_api_key="sk-test-fake"))
    res = await service.generate_level(
        WorkshopGenerateRequest(topic="loops", difficulty="easy")
    )
    assert calls["n"] == 2  # initial try + 1 retry
    assert res.source == "procedural_fallback"
    assert res.verification.verified is True
