import importlib.util
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))
spec = importlib.util.spec_from_file_location("next_run_verdict", SCRIPTS / "next_run_verdict.py")
nrv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nrv)


def test_all_three_pass():
    keep, why = nrv.keep_rule(0.60, 0.40, 0.80)
    assert keep and why == []


def test_sim_equal_to_today_passes():
    assert nrv.keep_rule(0.541, 0.4, 0.8)[0]


def test_sim_just_below_fails():
    keep, why = nrv.keep_rule(0.540, 0.4, 0.8)
    assert not keep and "simulated F20" in why[0]


def test_real_f20_equal_to_today_fails():
    keep, why = nrv.keep_rule(0.6, 0.099, 0.8)
    assert not keep and "real F20" in why[0]


def test_front_back_equal_to_today_fails():
    keep, why = nrv.keep_rule(0.6, 0.4, 0.604)
    assert not keep and "front/back" in why[0]


def test_compared_at_three_decimals():
    assert nrv.keep_rule(0.5406, 0.4, 0.8)[0]  # rounds to 0.541
    assert not nrv.keep_rule(0.6, 0.0994, 0.8)[0]  # rounds to 0.099


def test_all_fail_lists_every_reason_and_missing_value_fails():
    keep, why = nrv.keep_rule(0.3, 0.05, 0.5)
    assert not keep and len(why) == 3
    keep, why = nrv.keep_rule(None, 0.4, 0.8)
    assert not keep and why == ["simulated F20 missing"]


def test_merge_adds_and_replaces():
    r0 = {"exp": "where_binaural", "sim_f20": 0.541}
    r1 = {"exp": "where_binaural_r1", "sim_f20": 0.5}
    rows = nrv.merge_rows(None, r0)
    rows = nrv.merge_rows(rows, r1)
    assert set(rows) == {"where_binaural", "where_binaural_r1"}
    rows2 = nrv.merge_rows(rows, {"exp": "where_binaural_r1", "sim_f20": 0.6})
    assert rows2["where_binaural_r1"]["sim_f20"] == 0.6
    assert rows2["where_binaural"] == r0
    assert rows["where_binaural_r1"]["sim_f20"] == 0.5  # input not mutated


def test_markdown_has_rows_verdict_and_bte_note():
    rows = {
        "where_binaural": {
            "exp": "where_binaural",
            "sim_f20": 0.541,
            "real_f20": 0.099,
            "real_fb_half": 0.604,
        },
        "where_binaural_r1": {
            "exp": "where_binaural_r1",
            "sim_f20": 0.55,
            "real_f20": 0.3,
            "real_fb_half": 0.7,
            "bte_f20": 0.4,
        },
    }
    md = nrv.render_markdown(rows)
    assert "R0" in md and "R1" in md and "R2" not in md
    assert "PASS" in md and "baseline" in md
    assert "not scored locally" in md and "does not decide" in md
