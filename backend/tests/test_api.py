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

    # 2. Online mode enforces 429 + Retry-After and ignores spoofed X-Forwarded-For by default
    monkeypatch.setattr(
        "app.main.get_settings",
        lambda: Settings(ai_api_key="sk-fake-test-key", trust_proxy_headers=False),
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
    for fake_ip in ("198.51.100.1", "198.51.100.2"):
        ok_resp = client.post(
            "/api/mentor/hint",
            json=payload,
            headers={"x-forwarded-for": fake_ip},
        )
        assert ok_resp.status_code == 200

    # Rotating X-Forwarded-For cannot bypass quota when trust_proxy_headers is False
    blocked = client.post(
        "/api/mentor/hint",
        json=payload,
        headers={"x-forwarded-for": "198.51.100.3"},
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers
    assert "每小时上限" in blocked.json()["detail"]


def test_online_rate_limit_trusted_proxy_uses_rightmost_xff(monkeypatch):
    tight_limiter = SlidingWindowRateLimiter(limit_per_hour=2)
    monkeypatch.setattr("app.main.rate_limiter", tight_limiter)
    monkeypatch.setattr(
        "app.main.get_settings",
        lambda: Settings(ai_api_key="sk-fake-test-key", trust_proxy_headers=True),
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
    # Client-spoofed left-side prefixes still map to rightmost proxy-appended IP 203.0.113.9
    for spoofed_prefix in ("10.0.0.1", "10.0.0.2"):
        resp = client.post(
            "/api/mentor/hint",
            json=payload,
            headers={"x-forwarded-for": f"{spoofed_prefix}, 203.0.113.9"},
        )
        assert resp.status_code == 200

    blocked = client.post(
        "/api/mentor/hint",
        json=payload,
        headers={"x-forwarded-for": "10.0.0.3, 203.0.113.9"},
    )
    assert blocked.status_code == 429

    # Distinct rightmost client IP gets its own quota bucket
    other_ip = client.post(
        "/api/mentor/hint",
        json=payload,
        headers={"x-forwarded-for": "10.0.0.3, 198.51.100.7"},
    )
    assert other_ip.status_code == 200


def test_mentor_hint_enforces_field_length_limits():
    base = {
        "level_id": "1-1",
        "level_title": "测试",
        "objective": "输出 Hello",
        "concepts": ["print"],
        "user_code": "print()",
        "hint_level": 1,
    }
    oversized_cases = [
        {**base, "error_type": "E" * 81},
        {**base, "error_message": "M" * 1001},
        {**base, "concepts": [f"c{i}" for i in range(21)]},
        {**base, "concepts": ["x" * 81]},
        {**base, "offline_hints": {"lv1": "h" * 601, "lv2": "ok", "lv3": "ok"}},
    ]
    for bad_payload in oversized_cases:
        resp = client.post("/api/mentor/hint", json=bad_payload)
        assert resp.status_code == 422, f"Expected 422 for payload: {bad_payload.keys()}"
