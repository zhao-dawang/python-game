from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app
from app.rate_limit import SlidingWindowRateLimiter


client = TestClient(app)


def test_health_and_levels_endpoints():
    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["ai_mode"] in ("online", "offline")
    assert body["levels_count"] == 50

    levels_resp = client.get("/api/levels")
    assert levels_resp.status_code == 200
    levels = levels_resp.json()["levels"]
    assert len(levels) == 50
    assert levels[0]["id"] == "1-1"
    assert levels[-1]["id"] == "10-5"


def test_mentor_hint_sse_stream_endpoint():
    resp = client.post(
        "/api/mentor/hint",
        json={
            "level_id": "1-1",
            "level_title": "初次启动",
            "objective": "拾取晶石",
            "concepts": ["函数调用"],
            "user_code": "move()",
            "hint_level": 1,
        },
    )
    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers["content-type"]
    assert resp.headers["cache-control"] == "no-store"
    assert '"type": "delta"' in resp.text
    assert '"type": "done"' in resp.text


def test_workshop_generate_endpoint_and_validation():
    ok_resp = client.post(
        "/api/workshop/generate",
        json={"topic": "loops", "difficulty": "easy"},
    )
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert data["verification"]["verified"] is True
    assert data["level"]["topic"] == "loops"

    bad_resp = client.post(
        "/api/workshop/generate",
        json={"topic": "invalid_topic_xyz", "difficulty": "easy"},
    )
    assert bad_resp.status_code == 422


def test_online_rate_limit_blocks_excess_calls_and_exempts_offline(monkeypatch):
    tight_limiter = SlidingWindowRateLimiter(limit_per_hour=2)
    monkeypatch.setattr("app.main.rate_limiter", tight_limiter)

    # 1. Offline mode is completely exempt (3+ calls succeed)
    monkeypatch.setattr("app.main.get_settings", lambda: Settings(ai_api_key=""))
    for _ in range(3):
        resp = client.post(
            "/api/workshop/generate",
            json={"topic": "loops", "difficulty": "easy"},
            headers={"x-forwarded-for": "10.0.0.1"},
        )
        assert resp.status_code == 200

    # 2. Online mode enforces 429 + Retry-After after 2 calls from the same IP
    monkeypatch.setattr(
        "app.main.get_settings",
        lambda: Settings(ai_api_key="sk-fake-test-key"),
    )

    async def _fake_stream(_self, _req):
        yield 'data: {"type": "delta", "content": "ok"}\n\n'
        yield 'data: {"type": "done", "mode": "online"}\n\n'

    monkeypatch.setattr("app.services.mentor.MentorService.stream_hint", _fake_stream)

    payload = {
        "level_id": "1-1",
        "level_title": "测试",
        "objective": "输出 Hello",
        "concepts": ["print"],
        "user_code": "print()",
        "hint_level": 1,
    }
    for _ in range(2):
        ok_resp = client.post(
            "/api/mentor/hint",
            json=payload,
            headers={"x-forwarded-for": "203.0.113.9"},
        )
        assert ok_resp.status_code == 200

    blocked = client.post(
        "/api/mentor/hint",
        json=payload,
        headers={"x-forwarded-for": "203.0.113.9"},
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers
    assert "每小时上限" in blocked.json()["detail"]
