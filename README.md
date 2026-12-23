# SecondEar

**I'm deaf in one ear. I built a model that hears where sounds come from, then gave it one ear
and measured what it loses.**

SecondEar is a sound-localization model (SELD: sound event localization and detection) trained on
real room recordings, plus a one-ear experiment and a 3D coffee-shop viewer that shows what a
listener with two ears, or one, perceives.

**Try the walk: <https://second-ear-web.vercel.app>**

*Assistive awareness research, not a medical device.*

## Status (2026-12-23): paused

The project is paused in a finished state. The site, the models and every result below are final for now.

- **Headline:** with one ear the model's direction error roughly doubles (24.9° to about 45° on 300 simulated
  scenes), and on 46 real recordings only two ears beat chance at telling left from right (0.479 vs 0.234).
- **The live walk:** in the site's café clip two ears find 36% of the sounds (23% of guesses right), one ear finds
  10% (4% right).
- **Still open:** front and back on a real head (two new trainings in December did not fix it, see row 7 below),
  and a café decoding tuned for one ear.

## What it shows

| Piece | What it is |
|---|---|
| Site | A 90-second first-person walk into a 3D pixel café (Three.js). You sit with a friend and hear the room with two ears, then with my one ear: the left side goes silent and the captions lose the words the noise covers. Marks show where the model thinks each sound is. It ends on a receipt with the scores. |
| Model | A neural network (a program that learns from examples) that listens through 4 microphones and draws a heat map of where sounds are, 10 times a second. It is scored with the official DCASE contest metrics (DCASE: Detection and Classification of Acoustic Scenes and Events) next to the published baseline. |
| One-ear experiment | The same kinds of sounds rendered into left-ear and right-ear audio with public head filters. Two ears vs left only vs right only, compared to published numbers for people who hear with one ear. |

Design: [ARCHITECTURE.md](ARCHITECTURE.md) · Plain-English write-up of each phase: [LEARNING.md](LEARNING.md) · Build steps: [PLAN.md](PLAN.md) · Sources: [docs/research](docs/research/2026-10-22-sources.md)

## The site: a walk through the café

The front page ([index.html](web/index.html)) is now one first-person walk through the café: you come in from the
street, hear it with two ears, then with my ear, get a coffee, and leave. It starts walking on its own, and you can
step between moments by clicking, scrolling, using the arrow keys or swiping. The site is the walk alone: it ends on a
receipt with a link to the code.

Honesty notes: the café sound is computed for the seat only, the walking sound is approximate, and the marks on screen
are the model's guesses, not the truth.

Run the checks with `uv run pytest -q`. The node check scripts (the walk's beats, path, sound, marks, inputs in a real
headless Chrome) are listed in [web/README.md](web/README.md).

## Last round of changes (2026-12-15 to 2026-12-19): rows 3 to 7

What a visitor sees and the headline numbers (sources: `results/next-run/`).

- **The model guesses less (row 3).** The café decoding (how the heat map is turned into guesses) was
  picked on 20 practice cafés, not on the site's clip. On the site's clip two ears went from finding 54% of
  the sounds with 19% of guesses right (F20 0.279) to finding 42% with 28% right (F20 0.333). One ear got
  worse there (F20 0.095 to 0.072), so its gain on the practice cafés (0.105 to 0.108) is tiny.
- **The walking parts are heard from the walk (row 4).** In the enter, coffee and leave parts the sound is
  now placed for the walking listener. This is approximate: 20.0% of sound-moments are more than 10 degrees
  off (median 2.2 degrees). With that truth the site clip scores: two ears found 36%, right 23%, F20 0.283;
  one ear found 10%, right 4%, F20 0.061.
- **The street (row 5).** The street is heard while walking, with three moving cars. With the café decoding
  two ears find only 9.9% of its sounds, so no marks are drawn there; they are parked, with proposals in
  `results/next-run/street.md`.
- **The sound ring (row 6).** The older café page has a ring around the seat view that shows where the
  active model thinks sounds are; "Show the answer" adds the true directions as ticks outside it.
- **Front and back on real recordings (row 7).** Two models were trained on Colab (T4) with 2,000 new
  scenes from a behind-the-ear head added to the 4,000 in-ear ones: R1 tops up today's model, R2 starts from
  scratch. Neither passed the keep rule, so today's model stays (`results/next-run/verdict.md`):

  | Model | Simulated F20 | Real F20 (46 LOCATA scenes) | Real front/back half |
  |---|---|---|---|
  | Today's (R0) | 0.541 | 0.099 | 0.604 |
  | R1, top-up | 0.548 | 0.140 | 0.563 |
  | R2, from scratch | 0.544 | 0.078 | 0.487 |

