// Timed acts of the story walk: the friend's wave, the visitor's wave back, the café hand-over of a cup, the friend's goodbye on `leave`, the friend's sips of coffee.
// Pure functions of a beat's local time (seconds), no three.js and no DOM, so node can load it.
// cafe.js feeds the results to people.js (friend and barista poses) and hand.js (the first-person hand).
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (p) => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
const span = (t, a, b) => smooth((t - a) / (b - a)); // 0 before a, 1 after b
// street (10 s): the crisp copy of the chalk sign's face (storyui.js placeSignFace) is up for the walk-up and goes in the last 0.6 s,
// before the door, where the phone hand can stand in front of the sign. 0..1.
export const SIGN_FACE = { out: 0.6, minW: 40, fullW: 80 }; // fades out over `out` s; fades in as the face grows from minW to fullW pixels wide
export function signFaceAt(beatId, local, len) {
  if (beatId !== 'street') return 0;
  return 1 - span(local, len - SIGN_FACE.out, len);
}

// enter (7 s): the visitor is through the door and facing the friend from about 3.3 s
export const FRIEND_WAVE = { at: 3.6, len: 1.2 };
export const HAND_WAVE = { at: 3.9, len: 1.5 }; // ~0.3 s after the friend starts

// coffee (12 s): the visitor is at the counter from 5.3 s to 7.0 s
export const HANDOVER = { turn: [4.9, 5.5], reach: [5.5, 6.1], give: 6.3, retract: [6.3, 6.9], back: [6.9, 7.5] };

/**
 * The friend's wave on the enter beat: null, or { s: seconds since the wave began, hold, turn }.
 * `turn` (0..1) is how far he has turned from the table toward the visitor: he turns in the 0.5 s before the wave and back after it.
 * `hold` = a still raised arm, no turning (reduced motion: the visitor is already at the seat).
 */
export function friendWaveAt(local, hold = false) {
  if (hold) return { s: 0, hold: true, turn: 0 };
  const { at, len } = FRIEND_WAVE;
  const turn = span(local, at - 0.5, at) * (1 - span(local, at + len, at + len + 0.5));
  if (turn <= 0) return null;
  return { s: local - at, hold: false, turn };
}

/** 0..1 raise of a wave that lasts len seconds: up in 0.25 s, down in the last 0.25 s. */
export function waveAmount(s, len, hold = false) {
  if (hold) return 1;
  return span(s, 0, 0.25) * (1 - span(s, len - 0.25, len));
}

// leave (7.5 s): the goodbye happens at the table, then the visitor stands up and walks out (path.js starts the leg at BYE.walk)
export const BYE = { say: 0.4, wave: { at: 0.5, len: 1.4 }, hand: { at: 0.9, len: 1.5 }, walk: 1.8 }; // hand.len = hand.js's own 1.5 s wave

/** The friend's goodbye wave on the leave beat: null, or { s, hold: false, turn: 0, len, out } (he already faces the visitor; out: the arm tips away from the head, he is seen from the front). Reduced motion (hold): null, the visitor is already outside. */
export function friendByeAt(local, hold = false, bubble = false) {
  if (hold) return bubble ? { s: 0, hold: true, turn: 0, len: BYE.wave.len, out: true } : null; // reduced motion: a held raised arm while the "Bye!" bubble is up
  const s = local - BYE.wave.at;
  return s >= 0 && s <= BYE.wave.len ? { s, hold: false, turn: 0, len: BYE.wave.len, out: true } : null;
}

// The friend's cup: a sip takes SIP.len seconds and happens only inside a gap of his own speech with SIP.margin of quiet on both sides; a long gap gets one every SIP.every seconds. No sip after his last word: that is the goodbye, his hand waves.
// (The time before his first word counts as a gap: he drinks while the visitor comes in.)
export const SIP = { len: 1.8, margin: 0.5, every: 5 };
/** Start times (clip seconds) of the friend's sips. intervals: [[start, end], ...] of his speech, sorted; duration: clip length. */
export function sipStarts(intervals, duration) {
  const out = [];
  let a = 0;
  for (const [s, e] of intervals) { // `duration` is kept for callers; the tail after the last word gets no sip
    const room = s - a - 2 * SIP.margin - SIP.len;
    if (room >= 0) for (let k = 0; k <= Math.floor(room / SIP.every); k++) out.push(a + SIP.margin + k * SIP.every);
    a = e;
  }
  return out;
}
/** 0..1 lift of the friend's cup at clip time t (0 = at rest, 1 = at the mouth). */
export function friendSipAt(t, intervals, duration) {
  for (const s0 of sipStarts(intervals, duration)) if (t >= s0 && t <= s0 + SIP.len) return Math.sin(Math.PI * (t - s0) / SIP.len);
  return 0;
}

/** The barista on the coffee beat: null (idle) or { turn, reach, cup } (0..1, 0..1, cup still in his hand). */
export function baristaAt(local) {
  const H = HANDOVER;
  if (local < H.turn[0] || local > H.back[1]) return null;
  const turn = span(local, ...H.turn) * (1 - span(local, ...H.back));
  const reach = span(local, ...H.reach) * (1 - span(local, ...H.retract));
  return { turn, reach, cup: local < H.give };
}

/**
 * The first-person hand mode for a beat at local time: { mode: 'phone' | 'wave' | 'cup' | 'none', s, hold }.
 * `s` is seconds into the mode's own act. `hold` (reduced motion): a held raised hand, no oscillation.
 */
export function handAt(beatId, local, hold = false) {
  if (beatId === 'wait') return { mode: 'phone', s: 0, hold: false };
  if (beatId === 'enter') {
    if (hold) return { mode: 'wave', s: 0, hold: true };
    const s = local - HAND_WAVE.at;
    return s >= 0 && s <= HAND_WAVE.len ? { mode: 'wave', s, hold: false } : { mode: 'none', s: 0, hold: false };
  }
  if (beatId === 'coffee') {
    if (hold) return local >= HANDOVER.give ? { mode: 'cup', s: 1, hold: true } : { mode: 'none', s: 0, hold: false };
    return local >= HANDOVER.give ? { mode: 'cup', s: local - HANDOVER.give, hold: false } : { mode: 'none', s: 0, hold: false };
  }
  if (beatId === 'leave') {
    if (hold) return { mode: 'none', s: 0, hold: false };
    const s = local - BYE.hand.at;
    return s >= 0 && s <= BYE.hand.len ? { mode: 'wave', s, hold: false } : { mode: 'none', s: 0, hold: false };
  }
  return { mode: 'none', s: 0, hold: false };
}
