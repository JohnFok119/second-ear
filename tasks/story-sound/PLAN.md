# story-sound: the sound of the walk

Johnny's four sound points on the live site (2026-12-11), his picks on the sound page and in chat, and two later
notes (taps, voices that match the characters). Design: `ARCHITECTURE.md`. Blockers: `BLOCKED.md`.

## Start here after /clear
- Overnight run of 2026-12-11, in the session Johnny was in ("Run here, unwatched"). Branch `story-sound` off
  `main`.
- **Merged, 2026-12-11:** Johnny in chat: "go"; `story-sound` merged into `main` (e64d37d, no fast forward) and
  pushed. All eight chunks are ticked; nothing is open here.
- **Merged, 2026-12-15:** story-sound-C9 (the last chunk below), the cartoon voice Johnny picked. He listened
  ("pretty decent ... Let's push these changes for now"); `story-voice` merged into `main` (753946f, no fast
  forward), pushed, live. Nothing is open here.
- The browser check now asks for the moving walk itself (4eaa7e7): in a Remote Desktop session Chrome reports
  "reduce motion" and the page opens paused, which failed 62 of its points.

## Captain, 2026-12-11 (sound page, Lavish session 1fd43ca7ba19a91d, and chat)
- Sam's voice: "A: computer voice reads lines we write".
- Pitch samples: "none of these"; "Can we augment it so it sounds a little bit cuter? Just think about Animal Crossing
  or Wii games ... very cute and it's very approachable, not like actual humans."
- Sam's lines: "the draft is fine" (the draft is in `ARCHITECTURE.md`).
- Music: "B: bouncy marimba"; "yes, quietly on the end card".
- Taps: "If the user taps while we're walking to the station, I don't want it to cut forward. ... If the user, at any
  point during the conversation, taps, then ... it basically just skips whatever dialogue but it doesn't skip forward
  in the whole animation and the scenery. It just skips the dialogue."
- Chat: "the person on the left, the black lady, is literally a man talking ... some of these characters are feminine
  and masculine. The voice they have should match that accordingly."
- Chat: "can you complete the entirety of this in the time I sleep? I ideally like to get all this done before my
  interview tomorrow."
- Batched questions, his answers: go live: "Wait for my ear"; cute voice: "Build both but stick with real worlds, maybe
  try cartoony words, basically mix between 1 and 2"; the door: "Keep the tap at the door"; the run: "Run here,
  unwatched".

## First Mate defaults for what he left open (he can overrule any of them)
- Every voice in the café gets the cute treatment, not only Sam (unanswered on the page).
- "Me" has no voice; my words stay text boxes and Sam leaves gaps (unanswered on the page).
- The first sound starts at the first tap, as now (browsers allow nothing else without a start button).
- A press closes the text box on screen; the next line comes at its own time. Left key and wheel up (one beat back)
  stay as they are: he spoke only of skipping forward.
- The lines of the guest on the left and the man behind are the First Mate's (he approved Sam's draft only).

## Autonomy
- scope: `personal\second-ear` only; branch `story-sound` off `main`; never main
- standing go: commit after each verified chunk on `story-sound`; no push, no merge, no deploy
- models: First Mate = this session's model (Johnny: "Run here, unwatched"); crew Sonnet, Haiku for mechanical work;
  Fable for crew: never
- stop when: every chunk below is ticked or parked in `BLOCKED.md`, AND the node checks, `node
  scripts/check_story_input.mjs` and `uv run pytest -q` pass on the branch
- caps: three attempts per failing check, then park; unwatched (no lookout: this session was not launched by sail.ps1)
- ping me for: a block with no other work left; done
- milestones: one review page with sound at the end (`.lavish/story-sound/review/`)
- cloud: not for this run

## Chunks
- [x] **story-sound-C1 A tap only closes the text.** Outside the door, a press never moves the walk to the next beat:
  it finishes the typing, or closes the box; the next line comes at its own time. The door keeps its tap.
  *Done when:* `check_dialogue.mjs` and the browser check prove it on every timed beat.
- [x] **story-sound-C2 Marimba on the street.** The tune is made by `scripts/make_tune.py` (a seamless loop); it plays
  on the street and at the door, fades as you walk in, and comes back quietly on the end card.
  *Done when:* `check_story_sound.mjs` holds the levels per beat; the tune file is under 400 KB.
- [x] **story-sound-C3 Babble voices.** Cute babble made from short grains of LibriSpeech readers already on this
  machine (a feminine and a masculine reader), one grain per letter, raised and quick.
- [x] **story-sound-C4 Scene v6 and its render.** Sam says hello as you come in, the approved lines, quiet at the
  counter, "Bye!" and then quiet; the guest on the left has a feminine voice; laughs match their characters.
- [x] **story-sound-C5 Export v6.** Both models hear the new clip (GPU lease); words, clarity, marks and hearing data
  are made again; the two numbers of the end card come from the new clip.
- [x] **story-sound-C6 The walk on v6.** The site plays the new clip; the wave and the "Hello!" land on the spoken
  hello, the "Bye!" bubble on the spoken bye.
- [x] **story-sound-C7 Real words, cartoon voice (Johnny's yes to Kokoro, 2026-12-11).** The computer voice says the lines; it is
  raised and made quick; this clip becomes the one the walk plays, the babble clip stays as the swap.
- [x] **story-sound-C8 Final.** All checks, pytest, stills, a recording, the review page with sound, docs, brain.
  As built: the review page became a recording of the whole walk with the page's real sound
  (`.lavish/story-sound/review/walk-with-sound.mp4`) and a local link, because Johnny was back before the page was made.
  His go came on 2026-12-11 ("go"): merged into `main` as e64d37d and pushed.
- [x] **story-sound-C9 A cartoon voice that is not a person made higher (Johnny, 2026-12-15).** His words on the live
  site: "the voice itself still sounds too human and not as cutesy"; his answers: "Cartoon character, real words",
  "Still a real person", words blanked in the text should also be hard to hear; of six samples he picked
  "E. Bouncy boy" (Lavish session bd6aece503f5a7a0). The three voices are made again in that style
  (`scripts/make_speech_v6.py`: mixed starting voice, spoken slowly, melody 1.8 times larger, played 1.5 times
  faster), the clip is rendered and both models run again (two ears 54%, one ear 26%). Branch `story-voice`, local
  only. Waits for: his ear, then his go to merge into `main` and push. *Merged and live* 2026-12-15 (753946f).
