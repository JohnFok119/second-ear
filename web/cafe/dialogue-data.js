// The story-game script and its pure state machine (tasks/story-walk/ARCHITECTURE.md, "Story-game text": "Changes decided
// 2026-11-28", "The script" and "How a line lives"). Line kinds: `title` (chapter card), `think` (the inner voice, typed),
// `phone` (a message on the phone at the door), `say` (a line the friend says out loud, in a speech bubble over him), `receipt` (a paper receipt with both percentages, up at the counter after the cup is handed over; a press puts it away). A `title` may carry `art` ('ears') or `land` ('sign': it flies to the chalk sign); the `coffee` line closes before the cup is handed over,
// so the hand and the talk box are never up together.
// No three.js, no DOM, so node can check it (scripts/check_dialogue.mjs). storyui.js draws what dialogueView returns.
import { BEATS } from './story.js';
import { BYE } from './acts.js';

export const TYPE_CPS = 38;      // a `think` line types at 38 letters per second
export const HOLD_S = 4.5;       // a finished line stays this long, then moves on by itself
export const TITLE_HOLD_S = 2.2; // a chapter card stays this long
export const TITLE_LAND_S = 3.0;  // a chapter card that lands on something in the scene stays this long: big in the centre first, then it travels
export const LAND_START_S = 1.3; // of those seconds, the card stands still in the centre this long before it travels
export const PHONE_LAST_S = 3.3; // the last message of a phone thread stays this long, then the phone goes back to its feed
export const SAY_HOLD_S = 1.8;   // a spoken line in a bubble over a person stays this long
export const FRIEND = 'Sam';     // the friend on the phone (a made-up name; Johnny can change it in story-walk-C27)
export const RECEIPT_HOLD_S = 4.6; // a receipt stays this long unless a press puts it away
export const MAX_CHARS = 90;     // longest line (two lines of the box on desktop, four at 390 px)

const think = (at, text) => ({ at, kind: 'think', who: 'Me', text, sub: null });
// a message on the phone at the door: `from` is 'them' (the friend) or 'me'. It appears whole and joins the thread on the screen.
const phone = (at, from, text) => ({ at, kind: 'phone', who: from === 'me' ? 'Me' : FRIEND, from, text, sub: null });
// a line someone in the scene says out loud, shown whole in a speech bubble over that person; `by` is the person's id in people.js ('friend')
const say = (at, by, text) => ({ at, kind: 'say', who: FRIEND, by, text, sub: null });
// a paper receipt on screen: it appears whole and a press puts it away. `text` (the filled sentence) is what a screen reader and the no-WebGL list get; the receipt's own words are RECEIPT.
// `anchored`: the line is tied to something that happens in the scene (the cup), so a press never opens it early while the clock runs.
const receipt = (at) => ({ at, kind: 'receipt', who: null, text: 'Two ears {two}%. One ear {one}%.', sub: null, anchored: true });
// The words printed on the receipt (the small one at the counter, the big one at the end). The two numbers are never here: scriptNumbers(clip).
export const RECEIPT = { head: 'THE CAFÉ', item: '1 coffee', visit: '1 coffee · 1 visit', note: 'sounds found', two: 'two ears', one: 'one ear', foot: 'same café, same model', again: 'walk in again', code: 'the code' };
// `art` (or null): a picture the card draws instead of its subtitle; 'ears' = the two ear icons of the switch card (left one muted)
// `land` (or null) names a thing in the scene the card travels to and fades on; 'sign' = the chalk sign outside (layout.js CHALK_SIGN)
const title = (at, text, sub, art = null, land = null) => ({ at, kind: 'title', who: null, text, sub, art, land });

// Per beat id: `obj` (the objective line, or null) and the lines. `at` is seconds inside the beat (story.local) at which the
// line opens when nobody presses. {two} and {one} (the receipt line uses them) are filled from
// web/clips/cafe_v5.json by fillScript, never typed by hand. Drafts: Johnny edits the words in story-walk-C27.
// The door (`wait`) has no end of its own: its three messages play, the phone goes back to its feed, and the walk stands
// there until a press.
export const SCRIPT = {
  'street': { obj: null, lines: [
    title(0, 'Second Ear', 'A walk to a café', null, 'sign'),
    think(3.2, "I'm deaf in my left ear. Come with me."),
  ] },
  'wait': { obj: 'Go inside', lines: [
    phone(0.6, 'them', "I'm inside, by the window"),
    phone(2.4, 'me', 'one sec'),
    phone(4.2, 'them', 'okay! No rush'),
  ] },
  'enter': { obj: 'Find your seat', lines: [] },
  'sit-two': { obj: 'Sit and listen', lines: [
    think(1, 'Two ears. I can tell where every sound is coming from.'),
  ] },
  'switch': { obj: 'Sit and listen', lines: [
    title(0, 'Now my ear', null, 'ears'),
  ] },
  'sit-mine': { obj: 'Sit and listen', lines: [
    think(4, "I hear a voice. I can't make out the words."),
  ] },
  'coffee': { obj: 'Get your coffee', lines: [
    think(0.5, "A noise behind me. Or beside me? I can't tell."),
    receipt(6.4), // just after HANDOVER.give (6.3 in acts.js): the cup is in the visitor's hand
  ] },
  'sit-again': { obj: 'Sit and listen', lines: [
    think(0.5, 'Same café. I just struggle a lot more than others.'),
  ] },
  'leave': { obj: 'Head out', lines: [say(BYE.say, 'friend', 'Bye!')] },
  'end': { obj: null, lines: [] },
};

