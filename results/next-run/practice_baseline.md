# Practice cafes: baseline

20 practice cafes (seeds 1 to 20), scores pooled over all clips, a hit is within 20 degrees. Both models at today's threshold and decoding.

How the practice cafes differ from the site clip: same sounds and room, but every track is turned to a new direction and moved in time, and the three voices get other lines and a random style (words or babble); the site clip is not among them.

## Two ears (where_binaural)

| Row | Found (recall20) | Guesses right (precision20) | Fair score (F20) | Guesses per real sound |
|---|---|---|---|---|
| Practice cafes, pooled (16979 real sounds) | 54.6% | 21.6% | 0.310 | 2.52 |
| Site clip (reference) | 53.6% | 18.8% | 0.279 | 2.85 |

## One ear (where_right)

| Row | Found (recall20) | Guesses right (precision20) | Fair score (F20) | Guesses per real sound |
|---|---|---|---|---|
| Practice cafes, pooled (16979 real sounds) | 26.4% | 6.5% | 0.105 | 4.04 |
| Site clip (reference) | 26.4% | 5.8% | 0.095 | 4.54 |
