# Street clip, both models

Truth: every source's own track (one real sound per active source per frame), hit within 20 deg. Walk = frames 0-99, standing = frames 100-299. Audio decoded from web/clips/street.mp3 (no wav is kept).

found = recall20, guesses right = precision20, fair score = F20.

## binaural (where_binaural), today's decoding

| part | found | guesses right | fair score | guesses per real sound |
|---|---|---|---|---|
| whole | 0.272 | 0.088 | 0.133 | 3.096 |
| walk | 0.223 | 0.068 | 0.104 | 3.291 |
| standing | 0.302 | 0.101 | 0.152 | 2.976 |

## binaural (where_binaural), cafe decoding

| part | found | guesses right | fair score | guesses per real sound |
|---|---|---|---|---|
| whole | 0.099 | 0.063 | 0.077 | 1.570 |
| walk | 0.068 | 0.047 | 0.056 | 1.437 |
| standing | 0.118 | 0.072 | 0.089 | 1.651 |

## right (where_right), today's decoding

| part | found | guesses right | fair score | guesses per real sound |
|---|---|---|---|---|
| whole | 0.261 | 0.051 | 0.085 | 5.165 |
| walk | 0.301 | 0.069 | 0.113 | 4.340 |
| standing | 0.237 | 0.042 | 0.071 | 5.669 |

## right (where_right), cafe decoding

| part | found | guesses right | fair score | guesses per real sound |
|---|---|---|---|---|
| whole | 0.136 | 0.054 | 0.077 | 2.511 |
| walk | 0.000 | 0.000 | 0.000 | 1.845 |
| standing | 0.219 | 0.075 | 0.112 | 2.917 |

## Cafe clip for comparison (cafe_v6_words, cafe decoding)

- binaural: found 0.417, guesses right 0.278, fair score 0.333, guesses per real sound 1.500
- right: found 0.132, guesses right 0.049, fair score 0.072, guesses per real sound 2.671

## Verdict (next-run-C5): marks on the street are parked

The rule in the plan: if the two-ear model finds less than 25% outdoors, park the marks, keep the numbers,
write a proposal. With the café decoding the site uses, two ears find **9.9%** of the street's sound-moments
(walking 6.8%, standing 11.8%), against 41.7% in the café. With today's decoding it is 27.2%, but then it makes
3.1 guesses per real sound and only 8.8% of them are right, so marks would be mostly wrong. Outdoors the two
ears are barely better than one (today's decoding: 27.2% vs 26.1% found). The street keeps its sound and its
cars; no marks are drawn there.

Why it is weak, as far as the numbers show: the model learned in rooms (reflections, sources within a few
metres); the street is free air with cars 3 to 30 m away moving fast, and a loud traffic bed from every side.

Proposals (none built):
1. Outdoor practice scenes: free-field scenes with a traffic bed and passing cars, mixed into training like the
   behind-the-ear scenes in row 7, then scored on this street clip and new practice streets.
2. A street decoding picked on practice streets (as row 3 did for the café), before any marks are shown.
3. If neither lifts two ears above 25% found with at least 20% of guesses right, say on the site that the model
   was only taught indoors.

## A fix found on the way
The first render put cars on the wrong side after they passed. Rendered alone, every car was right; the traffic
bed (eight directions fixed to the head) leaned 2 to 4 dB to one side over a few seconds, and far cars are quiet,
so the bed's lean decided which ear was louder. The bed is now balanced left and right in every second
(`_balance_lr` in street.py, test `test_bed_is_left_right_balanced_in_every_second`).
