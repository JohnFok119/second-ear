"""Guess-must-last filter (persist) in heatmap_to_events."""

import numpy as np

from secondear.core import Event, Grid, heatmap_to_events, persist_filter


def _blob(grid, az_i, el_i):
    m = np.zeros((len(grid.el_deg), len(grid.az_deg)), dtype=np.float32)
    m[el_i, az_i] = 0.9
    return m


def test_persist_zero_is_identical():
    grid = Grid.default()
    rng = np.random.default_rng(0)
    hm = (rng.random((6, 1, 37, 72)) ** 6).astype(np.float32)
    a = heatmap_to_events(hm, grid, threshold=0.3)
    b = heatmap_to_events(hm, grid, threshold=0.3, persist=0)
    assert a == b


def test_single_frame_peak_dropped():
    grid = Grid.default()
    hm = np.zeros((5, 1, 37, 72), dtype=np.float32)
    hm[2, 0] = _blob(grid, 10, 18)
    assert len(heatmap_to_events(hm, grid, threshold=0.5)) == 1
    assert heatmap_to_events(hm, grid, threshold=0.5, persist=1) == []


def test_steady_peak_kept_from_second_frame():
    grid = Grid.default()
    hm = np.zeros((5, 1, 37, 72), dtype=np.float32)
    for t in range(1, 5):
        hm[t, 0] = _blob(grid, 10, 18)
    ev = heatmap_to_events(hm, grid, threshold=0.5, persist=1)
    assert [e.frame for e in ev] == [2, 3, 4]


def test_persist_filter_same_channel_only():
    ev = [Event(0, 0, 0.0, 0.0), Event(1, 1, 0.0, 0.0)]
    assert persist_filter(ev) == []
