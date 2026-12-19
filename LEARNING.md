# LEARNING.md — the whole project in plain words

Read this before an interview. One section per phase, written when the phase ends. Every
section answers: what did we build, why that way, what do the numbers mean, what went wrong.

## Phase 0 — Foundation

**What we built.** A Python package (`src/secondear/`) with one shared "answer format" every
method must return: a `Prediction`, which is a heat map over the sphere (how likely a sound
is coming from each direction, 10 times a second) plus a list of `Event`s (the peaks: "a sound
at 30° left, 10° up, at second 4.2"). Then a downloader and reader for **STARSS23**, a public
set of real recordings made in 16 rooms in Finland and Japan. Each recording comes from a
4-channel microphone in a format called **FOA** (First-Order Ambisonics: one channel hears
everything, the other three hear front-back, left-right and up-down), with people walking
around making labelled sounds (speech, footsteps, a door, music...).

**Why that way.** One answer format means every method, from the hand-made one in Phase 1
to the learned two-ear model in Phase 3, gets scored and drawn by the same code. The final
comparison table is then fair by construction.

**Things we checked instead of trusting.** The dataset's angle convention: 0° is straight
ahead and **+90° is to the LEFT**, not the right (maths convention, counter-clockwise). The
channel order is W, Y, Z, X. Both are written in ARCHITECTURE §3 and pinned by tests. The
3.4 GB download was checked byte for byte against the publisher's checksum.

## Phase 1 — Classical heat map

**What we built.** A method with no training at all. Sound carries energy, and in an FOA
recording you can compute which way that energy flows at each instant and each pitch (the
**intensity vector**, an arrow that points back toward the source). We take thousands of
these arrows per tenth of a second, weight each one by how loud it is and how "clean" it
is (one source dominating rather than several mixed), and pile them onto a grid of
directions. Wherever the pile is tallest, we guess a sound is there.

**How we score it.** For every tenth of a second we pair each guess with the nearest true
sound, using the pairing that makes the total error smallest (the Hungarian algorithm). Then:
- **Localization error (LE):** the average angle between a guess and the true sound it was
  paired with. Lower is better.
- **F20:** a balance of "how many guesses were within 20° of a real sound" and "how many
  real sounds got a guess within 20°". Higher is better, 100 % is perfect.
- **Front-back rate:** how often a guess is far off but would be right if you mirrored it
  front-to-back. This is the classic one-ear mistake.
- **Chance row:** the same number of guesses but in random directions. This is what "no
  skill at all" scores, so the numbers have something to be compared against.

**The numbers** (78 test recordings, 3.2 hours, `results/classical/metrics.json`):

| | LE (lower better) | F20 (higher better) | Front-back rate |
|---|---|---|---|
| Classical intensity map | **43.7°** | **23.5 %** | 0.6 % |
| Random guessing | 73.3° | 4.0 % | 2.2 % |

**What they mean.** The method clearly hears direction: it is about 30° closer than chance
and lands within 20° about six times as often. It is still far from good. Three reasons:
1. **It never stays quiet.** Each tenth of a second, the map is scaled so its peak is 1,
   so it always makes at least one guess, even in silence or room noise. 1.66 guesses per
   frame against 1.34 real sounds means many guesses are false alarms. That drags F20 down.
2. **Rooms echo.** Reflections off walls, tables and the floor are real energy coming from
   the wrong direction. The map often shows a bright band low down (toward the floor).
3. **Overlapping sounds blur.** When two people talk at once, the arrows mix and point
   somewhere in between.

Sony's rooms came out easier than Tampere's (36.6° vs 46.6°). Front-back mistakes are rare
(0.6 %) because a 4-channel microphone has a dedicated front-back channel. Two human ears
don't have one, and one ear even less, which is where Phase 3 gets interesting.

**What's next.** Phase 2 trains a neural network on the same recordings. The published
contest baseline gets 21.6° error. The learned model should beat the classical one on all
three problems above, because it can learn to stay quiet, ignore echoes and pull overlapping
sounds apart.

## Phase 2 — Learned model

**What we built.** Two neural networks trained on the same 90 real recordings (STARSS23
dev-train) and tested on the same 78 clips as Phase 1.
- **Baseline:** the standard model of the DCASE contest (Detection and Classification of
  Acoustic Scenes and Events). A **CRNN** (convolution layers read the sound as a picture of
  pitch over time, a recurrent layer follows it through time) outputs one arrow per sound
  type; the arrow's length is how sure it is.
- **Heat-map model (ours):** the same front end, but it draws a map of every direction for
  each sound type, then any spot brighter than 0.5 becomes a guess. Maps can hold two
  sounds of the same type at once and feed the viewer directly.

**Why that way.** Reusing the contest model's front end means any difference comes from the
output design (arrows vs maps), not from a better feature extractor. Training both on the
same data keeps the table fair; the contest's extra 19 GB of computer-made mixtures were
left out for both.

**Bugs worth remembering.** The first heat-map run fired on every frame. The last layer's
starting bias was 0, so every direction started at 50 % "sound here"; the network learned
to ignore time instead of fixing it. Starting the bias at -6 (0.25 %) fixed it: the model
then memorised one clip perfectly (F20 100 %, 1.7° miss), the standard sanity check.

**The numbers** (78 test clips, `results/m2_table.md`):

| | Average miss | Guesses that hit | Sounds found | F20 | Official F20 |
|---|---|---|---|---|---|
| Baseline | 25.0° | 49.4 % | 35.7 % | **41.4 %** | 15.6 % |
| Heat-map (ours) | **25.8°** | 47.5 % | 13.5 % | 21.0 % | 9.7 % |
| Classical | 43.7° | 21.2 % | 26.2 % | 23.5 % | n/a |
| Random | 73.3° | 3.7 % | 4.5 % | 4.0 % | n/a |

**What they mean.** Learning beats physics: the baseline misses by 25° instead of 44° and
nearly doubles F20. Our heat-map model aims as well as the baseline when it speaks up, but
it speaks up rarely: its map peaks mostly stay under the 0.5 bar, so it finds only 13.5 %
of sounds. The bar was fixed before testing on purpose; tuning it on test clips would be
cheating. The fix is to choose it on a slice of training recordings set aside for that.
The official contest score (which also requires naming the sound type, averaged over all
13 types) is about half the published 29.9 % for both models; that gap is the extra
training mixtures we did not use.

**Interview line.** "My map-based model matched the contest baseline's accuracy per guess
(26° vs 25°) but under-detected; the cause was a decoding threshold fixed before testing,
not the architecture."

## Phase 3 — Two ears, one ear, coffee shop

**What we built.** The heat-map model from Phase 2, retrained on sound as it reaches two
human ears instead of a four-microphone ball. 600 practice scenes were made by mixing
free sound clips (FSD50K) through measured "ear filters" (HRIRs: how a real head and ear
change a sound from each direction; HUTUBS and SADIE II). Five ways of listening were tested
on the same 100 test scenes:
- **Two ears:** the full model.
- **Sudden loss:** the same two-ear model with one ear silenced at test time, like someone
  who lost an ear yesterday.
- **Adapted (left or right):** a model trained from the start on one ear only, like someone
  who has lived with one ear for years.
- **Classical ITD:** a hand-built rule (no learning) that uses the time gap between
  the ears; it only judges the front half and ignores sound types.

**Why that way.** Muted vs trained separates two questions: how much a listener loses at the
moment of loss, and how much they can win back by adapting. The bar a map spot must pass to
count as a guess was chosen on 100 separate practice scenes (never the test scenes), once per
model, because one-ear maps are dimmer and a single fixed bar would have been unfair to them.

**The numbers** (100 test scenes, bar picked per model, `results/one_ear_valthr/table.md`):

| | Average miss | F20 (fair score) | Guesses that hit | Guesses per real sound | Front miss |
|---|---|---|---|---|---|
| Two ears | 64° | **3.4 %** | **21.9 %** | 1.4 | 36.5° |
| Sudden loss (left muted) | 148° | 0.3 % | 5.1 % | 0.9 | 75° |
| Sudden loss (right muted) | 145° | 0.1 % | 4.5 % | 0.3 | 77° |
| Adapted, left only | 70° | 1.8 % | 6.0 % | 4.0 | 31° |
| Adapted, right only | 67° | 1.7 % | 6.2 % | 5.8 | 25° |
| Classical ITD | 55° | n/a | 20.6 % | 0.6 | 21° |
| People, one ear | | | | | 22° |
| People, two ears | | | | | 3.7° |

**What they mean.** Sudden loss is a collapse: the two-ear model leans on the difference
between the ears, so with one ear gone its fair score drops more than tenfold. Adapting wins
back about half. The adapted models' small front miss looks like a win but is not: they make
4 to 6 guesses for every real sound, so one of them usually lands close. The models are still
weak in absolute terms (600 practice scenes; the simple time-gap rule still aims better), so
the gaps between rows matter more than the raw numbers. People who lose an ear go from 3.7°
to 22° (Aruffo et al. 2025), and a one-eared person still beats every model here.

**Bugs worth remembering.** Three side jobs (a progress watcher and two checks) were killed by
the computer's low-memory guard while training ran. Long jobs now run in their own terminal
panes, and progress is read from the training history file, because the log stays empty until
the end (Python holds back printed text when its output is piped).

**Interview line.** "I measured one-ear hearing two ways, sudden loss and an adapted listener.
Sudden loss cut the model's fair score more than tenfold; training on one ear won back half.
The adapted model's better-looking recall came from over-guessing, which a guesses-per-sound
column made visible."

## Phase 4 — Viewer and ship
*(pending)*

## Phase 5 — Retrain with more data, on Colab

**What we built.** A second, stronger two-ear model, plus fresh one-ear versions, all
retrained with much more data. The first two-ear model was weak (fair score F20 of 0.034).
Three causes: too little data (600 scenes), overfitting (memorising the practice scenes
instead of learning the pattern), and 13 sound-type maps when the story only needs "where".

**What changed.**
- **7x more data:** 4,000 training scenes, 300 validation scenes (for choosing settings) and
  300 test scenes made with ear filters the model never saw in training.
- **One "where" map** that ignores sound type, instead of 13 maps.
- **Choices made on validation, never test:** the best training round (epoch) and the
  decoding threshold (the brightness a map spot must pass to count as a guess).
- **Early stopping:** stop training after N epochs in a row without a new best score.

**Moving to Google Colab.** The laptop's memory was nearly full, so training moved to
Colab's free T4 GPU (a graphics chip rented over the internet).
- The features were packed into float16 tar shards (half-size numbers in bundled files):
  17 GB became 8.4 GB, then uploaded to Google Drive.
- Training keeps the data as float16 in memory (`--ram-f16`) so it fits Colab's roughly
  12.7 GB.
- Checkpoints (saved snapshots of the model) go to Drive every epoch, so a disconnect loses
  at most one epoch. The run resumed from the laptop's epoch 21.
- Colab disconnected once overnight and picked up from the last saved epoch. A T4 epoch took
  about 8.5 to 10 minutes, about the same as the laptop.

**A bug found.** Each epoch, the one-ear models were scored at a detection cutoff of 0.5.
One-ear maps are dim and rarely reach that, so the score sat at "nothing found" and early
stopping kept an almost silent epoch (the left-ear model stopped at epoch 27, best epoch 17).
Fix: judge one-ear models at the cutoffs picked on validation last time (0.25 left, 0.20
right) and wait 15 epochs instead of 10. Lesson: the number you select on must be able to
move.

**The numbers** (300 unseen test scenes, decoding threshold picked on validation):

| | F20 (fair score) | Average miss | Front miss | Guesses per real sound |
|---|---|---|---|---|
| Two ears | **0.541** | 24.9° | 19.8° | 1.09 (precision 0.52) |
| Sudden loss (left muted) | 0.046 | 72° | | |
| Sudden loss (right muted) | 0.000 | model goes silent | | |
| Adapted, right only (Johnny's ear) | 0.131 | 44.1° | 39.3° | 2.52 |
| Adapted, left only | 0.140 | 45.6° | 41.5° | 2.36 |
| Classical ITD | | 55.5° | | 0.54 (precision 0.19) |

**What they mean.** Muting the left ear (a sudden loss; Johnny hears only with his right
ear) leaves almost nothing. Muting the right ear is worse: the model goes silent, so the
two-ear model leans on the right channel more than the left. People go from 3.7° to 22.4° in
front with one ear (6x worse, Aruffo et al. 2025). The models go from 19.8° to about 40°
(2x worse), but from a much worse start.

**Takeaways.**
- More and more varied data mattered most.
- Choose settings on validation, never on test.
- Watch guesses per real sound, not just recall.
- A selection score stuck at its floor silently breaks early stopping.
- Free cloud GPUs trade speed for babysitting: disconnects, a 12-hour cap, and keeping the
  tab active.

## Phase 7 — Closer to real audio, and the real-recording test

**What we tried.** Make the model better and test it on real recordings, one change at a time,
each scored on the same tests (`results/phase7/ablation.md`).
- **Data tricks** (swap the ears, blank out bits of the sound): no gain on the simulated test,
  worse on real recordings. Stopped after one run.
- **Harder practice scenes (v3):** real-room echo measured in real buildings, café background
  noise, up to 4 sounds at once. Two ears scored F20 0.424 on this harder test (frontal miss
  21.3°); the right-ear-only twin scored 0.182 (35.9°).
- **A real-recording test (LOCATA):** public recordings made with hearing-aid microphones on a
  dummy head, with the true sound positions tracked by cameras. 46 recordings.

**The surprise.** On LOCATA the full score was barely above guessing (F20 0.099 vs about 0.04
for random guesses). A diagnosis (`results/phase7/locata_diagnosis.md`) found the pipeline
correct (labels, timing and channel order all checked) and pinned it down: **left vs right
works on real audio, front vs back and up vs down do not.** Likeliest cause: our training head
filters are measured inside the ear canal, while LOCATA's microphones sit behind the ear, so the
small ear-shape cues that tell front from back are different.

**The fix to the test, not the model.** A left/right-only score folds front and back together
and asks just "correct side, and how far out?" (`results/phase7/locata_lateral.md`):

| | Left/right score (F20) | Random guessing | Average left/right miss |
|---|---|---|---|
| Two ears | **0.479** | 0.234 | **9.2°** |
| Left ear only | 0.216 | 0.226 | 21.2° |
| Right ear only (Johnny's ear) | 0.207 | 0.223 | 20.7° |

**What it means.** With two ears the model places real sounds on the correct side at about
twice the chance rate. With either single ear it is at chance: it still hears the sounds, but
it cannot tell where they come from, because direction comes from comparing the two ears (which
one hears it first, and louder). That is the half-deaf experience in one number pair. People
who have lived with one ear do better than this model (22.4° in front, Aruffo 2025), because
they learn other cues over years; the model shows the raw loss.

**Where we stopped (Johnny, 2026-11-02).** The original bar (two-ear frontal miss ≤ 12° on the
simulated test, one ear 3x worse) was not reached: 21° on v3 and 19.8° on v2. That bar asked
for a sharper two-ear model; the real-recording result already shows the two-ears-vs-one
difference, which was the point, so the project closes on the Phase 5 models. Behind-the-ear
head filters that pass the licence rule exist (MMHR-HRTF, `docs/research/c7/bte_hrir.md`) and
are the obvious next step for front/back on real audio.

**Takeaways.**
- Test on real recordings early; simulation hides mismatches.
- When a score collapses, diagnose before tuning: here the pipeline was fine and the question
  was the wrong one for the hardware.
- Pick the score that matches the claim. "Can it tell left from right?" is the half-deaf story.
- One change per run, same tests every time, keeps the record honest even when nothing helps.

## Phase 8 — Measure it fairly, then fine-tune on real recordings

**Two fair measurements first.**
- **One sound at a time.** The simulated test scenes often play two or three sounds at once, which is harder
  than the human studies we compare against. Scoring only the moments with exactly one sound playing, the
  two-ear model misses sounds in front by 11.7° on average (19.8° over all moments). That passes the 12° bar,
  just (`results/phase8/single_source.md`).
- **Fewer guesses?** On real recordings the model made 2.6 guesses for every real sound. We tried changing only
  the decoding rule (how sure the map must be before it counts as a guess, and how many guesses per moment), picked
  on practice recordings. The pick went the other way: *more* guesses scored higher, because when you are often
  wrong about front vs back, scattering extra guesses lands one near the truth by luck
  (`results/phase8/decode_notes.md`). Lesson: a score can be gamed by guessing more, so always show guesses per
  real sound next to it.

**What fine-tuning is.** The model already learned from 4,000 simulated scenes. Fine-tuning means taking that
finished model and letting it keep learning for a short while on a few real recordings: 12 of the 18 LOCATA
practice ("dev") recordings, with the other 6 held back to decide when to stop. Analogy: a pianist who learned on
a keyboard spends an hour on the real concert piano before the show. Then it is tested on the 46 LOCATA test
("eval") recordings, which it never heard and which were never used to pick anything.

**One change per run.** Each row changes one thing, so a difference has one cause:
- R2: only the last layer may learn (the part that turns "what I heard" into "where it is").
- R3: every layer may learn, slowly (a small learning rate, so it does not throw away what it knew).
- R4 / R5: the one-ear models get the R3 lesson (R3 was picked on the practice recordings, before any test
  number was looked at).
Each was run 3 times with different random seeds (and different 12/6 splits); we report the average and the
lowest-highest range, never the luckiest run.

**What the numbers say** (`results/phase8/finetune.md`, `results/phase8/verdict.md`):

| | Full score (F20) | Left/right score | Left/right by random guessing |
|---|---|---|---|
| Two ears, before | 0.099 | 0.479 | 0.234 |
| Two ears, fine-tuned (all layers) | **0.543** | **0.676** | 0.222 |
| Right ear only (Johnny's ear), fine-tuned | 0.290 | 0.349 | 0.211 |
| Left ear only, fine-tuned | 0.309 | 0.374 | 0.214 |

- The two-ear model got much better on real audio: about 5.5x the full score, and it now makes about 1.3 guesses
  per real sound instead of 2.6.
- Up/down errors fell from 24.7° to 3.6°, but mostly because almost every LOCATA sound is at ear height, so the
  model learned "sounds here are at ear height". True for this room, not a general skill.
- Front vs back: correct half went from 60% to 83% of matched guesses.
- It forgot some of the simulated world: its simulated test score fell from 0.541 to 0.405.

**The surprise: one ear learned too.** Before fine-tuning, either single ear was at chance on left vs right. After
the same lesson, one ear reaches about 1.7x chance. LOCATA was recorded in one room with one dummy head
(`docs/research/c8/locata_setup.md`), so a single ear can learn how that room sounds from each side: a sound on
the far side of the head arrives quieter and duller. That is what people with one ear learn over years too. Two
ears still win clearly (0.676 vs about 0.36 on left/right), but the gap is smaller than "two ears vs helpless".

**Takeaways.**
- A small amount of real data fixes a lot when the test room matches the practice room; it says little about
  other rooms.
- Keep the test set out of every decision, or the score is a guess dressed up as a result.
- Report the seed range, the chance score and the guess count next to every number.
- A model that adapts to one ear behaves more like an adapted person than like sudden hearing loss.

## next-run (2026-12-19): rows 3 to 7

What was learned (numbers in `results/next-run/`):

- **Tune on practice, not on the exam.** The café guessing rules were picked on 20 practice cafés and the
  site's clip was scored once afterwards. Two ears improved on both (practice F20 0.310 to 0.376; site clip
  0.279 to 0.333). One ear gained almost nothing on practice (0.105 to 0.108) and lost on the site clip
  (0.095 to 0.072), and the numbers were kept as they came out.
- **A moving listener in a measured room is only approximate.** The room was measured at fixed spots, so the
  walking parts use the nearest measured direction. Honesty number: 20.0% of sound-moments are more than 10
  degrees off, median 2.2 degrees, 90% within 15.7 degrees. Judged against where the walking listener really
  is, the site clip's two-ear score dropped (found 42% to 36%, F20 0.333 to 0.283), because the old truth
  ignored the walk.
- **A model taught indoors does poorly outdoors.** On the street with three moving cars, two ears find 9.9%
  (café decoding) against 41.7% in the café. With today's decoding it finds 27.2%, but only 8.8% of its
  guesses are right. Outdoors two ears are barely better than one (27.2% vs 26.1% found). The model learned
  in rooms, and the street is open air with a loud traffic bed from every side. So no marks are shown there.
- **A second head helps finding, not front and back.** Adding 2,000 behind-the-ear scenes and topping up
  today's model (R1) raised the real-recording F20 from 0.099 to 0.140, but the share of guesses in the right
  half, front or back, fell from 0.604 to 0.563. Training from scratch on the same mix (R2) was worse on both
  (0.078, 0.487). Neither was kept; front and back on real heads stays the open problem.
- **Time the pipeline before buying a bigger card.** On the Colab T4, 90% of each training pass was waiting
  for data. Making the target maps once per direction instead of once per sound cut that step from 11.7 to
  1.6 ms per example and a pass from 18.5 to about 4.7 minutes, with no larger card.
- A background sound can outvote a quiet real one. On the street, the traffic bed leaned a few dB to one side, and
  far cars are quiet, so the bed decided which ear was louder and cars seemed to switch sides. Balancing the bed
  left and right every second fixed it (`results/next-run/street.md`).
