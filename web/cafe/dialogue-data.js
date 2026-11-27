// The story-game script and its pure state machine (tasks/story-walk/ARCHITECTURE.md, "The script" and "How a line lives").
// No three.js, no DOM, so node can check it (scripts/check_dialogue.mjs). storyui.js draws what dialogueView returns.
import { BEATS } from './story.js';

export const TYPE_CPS = 38;      // a `think` line types at 38 letters per second
export const HOLD_S = 4.5;       // a finished line stays this long, then moves on by itself
export const TITLE_HOLD_S = 2.2; // a chapter card stays this long
export const MAX_CHARS = 90;     // longest line (two lines of the box on desktop, four at 390 px)

const think = (at, text) => ({ at, kind: 'think', who: 'Me', text, sub: null });
const info = (at, who, text) => ({ at, kind: 'info', who, text, sub: null });   // `who` is the card's title
const title = (at, text, sub) => ({ at, kind: 'title', who: null, text, sub });

// Per beat id: `obj` (the objective line, or null) and the lines. `at` is seconds inside the beat (story.local) at which the
// line opens when nobody presses. {two} and {one} are filled from web/clips/cafe_v5.json by fillScript, never typed by hand.
// Drafts: Johnny edits the words in story-walk-C23.
export const SCRIPT = {
  'street': { obj: null, lines: [
    title(0, 'Second Ear', 'A walk to a café'),
    think(2.6, "I'm deaf in my left ear. Come with me."),
  ] },
  'wait': { obj: 'Go inside', lines: [
    think(0, "My friend's already inside. One second."),
  ] },
  'enter': { obj: 'Find your seat', lines: [
    info(1, 'Sound marks', 'Each ripple is a sound the computer found. The faint ring is where the sound really is.'),
  ] },
  'sit-two': { obj: 'Sit and listen', lines: [
    think(1, 'Two ears. I can tell where every sound is coming from.'),
    info(16, 'Two ears', 'The computer model found {two}% of the sounds in this café.'),
  ] },
  'switch': { obj: 'Sit and listen', lines: [
    title(0, 'Now my ear', 'Left ear: off'),
  ] },
  'sit-mine': { obj: 'Sit and listen', lines: [
    think(4, "I hear a voice. I can't make out the words."),
    info(10, 'One ear', 'Same café, same model, one ear. It found {one}%.'),
  ] },
  'coffee': { obj: 'Get your coffee', lines: [
    think(3, "A noise behind me. Or beside me? I can't tell."),
  ] },
  'sit-again': { obj: 'Sit and listen', lines: [
    think(1, 'Same café. I just get half of it.'),
  ] },
  'leave': { obj: 'Head out', lines: [] },
  'end': { obj: null, lines: [] },
};

// The two percentages of the fact cards: share of sound-moments each model found within 20 degrees on this clip.
export function scriptNumbers(clip) {
  const pct = (m) => Math.round(clip.models[m].metrics.recall20 * 100);
  return { two: pct('binaural'), one: pct('right') };
}

// SCRIPT with {two} and {one} filled from the clip. Pass the result as opts.script to the functions below.
export function fillScript(clip, script = SCRIPT) {
  const n = scriptNumbers(clip);
  const fill = (s) => (s === null ? null : s.replace(/\{(two|one)\}/g, (_, key) => String(n[key])));
  return Object.fromEntries(Object.entries(script).map(([id, b]) => [id, {
    obj: b.obj, lines: b.lines.map((l) => ({ ...l, who: fill(l.who), text: fill(l.text), sub: fill(l.sub) })),
  }]));
}

// Seconds a line takes to type: only the inner voice types; cards appear whole; reduced motion shows every line whole.
export function typeTime(line, reduced = false) {
  return line.kind === 'think' && !reduced ? line.text.length / TYPE_CPS : 0;
}
export function holdTime(line) {
  return line.kind === 'title' ? TITLE_HOLD_S : HOLD_S;
}

