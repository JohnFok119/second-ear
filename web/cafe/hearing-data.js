// Pure helpers that turn the clip's measured clarity into what the café shows: letters in word
// bubbles, floor bars per pitch band, and the "I can't make out the words" caption note.
// No three.js, no DOM: scripts/check_hearing_data.mjs runs this file under node.

// VISUAL MAPPING ONLY. keepP turns the clarity score (0..1, band-SII-lite from scripts/clarity_cafe.py)
// into the share of letters we draw. It is NOT a word-recognition score; it only makes the loss visible.
export const KEEP_LO = 0.40; // clarity at or below this: no letters survive
export const KEEP_HI = 0.70; // clarity at or above this: every letter survives
export const BUBBLE_WORDS = 7; // most words shown in a bubble
export const SENTENCE_GAP_S = 0.25; // a pause at least this long starts a new "sentence"
export const LINGER_S = 0.8; // a finished sentence stays this long after its last word
export const NOTE_LOW = 0.55; // caption note: my-ear clarity (1 s mean) below this ...
export const NOTE_GAP = 0.15; // ... and at least this far under the two-ear clarity
export const NOTE_WINDOW_S = 1.0;
export const NOTE_TEXT = ": I hear a voice, I can't make out the words";

const smoothstep = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
export const keepP = (c) => smoothstep(KEEP_LO, KEEP_HI, c);

const key = (mode) => (mode === 'mine' ? 'my' : 'two');
const frameOf = (clip, t) => Math.floor(t * clip.clarity.fps);

/** Clarity 0..1 of talker `id` at time t, or null when it is silent / unknown. mode: 'two' | 'mine'. */
export function clarityAt(clip, id, mode, t) {
  const c = clip && clip.clarity && clip.clarity.talkers && clip.clarity.talkers[id];
  if (!c) return null;
  const arr = c[key(mode)];
  const f = frameOf(clip, t);
  if (!arr || f < 0 || f >= arr.length) return null;
  const v = arr[f];
  return v === null || v === undefined ? null : v;
}

/** Mean clarity over the last `win` seconds up to t (null frames skipped); null with fewer than 3 frames. */
export function meanClarity(clip, id, mode, t, win = NOTE_WINDOW_S) {
  if (!clip || !clip.clarity) return null;
  let sum = 0, n = 0;
  const step = 1 / clip.clarity.fps;
  for (let u = t - win + step / 2; u <= t; u += step) {
    const v = clarityAt(clip, id, mode, Math.max(0, u));
    if (v !== null) { sum += v; n++; }
  }
  return n >= 3 ? sum / n : null;
}

/** True when the caption should say that words are lost for this talker (only in 'mine' mode). */
export function wordsLost(clip, id, mode, t) {
  if (mode !== 'mine') return false;
  const mine = meanClarity(clip, id, 'mine', t);
  const two = meanClarity(clip, id, 'two', t);
  return mine !== null && two !== null && mine < NOTE_LOW && two - mine >= NOTE_GAP;
}

// deterministic hash -> [0, 1)
function hash01(seed, i) {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function strSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** Each letter stays if hash(seed, letter index) < p, else '_'. Apostrophes and other non-letters stay. */
export function garble(word, p, seed) {
  let out = '';
  [...word].forEach((ch, i) => {
    if (!/\p{L}/u.test(ch)) out += ch;
    else out += hash01(seed, i) < p ? ch : '_';
  });
  return out;
}

/** The last up to 7 words of the current sentence spoken by time t: [{ text (garbled by clarity at the word's mid-time), word, p (share of letters kept, 0..1) }]. */
export function bubbleWords(clip, id, mode, t) {
  if (!clip || !clip.clarity || clarityAt(clip, id, mode, t) === null) return [];
  const words = (clip.words && clip.words[id]) || [];
  let last = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i].t0 <= t) last = i;
    else break;
  }
  if (last < 0 || t - words[last].t1 > LINGER_S) return [];
  let first = last;
  while (first > 0 && words[first].t0 - words[first - 1].t1 < SENTENCE_GAP_S) first--;
  first = Math.max(first, last - BUBBLE_WORDS + 1);
  const seedBase = strSeed(id);
  const out = [];
  for (let i = first; i <= last; i++) {
    const w = words[i];
    const mid = (w.t0 + w.t1) / 2;
    let c = clarityAt(clip, id, mode, mid);
    if (c === null) c = clarityAt(clip, id, mode, t);
    const p = keepP(c === null ? 0 : c);
    out.push({ text: garble(w.w, p, (seedBase + Math.imul(i + 1, 2654435761)) >>> 0), word: w.w, p });
  }
  return out;
}

/** The same words joined into one string (what the bubble said before C14). */
export function bubbleText(clip, id, mode, t) {
  return bubbleWords(clip, id, mode, t).map((w) => w.text).join(' ');
}

/** Six {level (dB), aud (0..1)} for the pitch bands at time t; null when silent. 'two' = louder ear per band. */
export function bandBars(clip, id, mode, t) {
  const c = clip && clip.clarity && clip.clarity.talkers && clip.clarity.talkers[id];
  if (!c) return null;
  const f = frameOf(clip, t);
  if (f < 0) return null;
  const L = c.levels_db.left[f], R = c.levels_db.right[f];
  if (!L || !R) return null;
  const aL = c.aud && c.aud.left && c.aud.left[f], aR = c.aud && c.aud.right && c.aud.right[f];
  const aud = (ear, b) => (ear ? ear[b] : 1); // old clip without aud: treat as audible
  return L.map((_, b) => (mode === 'mine'
    ? { level: R[b], aud: aud(aR, b) }
    : { level: Math.max(L[b], R[b]), aud: Math.max(aud(aL, b), aud(aR, b)) }));
}

