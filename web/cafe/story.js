// The story beat table and its pure state machine for the café walk (tasks/story-walk/ARCHITECTURE.md).
// No three.js, no DOM, so node can check it (scripts/check_story.mjs).
// Story clock: `local` is seconds inside the current beat. The café clip clock t is separate (see clipTimeAt).

// Length of web/clips/cafe_v5.json (duration_s). Clip time is story time: each beat's clipStart is its start in the untouched walk.
export const CLIP_LEN = 74;

export const BEATS = [
  { id: 'street',    len: 10,   cam: 'walk',  ear: 'two',    sound: 'street',    clipStart: null, marks: false, stay: false, line: "I'm deaf in my left ear. Come with me." },
  { id: 'wait',      len: 4,    cam: 'stand', ear: 'two',    sound: 'street',    clipStart: null, marks: false, stay: false, line: 'Headphones help.' },
  { id: 'enter',     len: 7,    cam: 'walk',  ear: 'two',    sound: 'cafe',      clipStart: 0,    marks: true,  stay: false, line: 'A café is a lot of sound at once.' },
  { id: 'sit-two',   len: 23,   cam: 'seat',  ear: 'two',    sound: 'cafe',      clipStart: 7,    marks: true,  stay: true,  line: 'With two ears you know where each sound is.' },
  { id: 'switch',    len: 3,    cam: 'seat',  ear: 'switch', sound: 'cafe',      clipStart: 30,   marks: true,  stay: false, line: 'Now my ear.' },
  { id: 'sit-mine',  len: 15,   cam: 'seat',  ear: 'mine',   sound: 'cafe',      clipStart: 33,   marks: true,  stay: true,  line: "I hear a voice. I can't make out the words." },
  { id: 'coffee',    len: 12,   cam: 'walk',  ear: 'mine',   sound: 'cafe',      clipStart: 48,   marks: true,  stay: false, line: "Someone calls my order. I don't know from where." },
  { id: 'sit-again', len: 8,    cam: 'seat',  ear: 'mine',   sound: 'cafe',      clipStart: 60,   marks: true,  stay: true,  line: null },
  { id: 'leave',     len: 6,    cam: 'walk',  ear: 'mine',   sound: 'cafe-fade', clipStart: 68,   marks: true,  stay: false, line: null },
  { id: 'end',       len: null, cam: 'walk',  ear: 'none',   sound: 'off',       clipStart: null, marks: false, stay: false, line: null },
];

const WAIT = 1;

export function beatIndex(id) {
  const i = BEATS.findIndex((b) => b.id === id);
  if (i < 0) throw new Error(`unknown beat id: ${id}`);
  return i;
}

// Sum of all timed beats (the wait beat is a timed 4 s, so an untouched walk carries on by itself at the door; `clicked` does not change the sum).
export function untouchedLength() {
  return BEATS.reduce((s, b) => s + (b.len ?? 0), 0);
}

// From the click at the door: enter through leave.
export function untouchedFromDoor() {
  let s = 0;
  for (let i = beatIndex('enter'); i <= beatIndex('leave'); i++) s += BEATS[i].len;
  return s;
}

export function initialState() {
  return { i: 0, local: 0, clicked: false, paused: false, stay: false };
}

// Next beat index after i, skipping the wait beat when the visitor has already clicked.
function after(i, clicked) {
  let j = i + 1;
  if (j === WAIT && clicked) j++;
  return j;
}

// Advance the story clock by dt seconds. Paused: nothing moves. A beat with len null (the end) holds forever.
// When stay is on and the beat allows it, a finished beat wraps local back to 0 (local %= len) instead of
// ending, so clip seeks keyed to local stay sane while the clip loops. Stay on any other beat is ignored.
export function tick(state, dt) {
  if (state.paused) return state;
  let { i, local, stay } = state;
  local += dt;
  for (;;) {
    const len = BEATS[i].len;
    if (len === null || local < len) break;
    if (stay && BEATS[i].stay) { local %= len; break; }
    local -= len;
    i = after(i, state.clicked);
    stay = false;
  }
  return { ...state, i, local, stay };
}

function goto(state, i) {
  return { ...state, i, local: 0, stay: false };
}

export function act(state, action) {
  const last = BEATS.length - 1;
  switch (action.type) {
    case 'next':
      if (state.i === WAIT) return act(state, { type: 'continue' });
      if (state.i >= last) return state;
      return goto(state, after(state.i, state.clicked));
    case 'prev': {
      if (state.i <= 0) return state;
      let j = state.i - 1;
      if (j === WAIT && state.clicked) j--;
      return goto(state, j);
    }
    case 'jump':
      return goto(state, beatIndex(action.id));
    case 'continue':
      if (state.i === WAIT) return goto({ ...state, clicked: true }, WAIT + 1);
      return { ...state, clicked: true };
    case 'click':
      return { ...state, clicked: true };
    case 'pause':
      return { ...state, paused: true };
    case 'resume':
      return { ...state, paused: false };
    case 'stay':
      return { ...state, stay: !state.stay };
    case 'restart':
      return { ...goto(state, 0), clicked: true };
    default:
      return state;
  }
}

// Café clip time for the current beat, or null when the beat has no café sound.
export function clipTimeAt(state) {
  const c = BEATS[state.i].clipStart;
  if (c === null) return null;
  return (c + state.local) % CLIP_LEN;
}

export function earAt(state) {
  const b = BEATS[state.i];
  if (b.ear === 'switch') return state.local < b.len / 2 ? 'two' : 'mine';
  return b.ear;
}

// True when the beat changed; the caller then seeks the clip behind a fade.
export function changed(prev, next) {
  return prev.i !== next.i;
}
