from dataclasses import replace

import numpy as np
import pytest

from secondear.binaural.hrir import BTE_RECEIVERS, load_hrirs, nearest_index
from secondear.scene.generate import SceneConfig, generate_scene
from secondear.scene.sources import (
    hrtf_subject_id,
    list_bte_subjects,
    list_hrtf_subjects,
)

BTE = list_bte_subjects()
pytestmark = pytest.mark.skipif(not BTE, reason="MMHR BKwHA_s.sofa not present")
FS = 24000


def _onset(x):
    return int(np.argmax(np.abs(x) > 0.1 * np.abs(x).max()))


def _energy_db(x):
    return 10 * np.log10(np.sum(x**2))


def test_default_load_unchanged():
    hutubs = [p for p in list_hrtf_subjects() if p.parent.name == "hutubs"]
    if not hutubs:
        pytest.skip("no HUTUBS file")
    a, b = load_hrirs(hutubs[0], FS), load_hrirs(hutubs[0], FS, receivers=None)
    assert np.array_equal(a.left, b.left) and np.array_equal(a.right, b.right)
    assert np.array_equal(a.azi, b.azi) and np.array_equal(a.zen, b.zen)


def test_bte_not_in_default_list_and_id():
    assert BTE[0] not in list_hrtf_subjects()
    assert hrtf_subject_id(BTE[0]) == "mmhr/BKwHA"
    assert BTE[0].name in BTE_RECEIVERS


@pytest.mark.parametrize("az, left_first", [(90.0, True), (-90.0, False)])
def test_bte_left_right(az, left_first):
    h = load_hrirs(BTE[0], FS)
    i = nearest_index(az, 0.0, h)
    near, far = (h.left[i], h.right[i]) if left_first else (h.right[i], h.left[i])
    assert _onset(near) < _onset(far)
    assert _energy_db(near) > _energy_db(far)


def test_bte_front_symmetric():
    h = load_hrirs(BTE[0], FS)
    i = nearest_index(0.0, 0.0, h)
    assert abs(_energy_db(h.left[i]) - _energy_db(h.right[i])) < 3.0


def test_bte_scene_renders_finite():
    cfg = SceneConfig(duration_s=6.0, mean_events=4.0, brir_share=0.0)
    clips = [
        {"fname": str(i), "class_idx": i % 13, "duration_s": 1.0 + i % 3, "split": "train"}
        for i in range(10)
    ]

    def clip(row, fs):
        return np.random.default_rng(int(row["fname"])).standard_normal(int(row["duration_s"] * fs))

    audio, _ = generate_scene(replace(cfg), 1, clips, BTE, clip_loader=clip)
    assert audio.shape[0] == 2 and audio.shape[1] > 0 and np.isfinite(audio).all()