// The two percentages (for the receipt): share of sound-moments each model found within 20 degrees on this clip.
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

// Seconds a line takes to type: only the inner voice types; cards and phone messages appear whole; reduced motion shows every line whole.
export function typeTime(line, reduced = false) {
  return line.kind === 'think' && !reduced ? line.text.length / TYPE_CPS : 0;
}
// Seconds a finished line stays. A phone message holds until the next message is due (`next` is the beat's following line, or
// null); the last message of a thread holds PHONE_LAST_S.
export function holdTime(line, next = null) {
  if (line.kind === 'title') return line.land ? TITLE_LAND_S : TITLE_HOLD_S;
  if (line.kind === 'say') return SAY_HOLD_S;
  if (line.kind === 'receipt') return RECEIPT_HOLD_S;
  if (line.kind === 'phone') return next && next.kind === 'phone' ? next.at - line.at : PHONE_LAST_S;
  return HOLD_S;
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
    if (age >= typeTime(line, reduced) + holdTime(line, lines[d.shown.k + 1])) return { ...d, k: d.shown.k + 1, shown: null };
    return { ...d, shown: { k: d.shown.k, age } };
  }
  if (d.k < lines.length && story.local >= lines[d.k].at) return { ...d, shown: { k: d.k, age: 0 } };
  return d;
}

// One press = one step. Still typing: finish the typing. Otherwise close the line and open the beat's next line at
// once, unless that line is anchored and its time has not come: then the press only closes the shown line (or does nothing),
// the anchored line opens at its time, and no press skips it. With no line left, `action` is 'next' (the caller hands { type: 'next' } to story.act). Works while paused.
export function dialoguePress(d, story, opts = {}) {
  const { script = SCRIPT, reduced = false } = opts;
  d = synced(d, story);
  const lines = linesOf(script, d.beat);
  // an anchored line (the receipt: it comes with the cup) is not opened early by a press while the clock runs; paused, a press still steps to it
  const waits = (line) => !!line.anchored && !story.paused && story.local < line.at;
  if (d.shown) {
    const tt = typeTime(lines[d.shown.k], reduced);
    if (d.shown.age < tt) return { d: { ...d, shown: { k: d.shown.k, age: tt } }, action: null };
    d = { ...d, k: d.shown.k + 1, shown: null };
  }
  if (d.k < lines.length) return waits(lines[d.k]) ? { d, action: null } : { d: { ...d, shown: { k: d.k, age: 0 } }, action: null };
  return { d, action: 'next' };
}

// The phone thread on screen: every message opened so far, oldest first, as [{ from, who, text }]; [] when the phone shows its
// feed. The thread stays up in the gap between two messages (a pressed message can close before the next one is due) and
// goes away when its last message closes.
function threadOf(lines, d) {
  const upTo = d.shown ? d.shown.k : d.k - 1; // the newest line opened so far
  if (upTo < 0 || upTo >= lines.length || lines[upTo].kind !== 'phone') return [];
  if (!d.shown && !(d.k < lines.length && lines[d.k].kind === 'phone')) return []; // the last message has closed
  let first = upTo;
  while (first > 0 && lines[first - 1].kind === 'phone') first--;
  return lines.slice(first, upTo + 1).map((l) => ({ from: l.from, who: l.who, text: l.text }));
}

// What the renderer draws. kind null = no line shown. `typed` is the text so far, `done` true once the typing has
// finished, `ring` the 0..1 fill of the hold (it only moves in dialogueTick, so Pause freezes it), `obj` the beat's objective,
// `from` who sent a phone message, `thread` the phone thread (see threadOf; it can be up while kind is null).
export function dialogueView(d, story, opts = {}) {
  const { script = SCRIPT, reduced = false } = opts;
  const id = BEATS[story.i].id;
  const obj = script[id] ? script[id].obj : null;
  const lines = linesOf(script, id);
  const thread = d.beat === id ? threadOf(lines, d) : [];
  if (d.beat !== id || !d.shown) return { kind: null, k: null, who: null, from: null, text: '', sub: null, typed: '', done: true, ring: 0, obj, thread, art: null, land: null, by: null };
  const line = lines[d.shown.k];
  const tt = typeTime(line, reduced), age = d.shown.age;
  const done = age >= tt;
  const typed = done ? line.text : line.text.slice(0, Math.floor(age * TYPE_CPS));
  const ring = done ? Math.min(1, Math.max(0, (age - tt) / holdTime(line, lines[d.shown.k + 1]))) : 0;
  return { kind: line.kind, k: d.shown.k, who: line.who, from: line.from ?? null, text: line.text, sub: line.sub, art: line.art ?? null, land: line.land ?? null, by: line.by ?? null, typed, done, ring, obj, thread };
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
