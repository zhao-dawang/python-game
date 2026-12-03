from fastapi.testclient import TestClient

from app.main import app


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
