# story-sound: questions parked for Johnny (none open)

## Q1. May I install the computer voice (Kokoro)? ANSWERED: "Yes to kokoro" (Johnny, chat, 2026-12-11). Installed as the `tts` extra; story-sound-C7 is built.
- What: the free text to speech program Kokoro (`kokoro` on PyPI, model `hexgrad/Kokoro-82M`). Code and voice model
  are Apache-2.0 (free to use and to publish what it makes); no limit on the audio it makes was found. It has feminine
  and masculine American voices. Sources: https://huggingface.co/hexgrad/Kokoro-82M , https://pypi.org/project/kokoro/
- What happened: my first try (`uv run --with kokoro ...`, which downloads the package and runs it in one step) was
  refused by the auto mode classifier on 2026-12-11. Your rule says: a block means stop, no second route. So nothing
  was installed.
- What I need: your word that I may add it the plain way (`uv add --optional tts kokoro`, one line in
  `pyproject.toml`, then a script in `scripts/`). It downloads the package and about 330 MB of voice model. If the
  classifier refuses again, you would run the one command yourself with `!`.
- Unknown until it runs: whether it needs the separate program espeak-ng on Windows (its README names it only as a
  fallback for unusual words).
- Meanwhile: everything else is built on the babble voices (no download needed), so only the real-words clip waits.
