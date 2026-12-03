import json
import re
from pathlib import Path

from app.engine.sim_engine import run_level

LEVELS_PATH = Path(__file__).resolve().parents[1] / "app" / "data" / "levels.json"


def test_all_18_levels_exist_and_have_required_curriculum_metadata():
    levels = json.loads(LEVELS_PATH.read_text(encoding="utf-8"))
    assert len(levels) == 18
    ids = [lv["id"] for lv in levels]
    expected_ids = [f"{c}-{n}" for c in range(1, 7) for n in range(1, 4)]
    assert ids == expected_ids

    for lv in levels:
        assert lv["title"] and lv["story"]
        assert lv["syntaxCard"]["title"]
        assert lv["syntaxCard"]["plainZh"]
        assert lv["syntaxCard"]["snippet"]
        assert lv["aiMappingCard"]["title"]
        assert lv["aiMappingCard"]["gameCode"]
        assert lv["aiMappingCard"]["realAiCode"]
        assert lv["aiMappingCard"]["takeaway"]
        assert lv["offlineHints"]["lv1"]
        assert lv["offlineHints"]["lv2"]
        assert lv["offlineHints"]["lv3"]
        assert len(lv["quickSnippets"]) >= 1
        # Interactive zero-base step-by-step walkthrough & Chinese command cards
        assert 2 <= len(lv["walkthrough"]) <= 3, f"{lv['id']} walkthrough should have 2-3 concise steps"
        for step in lv["walkthrough"]:
            assert step["title"] and step["instruction"]
            if step.get("checkRegex"):
                assert re.search(step["checkRegex"], lv["referenceSolution"], re.DOTALL), (
                    f"{lv['id']} walkthrough regex {step['checkRegex']} did not match referenceSolution"
                )
        assert len(lv["commandCards"]) >= 1, f"{lv['id']} missing bilingual commandCards"
        for card in lv["commandCards"]:
            assert card["code"] and card["zh"]


def test_every_reference_solution_earns_3_stars_and_starter_does_not_pass():
    levels = json.loads(LEVELS_PATH.read_text(encoding="utf-8"))
    for lv in levels:
        ref = run_level(lv, lv["referenceSolution"])
        assert ref["ok"] is True, f"{lv['id']} reference failed: {ref['error']}"
        assert ref["passed"] is True, f"{lv['id']} goals failed: {ref['checks']}"
        assert ref["stars"] == 3, f"{lv['id']} got {ref['stars']} stars ({ref['star_tip']})"

        starter = run_level(lv, lv["starterCode"])
        assert starter["passed"] is False, f"{lv['id']} starterCode unexpectedly passed!"
