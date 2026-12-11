objective: Build chunk story-walk-C31 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-walk`, checked out): the first-person hand of the walk becomes a ball hand (one skin ball on a sleeve arm, like the café people), with no fingers, thumb, palm, wrist, nails or knuckles, in all three modes (phone, cup, wave).

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push. Never run `python3`. Start no Chrome, no server, no pytest. Find things by name, line numbers may have moved.

Other crew are editing other files in this same folder right now. Touch ONLY these three files: `web/cafe/hand.js`, `scripts/check_hand.mjs`, `tests/test_hand.py`. Anything else that seems to need a change (for example a comment in `cafe.js` or `check_story_input.mjs` that names the thumb): report it, do not edit it. Throwaway files go in `C:\Users\johnn\AppData\Local\Temp\claude\58d8f20992bec8f2\dc3413ac-394d-461f-b987-dd506e503f2b\scratchpad`, never in the repo.

Johnny, review of 2026-12-10: "I'm thinking we get rid of all of the fingers and just go with the balls for hands like all the other characters". The café people (`web/cafe/people.js`, "arms") are an arm capsule with a skin sphere at its end; a cup they hold simply sits at the hand.

## 1. `web/cafe/hand.js`

### 1a. The pose (pure geometry)
- New export: `export const HAND_R = 0.05; // the ball hand's radius, metres (the same ball in every mode)`.
- `handPose(mode)` returns `{ caps, ells }` with, for each of the modes 'phone', 'cup', 'wave', exactly:
  - one ellipsoid `{ name: 'hand', tone: 'lit', c: <centre>, half: [HAND_R, HAND_R, HAND_R] }`
  - one capsule `{ name: 'arm', tone: 'sleeve', a: <far end, below the view>, b: <the ball's centre>, r: 0.04 }`
  and nothing else. Any other mode: empty lists. The pose does not depend on a clock: extra arguments are ignored (callers may still pass them; remove them from the calls inside this file).
