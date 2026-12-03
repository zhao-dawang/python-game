"""Regression tests pinning every Critical & Important backend review finding."""

from pathlib import Path
from fastapi.testclient import TestClient

from app.engine.sim_engine import run_level
from app.main import app
from app.services.workshop import verify_generated_level


def _mini_level():
    return {
        "id": "sec-1",
        "grid": {"width": 5, "height": 5, "walls": []},
        "botStart": {"x": 0, "y": 0, "dir": "E", "energy": 100},
        "entities": {},
        "scenarioData": {},
        "goals": [{"id": "g1", "type": "reach", "x": 1, "y": 0, "label": "前进"}],
    }


def test_spa_handler_blocks_path_traversal(tmp_path, monkeypatch):
    # Ensure a real dist dir with index.html and an outside secret file
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<html>ok</html>", encoding="utf-8")
    (tmp_path / "secret.env").write_text("AI_API_KEY=super-secret", encoding="utf-8")

    monkeypatch.setattr("app.main.FRONTEND_DIST", dist)
    client = TestClient(app)
    resp = client.get("/%2e%2e/secret.env")
    assert resp.status_code == 200
    assert "super-secret" not in resp.text


def test_sandbox_blocks_module_leaks_frame_escapes_and_import_alias():
    lv = _mini_level()
    exploits = [
        "import json\njson.codecs.open('x')\n",
        "import re\nre.enum.sys.modules['os']\n",
        "f = __import__\nf('os')\n",
        "holder = []\ndef g():\n    yield holder[0].gi_frame.f_back.f_globals\ngen = g()\nholder.append(gen)\nstream_report(gen)\n",
        "x = (1).__class__\n",
        "sum(1 for _ in range(100000000))\n",
        "x = 10 ** 10 ** 6\n",
        "x = pow(10, 1000000)\n",
        'x = "{0.__globals__[sys].modules[os].name}".format(move)\n',
        'x = "{m.__globals__}".format_map({"m": move})\n',
    ]
    for code in exploits:
        res = run_level(lv, code, max_ticks=200)
        assert res["ok"] is False, f"Exploit unexpectedly succeeded: {code}"


def test_safe_repr_does_not_execute_custom_looping_repr_or_blow_up():
    lv = _mini_level()
    code = """
class Evil:
    def __repr__(self):
        while True:
            pass
e = Evil()
big = list(range(50000))
move()
"""
    res = run_level(lv, code, max_ticks=200)
    assert res["ok"] is True
    assert res["passed"] is True
    last_locals = res["frames"][-1]["locals"]
    assert len(last_locals["big"]) <= 125
    assert "Evil" in last_locals["e"]


def test_action_count_and_final_frame_preserved_when_many_lines_run():
    lv = _mini_level()
    lv["goals"] = [{"id": "g1", "type": "say_contains", "substring": "DONE", "label": "完成"}]
    code = "x = 0\nfor i in range(120):\n    x += 1\n    y = x * 2\n    z = y - 1\nsay('DONE')\n"
    res = run_level(lv, code, max_ticks=2000, max_frames=80)
    assert res["ok"] is True
    assert res["passed"] is True
    assert res["action_count"] == 1
    assert res["frames"][-1]["action"] == "finish"


def test_workshop_verifier_rejects_malformed_types_and_missing_ui_fields():
    malformed_candidates = [
        {"grid": {"width": 5, "height": 5, "walls": [["a", 1]]}, "botStart": {"x": 0, "y": 0}},
        {"grid": {"width": 5, "height": 5, "walls": None}, "botStart": {"x": 0, "y": 0, "energy": "high"}},
        {
            "id": "ai-missing-ui",
            "title": "缺UI字段",
            "story": "缺少 syntaxCard",
            "topic": "loops",
            "grid": {"width": 5, "height": 5, "walls": []},
            "botStart": {"x": 0, "y": 0, "dir": "E", "energy": 100},
            "entities": {},
            "starterCode": "move()",
            "referenceSolution": "move(2)\n",
            "goals": [{"id": "g1", "type": "reach", "x": 2, "y": 0, "label": "到达"}],
        },
    ]
    for cand in malformed_candidates:
        ok, reason, _ = verify_generated_level(cand)
        assert ok is False, f"Malformed candidate unexpectedly passed: {cand}"
        assert reason
