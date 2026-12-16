# next-run: design

Chunks and the contract: `PLAN.md`. Facts below were read from the code on 2026-12-15 (`main` at `8c3fc09`).

## What is true today

| Thing | Today | Where |
|---|---|---|
| Guesses | Each 0.1 s the model's map is cut at a bar (0.3 two ears, 0.2 right ear); peaks at least 10 degrees apart, at most 5; no memory from one moment to the next | `heatmap_to_events`, `src/secondear/core.py:120` |
| How the bar was picked | Best fair score on 300 clean practice scenes, no café noise | `scripts/pick_threshold.py`, `results/where_*/threshold_val.json` |
| Café clip | One listener who never moves, at the seat; every sound snapped to a measured room response | `coffee_shop_v3.py:165`, `_source` `:96` |
| Walking parts of the walk | The seat's sound, only quieter; marks use the seat's guesses | `web/cafe/storysound.js:8`, `marks-data.js:69` |
| Street clip | 20 s loop for a listener who stands still; truth list, no model run | `src/secondear/scene/street.py`, `web/clips/street.json` |
| Street picture | Parked cars, six walkers and a bird on the wall clock, not tied to the sound | `web/cafe/outdoor.js:741`, `cafe.js:482` |
| Older café page, seat view | No model guesses shown | `web/cafe/cafe.js:266` |
| Real recordings (46) | Whole direction 0.099 (chance about 0.04); left or right 0.479 (chance 0.234); correct front or back half 0.604 | `results/phase7/`, `results/phase8/verdict.md` |
| Phase 8 | Fine-tuning on 12 real recordings lifted the real score to 0.543 but dropped the simulated test from 0.541 to 0.405, and used the same room and head as the test | `results/phase8/verdict.md` |

On the café clip (`web/clips/cafe_v6_words.json`): two ears find 54%, 19% of guesses are right, 2.9 guesses per real
sound; right ear 26%, 6%, 4.5.

## Flow

```
C1 practice cafés ──▶ C2 guess less ──────────────────────────────┐
                                                                  ▼
C3 listener can move ──▶ C4 street heard walking ──▶ C5 street marks ──▶ C6 café walking parts ──▶ C7 ring
                                                                  │
C8 new head ──▶ C9 data to Drive ──▶ C10 Colab runs ──▶ C11 verdict ──▶ C12 wrap
        (C8 and C9 start right after C2, so Colab can train while C3 to C7 are built)
```

## Row 3: guess less (C1, C2)

