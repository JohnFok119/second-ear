# Colab speed (next-run-C10)

One training pass (epoch) on the T4, 2026-12-18, in-ear + behind-the-ear training set, `configs/where_binaural_r2.yaml`.
Source: Drive `second-ear/runs/timing_Tesla_T4.json`.

| Loader workers | Waiting for data (s) | Card work (s) | Whole pass (s) |
|---|---|---|---|
| 0 | 1000.9 | 110.5 | 1111.4 |
| 2 | 923.9 | 192.5 | 1116.5 |

- The card is busy about 10% of the pass; 90% is the computer preparing examples. A larger card would not help,
  so by the plan's rule no larger card is tried.
- Cause found on the laptop: building the target maps (`dense_targets`) was 95% of the time per example, most of it
  in `np.maximum.at`. Follow-up next-run-C13 makes one blob per distinct direction and takes the max in a few passes:
  11.7 ms to 1.6 ms per example on the laptop (7x), same maps (test in `tests/test_targets.py`).
- Expected after C13: a pass of roughly 4 to 5 minutes instead of 18.5. To be confirmed by R1's first epoch log.
