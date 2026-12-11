objective: Build chunk story-walk-C32 in the repo `C:\Users\johnn\personal\second-ear` (branch `story-walk`, checked out): on the `coffee` beat the visitor no longer walks through the counter; he stands in front of the bar, and `scripts/check_path.mjs` measures the real counter pieces.

You are crew. Carry out exactly the edits below. A missing fact, or files that do not match this brief: STOP and report, do not invent. No time estimates in your report. Do NOT commit, do NOT push. Never run `python3`. Start no Chrome, no server, no pytest. Find things by name, line numbers may have moved.

Other crew are editing other files in this same folder right now. Touch ONLY these four files: `web/cafe/path.js`, `web/cafe/world.js`, `web/cafe/people.js`, `scripts/check_path.mjs`. Anything else that seems to need a change: report it, do not edit it. Throwaway files go in `C:\Users\johnn\AppData\Local\Temp\claude\58d8f20992bec8f2\dc3413ac-394d-461f-b987-dd506e503f2b\scratchpad`, never in the repo.

Johnny, review of 2026-12-10: "My body clips right through some of the counter in the replay, fix that".

## What is wrong (measured by the First Mate, do not re-derive)
`world.js` builds the counter from six Kenney pieces, each scaled to height 1.05 and placed with its CENTRE on z = 3.49 (`CZ`), from x = 5.35 leftwards. Real footprints:

| piece | x from | x to | front z | back z |
|---|---|---|---|---|
| kitchenBarEnd | 5.096 | 5.350 | 3.228 | 3.753 |
| kitchenBar | 4.021 | 5.096 | 3.228 | 3.753 |
| kitchenBar | 2.946 | 4.021 | 3.228 | 3.753 |
| kitchenCabinet | 1.943 | 2.946 | 2.965 | 4.015 |
| kitchenBar | 0.868 | 1.943 | 3.228 | 3.753 |
| kitchenBarEnd | 0.614 | 0.868 | 3.228 | 3.753 |

A bar stool (`stoolBar`, height 0.78) is 0.476 wide (x) and 0.412 deep (z); the stools stand at x 2.9, 3.6, 4.3, z 2.6.
`check_path.mjs` takes the counter front as z = 3.49 for every x (`COUNTER_FRONT`), so it lets the path come to z 3.19. The `coffee` path goes through `P(2.35, 3.1)`, which is inside the cabinet piece, squeezes between the stools and the bar, and stops at (3.25, 3.0), 0.23 m from the bar front.

## 1. `web/cafe/world.js`
The stools line `[2.9, 3.6, 4.3].forEach(...)` becomes `[3.7, 4.3].forEach(...)`: the stool at 2.9 goes and the middle one moves to 3.7, so the bar is free where the coffee is handed over. Update the comment above it (two stools; the left part of the bar is the pick-up spot).

## 2. `web/cafe/path.js`
- `WAYPOINTS.counter` becomes `{ x: 3.2, z: 2.72 }` with the comment: in front of the bar (its front is z 3.23), left of the two stools, right of the cabinet piece, facing +Z.
- The two legs of `coffee` (same waypoints, mirrored): replace `P(2.35, 3.1)` by `P(2.4, 2.4)` in both. Everything else of the legs (times `t0`/`t1`, profiles, the seat end) unchanged. `COUNTER_LOOK` unchanged; its comment: the barista is about 1.4 m away.
- If verify 1 fails on a `coffee` line: you may move only the two points `P(1.4, 2.2)` and `P(2.4, 2.4)` (the same values in both legs), each by at most 0.3 m, and `WAYPOINTS.counter` by at most 0.1 m. Report the final values and the margins. If that is not enough: STOP and report the failing lines.

## 3. `web/cafe/people.js`
`BARISTA_FACE` is computed toward the literal point (3.25, 3.0). Import `WAYPOINTS` from `./path.js` and use `WAYPOINTS.counter.x` and `WAYPOINTS.counter.z` instead (path.js imports only geo.js, story.js and acts.js; check that people.js is not imported by any of those three, else STOP). Nothing else in people.js.

## 4. `scripts/check_path.mjs`: the real counter
- Delete `COUNTER_FRONT`. Add a small reader of the six pieces that mirrors `world.js`: for each of `['kitchenBarEnd', 'kitchenBar', 'kitchenBar', 'kitchenCabinet', 'kitchenBar', 'kitchenBarEnd']` read `web/assets/cafe/<name>.glb` (GLB: the JSON chunk starts at byte 20, its length is the uint32 at byte 12), take the box of all mesh POSITION accessors (`min`/`max`) of the scene's nodes with each node's `translation` added (walk children; none of these files has a rotation, scale or matrix on a node: assert that), scale by `1.05 / sizeY`, and lay the pieces from `x = L.ROOM.x1 - 0.05` leftwards, each centred on z = 3.49, exactly as `world.js` does (`x -= w / 2; place; x -= w / 2`). The result is a list of boxes `{ x0, x1, z0, z1 }`.
- One report: the boxes match the table above to 0.002 m (bar front 3.228, cabinet front 2.965, cabinet x 1.943 to 2.946, counter from x 0.614 to 5.350). Its message says that `world.js` (CZ 3.49, height 1.05, the piece list) is mirrored here.
- `STOOLS` becomes `[3.7, 4.3].map((x) => ({ x, z: 2.6 }))`; update the comment that cites world.js.
- The `counter` margin inside the room becomes: the smallest distance from `pos` (x, z) to any of the six boxes (0 when inside a box, as a negative number or simply 0), minus `BODY = 0.3` (the visitor's body radius). The message names the nearest piece. The margin must be `>= 0` as before.
- Add one report on the stand point: at `WAYPOINTS.counter` the distance to the bar front is between 0.40 and 0.60 m (close enough for the hand-over, far enough for a body), and print it.
- Every other report of the file stays as it is. If a report elsewhere in the file fails because of the stools or the counter (for example a walker clearance): do not change that report; apply the tuning rule of section 2, else STOP and report.

## verify (in this order; report each line)
1. `node scripts/check_path.mjs`: exit 0, no FAIL. Quote every line that contains `coffee`, the new boxes report and the stand-point report.
2. `node scripts/check_cafe_layout.mjs`, `node scripts/check_story.mjs`, `node scripts/check_dialogue.mjs`: exit 0, no FAIL (if one starts Chrome, do not run it and say so; if `check_dialogue.mjs` fails on lines about words or the receipt, that is another crew's work in progress: say so, do not act).
3. `node --check web/cafe/path.js`, `node --check web/cafe/world.js`, `node --check web/cafe/people.js`: no error.
4. `grep -rn "3\.25\b.*3\.0\b\|2\.9, 3\.6, 4\.3\|COUNTER_FRONT" web scripts tests --include=*.js --include=*.mjs --include=*.py`: no hit is left that means the old stand point, the old stools or the old front (quote the output; hits in other files: report, do not edit).
A failing check gets 3 attempts inside the four files, then STOP and report.

expect-done: four files edited; check_path green with the boxes report, the stand-point report and a coffee counter margin >= 0 measured against the real pieces.

## Report back (short)
Each verify line with its quoted output; final waypoint values; the coffee beat's margins (furn, counter, walker, max speed); anything that did not match the brief; hits of verify 4 in other files. No time estimates.