| Site clip | Found | Guesses right | F20 |
|---|---|---|---|
| Two ears, before row 3 | 54% | 19% | 0.279 |
| Two ears, after row 3 | 42% | 28% | 0.333 |
| Two ears, after row 4 | 36% | 23% | 0.283 |
| One ear, after row 4 (what the site shows) | 10% | 4% | 0.061 |

The last two rows are the numbers on the site's end receipt (two ears 36% / 23%, one ear 10% / 4%).

## Results

All numbers are on the 78 test recordings (the "dev-test" split) of STARSS23 (Sony-TAu Realistic
Spatial Soundscapes 2023, real recordings made in 16 rooms). The learned models were trained on
the STARSS23 training recordings only, with no synthetic DCASE mixtures.

Terms: **LE** = localization error, the average angle between a guess and the true sound (lower
is better). **F20** = a score that counts a guess as right if it is within 20 degrees of a real
sound (higher is better; 100 % is perfect). **Front-back** = how often a guess is far off but
would be right if mirrored front-to-back (lower is better). **Chance** = random directions, the
score of "no skill".

### Phase 1-2: where is the sound? (any sound, per 0.1 second)

| Method | LE ↓ | precision20 ↑ | recall20 ↑ | F20 ↑ (any sound) | front-back ↓ | Official F20 ↑ (class-aware) |
|---|---|---|---|---|---|---|
| Chance (classical's count per frame) | 73.3° | 3.7 % | 4.5 % | 4.0 % | 2.2 % | n/a |
| Classical (hand-made, no training) | 43.7° | 21.2 % | 26.2 % | 23.5 % | 0.6 % | n/a: finds directions, not classes |
| Baseline (DCASE 2023, our run, epoch 96) | 25.0° | 49.4 % | 35.7 % | 41.4 % | 0.6 % | 15.6 % |
| Heat-map model (ours, epoch 39) | 25.8° | 47.5 % | 13.5 % | 21.0 % | 1.3 % | 9.7 % |

The published DCASE 2023 baseline, trained with extra synthetic data, reports an official F20 of
29.9 %. Our baseline run does not use that data. Precision20 = of the guesses, how many were
within 20 degrees; recall20 = of the real sounds, how many got such a guess.

![Classical intensity-vector map over a 30 second test clip](results/classical/pano_fold4_room24_mix011.gif)

*The classical method's direction map over a 30-second real test recording (fold 4, room 24).*

What the table says: the heat-map model points as accurately as the baseline when it fires
(25.8° vs 25.0°) but fires on far fewer frames (recall 13.5 % vs 35.7 %), because its maps often
peak below the 0.5 cut-off used to turn a map into guesses.

### One-ear experiment

Two-ear and one-ear models are trained and tested on binaural scenes (left-ear and right-ear
audio) that we render ourselves. These are the final "where-only" models: one shared "where" map
(sound classes ignored), trained on 4,000 scenes and tested on 300 scenes rendered with head
filters never seen in training. Source: `results/one_ear_where/table.md`.

<!-- one-ear:start -->
| Condition | Localization error (deg) | Precision (class-agnostic) | Recall (class-agnostic) | Detection F20 (class-agnostic) | Front-back confusion | Guesses per real sound | Frontal azimuth error (deg) |
|---|---|---|---|---|---|---|---|
| Two ears | 24.9 | 0.520 | 0.564 | 0.541 | 0.025 | 1.09 | 19.8 |
| Two-ear model, left muted | 72.2 | 0.076 | 0.033 | 0.046 | 0.024 | 0.43 | 88.3 |
| Two-ear model, right muted | 130.4 | 0.000 | 0.000 | 0.000 | 0.000 | 0.00 | 171.5 |
| One-ear model, left (trained) | 45.6 | 0.099 | 0.235 | 0.140 | 0.022 | 2.36 | 41.5 |
| One-ear model, right (trained) | 44.1 | 0.092 | 0.231 | 0.131 | 0.018 | 2.52 | 39.3 |
| Classical ITD | 55.5 | 0.190 | 0.103 | n/a | 0.076 | 0.54 | 21.8 |
| Humans, one ear (SSD) | n/a | n/a | n/a | n/a | n/a | n/a | 22.4 |
| Humans, two ears | n/a | n/a | n/a | n/a | n/a | n/a | 3.7 |
<!-- one-ear:end -->

Notes: every model draws one class-agnostic map, and guesses are matched to real sounds by angle
only (sound classes are ignored). The cut-off that turns a map into guesses was picked on separate
validation scenes (two ears 0.30, left 0.20, right 0.20; the muted two-ear rows use the two-ear
0.30). Classical ITD only looks at the front half, so it has no F20. Human numbers are from Aruffo
et al. 2025 (frontal speakers only; no front-back rate was published). A guess rate well above 1
means recall and frontal error are flattered by many extra guesses, which is the case for the
one-ear models (2.4 to 2.5 guesses per real sound).

"Muted" means the model was trained with two ears and one ear is silenced at test time.
"Trained" means the model was trained with only that ear. Classical ITD is a hand-made method
that uses ITD (interaural time difference: the tiny delay between the two ears).

### Real recordings: left or right? (LOCATA)

LOCATA is a public set of real recordings made with hearing-aid microphones on a dummy head (46
evaluation recordings; Zenodo record 3630471). The left/right score folds front and back together
and asks only whether the model put the sound on the correct side; a hit is a guess within 20
degrees of the true left/right angle, and chance is random guesses, the same number per moment as
the model.

| Model | Lateral F20 | Lateral error (deg) | Chance lateral F20 | Chance lateral error (deg) | Guesses per real sound | Full F20 (not folded) |
|---|---|---|---|---|---|---|
| Two ears (where_binaural, v2) | **0.479** | **9.2** | 0.234 | 32.3 | 2.64 | 0.099 |
| Left ear only, trained (where_left, v2) | 0.216 | 21.2 | 0.226 | 19.1 | 4.72 | 0.030 |
| Right ear only, trained (where_right, v2) | 0.207 | 20.7 | 0.223 | 17.9 | 4.96 | 0.055 |

Source: `results/phase7/locata_lateral.md`. On real audio, two ears put sounds on the correct side
at about twice the chance rate (0.479 vs 0.234) with a 9 degree left/right error. Either single ear
is at chance (0.21 vs 0.22), so with one ear the model cannot tell left from right on real audio.
Caveat: the two-ear model makes about 2.6 guesses per real sound; the chance row uses the same
count, so the comparison is fair.

People who have lived with one ear do better than this model (22.4 degrees in front, Aruffo 2025)
because they learn other cues over years (ear-shape colouring, head turns, known loudness); the
model shows the raw loss, not an adapted listener.

### Single-source moments (simulated test)

This table scores only the moments with exactly one sound playing (62,228 such moments in the 300
test scenes). Frontal error is the average angle miss for sounds in front of the head; F20 is the
share of guesses and real sounds that match within 20 degrees; chance means random directions with
the same number of guesses.

| Model | Frontal error (deg) | F20 | Chance F20 | Guesses per real sound |
|---|---|---|---|---|
| Two ears (where_binaural) | 11.7 | 0.634 | 0.036 | 1.40 |
| Two-ear model, left muted | 105.3 | 0.039 | 0.023 | 0.63 |
| Right ear only (where_right, Johnny's ear) | 36.5 | 0.109 | 0.047 | 3.81 |
| Left ear only (where_left) | 38.2 | 0.122 | 0.045 | 3.48 |

Two ears reach a frontal error of 11.7 deg on single-sound moments, against 19.8 deg on all moments.
The 12 deg bar (T1) is met, narrowly. Source: `results/phase8/single_source.md`.

### Fine-tuned on real recordings (LOCATA)

Fine-tuning means continuing the training of the finished model on real recordings. Here it used 12
of the 18 LOCATA dev recordings, with the other 6 held back to pick the epoch and the cut-off. The
models are scored on the 46 eval recordings. Each row was run with three seeds and is shown as
mean [lowest-highest].

| Row | Model | Full F20 | Left/right F20 | Left/right chance | Guesses per real sound | Front/back half correct | Simulated test F20 |
|---|---|---|---|---|---|---|---|
| R0 | Two ears, as is | 0.099 | 0.479 | 0.234 | 2.644 | 0.604 | 0.541 |
| R2 | Two ears, last layer only | 0.480 [0.471-0.496] | 0.586 [0.578-0.600] | 0.209 [0.203-0.213] | 1.242 [1.197-1.272] | 0.845 [0.841-0.851] | 0.296 [0.293-0.302] |
| R3 | Two ears, all layers | 0.543 [0.529-0.555] | 0.676 [0.667-0.683] | 0.222 [0.219-0.225] | 1.302 [1.284-1.332] | 0.825 [0.818-0.832] | 0.405 [0.404-0.409] |
| R4 | Right ear only (Johnny's ear), all layers | 0.290 [0.284-0.294] | 0.349 [0.336-0.357] | 0.211 [0.197-0.223] | 1.327 [0.868-1.588] | 0.837 [0.829-0.845] | 0.060 [0.040-0.073] |
| R5 | Left ear only, all layers | 0.309 [0.307-0.310] | 0.374 [0.367-0.379] | 0.214 [0.199-0.227] | 1.379 [0.949-1.700] | 0.841 [0.835-0.853] | 0.067 [0.045-0.080] |

**Verdict:**

- **T1 met:** two-ear frontal error on single-sound moments is 11.7 deg, under the 12 deg bar.
- **T2 met:** before fine-tuning, two ears score 0.479 vs chance 0.234 on left/right (2.04x), while the right ear (0.207 vs 0.223) and the left ear (0.216 vs 0.226) sit at chance.
- **T3a met:** fine-tuning lifts the two-ear full F20 on real recordings from 0.099 to 0.543.
- **T3b not met:** one ear does not stay at chance. After the same lesson it reaches 1.65x chance (right ear) and 1.75x chance (left ear) on left/right. Two ears still win clearly (0.676 vs 0.349 to 0.374).

Caveats: LOCATA is one room and one dummy head, shared by dev and eval, so these scores mean
"fine-tuned for this room and head", not "works anywhere". The up/down gain (24.7 deg to 3.6 deg
miss) is mostly the room's fixed ear-height sources, and the fine-tuned models forget part of the
simulated scenes (two ears 0.541 to 0.405).

Source: `results/phase8/finetune.md`, `results/phase8/verdict.md`.

## How to run

You need Python 3.11 and [uv](https://docs.astral.sh/uv/). A CUDA graphics card is used for
training if present; the scripts fall back to CPU.

```bash
uv sync                  # install everything
uv run pytest -q         # run the tests
```

Get the data (STARSS23 dev set; the script checks the publisher's md5 checksums):

```bash
uv run python scripts/download_starss23.py
```

Phase 1: classical method.

```bash
uv run python scripts/eval_classical.py --root data/starss23 --split dev-test --workers 4 --out results/classical
```

Phase 2: baseline and heat-map model. The training scripts read cached features
(`data/features/...`), built by `scripts/extract_baseline_features.py`.

```bash
uv run python scripts/train_baseline.py --epochs 100
uv run python scripts/eval_baseline.py --split dev-test --out results/baseline

uv run python scripts/train_heatmap.py --config configs/heatmap_foa.yaml
uv run python scripts/eval_heatmap.py --config configs/heatmap_foa.yaml
```

Phase 3: one-ear experiment. Render binaural scenes, train per-ear models (configs
`heatmap_binaural.yaml`, `heatmap_left.yaml`, `heatmap_right.yaml`), mute one ear at test, then
build the table.

```bash
uv run python scripts/generate_binaural.py --split train --n-scenes 600
uv run python scripts/generate_binaural.py --split train --n-scenes 100 --start-seed 100000 --out data/binaural/val   # validation scenes
uv run python scripts/generate_binaural.py --split test --n-scenes 100
uv run python scripts/train_heatmap.py --config configs/heatmap_binaural.yaml
uv run python scripts/eval_heatmap.py --config configs/heatmap_binaural.yaml --mute left
uv run python scripts/one_ear_table.py --results results --out results/one_ear
```

Viewer clips and the coffee-shop scene:

```bash
uv run python scripts/export_clip.py --clip <clip-name> --model heatmap --config configs/heatmap_foa.yaml
uv run python scripts/render_coffee_shop.py
```

Viewer locally (no build step), then open <http://localhost:8000>:

```bash
uv run python -m http.server --directory web
```

## Limitations

- **No synthetic data.** The published DCASE baseline also trains on synthetic mixtures made by
  the contest organisers. We train on the real recordings only, so our baseline scores lower than
  the published one (official F20 15.6 % vs 29.9 %).
- **The best training epoch was picked using the test split's score**, as in the DCASE recipe.
  That is slightly optimistic, because the test set helped choose the model.
- **The heat-map model under-detects.** Guesses are made where the map is above a fixed 0.5
  threshold. The threshold was set before testing and not tuned; many maps peak below it, so
  recall is low (13.5 %). Choosing it on held-out training data is the obvious next step (the
  one-ear where-only models use validation-picked thresholds).
- **Training stopped early** at epoch 80 of 100 on a plateau; the best epoch was 39.
- **Front/back fails on real recordings.** On LOCATA the two-ear model gets left/right right but
  not front/back or elevation; the likeliest cause is that our training head filters are measured
  in the ear canal while LOCATA's microphones sit behind the ear (`results/phase7/locata_diagnosis.md`).
  Adding 2,000 behind-the-ear scenes to training (row 7, December) did not fix it: front/back on LOCATA fell
  from 0.604 to 0.563 (top-up) and 0.487 (from scratch) (`results/next-run/verdict.md`).
- **Phase 7 (harder v3 scenes with real rooms and café noise) did not beat the Phase 5 models**;
  those runs are recorded in `results/phase7/ablation.md`.
- **The two-ear data is rendered, not recorded.** Binaural scenes are built by playing dry clips
  through public head filters and simulated room echo (called Route B in ARCHITECTURE.md). The
  other route, converting the real recordings, loses much of the delay between the ears, so it was
  not used. A model trained on rendered scenes may not match real ears in real rooms.
- **The café is computer-made sound, not a recording.** The seat sound is computed exactly; the
  walking parts are approximate (20% of sound-moments more than 10 degrees off).
- **Few head shapes.** Head filters come from the HUTUBS and SADIE II sets only, and the coffee-shop
  viewer uses one HUTUBS subject (pp8).

## Model card: heat-map model

- **Model:** the same encoder as the DCASE 2023 baseline, with a map head. For each 0.1 second it
  outputs, for every sound class, a grid over direction (azimuth and elevation, 5 degree steps).
  Trained with a focal loss (a loss that focuses on the rare cells where a sound really is).
  Config: `configs/heatmap_foa.yaml`.
- **Intended use:** research, learning and a portfolio project; exploring how much direction
  information is lost with one ear; assistive-awareness research. **Not a medical device**, not a
  hearing aid, and not for safety decisions.
- **Training data:** STARSS23 dev-train recordings (real rooms, 4-channel FOA audio), no synthetic
  mixtures. The one-ear variants are trained on rendered binaural scenes (FSD50K clips, HUTUBS and
  SADIE II head filters).
- **Evaluation data:** STARSS23 dev-test, 78 recordings. One-ear results: see the table above (`results/one_ear_where/table.md`).
- **Metrics (epoch 39):** official F20 9.7 %, LE 41.2°, localization recall 13.3 %, ER20 0.88
  (error rate at 20 degrees, lower is better), SELD score 0.720 (lower is better). Any-sound: LE
  25.8°, precision20 47.5 %, recall20 13.5 %, F20 21.0 %. Source: `results/m2_table.md`.
- **Known failure modes:** misses many real sounds (low recall, see Limitations); reflections off
  walls and floor can pull a guess toward the wrong direction; overlapping sounds blur; with one
  ear, front and back are easily confused (the reason the model outputs a map, not one arrow).
  Only 13 sound classes (speech, clapping, telephone, laughter, domestic sounds, footsteps, door,
  music, musical instrument, water tap, bell, knock), and only the rooms in Finland and Japan.
- **Licence of the data used:** STARSS23 MIT; HUTUBS CC BY 4.0; SADIE II Apache 2.0; FSD50K
  CC BY 4.0 overall with per-clip licences (see credits).
- **Licence of this repo's code:** MIT (see `LICENSE`). Vendored DCASE 2023 baseline code keeps its own MIT licence.

## Credits and licences

- **STARSS23** dataset, Zenodo record 7880637: <https://zenodo.org/records/7880637>. MIT licence.
- **DCASE 2023 SELD baseline** code by Sharath Adavanne and the DCASE authors, vendored in
  `src/secondear/models/dcase2023/` (source: <https://github.com/sharathadavanne/seld-dcase2023>).
  MIT licence, kept in `src/secondear/models/dcase2023/LICENSE`. Changes are listed in that
  folder's README.
- **HUTUBS** head-related transfer functions, TU Berlin, CC BY 4.0:
  <https://depositonce.tu-berlin.de/items/dc2a3076-a291-417e-97f0-7697e332c960/full>
- **SADIE II** head-related transfer functions, Apache 2.0: <https://zenodo.org/records/10886409>
- **FSD50K** sound clips, CC BY 4.0 overall with per-clip licences: <https://zenodo.org/records/4060432>
- Per-clip credits for the coffee-shop audio (Freesound uploaders, licences) and the head filter
  used: [web/CREDITS.md](web/CREDITS.md)
- Human single-sided-deafness comparison: Aruffo et al. 2025, Audiology Research 15(4):85,
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC12286218/>
- 3D viewer: [Three.js](https://threejs.org/) (pinned version, loaded from a CDN).
