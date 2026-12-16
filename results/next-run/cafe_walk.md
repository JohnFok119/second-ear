# Cafe clip, walking parts placed for the walking listener

Walking beats (enter, coffee, leave) re-rendered per 1 s step: world point of each source seen from the listener pose at mid-step, nearest measured direction (any distance, ties to the closer distance), 1/r level correction clamped to +-12 dB. Seat parts are the old wav's samples.

Honesty: sound-moment = active source x 0.1 s frame; error = |direction used - true direction from the pose of that frame|.

| beat | moments | over 10 deg | median deg | p90 deg | distance of the room responses used, m |
|---|---|---|---|---|---|
| enter | 97 | 28.9% | 4.6 | 20.1 | 1.50 to 2.93 (true 0.93 to 3.27) |
| coffee | 116 | 18.1% | 2.6 | 11.4 | 1.50 to 5.49 (true 1.66 to 8.17) |
| leave | 42 | 4.8% | 0.0 | 2.1 | 1.50 to 5.49 (true 1.50 to 6.87) |
| overall | 255 | 20.0% | 2.2 | 15.7 | 1.50 to 5.49 (true 0.93 to 8.17) |

Level fit of the new render to the old on seat audio: x1.0498 (correlation 1.0000). Cross-fade 30 ms inside the walking side of each seat edge.

Level dip at 5 voice/grinder step boundaries (10 ms RMS vs the mean of +-150 ms), dB: after median 0.3, worst -4.6, before median -0.4, worst -7.0. Neighbouring pieces overlap by the 50 ms loader fade centred on each cut.

Worst steps (error between the step's mid pose and the grid):

| step | beat | t0 | az true | az used | err deg | dist true | dist used |
|---|---|---|---|---|---|---|---|
| walk_2_2@1 | coffee | 52.0 | 128.4 | 120.0 | 8.4 | 3.01 | 1.50 |
| walk_2_1@0 | coffee | 50.5 | 67.5 | 68.0 | 0.5 | 1.80 | 1.50 |
| walk_1_3@0 | enter | 5.0 | -142.9 | -142.4 | 0.5 | 1.35 | 2.93 |
| door_open_1@1 | enter | 2.0 | -24.5 | -25.0 | 0.5 | 1.87 | 1.50 |
| grinder@3 | leave | 68.5 | -130.0 | -129.5 | 0.5 | 5.69 | 5.49 |
| walk_2_5@1 | coffee | 55.0 | -140.0 | -139.5 | 0.5 | 8.12 | 5.49 |
| walk_2_0@1 | coffee | 50.0 | -11.4 | -11.0 | 0.4 | 2.07 | 1.50 |
| walk_1_4@0 | enter | 6.0 | 161.0 | 160.6 | 0.4 | 2.94 | 2.93 |