- **Why a yardstick first.** Tuning on the site's own clip would be marking our own homework. C1 makes 20 other
  cafés with `build_scene`'s recipe and other seeds: other LibriSpeech and FSD50K clips already on disk, other event
  times, the same room. They are stored in `data\practice_cafes\` (not tracked) and scored by the same functions as
  the export (`count_clip`, `summarize` in `secondear.eval.agnostic`).
- **What is tuned.** `threshold` (0.05 steps), `min_sep_deg`, `max_events_per_frame`, and one new option in
  `heatmap_to_events`: persistence (keep a peak only if a peak within 20 degrees was there in 2 of the last 3
  frames). Defaults stay as they are, so every older result is unchanged.
- **What is chosen.** The setting with the best fair score (F20) on the practice cafés, per model. It is written to
  `results/<model>/decode_cafe.json` and `export_cafe_v3.py` reads it for café clips only.
- **Expected side effect, to be said plainly on the site:** "found" will go down while "guesses right" goes up.
  Which number the end card shows is Johnny's call (plan page, question A).

## Rows 4 and 5: a listener who moves (C3 to C6)

- **Path.** `scripts/export_path.mjs` samples `poseAt` (`web/cafe/path.js:249`) every 0.1 s for every walking beat
  and writes `web/scenes/walk_path.json` (place, heading). Python reads it; the site keeps using `path.js`.
- **Clip format.** A clip json gets `listener: [[x, z, heading_deg], ...]`, one per frame. Truth and guesses stay
  relative to the listener's head, as now. `markPosition` (`marks-data.js:69`) turns a guess into a place in the
  room from the listener's pose at that frame; for a clip without `listener` it behaves as today (C3's check).
- **Street (C4, C5).** Free air: `street.py` already cuts moving sources into 0.1 s pieces (`_moving`, `:170`), so
  a moving listener is the same sum with the listener's pose taken off each source's place. Exact at every place.
  The passes of `car_1` and `car_2` become cars in `outdoor.js`, read from `street.json`; with sound on, `tv`
  follows the street audio's clock (today it never does, `cafe.js:482`). The model runs once on the loop.
- **Café walking parts (C6).** The room responses were measured for one listener place, so a moved listener is an
  approximation: for each 1 s step the source's direction and distance from the listener are worked out and the
  closest measured response is used (distance set 1.5, 2.93, 3.97, 5.49 m; each covers only part of the circle), with
  the level corrected for distance. The share of sound-moments more than 10 degrees off is the honesty number. Over
  25%: the chunk is parked and a simulated room is proposed instead of shipping a wrong picture.
- **Not changed.** The seat parts of the clip (sound, marks, words, the two end card numbers' source frames).

## Row 6: sound ring (C7)

A ring in a new layer beside `.cafe-mark-layer` (`marks.js:22`), `cafe.html` only, seat view only. Each guess of
the active model is a dot at its direction turned by the camera's heading; "show the answer" adds the truth ticks.
Angles come from a pure function in `marks-data.js`, so a node check covers them.

## Row 7: front and back on real recordings (C8 to C11)

- **The idea.** The model learned from head measurements taken inside the ear canal; the real recordings were made
  with hearing-aid microphones behind the ear. The small cues that tell front from back differ. Practice scenes
  made with behind-the-ear measurements should close that gap without touching the real test set.
- **The head.** MMHR-HRTF v1.3.1, file `BKwHA_s.sofa` (213 MB, CC BY 4.0). One head only. The channel order is not
  documented: C8 reads it from the file and proves left and right with a test. Loader: `load_hrirs`
  (`src/secondear/binaural/hrir.py:26`), subject list `sources.py:126`.
- **Data.** 2,000 train, 300 validation and 300 test scenes with the new head, same recipe as `binaural_v2`
  (`scripts/generate_binaural.py`). Audio is made and turned into features in batches of 200 and deleted, so the peak
  is about 2 GB of audio plus about 5 GB of float16 features (`scripts/pack_features_f16.py`). The 4,000 in-ear
  scenes are already on Drive as shards.
- **Runs** (one change each, same three tests, as in Phase 7):

| Run | Start | Data | Question |
|---|---|---|---|
| R0 | today's `where_binaural` | none | the line to beat (scores exist) |
| R1 | today's model, small learning rate | 4,000 in-ear + 2,000 behind-the-ear | is a short top-up enough? |
| R2 | from scratch | the same mix | does the mix help when learned from the start? |

- **Tests.** Simulated test (300 in-ear scenes, F20 0.541 today); real recordings (F20 0.099, front or back half
  0.604); practice cafés from C1. The new head's own test scenes are reported but do not decide, because the same
  head was in training.
- **Keep rule.** Keep R1 or R2 only if its simulated F20 is at least 0.541 and its real-recording F20 and front or
  back share are both above today's. No fine-tuning on the real recordings (Phase 8 did that; they stay a clean
  test). A kept model gets a right-ear twin and both clips are exported again.
- **Colab.** `colab/train_where.ipynb` with `--resume` and a checkpoint to Drive every epoch. Known from the last
  time: a T4 epoch took 8.5 to 10 minutes, the same as the laptop, which points at data loading, not the card. C10
  measures that split before any money goes to a larger card.
- **Not hands-off.** A new Colab runtime needs a person to connect it and allow Drive. The ship pings Johnny for
  that click and builds other chunks meanwhile; it never waits on it.

## Risks

| Risk | What the ship does |
|---|---|
| "Found" drops after C2 | Reports both numbers; the end card follows Johnny's answer to question A |
| The model is poor outdoors (never scored there) | C5 writes the numbers down and parks the marks under 25% found |
| Measured room has too few places for C6 | Honesty number; park over 25% and propose a simulated room |
| One behind-the-ear head only | Mixed with the in-ear heads; the keep rule uses tests that do not contain it |
| Colab needs a click at night | Ping, go on with other chunks; `BLOCKED.md` if it is the last thing left |
| The Colab connection (`colab-mcp`) did not start in the planning session | Checked before sailing; without it C10 is parked from the start |
| Disk | 30 GB cap on new data, stop under 60 GB free, audio deleted batch by batch |
