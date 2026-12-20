import json
from pathlib import Path

from app.engine.sim_engine import run_level


LEVELS = {
    lv["id"]: lv
    for lv in json.loads(
        (Path(__file__).resolve().parents[1] / "app" / "data" / "levels.json")
        .read_text(encoding="utf-8")
    )
}


def test_feedback_names_actual_print_and_never_reveals_hidden_target():
    level = {
        **LEVELS["1-1"],
        "goals": [{
            "id": "g1", "type": "stdout_contains", "label": "显示本关计算结果",
            "substring": "answer-not-in-the-label",
        }],
    }
    wrong = run_level(level, 'print("world")')
    assert wrong["ok"] and not wrong["passed"] and wrong["stars"] == 0
    feedback = wrong["checks"][0]["feedback"]
    assert '最后一条输出："world"' in feedback and "核对 print()" in feedback
    assert "answer-not-in-the-label" not in feedback

    no_output = run_level(level, "pass")
    assert no_output["checks"][0]["feedback"].startswith("没有 print() 输出")
    long_output = run_level(level, 'print("A" * 500)')
    assert 'A' * 64 + '…' in long_output["checks"][0]["feedback"]
    assert 'A' * 65 not in long_output["checks"][0]["feedback"]

    good = run_level(LEVELS["1-1"], 'print("hello")')
    assert good["passed"] and good["stars"] == 3
    assert "feedback" not in good["checks"][0]


def test_feedback_changes_when_robot_is_on_the_crystal_and_clears_on_success():
    off = run_level(LEVELS["1-2"], 'print("GO")')
    on = run_level(LEVELS["1-2"], 'print("GO")\nmove(2)')
    fixed = run_level(LEVELS["1-2"], 'print("GO")\nmove(2)\ncollect()')
    assert off["checks"][0]["passed"] and on["checks"][0]["passed"]
    assert "已采集 0/1 颗晶石。到晶石所在格" in off["checks"][1]["feedback"]
    assert "已采集 0/1 颗晶石。已站在晶石上" in on["checks"][1]["feedback"]
    assert fixed["passed"] and fixed["stars"] == 3
    assert all("feedback" not in check for check in fixed["checks"])


def test_feedback_other_examples_and_no_guess_when_execution_has_an_error():
    location = run_level(LEVELS["3-3"], "pass")
    bot = location["final_state"]
    assert f"机器人停在 ({bot['x']}, {bot['y']})" in location["checks"][0]["feedback"]

    error = run_level(LEVELS["1-2"], 'print("GO")\n10 / 0')
    assert not error["ok"] and error["error"]["lineno"] == 2
    assert all("feedback" not in check for check in error["checks"])

    parse_error = run_level(LEVELS["1-1"], 'print("GO"')
    assert not parse_error["ok"] and parse_error["error"]["lineno"] == 1
    assert all("feedback" not in check for check in parse_error["checks"])


def test_list_levels_give_python_list_feedback_without_mentioning_json():
    for level_id in ("5-2", "5-4", "5-5"):
        wrong = run_level(LEVELS[level_id], "print([1, 2])\nmove(2)\ncollect()")
        assert wrong["ok"] and not wrong["passed"]
        feedback = wrong["checks"][0]["feedback"]
        assert "JSON" not in feedback.upper()
        assert "列表" in feedback
        assert '最后一条输出："[1, 2]"' in feedback

    # Chapter 8 JSON level still keeps strict JSON feedback
    wrong_json = run_level(
        LEVELS["8-3"],
        'move(2)\ncollect()\nprint({"bot": "PyBot", "ok": True, "count": 1})',
    )
    assert wrong_json["ok"] and not wrong_json["passed"]
    json_feedback = wrong_json["checks"][1]["feedback"]
    assert "JSON" in json_feedback