// ---- C13b: make the Two ears / My ear difference visible without turning the view ----
export const MUFFLE_GAP = 0.15; // my-ear bubble looks muffled when two-ear clarity is at least this much higher
export const LOOK_LEFT_TEXT = ' (look left)';
export const BAR_DB_LO = -70; // band level (dB) of the shortest bar ...
export const BAR_DB_HI = -30; // ... and the tallest
export const BAR_BURIED = 0.35; // audibility below this: hollow short outline only
export const BAR_AUDIBLE = 0.5; // audibility at or above this: solid amber

/** True when this bubble should look muffled: My ear mode and two ears would be clearer by MUFFLE_GAP or more. */
export function muffled(clip, id, mode, t) {
  if (mode !== 'mine') return false;
  const two = clarityAt(clip, id, 'two', t), mine = clarityAt(clip, id, 'mine', t);
  return two !== null && mine !== null && two - mine >= MUFFLE_GAP;
}

/** Where a talker is relative to where we look. angleDeg: 0 = straight ahead, negative = left, positive = right. */
export function dirLabel(angleDeg) {
  const a = Math.abs(angleDeg);
  if (a > 110) return 'behind you';
  if (a < 25) return 'ahead';
  return angleDeg < 0 ? 'on your left' : 'on your right';
}

// ---- C17: every direction word on screen follows where the head faces right now (live camera) ----
/** Angle in degrees (negative = left, 0 = straight ahead, +-180 = behind) of a point at camera-space (lx, lz); camera space: +x right, -z ahead. */
export function camAngle(lx, lz) {
  return Math.atan2(lx, -lz) * 180 / Math.PI;
}

/**
 * The direction word for a point at camera-space (lx, lz). offSide: 'l' | 'r' when the point is off-screen sideways, so a
 * pinned edge label never says 'ahead' for something you cannot see (it says the side it is pinned to); null otherwise.
 */
export function liveDir(lx, lz, offSide = null) {
  const w = dirLabel(camAngle(lx, lz));
  if (w === 'ahead' && offSide) return offSide === 'l' ? 'on your left' : 'on your right';
  return w;
}

/**
 * A caption phrase for a scene source label. Labels read "Name, where" with a seat-fixed "where" written for a head facing
 * straight ahead ("Talking, on my left"); the name before the first comma is kept and the live direction replaces the rest.
 * A label with no comma (a door, the grinder) has no direction in it and stays as it is.
 */
export function captionLabel(label, lx, lz) {
  const i = label.indexOf(', ');
  return i < 0 ? label : `${label.slice(0, i)}, ${liveDir(lx, lz)}`;
}

/** One bar for the bubble strip: height 0..1 (level), fill 0..1 (0 = hollow outline, 1 = solid amber). */
export function barStyle(level, aud) {
  const u = Math.min(1, Math.max(0, (level - BAR_DB_LO) / (BAR_DB_HI - BAR_DB_LO)));
  const k = Math.min(1, Math.max(0, (aud - BAR_BURIED) / (BAR_AUDIBLE - BAR_BURIED)));
  const short = 0.18;
  const full = 0.3 + 0.7 * u;
  return { height: short + (Math.max(short, full) - short) * k, fill: k };
}

// ---- C14: the words Johnny cannot hear are scribbled, and the bubble goes dark and blurry ----
export const SCRIBBLE_P = 0.5; // a word with fewer than this share of letters kept is drawn as a scribble (VISUAL MAPPING ONLY)

/**
 * What a bubble shows at time t. words: [{ text, scribble }] (scribble: draw a wavy line, hide the letters);
 * lost 0..1: how much is lost (0 = nothing, 1 = everything), only above 0 when mode is 'mine' and wordsLost() says the
 * words are lost for this talker; it drives how dark and blurry the whole bubble is. Two ears: always crisp.
 */
export function bubbleView(clip, id, mode, t) {
  const ws = bubbleWords(clip, id, mode, t);
  // my ear: a word is scribbled when most of its letters are lost (per-word clarity); two ears never scribble (Johnny 2026-11-25)
  const lossy = mode === 'mine' && ws.length > 0;
  if (!lossy) return { words: ws.map((w) => ({ text: w.text, scribble: false })), lost: 0 };
  const lost = 1 - ws.reduce((s, w) => s + w.p, 0) / ws.length;
  return { words: ws.map((w) => (w.p < SCRIBBLE_P ? { text: w.word, scribble: true } : { text: w.text, scribble: false })), lost };
}

/**
 * The line for the switch hint (C14): while talker `id` is speaking, their current sentence; otherwise the last sentence that
 * ended before t, and when none has yet, the first sentence in the clip. At most BUBBLE_WORDS words. Returns { words: [string], speaking }.
 */
export function hintLine(clip, id, t) {
  const ws = (clip && clip.words && clip.words[id]) || [];
  if (!ws.length) return { words: [], speaking: false };
  const speaking = bubbleWords(clip, id, 'two', t).length > 0;
  let last = -1;
  for (let i = 0; i < ws.length; i++) {
    if (ws[i].t0 <= t) last = i;
    else break;
  }
  if (!speaking) { // the last finished sentence: its end is the last word that ended before t
    last = -1;
    for (let i = 0; i < ws.length; i++) if (ws[i].t1 <= t) last = i;
    if (last < 0) { // nothing said yet: the first sentence
      last = 0;
      while (last + 1 < ws.length && ws[last + 1].t0 - ws[last].t1 < SENTENCE_GAP_S) last++;
    }
  }
  let first = last;
  while (first > 0 && ws[first].t0 - ws[first - 1].t1 < SENTENCE_GAP_S) first--;
  first = Math.max(first, last - BUBBLE_WORDS + 1);
  return { words: ws.slice(first, last + 1).map((w) => w.w), speaking };
}
