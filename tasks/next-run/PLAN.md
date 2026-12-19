# next-run: a model that guesses less, true sound while walking, marks on the street, a sound ring, front and back on real recordings

Johnny, 2026-12-15: "after we finish this, go 3-7, can we make this an automated/overnight run that doesnt need me?"
Rows 3 to 7 of the list he was given that day. Design: `ARCHITECTURE.md`. Blockers: `BLOCKED.md`.

## Start here after /clear
- **State 2026-12-16 ~04:00 PT (ship second-ear-next):** C1 to C8 done and tagged (C5 parked by its 25% rule);
  C11 scorer and C12 docs part 1 committed; results page draft at `.lavish/next-run/results/index.html`.
  Waiting on Johnny: (1) yes to restart C9 (`uv run python scripts/make_bte_data.py --batch 200 --workers 6`,
  resumes at batch 12 of 13; it was reaped by Claude Code for low memory), then `--pack` to copy shards to
  `G:\My Drive\second-ear\features_bte`; (2) a Colab tab (T4, Connect) so `colab-mcp` can connect: fill
  `colab/train_next_run.ipynb` cells, paste `git diff main..next-run -- src/secondear/train scripts/train_heatmap.py
  configs/where_binaural_r1.yaml configs/where_binaural_r2.yaml` into the PATCH cell, RUN='timing' first.
  Then `scripts/next_run_verdict.py --exp where_binaural_r1 --from-drive` (and r2), C11 verdict, C12 wrap.
- **Approved, not started.** Johnny approved the plan page on 2026-12-15 (Lavish session d1ce11595d8538f6) and
  answered its four questions: A the end card shows "found" plus a second line "guesses that were right"; B yes,
  moving cars on the street, timed to the car sounds; C training on Colab, the ship pings him for the click; D the
  rules are right as written. He wrote no number for Colab compute units (see the caps).
- First thing the ship does: check that the Colab tools (`colab-mcp`) are connected in its own session. If not,
  next-run-C10 starts parked in `BLOCKED.md` and Johnny is pinged once; every other chunk goes on.
- The ship is launched by Johnny through `fleet\sail.ps1` as `second-ear-next`. After the launch, check that the
  `ship-board` tab lists it ("No ships" means the lookout is not watching: tell Johnny, do not sail).
- His answers of 2026-12-15, already in the contract below: a watched ship; nothing goes live by itself; the ship
  judges its own results and may add follow-up chunks; honest numbers even if the gap shrinks; training on Colab,
  and find out if a larger graphics card there is worth it; coordinate the graphics card with the Admiral; do not
  fill the disk.

## Autonomy
- scope: `personal\second-ear` only; one branch `next-run` off `main`, the rows stacked on it in the order below, a
  tag `next-run-C<n>` after each ticked chunk; never `main`