- Centres and arm starts (each in the space the old pose used for that mode):
  - phone (phone space, the phone is the box `PHONE_BOX`): ball centre `[0.028, -0.062, -(PHONE_BOX.hz + HAND_R + 0.001)]` (behind the phone, showing past its right edge and under its bottom edge); arm `a = [0.14, -0.46, -0.08]`.
  - cup (cup space, axis y): ball centre `[0.09, -0.012, 0.012]` (on the cup's right, a little toward the viewer, touching it); arm `a = [0.15, -0.46, 0.09]`.
  - wave (wrist pivot space): ball centre `[0, 0.07, 0]`; arm `a = [0, -0.55, -0.01]`.
- Delete everything that only the fingered hand used: `FR`, `FD`, `THUMB`, `cupR` if unused, the finger / thumb / palm / wrist / nail / knuckle geometry, the `calm` parameter, the nail material and `nail` / `shade` tones if nothing uses them any more.
- Keep exported and unchanged: `PHONE_BOX`, `PHONE_SCREEN`, `CUP`, `THREAD_FROM` (0.4; `scripts/check_story_input.mjs` reads it). Its comment no longer speaks of a thumb: the thread covers the screen from that share of its height up; the chat screen's keyboard fills the part below.

### 1b. The meshes and the motion (`createPhoneHand`)
- The limbs are still built by `makeLimbs` / `placeLimbs` from `handPose(mode)`, once per mode. The phone pose is static now, so `pose()` no longer needs to place the hand limbs on every frame (place them once).
- The feed on the phone keeps moving exactly as before (one step of 0.42 of a screen every 2.4 s, easing over the first 22% of the period). Rename `thumbPhase` to `feedPhase` (it returns `{ ph }` only; `k` and `lift` go) and rename its comments: the feed moves by itself, there is no thumb. Keep `PERIOD`, `lastSwipe`, `setClock`, `setThread`, `threadRect`, `raise`, `update`, `setMode`, `setVisible`, the phone, the two screens, the cup, the wave and cup motions (`posePhoneless`), the LOW / UP phone poses and `layout()` unchanged.
- File header comment and the comments in the code: describe a ball hand; no sentence may still describe fingers, a thumb, a palm, nails or knuckles.

## 2. `scripts/check_hand.mjs` (rewrite the reports; keep the helpers `sdBox`, `sdCup`, `worst`, `report`, `TOL`)
Header comment: the first-person hand is a ball on a sleeve arm; the ball sits against the phone and against the cup from OUTSIDE. Reports:
1. For each mode in ['phone', 'cup', 'wave']: the pose has exactly one ellipsoid, named 'hand', tone 'lit', `half` equal to `[HAND_R, HAND_R, HAND_R]`, and exactly one capsule, named 'arm', tone 'sleeve'; `H.HAND_R === 0.05`.
2. No part name in any mode contains `finger`, `thumb`, `palm`, `wrist`, `nail` or `knuckle`.
3. The pose is static: `JSON.stringify(H.handPose(m, 0)) === JSON.stringify(H.handPose(m, 1.3))` for each mode.
4. In each mode the arm ends at the ball: the distance from the arm's `b` to the ball's centre is under `HAND_R`, and the arm's `a` is at least 0.3 below the ball's centre in y.
5. phone: nothing of the hand or the arm inside the phone box (`worst(pose, sdBox).m >= -TOL`), and the ball touches it (that worst margin for the ball alone is at most 0.004).
6. phone: the ball is behind the screen (`c[2] + HAND_R < 0`), shows past the right edge by at least 0.02 (`c[0] + HAND_R - PHONE_BOX.hx >= 0.02`) and under the bottom edge by at least 0.02 (`-PHONE_BOX.hy - (c[1] - HAND_R) >= 0.02`), and its centre is right of and below the phone's centre.
7. cup: nothing of the hand or the arm inside the cup (`worst(pose, sdCup).m >= -TOL`), the ball touches it (the ball's own worst margin at most 0.004), and the ball's centre is right of the cup's axis (`c[0] > 0`).
8. wave: the ball is above the arm (`c[1] > arm.a[1]`), centred on the pivot's x (`Math.abs(c[0]) < 1e-9`).
9. `H.THREAD_FROM === 0.4`; `typeof H.feedPhase === 'function'` and `H.thumbPhase === undefined`.
Print the margins in the messages, as the old reports did. If report 5 or 7 fails with the centres of this brief (the arm, which ends at the ball's centre, cuts the phone or the cup): do not move the ball; shorten the arm instead so its `b` stops on the line from `a` to the ball's centre at the point `0.6 * HAND_R` short of the centre (still inside the ball, so report 4 holds), and say so. If it still fails: STOP and report the margins.

## 3. `tests/test_hand.py`
Only the docstring: the check proves the ball hand sits outside the phone and the cup and has no fingers.

## verify (in this order; report each line)
1. `node scripts/check_hand.mjs`: exit 0, no FAIL. Quote every line.
2. `node --check web/cafe/hand.js`: no error.
3. `grep -n -i "finger\|thumb\|palm\|wrist\|nail\|knuckle" web/cafe/hand.js scripts/check_hand.mjs tests/test_hand.py`: the only hits are report 2's name list in the check, the `thumbPhase === undefined` report, and a "no fingers" phrase in a comment or docstring. Quote the output.
4. `grep -rn "thumbPhase\|handPose\|THUMB\b" web scripts tests --include=*.js --include=*.mjs --include=*.py --include=*.html`: no caller outside `hand.js` and `check_hand.mjs` uses a name you removed. Quote the output.
5. `uv run ruff check tests/test_hand.py`: clean.
A failing check gets 3 attempts inside the three files, then STOP and report.

expect-done: hand.js rewritten to the ball pose in three modes, check_hand.mjs with the nine reports green, the docstring; greps clean.

## Report back (short)
Each verify line with its quoted output; what was deleted from hand.js; whether the arm had to be shortened; comments elsewhere that still name the thumb or fingers (file and line, not edited); anything that did not match the brief. No time estimates.
