import pytest

from app.engine.sim_engine import run_level, translate_python_error, validate_and_instrument_code


def _base_level(**overrides):
    level = {
        "id": "t-1",
        "grid": {"width": 5, "height": 4, "walls": [[2, 0]]},
        "botStart": {"x": 0, "y": 1, "dir": "E", "energy": 100},
        "entities": {
            "crystals": [{"id": "c1", "x": 2, "y": 1, "energy": 60, "kind": "amber"}],
            "brokenNodes": [{"id": "n1", "x": 3, "y": 1, "code": "ERR-42"}],
            "chargers": [{"x": 4, "y": 1}],
        },
        "scenarioData": {},
        "goals": [{"id": "g1", "type": "collect_all", "label": "采集全部晶石"}],
        "starRule": {"requiredBadge": "has_for", "tip": "用 for 循环拿满 3 星"},
    }
    level.update(overrides)
    return level


def test_basic_move_collect_and_star_rule():
    level = _base_level()
    res_no_for = run_level(level, "move()\nmove()\ncollect()\n")
    assert res_no_for["ok"] is True
    assert res_no_for["passed"] is True
    assert res_no_for["stars"] == 2
    assert "for" in res_no_for["star_tip"]
    assert len(res_no_for["frames"]) >= 3

    res_with_for = run_level(level, "for _ in range(2):\n    move()\ncollect()\n")
    assert res_with_for["ok"] is True
    assert res_with_for["passed"] is True
    assert res_with_for["stars"] == 3


def test_wall_collision_reports_friendly_chinese_error():
    level = _base_level(
        botStart={"x": 0, "y": 0, "dir": "N", "energy": 100},
        goals=[{"id": "g1", "type": "reach", "x": 1, "y": 0, "label": "到达目标"}],
    )
    res = run_level(level, "move()\n")
    assert res["ok"] is False
    assert res["passed"] is False
    assert res["error"]["type"] == "PyBotCollisionError"
    assert "边界" in res["error"]["friendly_zh"] or "撞" in res["error"]["friendly_zh"]


def test_infinite_loop_and_sandbox_escape_blocked():
    level = _base_level(
        entities={},
        goals=[{"id": "g1", "type": "reach", "x": 2, "y": 1, "label": "前进"}],
    )
    loop_res = run_level(level, "while True:\n    pass\n", max_ticks=150)
    assert loop_res["ok"] is False
    assert loop_res["error"]["type"] == "PyBotLoopLimitError"
    assert "死循环" in loop_res["error"]["friendly_zh"]

    for bad_code in [
        "import os\n",
        "from sys import exit\n",
        "__import__('os')\n",
        "open('secret.txt')\n",
        "eval('1+1')\n",
        "exec('x=1')\n",
    ]:
        bad_res = run_level(level, bad_code)
        assert bad_res["ok"] is False
        assert bad_res["error"]["type"] == "PyBotSecurityError"


def test_locals_truncation_handles_cyclic_and_huge_values():
    level = _base_level(
        entities={},
        goals=[{"id": "g1", "type": "reach", "x": 1, "y": 1, "label": "前进一格"}],
    )
    code = "a = []\na.append(a)\nbig = 'x' * 5000\nmove()\n"
    res = run_level(level, code)
    assert res["ok"] is True
    assert res["passed"] is True
    last_locals = res["frames"][-1]["locals"]
    assert "big" in last_locals
    assert len(last_locals["big"]) <= 125
    assert "a" in last_locals


def test_ch4_to_ch6_deterministic_scenario_apis():
    level = _base_level(
        entities={"brokenNodes": [{"id": "n1", "x": 1, "y": 1, "code": "OVERHEAT"}]},
        scenarioData={
            "beacons": {"B1": ["TIMEOUT", "OK:98"]},
            "crates": [
                {"id": "K1", "priority": 1, "item": "core"},
                {"id": "K2", "priority": "bad"},
            ],
            "manualDocs": [
                {"id": "d1", "title": "散热修复", "keywords": ["OVERHEAT", "cool"], "action": "COOL_RESET"},
                {"id": "d2", "title": "电源校准", "keywords": ["VOLTAGE"], "action": "REBOOT"},
            ],
            "toolPlanJson": '[{"tool": "move", "args": {"steps": 1}}, {"tool": "repair", "args": {}}]',
        },
        goals=[
            {"id": "g1", "type": "repair_all", "label": "修复全部故障节点"},
            {"id": "g2", "type": "crates_routed", "expected": {"K1": True, "K2": False}, "label": "分流全部工单箱"},
            {"id": "g3", "type": "stream_min_events", "count": 2, "label": "推送流式汇报"},
        ],
    )
    code = """
import json

val = None
for _ in range(3):
    try:
        val = read_sensor("B1")
        break
    except TimeoutError:
        continue

for c in get_crates():
    ok = isinstance(c.get("priority"), int) and "item" in c
    route_crate(c["id"], ok)

def gen():
    yield {"step": 1, "val": val}
    yield {"step": 2, "status": "done"}

stream_report(gen())
plan = json.loads(get_tool_plan_json())
execute_tool_plan(plan)
"""
    res = run_level(level, code)
    assert res["ok"] is True, res["error"]
    assert res["passed"] is True, res["checks"]


def test_error_translator_and_ast_badges():
    _, badges = validate_and_instrument_code(
        "class Bot:\n    def go(self, n: int) -> int:\n        for i in range(n):\n            if i > 0:\n                yield f'{i}'\n"
    )
    assert badges["has_class"] is True
    assert badges["has_def"] is True
    assert badges["has_type_hints"] is True
    assert badges["has_for"] is True
    assert badges["has_if"] is True
    assert badges["has_yield"] is True
    assert badges["has_fstring"] is True

    err = translate_python_error("KeyError", "'core'", 4)
    assert err["error_topic"] == "list_dict"
    assert "字典" in err["friendly_zh"]
