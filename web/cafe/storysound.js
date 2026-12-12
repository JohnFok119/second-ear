// Per-beat sound table for the story walk (tasks/story-walk/ARCHITECTURE.md "Sound").
// Pure: no DOM, no WebAudio, so node can check it (scripts/check_story_sound.mjs).
// soundAt(state) -> { cafe: 0..1, street: 0..1, music: 0..1, ear: 'two' | 'mine' | 'none' }, from story.js state.
// The caller sends cafe/street/music to the three clips' fadeTo() and ear to setEar().
// The tune (music) is the walk's score, not a sound of the world, so the ear switch does not touch it.
//
// Honesty line: the cafe sound is computed for the seat only. While walking in (enter) and to the counter
// (coffee) the same mix plays, turned down: that is an approximation, noted in web/README.md.
import { BEATS, earAt } from './story.js';
import { BYE } from './acts.js';

export const FADE_MS = 150; // fade on a beat jump (the seek) so a clip seek never clicks

export const MUSIC_LEVEL = 0.5; // the tune on the street and at the door
export const MUSIC_END = 0.25; // the tune on the end card, quiet
export const TUNE_LOOP_S = 19.2; // the tune's loop (web/clips/tune.json duration_s)

const lerp = (a, b, f) => a + (b - a) * Math.min(Math.max(f, 0), 1);
const clamp01 = (v) => Math.min(Math.max(v, 0), 1);

export function soundAt(state) {
  const b = BEATS[state.i];
  const ear = earAt(state);
  if (!state.clicked) return { cafe: 0, street: 0, music: 0, ear }; // browsers block sound until a gesture
  const f = b.len ? state.local / b.len : 0; // 0..1 through the beat (open-ended beats: 0)
  let cafe = 0;
  let street = 0;
  let music = 0;
  switch (b.id) {
    case 'street':
    case 'wait':
      street = 1;
      music = MUSIC_LEVEL;
      break;
    case 'enter': // approximate cafe sound on the way in; the street fades out over the first 1.5 s
      cafe = lerp(0.45, 1, f);
      street = lerp(1, 0, state.local / 1.5);
      music = lerp(MUSIC_LEVEL, 0, state.local / 2.5); // gone 2.5 s after the door
      break;
    case 'coffee': // walking away from the seat: approximate
      cafe = 0.7;
      break;
    case 'leave': { // the goodbye at the table at full level, then the café fades over the walk out and the street comes in from half way
      const g = (state.local - BYE.walk) / (b.len - BYE.walk);
      cafe = lerp(1, 0, g);
      street = lerp(0, 0.8, (g - 0.5) / 0.5);
      break;
    }
    case 'end': // street 0.6 fading to 0.3 by local 20 s, then holds
      street = lerp(0.6, 0.3, state.local / 20);
      music = lerp(0, MUSIC_END, state.local / 3); // comes in over 3 s, then holds
      break;
    default: // seat beats: sit-two, switch, sit-mine, sit-again
      cafe = 1;
  }
  return { cafe: clamp01(cafe), street: clamp01(street), music: clamp01(music), ear };
}
