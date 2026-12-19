import json
from pathlib import Path

from app.engine.sim_engine import run_level

LEVELS_PATH = Path(__file__).resolve().parents[1] / "app" / "data" / "levels.json"


def test_all_50_levels_exist_and_have_3_beat_pedagogy_metadata():
    levels = json.loads(LEVELS_PATH.read_text(encoding="utf-8"))
    assert len(levels) == 50
    chapters = [lv["chapter"] for lv in levels]
    assert set(chapters) == set(range(1, 11))
    assert len({lv["id"] for lv in levels}) == 50

    for lv in levels:
        assert lv["title"] and lv["story"]
        assert lv["syntaxCard"]["title"] and lv["syntaxCard"]["plainZh"]
        assert lv["aiMappingCard"]["title"] and lv["aiMappingCard"]["realAiCode"]
        assert lv["offlineHints"]["lv1"] and lv["offlineHints"]["lv2"] and lv["offlineHints"]["lv3"]
        assert len(lv["commandCards"]) >= 1

        # Beat 1: Predict Output Quiz
        q1 = lv["beat1Quiz"]
        assert q1["prompt"] and q1["code"] and q1["explain"]
        assert len(q1["options"]) == 3
        assert 0 <= q1["answerIndex"] < 3

        # Beat 2: Spot-the-Bug Drill
        q2 = lv["beat2Debug"]
        assert q2["prompt"] and q2["buggyCode"] and q2["explain"]
        assert len(q2["options"]) == 3
        assert 0 <= q2["answerIndex"] < 3


def test_hello_accepts_any_case_without_changing_output_or_uppercase_exercises():
    levels = {lv["id"]: lv for lv in json.loads(LEVELS_PATH.read_text(encoding="utf-8"))}
    for word in ("Hello", "hello", "HELLO", "hElLo"):
        result = run_level(levels["1-1"], f'print("{word}")')
        assert result["passed"] and result["stars"] == 3
        assert result["stdout"] == [word]
    assert not run_level(levels["1-1"], 'print("helo")')["passed"]
    cleaning = levels["2-3"]
    assert not run_level(cleaning, cleaning["referenceSolution"].replace(".upper()", ""))["passed"]


def test_every_reference_solution_earns_3_stars_and_starter_does_not_pass():
    levels = json.loads(LEVELS_PATH.read_text(encoding="utf-8"))
    for lv in levels:
        ref = run_level(lv, lv["referenceSolution"])
        assert ref["ok"] is True, f"{lv['id']} reference failed: {ref['error']}"
        assert ref["passed"] is True, f"{lv['id']} goals failed: {ref['checks']}"
        assert ref["stars"] == 3, f"{lv['id']} got {ref['stars']} stars ({ref['star_tip']})"

        starter = run_level(lv, lv["starterCode"])
        assert starter["passed"] is False, f"{lv['id']} starterCode unexpectedly passed!"
