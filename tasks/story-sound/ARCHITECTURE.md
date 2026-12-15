# story-sound: design

What changes in the sound of the story walk, and why. Captain's words and picks: `PLAN.md`.

## 1. A tap only closes the text (C1)
`dialoguePress` (`web/cafe/dialogue-data.js`). At the door (`wait`) nothing changes: each press brings the next phone
message, then the walk goes in. On every other beat a press finishes the typing of the line on screen, or closes it;
it never returns `'next'`, and the next line opens at its own `at`. One exception: with reduced motion, while the walk
is paused (that visitor starts paused, nothing moves), a press steps through the script as before. Left key and wheel
up (one beat back) are unchanged.

## 2. The tune (C2)
`scripts/make_tune.py` writes `web/clips/tune.mp3`: eight bars of marimba, 100 beats a minute, a seamless 19.2 s loop,
every note made by code. `soundAt` (`web/cafe/storysound.js`) returns a third level, `music`: 0.5 on the street and at
the door, down to 0 over the first 2.5 s of walking in, 0.25 on the end card (in over 3 s). `cafe.js` plays it through
a third clip beside the café and street clips. It is the walk's score, so the ear switch does not touch it. Like every
sound it starts at the visitor's first tap.

## 3. The voices (C3, C4, C7)
One clip, two styles, one timeline (`src/secondear/scene/coffee_shop_v6.py`):

| style | what speaks | state |
|---|---|---|
| `babble` | every letter is one short voiced grain of a LibriSpeech reader, played faster (`babble.py`) | built |
| `words` | a text-to-speech voice says the real words, raised and quick | waits for Johnny (`BLOCKED.md` Q1) |

Johnny: "Build both but stick with real worlds, maybe try cartoony words, basically mix between 1 and 2". So the walk
is to play `words` once it exists; until then it plays `babble`.

**Looks and voices.** The friend (short hair) and the man behind are masculine, the guest on the left (bun) is
feminine. Babble readers: 251 (M) for the friend at 250 Hz, 3536 (F) for the left guest at 420 Hz, 1272 (M) for the man
behind at 215 Hz. The two laugh clips are played faster so their pitch lands on their characters (430 Hz behind,
feminine; the right-hand laugh has no clear pitch and is played 1.25 times faster).

**Babble.** A pitch tracker finds stretches of a reader's speech that are voiced for 0.24 s; 26 that differ most
(MFCC distance) are kept, the five loudest for the vowels. A letter is its grain played faster so it lands on the
voice's pitch and fills a 68 ms slot; the pitch falls a little over a line, wobbles about a semitone per letter, and
rises on a question. Gaps: 70 ms between words, 160 ms at a comma, 280 ms at a full stop. Word times are exact.

**The conversation** (clip seconds; the friend's lines are the draft Johnny approved):

| beat | friend (in front) | others |
|---|---|---|
| enter 0 to 7 | 3.5 "Hey! Over here!" (with the wave), 5.2 "Hello! So good to see you." | |
| sit-two 7 to 30 | 7.6 "It is loud in here today, isn't it?", 10.5 "How was your week?", 19.5 "Mine was busy. We moved offices and I still can't find my mug.", 24.6 "Oh, and I tried the new noodle place. You would love it." | left 12.3 "No way, you got the tickets? I have wanted to see that show for ages."; behind 18.0, 22.6, 26.3 (a phone call) |
| switch 30 to 33 | quiet | |
| sit-mine 33 to 48 | 33.2 "So, what are you doing this weekend?", 42.0 "We should go hiking if the weather holds. The trail by the lake is open again." | left 36.2 "And then the cat knocked the whole plant off the shelf. Dirt everywhere."; behind 37.0, 41.4 |
| coffee 48 to 60 | quiet (the visitor is at the counter) | door, laugh on the right, steps |
| sit-again 60 to 66.5 | 60.3 "You're back! Was there a line?", 63.5 "Okay, I have to run. This was fun!" | grinder |
| leave 66.5 to 74 | 66.9 "Bye!" (the bubble's time: leave start + `BYE.say` 0.4), then quiet | grinder until 70.2 |

As built: the first draft of this table put the goodbye at 68.4 s, from the beat table of the v5 Python module
(`sit-again` 60 to 68). The site's own table (`web/cafe/story.js`) starts `leave` at 66.5 s, so the clip was rendered
again on that clock: "It is loud in here today, isn't it?" moved from `sit-again` (where three lines no longer fit) to
the start of `sit-two`, where the grinder starts at 8 s. `tests/test_coffee_shop_v6.py` now reads `story.js` and
`acts.js` and fails if the two clocks drift apart; `scripts/check_dialogue.mjs` checks the hello against the wave, the
"Bye!" against its bubble and the quiet after it. The friend no longer sips after his last word (`acts.js sipStarts`).

`check_speech_plan` holds the rules on the real line lengths: the friend is quiet around the left guest (0.5 s), at
the counter and after "Bye!"; the hello falls inside the walk in; the left guest speaks once in sit-two and once in
sit-mine.

## 4. From clip to site (C5, C6)
`render_cafe_v6.py <style>` writes `data/speech_v6/<style>/` (timeline wavs, manifest), the scene
`web/scenes/coffee_shop_v6_<style>.json` and the render in `data/samples_v6_<style>/`. `export_cafe_v6.py <style>` runs
both models (GPU) and writes `web/clips/cafe_v6_<style>.json` and `.mp3`; `add_words_cafe_v6.py <style>` copies the
exact word times; `clarity_cafe.py --clip ... --scene ...` adds the clarity table. The site names its clip in one
place, `web/cafe/clip.js` (`STYLE`, `CLIP`, `SCENE`), so swapping the style is one line; the node checks and the
Python tests read the name from there. The walk plays `words` since Johnny's yes to the voice program (2026-12-11, chat). The models find 54% of the sounds with two
ears and 26% with one on `words` (52% and 16% with the first voices, until 2026-12-15), 65% and 32% on `babble` (v5: 68% and 11%); the end card reads the numbers from the clip.

`words` as built (second voice, 2026-12-15, story-sound-C9): the starting voice is a mix of Kokoro-82M voices that fits
the look (friend: am_michael + af_heart, even; left guest: af_heart; man behind: 2 am_fenrir + 1 af_heart). It speaks
slowly (speed 0.75), the melody of the line is made 1.8 times larger (`bounce`: the local play speed follows the pitch,
so a high part goes higher and a little quicker, a low part lower and slower), and the recording is played 1.5 times
faster by plain resampling (`tape`: pitch, voice size and pace together, no pitch shifter). The silence around a line
is cut; word times come from the voice's own token times, carried through the bounce and the tape. Measured pitch:
friend 239 Hz, left guest 285 Hz, man behind 228 Hz. Why: Johnny on the first voice (a man's voice raised 9 semitones
by ffmpeg's rubberband filter, 194 Hz, which is an adult's pitch): "still sounds too human and not as cutesy"; of six
samples he picked "E. Bouncy boy" (`.lavish/story-voice/`, git-ignored). The left guest was tried with af_bella first:
her words were less clear with two ears (letters kept 0.52 against 0.70 with af_heart), so af_heart stayed.
The first run downloads the voice model, each voice and spaCy's small English model by itself.

The hello needs no script line: the clip's own word bubbles show "hey over here" and "hello so good to see you" over
the friend while the visitor walks in (`enter` has `marks: true`), in step with his wave (3.6 s).