- standing go: commit after each verified chunk on `next-run`; no push, no merge, no deploy. Downloads: exactly one
  file, `BKwHA_s.sofa` (213 MB, Zenodo record 3767044, CC BY 4.0), into `data\hrtf\mmhr\`. Uploads: training data
  shards and checkpoints to Johnny's own Google Drive folder `MyDrive/second-ear/`, nothing else, nowhere else
- models: First Mate Opus 5.5 (the `sail.ps1` default), crew Sonnet, Haiku for mechanical work; Fable only if: never
- stop when: every chunk below (follow-ups included) is ticked or parked in `BLOCKED.md`, AND
  `uv run pytest -q` passes on `next-run`, AND `git status --short` shows no tracked change
- caps: three attempts per failing check, then park the chunk and go on; at most 8 follow-up chunks in all (see
  "Follow-ups"); new data on disk at most 30 GB at any moment, and stop with a `BLOCKED.md` entry if C: has less
  than 60 GB free (never clean up outside this folder); Colab: the T4 card only, for one timed round and the runs R1 and R2 with early stopping; a larger card for one
  timed round only, and a full run on a larger card only after Johnny says yes to the measured numbers (he gave no
  compute unit number); lookout burn limit applies
- ping me for: a row finished (one message per row, with its numbers); a click needed on Colab; a block with no
  other work left; done
- milestones: one results page at the end (`.lavish/next-run/results/index.html`) with before and after numbers for
  every row, pictures, and the list of proposals
- cloud: not for this run (Colab is used for training only, driven from this ship)

### How the ship works (the lookout's limits, from the Admiral, 2026-12-15)
- The First Mate holds the `gpu` lease for one bounded job at a time and releases it at once; crew never wait in the
  lease queue: they do edits and node-only checks.
- Progress the lookout sees is a commit, a ticked box or a passing check. A job longer than 15 minutes runs in the
  background while the ship builds another chunk; if nothing else is left, the ship commits one line to
  `tasks/next-run/progress.md` at least every 15 minutes.
- Builds go to crew through the `crew-dispatch` gate (40 tool calls in a row without crew raises an alarm).
- A session that was resumed after a crash is no longer a ship: write the state here and ask Johnny to relaunch.

## Chunks
Order matters: each chunk builds on the one before, and Johnny can take the rows in this order up to any tag.

- [x] **next-run-C1 Practice cafés (the yardstick).** 20 new café clips from the same renderer as the site's clip
  (other voices, other times, other seats' directions), never shown on the site. Both models scored on them.
  *Done when:* `results/next-run/practice_baseline.md` holds found, guesses right, fair score and guesses per real
  sound for both models, and the site's clip is not among the 20.
- [x] **next-run-C2 The model guesses less (row 3).** Decoding only, no retraining: the bar a guess must pass, how
  far apart two guesses must be, the most guesses per moment, and a new rule that a guess must last (seen in 2 of
  the last 3 moments). Settings chosen by fair score on the practice cafés, then used once on the site's clip.
  *Done when:* on the practice cafés the fair score is higher than in C1 for both models and guesses per real sound
  are lower; the site's clip is exported again; the end card shows "found" and under it a second line "guesses that were
  right" for two ears and one ear (Johnny, plan page, answer A), and its checks carry the new numbers.
- [x] **next-run-C3 The listener can move (shared ground for rows 4 and 5).** The walk's camera path is exported
  as a list of places and headings; a clip can carry where the listener is at every moment; marks are drawn from
  the listener's place at that moment, not from the seat. No change a visitor can see or hear yet.
  *Done when:* a node check proves marks land on the same screen spots as before for the seat beats.
- [x] **next-run-C4 The street heard while walking (row 5, part 1).** The street clip is rendered again for a
  listener who walks the street as the camera does (free air, so every place is exact). Moving cars are added to
  the picture and follow the same table as the sound (Johnny, plan page, answer B: yes); with sound on, the street picture follows the sound's clock.
  *Done when:* a check proves each car's picture and sound are within 10 degrees and 0.3 s of each other; stills.
- [x] **next-run-C5 Marks on the street (parked by rule: two ears find 9.9% outdoors, see BLOCKED.md) (row 5, part 2).** Both models run on the new street clip; their scores
  are written down first (they were never scored outdoors); marks show on the street and at the door.
  *Done when:* `results/next-run/street.md` has both models' numbers; the browser check covers the street marks.
  If the two-ear model finds less than 25% outdoors: park the marks, keep the numbers, write a proposal.
- [x] **next-run-C6 True sound at the door and the counter (row 4).** The café clip's walking parts (walking in,
  fetching the coffee, leaving) are rendered again for the listener's place and heading along the path, with the
  measured room responses that lie closest. Both models run again; marks and words follow.
  *Done when:* the share of sound-moments placed more than 10 degrees from the truth is reported and under 25%
  (over that: park, write up, propose a simulated room); seat parts are byte-identical in sound; all checks pass.
- [x] **next-run-C7 Sound ring on the older café page (row 6).** A ring round the middle of the seat view on
  `cafe.html` shows where the active model (two ears or my ear) thinks sounds are, with a "show the answer" switch.
  *Done when:* a node check on the ring's angles passes; stills in both ear modes.
- [x] **next-run-C8 Behind-the-ear head measurements (row 7, part 1).** Download the one file, read which
  channels are the behind-the-ear microphones, add it to the scene maker as a new head.
  *Done when:* a test proves a sound on the left arrives earlier and louder in the left channel for this head.
- [x] **next-run-C9 Training data with the new head.** 2,000 new practice scenes with the behind-the-ear head (plus
  300 to choose settings and 300 to test), turned into features in batches so the audio is deleted as it goes,
  packed and uploaded to Drive beside the 4,000 scenes already there.
  *Done when:* the shards are on Drive (sizes checked), local audio is gone, new data on disk is under the cap. Done 2026-12-17: 6 shards (5.09 GB) + test tar (1.73 GB) on Drive, sizes match; 0 wav left; new data on disk 11.1 GB.
- [x] **next-run-C10 Training on Colab, and the size of the graphics card.** First one epoch with a stopwatch on
  the T4 card: how much of the time is the card and how much is loading data. Only if the card is the slow part,
  the same epoch on a larger card, and the cheaper one per epoch is used. Then two runs: R1 fine-tunes today's
  two-ear model on the mixed data, R2 trains from scratch on the mixed data.
  Johnny presses Connect and allows Drive when the ship pings him (plan page, answer C); the ship builds other chunks
  meanwhile and never waits on the click.
  *Done when:* `results/next-run/colab_speed.md` and both runs' checkpoints exist, or the run is parked on a click.
  Done 2026-12-19: T4 only (card about 10% busy); R1 30 epochs (best 26), R2 60 epochs (best 60); checkpoints on Drive `checkpoints/where_binaural_r1`, `_r2`.
- [x] **next-run-C13 (follow-up) Faster training targets.** Colab timing showed 90% of a pass waiting for data;
  `dense_targets` made one blob per event and used `np.maximum.at`. Now one blob per direction and a max in a few
  passes: 11.7 to 1.6 ms per example, same maps. *Done when:* the equality test passes and the full suite passes.
- [x] **next-run-C11 Verdict (row 7, part 2).** R1 and R2 against today's model on three tests: the simulated
  test, the practice cafés, and the 46 real recordings (whole direction, left or right, front or back).
  Keep rule (Johnny, 2026-12-15): keep a new model only if it beats today's on both the simulated test and the real
  recordings; otherwise write up what happened and keep today's. If one is kept: train its right-ear twin, export
  the café and street clips again.
  *Done when:* `results/next-run/verdict.md` with the table and the decision.
  Done 2026-12-19: both FAIL the keep rule (R1 front/back 0.563; R2 real 0.078, front/back 0.487); today's model stays, no twin.
- [ ] **next-run-C12 Wrap.** README and LEARNING updated with real numbers, the results page, all checks.
  *Done when:* the stop condition holds.

## Follow-ups (the ship may add up to 8)
After every chunk the ship writes three lines in `results/next-run/notes.md`: what the numbers say, what is still
weak, what would fix it. If the fix is inside rows 3 to 7, can be checked by a number, and needs no new download,
it becomes a follow-up chunk here (`next-run-F<n>`, with its own "Done when"). Anything else (a new feature, a new
dataset, a change of what the site says) goes to "Proposals for Johnny" below and is not built.

## Proposals for Johnny (not built)