// State { beat, k, shown }: `beat` is the beat id the state belongs to, `k` the next line to show,
// `shown` is null or { k, age } with age in seconds.
export function initialDialogue() {
  return { beat: null, k: 0, shown: null };
}

const linesOf = (script, beat) => (script[beat] ? script[beat].lines : []);
const synced = (d, story) => { // a new story beat starts its lines from the top
  const id = BEATS[story.i].id;
  return d.beat === id ? d : { beat: id, k: 0, shown: null };
};

// Advance by dt seconds. Paused: nothing moves. A shown line ages and closes after its typing time plus its hold;
// with nothing shown, line k opens once story.local reaches its `at`. Under Stay the beat loops but k stays past
// the last line, so nothing replays.
export function dialogueTick(d, story, dt, opts = {}) {
  const { script = SCRIPT, reduced = false } = opts;
  d = synced(d, story);
  if (story.paused) return d;
  const lines = linesOf(script, d.beat);
  if (d.shown) {
    const line = lines[d.shown.k];
    const age = d.shown.age + dt;
    if (age >= typeTime(line, reduced) + holdTime(line)) return { ...d, k: d.shown.k + 1, shown: null };
    return { ...d, shown: { k: d.shown.k, age } };
  }
  if (d.k < lines.length && story.local >= lines[d.k].at) return { ...d, shown: { k: d.k, age: 0 } };
  return d;
}

// One press = one step. Still typing: finish the typing. Otherwise close the line and open the beat's next line at
// once; with no line left, `action` is 'next' (the caller hands { type: 'next' } to story.act). Works while paused.
export function dialoguePress(d, story, opts = {}) {
  const { script = SCRIPT, reduced = false } = opts;
  d = synced(d, story);
  const lines = linesOf(script, d.beat);
  if (d.shown) {
    const tt = typeTime(lines[d.shown.k], reduced);
    if (d.shown.age < tt) return { d: { ...d, shown: { k: d.shown.k, age: tt } }, action: null };
    d = { ...d, k: d.shown.k + 1, shown: null };
  }
  if (d.k < lines.length) return { d: { ...d, shown: { k: d.k, age: 0 } }, action: null };
  return { d, action: 'next' };
}

// What the renderer draws. kind null = nothing shown. `typed` is the text so far, `done` true once the typing has
// finished, `ring` the 0..1 fill of the hold (it only moves in dialogueTick, so Pause freezes it), `obj` the beat's objective.
export function dialogueView(d, story, opts = {}) {
  const { script = SCRIPT, reduced = false } = opts;
  const id = BEATS[story.i].id;
  const obj = script[id] ? script[id].obj : null;
  if (d.beat !== id || !d.shown) return { kind: null, k: null, who: null, text: '', sub: null, typed: '', done: true, ring: 0, obj };
  const line = linesOf(script, id)[d.shown.k];
  const tt = typeTime(line, reduced), age = d.shown.age;
  const done = age >= tt;
  const typed = done ? line.text : line.text.slice(0, Math.floor(age * TYPE_CPS));
  const ring = done ? Math.min(1, Math.max(0, (age - tt) / holdTime(line))) : 0;
  return { kind: line.kind, k: d.shown.k, who: line.who, text: line.text, sub: line.sub, typed, done, ring, obj };
}

// The dialogue of an untouched walk at this story state (stills and captures, where no clock runs): replays the beat
// from local 0 to story.local in 1/60 s steps.
export function dialogueAt(story, opts = {}) {
  const STEP = 1 / 60;
  const s = { ...story, paused: false };
  let d = initialDialogue();
  const n = Math.floor(story.local / STEP + 1e-6);
  for (let j = 0; j <= n; j++) d = dialogueTick(d, { ...s, local: j * STEP }, j === 0 ? 0 : STEP, opts);
  return d;
}
