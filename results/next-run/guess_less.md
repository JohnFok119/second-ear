# Row 3: the model guesses less (next-run-C2)

Decoding only, no retraining. Settings picked by pooled fair score (F20) on the 20 practice cafés
(`decode_sweep.md`), then used once on the site's clip (`web/clips/cafe_v6_words.json`).

| Model | Setting | Practice cafés F20 | Found | Right | Guesses per real sound |
|---|---|---|---|---|---|
| Two ears | today: bar 0.30, 10°, 5 per moment, no "must last" | 0.310 | 54.6% | 21.6% | 2.52 |
| Two ears | picked: bar 0.35, 20°, 2 per moment, must last (2 of 3) | **0.376** | 41.7% | 34.2% | **1.22** |
| One ear | today: bar 0.20, 10°, 5, no | 0.105 | 26.4% | 6.5% | 4.04 |
| One ear | picked: bar 0.25, 10°, 5, no | **0.108** | 18.7% | 7.6% | **2.44** |

## The site's clip, used once after the pick

| Model | | Found | Right | F20 | Guesses per real sound |
|---|---|---|---|---|---|
| Two ears | before | 54% | 19% | 0.279 | 2.85 |
| Two ears | after | 42% | 28% | **0.333** | **1.50** |
| One ear | before | 26% | 6% | 0.095 | 4.54 |
| One ear | after | 13% | 5% | 0.072 | 2.67 |

Plainly: for two ears the change works on both sets (fewer guesses, more of them right, better fair
score). For one ear the gain on the practice cafés is tiny (0.105 to 0.108) and on the site's clip
it goes the other way (0.095 to 0.072): it mostly just guesses less. The rule was fixed before the
site clip was scored, so the numbers stay as they are; keeping today's one-ear decoding is a one-file
change (delete `results/where_right/decode_cafe.json` and export again) if Johnny prefers that.

After next-run-C6 (walking parts heard from the walk): two ears found 36%, right 23%, F20 0.283; one ear found 10%, right 4%, F20 0.061 (guesses per real sound 1.54 and 2.42). Truth in the walking parts is now from the walking listener's point of view.
