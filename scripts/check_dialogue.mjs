// Checks the story-game script and its state machine (web/cafe/dialogue-data.js) against the beat table (story.js) and
// the café clip (web/cafe/clip.js). Prints PASS or FAIL lines. Run: node scripts/check_dialogue.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { CLIP, STYLE } from '../web/cafe/clip.js';
const WANT = { babble: [65, 32], words: [42, 13] }[STYLE]; // the two "found" numbers of each clip, pinned so a changed clip is noticed
const WANT_RIGHT = { babble: [25, 8], words: [28, 5] }[STYLE]; // the two "guesses that were right" numbers

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, `web/clips/${CLIP}.json`), 'utf8'));
const S = await import(pathToFileURL(path.join(root, 'web/cafe/story.js')).href);
const D = await import(pathToFileURL(path.join(root, 'web/cafe/dialogue-data.js')).href);
const { BEATS, tick, act, initialState, beatIndex } = S;
const { handAt, BYE, HANDOVER, SIP, friendByeAt, friendWaveAt, friendSipAt, sipStarts } = await import(pathToFileURL(path.join(root, 'web/cafe/acts.js')).href);
const { SCRIPT, dialogueTick, dialoguePress, dialogueView, initialDialogue, typeTime, holdTime } = D;

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const ids = BEATS.map((b) => b.id);
const script = D.fillScript(clip);
const opts = { script };
const all = ids.flatMap((id) => script[id].lines.map((l, k) => `${id}#${k}`)); // every line, in walk order
const at0 = (id, extra = {}) => ({ ...initialState(), i: beatIndex(id), clicked: true, ...extra });

// ---------- the script itself ----------
report(Object.keys(SCRIPT).join() === ids.join(), `SCRIPT has one entry per beat, in beat order: ${Object.keys(SCRIPT).join(', ')}`);
report(BEATS.every((b) => !('line' in b)), 'the old `line` field is gone from the beat table');
const everyText = ids.flatMap((id) => script[id].lines.flatMap((l) => [l.who, l.text, l.sub])).filter(Boolean).join(' | ');
report(!/calls my order/i.test(everyText), 'the "Someone calls my order" line is gone');
report(!/computer model|Each ripple|It found|get half of it|already inside/i.test(everyText) && !ids.some((id) => script[id].lines.some((l) => l.kind === 'info')),
  'no telling: the three fact cards (the `info` kind), the old door line and the old closing line are gone');
{
  const sa = script['sit-again'].lines.map((l) => l.text);
  report(sa.length === 2 && sa[0] === 'With the right environment, I can hear everything,' && sa[1] === 'but I just struggle a lot more than others with direction/​volume/​recognition.', // ​: an unseen break point after each slash
    `sit-again has exactly two lines: "${sa.join('" / "')}"`);
  const tx = (id) => script[id].lines.map((l) => l.text);
  const st = tx('street'), s2 = tx('sit-two'), sm = tx('sit-mine');
  report(st[1] === "Hello! I'm Johnny and I was born deaf in my left ear." && st[2] === 'Come with me to learn about my experience as a half deaf person.'
    && s2.length === 2 && s2[0] === "Right now, what you're hearing is a person with two ears." && s2[1] === 'I can distinguish direction easily.'
    && sm.length === 1 && sm[0] === "I hear a voice, but I can't judge direction or make out any of the words.",
  `the words: street "${st[1]}" / "${st[2]}"; sit-two "${s2.join('" / "')}"; sit-mine "${sm.join('" / "')}"`);
}
{
  const bad = [];
  for (const id of ids) {
    for (const [k, l] of script[id].lines.entries()) {
      const tag = `${id}#${k}`;
      if (!['think', 'phone', 'title', 'say'].includes(l.kind)) bad.push(`${tag} kind ${l.kind}`);
      if (!(typeof l.at === 'number' && l.at >= 0)) bad.push(`${tag} at ${l.at}`);
      if (!l.text || l.text.length > D.MAX_CHARS) bad.push(`${tag} text is ${l.text ? l.text.length : 0} characters`);
      if (l.kind === 'think' && l.who !== 'Me') bad.push(`${tag} think line is not "Me"`);
      if (l.kind === 'phone' && !(l.from === 'them' ? l.who === D.FRIEND : l.from === 'me' && l.who === 'Me')) bad.push(`${tag} phone message from "${l.from}" is signed "${l.who}"`);
      if (l.kind !== 'phone' && 'from' in l) bad.push(`${tag} only a phone message has a sender`);
      if (l.kind === 'say' && !(l.by === 'friend' && l.who === D.FRIEND)) bad.push(`${tag} say line by "${l.by}" is signed "${l.who}"`);
      if (l.kind !== 'say' && 'by' in l) bad.push(`${tag} only a say line has a speaker`);
      if (l.kind === 'title' && !l.sub && !l.art) bad.push(`${tag} chapter card has no subtitle`);
      if ('land' in l && l.land !== null && !(l.land === 'sign' && l.kind === 'title')) bad.push(`${tag} land ${l.land} (only 'sign', only on a title)`);
      if (/[{}]/.test([l.who, l.text, l.sub].join(''))) bad.push(`${tag} has an unfilled {token}`);
    }
  }
  const longest = Math.max(...ids.flatMap((id) => script[id].lines.map((l) => l.text.length)));
  report(bad.length === 0, `every line: known kind, at >= 0, 1 to ${D.MAX_CHARS} characters (longest ${longest}), name / sender / subtitle present (bad: ${bad.join('; ') || 'none'})`);
}
{
  const want = { street: null, wait: 'Go inside', enter: 'Find your seat', 'sit-two': 'Sit and listen', switch: 'Sit and listen',
    'sit-mine': 'Sit and listen', coffee: 'Get your coffee', 'sit-again': 'Sit and listen', leave: 'Head out', end: null };
  report(ids.every((id) => script[id].obj === want[id]), 'objective per beat matches the design table');
  report(ids.every((id) => dialogueView(initialDialogue(), at0(id), opts).obj === want[id]), 'dialogueView gives the beat objective even with nothing shown');
}
{ // the two percentages come from the clip, never from a typed number
  const n = D.scriptNumbers(clip);
  const two = Math.round(clip.models.binaural.metrics.recall20 * 100), one = Math.round(clip.models.right.metrics.recall20 * 100);
  const raw = ids.flatMap((id) => SCRIPT[id].lines.map((l) => l.text)).join(' ');
  const twoRight = Math.round(clip.models.binaural.metrics.precision20 * 100), oneRight = Math.round(clip.models.right.metrics.precision20 * 100);
  report(n.two === two && n.one === one && n.two === WANT[0] && n.one === WANT[1], `scriptNumbers reads the clip: two ears ${n.two}%, one ear ${n.one}% (${WANT.join(', ')})`);
  report(n.twoRight === twoRight && n.oneRight === oneRight && n.twoRight === WANT_RIGHT[0] && n.oneRight === WANT_RIGHT[1], `scriptNumbers reads the clip: guesses that were right, two ears ${n.twoRight}%, one ear ${n.oneRight}% (${WANT_RIGHT.join(', ')})`);
  report(!/\d\s*%/.test(raw) && !/\d\d/.test(raw), 'SCRIPT holds no typed percentage and no number (they are on the end card, from the clip)');
  const sample = D.fillScript(clip, { x: { obj: '{two}', lines: [{ at: 0, kind: 'think', who: 'Me', text: 'two ears {two}%, one ear {one}%', sub: '{one}' }] } });
  report(sample.x.lines[0].text === `two ears ${two}%, one ear ${one}%` && sample.x.lines[0].sub === String(one) && sample.x.obj === '{two}', 'fillScript still fills {two} and {one} in a line from the clip');
}

// ---------- timing: every line fits when nobody presses ----------
{
  const bad = [];
  for (const b of BEATS) {
    const lines = script[b.id].lines;
    for (const [k, l] of lines.entries()) {
      const end = l.at + typeTime(l) + holdTime(l, lines[k + 1]);
      const limit = k + 1 < lines.length ? lines[k + 1].at : b.len;
      if (limit === null) { if (!(b.id === 'wait' && l.kind === 'phone')) bad.push(`${b.id}#${k} sits on an open-ended beat`); continue; } // the door: the thread ends, the beat does not
      // a phone message holds exactly until the next one is due; every other line closes before
      if (l.kind === 'phone' ? Math.abs(end - limit) > 1e-9 : !(end < limit)) bad.push(`${b.id}#${k} ends at ${end.toFixed(2)} s, limit ${limit}`);
    }
  }
  report(bad.length === 0, `untouched, every line closes before the next one opens and before its beat ends; a phone message holds until the next (bad: ${bad.join('; ') || 'none'})`);
  const t = script['sit-two'].lines[script['sit-two'].lines.length - 1], lt = clip.sources.find((s) => s.id === 'talk_left').intervals;
  const freeFrom = t.at + typeTime(t) + holdTime(t), sitTwo = BEATS[beatIndex('sit-two')], sitMine = BEATS[beatIndex('sit-mine')];
  report(freeFrom <= 7 && script['sit-two'].lines.length === 2 && script.enter.lines.length === 0, `sit-two: the box is empty from ${freeFrom.toFixed(2)} s on, so the eye is on the bubbles while the left talker speaks (${(lt[0][0] - sitTwo.clipStart).toFixed(1)} to ${(lt[0][1] - sitTwo.clipStart).toFixed(1)} s); enter has no line (no tip)`);
  const m = script['sit-mine'].lines[0], v0 = lt[1][0] - sitMine.clipStart, v1 = lt[1][1] - sitMine.clipStart;
  report(m.at < v1 && m.at + typeTime(m) + holdTime(m) > v0, `sit-mine: the inner-voice line is on screen while the left voice speaks (${v0.toFixed(1)} to ${v1.toFixed(1)} s)`);
}
{ // the door: three messages (them, me, them), then the feed; the beat itself has no end
  const w = script.wait.lines, last = w[w.length - 1];
  const feedAt = last.at + holdTime(last, undefined);
  report(BEATS[beatIndex('wait')].len === null && w.length === 3 && w.every((l) => l.kind === 'phone') && w.map((l) => l.from).join() === 'them,me,them'
    && w.map((l) => l.at).join() === '0.6,2.4,4.2' && w.map((l) => l.text).join(' | ') === "I'm inside, by the window | one sec | okay! No rush" && D.FRIEND === 'Sam',
  `the door has no length; its thread: ${w.map((l) => `${l.at} s ${l.who}: "${l.text}"`).join(', ')}`);
  report(Math.abs(feedAt - (4.2 + D.PHONE_LAST_S)) < 1e-9 && feedAt > 6 && feedAt < 9, `the last message stays ${D.PHONE_LAST_S} s, then the phone goes back to its feed at ${feedAt.toFixed(1)} s`);
}

{ // no receipt at the counter: both numbers are on the end card only
  const cl = script.coffee.lines, th = cl[0], closed = th.at + typeTime(th) + holdTime(th);
  report(cl.length === 1 && th.kind === 'think' && closed <= HANDOVER.give + 1e-9, `coffee has exactly one line, a think line, closed at ${closed.toFixed(2)} s, at or before HANDOVER.give ${HANDOVER.give} s (the talk box and the cup hand are never up together)`);
  const every = ids.flatMap((id) => script[id].lines);
  report(every.every((l) => l.kind !== 'receipt' && !('anchored' in l)) && D.RECEIPT_HOLD_S === undefined, 'no line of any beat has kind receipt or an anchored field, and RECEIPT_HOLD_S is gone');
  report(Object.values(D.RECEIPT).every((w) => typeof w === 'string' && !/\d\d|%/.test(w)), 'RECEIPT (the words of the end card) has no % and no two-digit number in any value (the numbers come from the clip; "1 coffee" keeps its single 1)');
  const rt = D.resultText(D.scriptNumbers(clip));
  report(rt === `Two ears found ${WANT[0]}%, one ear ${WANT[1]}%. Guesses that were right: two ears ${WANT_RIGHT[0]}%, one ear ${WANT_RIGHT[1]}%.`, `resultText(scriptNumbers(clip)) is "${rt}"`);
}

{ // holds: a think line carries its own hold, and nobody has to read faster than 23 letters per second
  const bad = [];
  let fast = null;
  for (const id of ids) {
    for (const [k, l] of script[id].lines.entries()) {
      if (l.kind !== 'think') continue;
      if (!(typeof l.hold === 'number' && l.hold >= 1.4 && l.hold <= D.HOLD_S)) bad.push(`${id}#${k} hold ${l.hold}`);
      if (holdTime(l) !== l.hold) bad.push(`${id}#${k} holdTime ${holdTime(l)} is not its hold`);
      const rate = l.text.length / (typeTime(l) + l.hold);
      if (rate > 23) bad.push(`${id}#${k} reads at ${rate.toFixed(1)} letters per second`);
      if (!fast || rate > fast.rate) fast = { tag: `${id}#${k}`, rate };
    }
  }
  report(bad.length === 0 && !!fast, `holds: every think line has its own hold, 1.4 s to ${D.HOLD_S} s, and reads at 23 letters per second or less; fastest ${fast.tag} at ${fast.rate.toFixed(1)} per second (bad: ${bad.join('; ') || 'none'})`);
}

{ // the hands never share the screen with the talk box
  const bad = [];
  for (const b of BEATS) {
    if (b.len === null || b.len === undefined) continue;
    for (const reduced of [false, true]) {
      for (let n = 0; n * 0.05 <= b.len + 1e-9; n++) {
        const local = n * 0.05, st = { ...initialState(), i: beatIndex(b.id), clicked: true, local };
        const v = dialogueView(D.dialogueAt(st, { script, reduced }), st, { script, reduced });
        const h = handAt(b.id, local, reduced);
        if (v.kind === 'think' && h.mode !== 'none') { bad.push(`${b.id} ${local.toFixed(2)} s reduced=${reduced} hand ${h.mode}`); break; }
      }
    }
  }
  report(bad.length === 0, `no hand while the talk box is up, on every beat, normal and reduced motion (bad: ${bad.join('; ') || 'none'})`);
  report(script.wait.lines.every((l) => l.kind === 'phone'), 'every line of the door is a phone message');
}

// ---------- runs ----------
// Simulate story + dialogue; `press(time, story, d)` says whether a press lands on this step. Returns the lines opened (in order),
// the story second the end was reached, and any broken rule.
function walk({ dt, seconds, start = initialState(), press = () => false, o = opts }) {
  let story = start, d = dialogueTick(initialDialogue(), story, 0, o);
  const opened = [], broken = [];
  let endAt = null, presses = 0;
  const note = (p, n) => { if (n.shown && (!p.shown || p.beat !== n.beat || p.shown.k !== n.shown.k)) opened.push(`${n.beat}#${n.shown.k}`); };
  note(initialDialogue(), d);
  const steps = Math.round(seconds / dt);
  for (let j = 1; j <= steps; j++) {
    const time = j * dt;
    if (press(time, story, d)) {
      presses++;
      const before = d, i0 = story.i, v0 = dialogueView(d, story, o), storyBefore = JSON.stringify(story);
      const r = dialoguePress(d, story, o);
      d = r.d;
      const lines = script[ids[i0]].lines;
      if (v0.kind && !v0.done) { // still typing: the press only finishes the typing of the same line
        const v1 = dialogueView(d, story, o);
        if (r.action || v1.k !== v0.k || !v1.done || v1.typed !== v0.text || v1.ring !== 0) broken.push(`t=${time.toFixed(2)} press while typing did more than finish ${ids[i0]}#${v0.k}`);
      } else if (ids[i0] !== 'wait') { // outside the door a press never moves the walk: it closes the line on screen, or does nothing
        const live = before.beat === ids[i0] ? before : null;
        const wantK = live && live.shown ? live.shown.k + 1 : (live ? live.k : 0);
        if (r.action !== null || d.shown !== null || d.k !== wantK || JSON.stringify(story) !== storyBefore) broken.push(`t=${time.toFixed(2)} press on ${ids[i0]} did more than close the line on screen (or nothing)`);
      } else {
        const nextK = before.beat === ids[i0] ? (before.shown ? before.shown.k + 1 : before.k) : 0;
        if (nextK < lines.length) { if (r.action || !d.shown || d.shown.k !== nextK || d.shown.age !== 0) broken.push(`t=${time.toFixed(2)} press did not open ${ids[i0]}#${nextK}`); }
        else if (r.action !== 'next' || d.shown) broken.push(`t=${time.toFixed(2)} press with no line left on ${ids[i0]} did not ask for next`);
      }
      note(before, d);
      if (r.action) { story = act(story, { type: r.action }); const p = d; d = dialogueTick(d, story, 0, o); note(p, d); }
    }
    const prev = d;
    story = tick(story, dt);
    d = dialogueTick(d, story, dt, o);
    note(prev, d);
    if (endAt === null && ids[story.i] === 'end') endAt = time;
  }
  return { opened, endAt, broken, presses, story, d };
}

const upToDoor = all.filter((x) => /^(street|wait)#/.test(x));
for (const dt of [1 / 60, 0.1]) { // 0.1 s is the longest step cafe.js ever hands on
  const r = walk({ dt, seconds: 100 });
  report(r.opened.join() === upToDoor.join() && ids[r.story.i] === 'wait' && r.endAt === null && dialogueView(r.d, r.story, opts).thread.length === 0,
    `untouched (dt ${dt.toFixed(3)}): the street lines and the three door messages show once (${r.opened.join(' ')}), then the walk stands at the door, feed on the phone, for good (beat ${ids[r.story.i]} after 100 s)`);
  let pressed = false;
  const p = walk({ dt, seconds: 100, press: (time) => { if (pressed || time < 20) return false; pressed = true; return true; } });
  report(p.opened.join() === all.join() && p.presses === 1 && p.broken.length === 0, `one press at the door (dt ${dt.toFixed(3)}): every line of the walk shows once, in order (${p.opened.length} of ${all.length})`);
  report(p.endAt !== null && Math.abs(p.endAt - (20 + S.untouchedFromDoor())) <= 2 * dt + 1e-6, `one press at the door at 20 s (dt ${dt.toFixed(3)}): the rest plays by itself and reaches the end at ${p.endAt === null ? 'never' : p.endAt.toFixed(2)} s (94 = 20 + 74)`);
}

{ // pressed runs: a press never skips a line. Everyone stops at the door, clicked or not: the presses walk them in.
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const visited = (o) => [...new Set(o.map((x) => x.split('#')[0]))];
  let worst = '', total = 0, lines = 0;
  for (let n = 0; n < 200; n++) {
    const gap = 0.05 + rnd() * 3; // mean time between presses for this run
    let nextPress = rnd() * gap * 2;
    const r = walk({ dt: 1 / 60, seconds: 140, start: { ...initialState(), clicked: n % 2 === 0 },
      press: (time) => { if (time < nextPress) return false; nextPress = time + 0.02 + rnd() * gap * 2; return true; } });
    total += r.presses; lines += r.opened.length;
    const want = visited(r.opened).flatMap((id) => script[id].lines.map((l, k) => `${id}#${k}`));
    if (r.broken.length) worst = r.broken[0];
    else if (r.opened.join() !== want.join() || r.opened.join() !== all.join()) worst = `run ${n}: opened ${r.opened.join(' ')}`;
    else if (ids[r.story.i] !== 'end') worst = `run ${n}: did not reach the end`;
    if (worst) break;
  }
  report(!worst, `200 pressed runs (${total} presses, random timing): every press moves one step, every line of the walk shows once, none skipped${worst ? ' :: ' + worst : ''}`);

  // pressing as fast as possible
  const fast = walk({ dt: 1 / 60, seconds: 120, press: () => true, start: { ...initialState(), clicked: false } });
  report(fast.broken.length === 0 && fast.opened.join() === all.join() && ids[fast.story.i] === 'end',
    `a press on every frame still shows all ${all.length} lines once and ends on the end beat (broken: ${fast.broken[0] || 'none'})`);
}

{ // a press never moves the walk (outside the door)
  let tried = 0, badTag = '';
  for (const b of BEATS) {
    if (b.id === 'wait') continue;
    const top = b.len === null || b.len === undefined ? 10 : b.len;
    for (let n = 0; n * 0.25 <= top + 1e-9 && !badTag; n++) {
      const st = { ...initialState(), i: beatIndex(b.id), clicked: true, local: n * 0.25 };
      let d = D.dialogueAt(st, opts);
      for (let p = 0; p < 6; p++) {
        const r = dialoguePress(d, st, opts);
        tried++;
        if (r.action !== null) { badTag = `${b.id} at ${st.local} s, press ${p + 1} asked for ${r.action}`; break; }
        d = r.d;
      }
    }
  }
  report(!badTag && tried > 0, `a press never moves the walk (outside the door): ${tried} presses tried on every beat but wait, every 0.25 s of the beat, up to six in a row, none asked for a beat change${badTag ? ' :: ' + badTag : ''}`);
}
{ // a closed line does not come back; the next one comes at its own time
  const lines = script.street.lines, thinks = lines.map((l, k) => [l, k]).filter(([l]) => l.kind === 'think').map(([, k]) => k);
  const k1 = thinks[0], k2 = thinks[1], at1 = lines[k1].at, at2 = lines[k2].at;
  let st = { ...at0('street'), local: at1 }, d = D.dialogueAt(st, opts);
  const startedOk = d.shown && d.shown.k === k1;
  let presses = 0;
  while (d.shown && presses < 6) { d = dialoguePress(d, st, opts).d; presses++; }
  let early = null, openedAt = null;
  for (let j = 1; j <= 200 && openedAt === null; j++) {
    st = { ...st, local: at1 + j * 0.1 };
    d = dialogueTick(d, st, 0.1, opts);
    if (d.shown) openedAt = { local: st.local, k: d.shown.k, age: d.shown.age };
    else if (st.local >= at2 + 1e-9) early = early || `still nothing at ${st.local.toFixed(2)} s`;
  }
  report(startedOk && !!d.shown && openedAt && openedAt.k === k2 && openedAt.age === 0 && openedAt.local >= at2 - 1e-9 && openedAt.local < at2 + 0.1 + 1e-9 && !early && presses === 2,
    `a closed line does not come back, the next one comes at its own time: street#${k1} closed by ${presses} presses, nothing shown until street#${k2} opens at ${openedAt ? openedAt.local.toFixed(2) : 'never'} s (its at ${at2} s) from age ${openedAt ? openedAt.age : '?'}`);
}

// ---------- the door: the phone thread ----------
{
  const W = script.wait.lines, door = (local) => ({ ...initialState(), i: beatIndex('wait'), local });
  // untouched: the thread grows message by message, holds, then gives the screen back to the feed
  const len = (local) => dialogueView(D.dialogueAt(door(local), opts), door(local), opts).thread.length;
  const seen = [0.3, 1, 3, 5, 7.3, 7.7, 60].map(len);
  report(seen.join() === '0,1,2,3,3,0,0', `untouched at the door: messages on the phone at 0.3 / 1 / 3 / 5 / 7.3 / 7.7 / 60 s: ${seen.join(' ')} (0 1 2 3 3 0 0: the feed is back after 7.5 s)`);
  const v5 = dialogueView(D.dialogueAt(door(5), opts), door(5), opts);
  report(v5.kind === 'phone' && v5.done && v5.typed === v5.text && v5.from === 'them' && v5.who === 'Sam' && v5.thread.map((m) => `${m.from}:${m.who}:${m.text}`).join(' | ') === W.map((l) => `${l.from}:${l.who}:${l.text}`).join(' | '),
    `a phone message appears whole, with its sender; the thread keeps every message so far, oldest first (${v5.thread.map((m) => m.who + ': ' + m.text).join(' / ')})`);
  // pressed: one message per press, then the press with nothing left walks in
  let st = door(0), d = dialogueTick(initialDialogue(), st, 0, opts);
  const steps = [dialogueView(d, st, opts).thread.length];
  let r = null;
  for (let n = 0; n < 3; n++) { r = dialoguePress(d, st, opts); d = r.d; steps.push(r.action ? 'next' : dialogueView(d, st, opts).thread.length); }
  r = dialoguePress(d, st, opts);
  st = act(st, { type: r.action });
  report(steps.join() === '0,1,2,3' && r.action === 'next' && r.d.shown === null && ids[st.i] === 'enter' && st.clicked, `the door, pressed: presses 1 to 3 bring one message each (${steps.join(' ')}), press 4 walks in and sets clicked`);
  // a message brought early by a press closes before the next one is due: the thread stays up in that gap
  st = door(0.1); r = dialoguePress(dialogueTick(initialDialogue(), st, 0, opts), st, opts);
  d = dialogueTick(r.d, door(2.0), 1.9, opts);
  const gap = dialogueView(d, door(2.0), opts);
  d = dialogueTick(d, door(2.4), 0.4, opts);
  const after = dialogueView(d, door(2.4), opts);
  report(gap.kind === null && gap.thread.length === 1 && after.kind === 'phone' && after.k === 1 && after.thread.length === 2, 'the thread stays on the phone in the gap between a pressed message and the next one');
  // when the feed is back, one press walks in
  const feed = D.dialogueAt(door(30), opts);
  r = dialoguePress(feed, door(30), opts);
  report(feed.shown === null && feed.k === 3 && r.action === 'next', 'with the feed back (no line left), one press at the door is the story\'s next');
  // other beats never show a thread
  report(ids.filter((id) => id !== 'wait').every((id) => [0, 1, 3, 5].every((local) => dialogueView(D.dialogueAt(at0(id, { local }), opts), at0(id, { local }), opts).thread.length === 0)), 'no thread on any other beat');
}

// ---------- single rules ----------
{
  const st = at0('sit-two');
  let d = dialogueTick(initialDialogue(), st, 0, opts);
  report(d.beat === 'sit-two' && d.k === 0 && d.shown === null, 'before its `at`, nothing is shown');
  const s1 = { ...st, local: 1 };
  d = dialogueTick(d, s1, 0, opts);
  const line = script['sit-two'].lines[0];
  let v = dialogueView(d, s1, opts);
  report(v.kind === 'think' && v.who === 'Me' && v.typed === '' && !v.done && v.ring === 0, 'the line opens at its `at` with nothing typed yet');
  d = dialogueTick(d, s1, 0.5, opts); v = dialogueView(d, s1, opts);
  report(v.typed === line.text.slice(0, 19) && !v.done, `after 0.5 s, 19 letters are typed (38 per second): "${v.typed}"`);
  const paused = dialogueTick(d, { ...s1, paused: true }, 5, opts);
  report(JSON.stringify(paused) === JSON.stringify(d), 'paused: nothing moves (typing held)');
  let r = dialoguePress(d, s1, opts); v = dialogueView(r.d, s1, opts);
  report(r.action === null && v.done && v.typed === line.text && v.ring === 0, 'a press while typing finishes the typing and starts the hold at 0');
  d = dialogueTick(r.d, s1, line.hold / 2, opts); v = dialogueView(d, s1, opts);
  report(Math.abs(v.ring - 0.5) < 1e-9, `half way through the ${line.hold} s hold (the line's own) the ring is ${v.ring.toFixed(3)} (0.5)`);
  const held = dialogueTick(d, { ...s1, paused: true }, 3, opts);
  report(dialogueView(held, s1, opts).ring === v.ring, 'paused: the ring is frozen');
  const closed = dialogueTick(d, s1, line.hold / 2, opts);
  report(closed.shown === null && closed.k === 1, 'the line closes when the hold is over and k moves on');
  r = dialoguePress(d, s1, opts);
  report(r.action === null && r.d.shown === null && r.d.k === 1, 'a press on the finished first line of sit-two closes it and does not open the second (it opens by itself at its `at`)');
  const lastD = { beat: 'sit-two', k: 1, shown: { k: 1, age: 10 } };
  r = dialoguePress(lastD, s1, opts);
  const rr2 = dialoguePress(r.d, s1, opts);
  report(r.action === null && r.d.shown === null && r.d.k === 2 && rr2.action === null && JSON.stringify(rr2.d) === JSON.stringify(r.d), 'a press on the finished last line of a beat closes it (action null, k one further); a second press then changes nothing');
}
{ // a press on a finished line only closes it; the next line opens at its own `at`
  const st = at0('street');
  const d = dialogueTick(initialDialogue(), st, 0, opts);
  const r = dialoguePress(d, st, opts), v = dialogueView(r.d, st, opts);
  report(d.shown && d.shown.k === 0 && r.action === null && r.d.shown === null && r.d.k === 1 && v.kind === null, 'a press on the chapter card closes it and does not open the next line (the inner voice waits for its `at`)');
}
{ // chapter card: 2.2 s hold, no typing
  const st = at0('switch');
  let d = dialogueTick(initialDialogue(), st, 0, opts);
  const v = dialogueView(d, st, opts);
  d = dialogueTick(d, st, 2.1, opts);
  const open = d.shown !== null;
  d = dialogueTick(d, st, 0.2, opts);
  report(v.kind === 'title' && v.text === 'Now my ear' && v.sub === null && v.art === 'ears' && v.done && open && d.shown === null, 'a chapter card shows whole with its subtitle and closes after 2.2 s');
}
{ // reduced motion: no typing for anyone
  const o = { script, reduced: true }, st = at0('sit-again', { local: 1 });
  const d = dialogueTick(initialDialogue(), st, 0, o), v = dialogueView(d, st, o);
  report(typeTime(script['sit-again'].lines[0], true) === 0 && v.done && v.typed === v.text, 'reduced motion: a think line shows whole (typing time 0)');
  const r = dialoguePress(d, st, o), at2 = script['sit-again'].lines[1].at;
  const st2 = { ...st, local: at2 };
  const later = dialogueTick(r.d, st2, 0, o), r2 = dialoguePress(later, st2, o);
  report(r.action === null && r.d.shown === null && r.d.k === 1 && later.shown && later.shown.k === 1 && later.shown.age === 0 && r2.action === null && r2.d.shown === null,
    'reduced motion (sit-again, a timed beat): a press closes the first line and does not open the second (action null); ticked to the second line\'s `at` it opens by itself; no press asks for next');
  const w = at0('wait', { local: 0.7 }), wo = { script, reduced: true };
  let dw = dialogueTick(initialDialogue(), w, 0, wo);
  const wr = dialoguePress(dw, w, wo), wr2 = dialoguePress(wr.d, w, wo);
  report(wr.action === null && wr.d.shown && wr.d.shown.k === 1 && wr2.action === null && wr2.d.shown && wr2.d.shown.k === 2 && dialoguePress(dialoguePress(wr2.d, w, wo).d, w, wo).action === 'next',
    'reduced motion at the door (unchanged): each press closes a message and opens the next, and with none left the press asks for next');
}
{ // Stay loops the beat, the lines do not replay
  const r = walk({ dt: 1 / 60, seconds: 120, start: act(at0('sit-two'), { type: 'stay' }) });
  report(r.opened.join() === 'sit-two#0,sit-two#1' && ids[r.story.i] === 'sit-two', `Stay for 120 s on sit-two: its two lines show once each, nothing replays (${r.opened.join(' ')})`);
}
{ // prev and restart replay the lines; paused beats wait for a press
  let st = at0('sit-mine', { local: 14.9 }), d = { beat: 'sit-mine', k: 1, shown: null };
  st = act(st, { type: 'prev' });
  d = dialogueTick(d, st, 0, opts);
  report(d.beat === 'switch' && d.k === 0 && d.shown && d.shown.k === 0, 'prev: the earlier beat starts its lines from the top');
  st = act({ ...initialState(), i: beatIndex('end'), local: 5, clicked: true }, { type: 'restart' });
  d = dialogueTick({ beat: 'end', k: 0, shown: null }, st, 0, opts);
  report(d.beat === 'street' && d.shown && d.shown.k === 0, 'restart: the street lines play again');
  st = act(at0('enter', { local: 2 }), { type: 'prev' });
  d = dialogueTick({ beat: 'enter', k: 0, shown: null }, st, 0, opts);
  report(ids[st.i] === 'wait' && d.beat === 'wait' && d.k === 0 && d.shown === null && dialogueView(d, st, opts).thread.length === 0, 'prev from enter: back at the door, the thread starts again from nothing');
  const ps = at0('sit-two', { paused: true });
  d = dialogueTick(initialDialogue(), ps, 30, opts);
  const r = dialoguePress(d, ps, opts);
  report(d.shown === null && r.d.shown === null && r.d.k === 0 && r.action === null && JSON.stringify(r.d) === JSON.stringify(d), 'paused without reduced motion: no line opens by itself, and a press with no line on screen changes nothing (outside the door)');
  const ro = { script, reduced: true }; // reduced motion start: the walk is paused, the press is the visitor's way through the script
  const dr = dialogueTick(initialDialogue(), ps, 30, ro), r1 = dialoguePress(dr, ps, ro), r2 = dialoguePress(r1.d, ps, ro), r3 = dialoguePress(r2.d, ps, ro);
  report(dr.shown === null && r1.action === null && r1.d.shown && r1.d.shown.k === 0 && r2.action === null && r2.d.shown && r2.d.shown.k === 1 && r3.action === 'next' && r3.d.shown === null,
    'paused (reduced motion start): no line opens by itself, a press opens the first line, the next presses step through the lines of the beat, then the press asks for next');
  const rp = at0('sit-again', { local: 1 }), rd = dialogueTick(initialDialogue(), rp, 0, ro);
  let rAct = null, rdd = rd;
  for (let n = 0; n < 6; n++) { const q = dialoguePress(rdd, rp, ro); rdd = q.d; if (q.action) rAct = q.action; }
  report(rAct === null, 'reduced motion and playing (not paused): six presses on a timed beat never ask for next (the new rule)');
}
{ // dialogueAt = the untouched walk at that moment (used for stills)
  const cases = [['street', 1, 0], ['street', 4, 1], ['street', 6.5, 2], ['street', 9.5, 2], ['wait', 1, 0], ['wait', 3, 1], ['wait', 5, 2], ['wait', 9, null], ['sit-two', 9, null], ['sit-two', 17, null], ['sit-mine', 6, 0], ['leave', 3, null], ['end', 12, null]];
  const bad = cases.filter(([id, local, k]) => { const d = D.dialogueAt(at0(id, { local }), opts); return (d.shown ? d.shown.k : null) !== k; });
  const d = D.dialogueAt(at0('street', { local: 4 }), opts);
  report(bad.length === 0 && Math.abs(d.shown.age - 0.8) < 0.03, `dialogueAt gives the untouched line at a beat time (bad: ${bad.map((c) => c.join('@')).join(' ') || 'none'}; street@4 line age ${d.shown.age.toFixed(2)} s, 0.8)`);
}

{ // the street title flies to the chalk sign
  const st = SCRIPT.street.lines, last = st[st.length - 1], next = null;
  const v = dialogueView(D.dialogueAt(at0('street', { local: 1 }), opts), at0('street', { local: 1 }), opts);
  const end = last.at + typeTime(last) + holdTime(last, next), len = BEATS[beatIndex('street')].len;
  report(st[0].kind === 'title' && st[0].land === 'sign', 'the street title lands on the chalk sign (land "sign")');
  report(holdTime(st[0]) === D.TITLE_LAND_S && D.LAND_START_S < D.TITLE_LAND_S, `the street title holds TITLE_LAND_S ${D.TITLE_LAND_S} s, standing ${D.LAND_START_S} s first`);
  report(holdTime(SCRIPT.switch.lines[0]) === D.TITLE_HOLD_S, `the switch card still holds TITLE_HOLD_S ${D.TITLE_HOLD_S} s`);
  report(v.kind === 'title' && v.land === 'sign', 'dialogueView of the street at local 1 has land "sign"');
  report(end < len, `every street line has closed before the beat ends when untouched (${end.toFixed(2)} s < ${len} s)`);
}

{ // acts.js signFaceAt: the crisp sign face is up on the walk-up and gone in the last 0.6 s
  const A = await import(pathToFileURL(path.join(root, 'web/cafe/acts.js')).href);
  const f = (id, t) => A.signFaceAt(id, t, 10);
  const mid = f('street', 9.7);
  report(f('street', 0) === 1 && f('street', 9.4) === 1 && mid > 0 && mid < 1 && f('street', 10) === 0 && f('wait', 1) === 0,
    `signFaceAt: 1 on the walk-up, ${mid.toFixed(2)} at 9.7 s, 0 at the end and in other beats`);
}
{ // storyui.js quadMatrix maps the rectangle's corners onto the quad
  const { quadMatrix } = await import(pathToFileURL(path.join(root, 'web/cafe/storyui.js')).href);
  const tl = { x: 100, y: 50 }, tr = { x: 300, y: 80 }, br = { x: 280, y: 400 }, bl = { x: 90, y: 360 };
  const m = quadMatrix(256, 420, tl, tr, br, bl).match(/matrix3d\((.*)\)/)[1].split(',').map(Number);
  const worst = [[0, 0, tl], [256, 0, tr], [256, 420, br], [0, 420, bl]].map(([x, y, q]) => {
    const wd = m[3] * x + m[7] * y + m[15];
    return Math.max(Math.abs((m[0] * x + m[4] * y + m[12]) / wd - q.x), Math.abs((m[1] * x + m[5] * y + m[13]) / wd - q.y));
  }).reduce((a, b) => Math.max(a, b), 0);
  report(m.length === 16 && worst < 0.01, `quadMatrix sends the four corners onto the quad (worst error ${worst.toExponential(1)} px)`);
}
{ // the goodbye on `leave` and the friend's sips
  const L = SCRIPT.leave.lines;
  report(L.length === 1 && L[0].kind === 'say' && L[0].text === 'Bye!' && L[0].at === BYE.say, `leave has one say line "Bye!" at ${BYE.say} s`);
  report(L[0].at + D.SAY_HOLD_S < BYE.walk + 1, `the say line closes at ${(L[0].at + D.SAY_HOLD_S).toFixed(2)} s, before ${BYE.walk + 1} s`);
  const len = BEATS[beatIndex('leave')].len;
  let handOk = true, byeOk = true;
  for (let t = 0; t <= len + 1e-9; t += 0.05) {
    const onH = t > BYE.hand.at + 1e-6 && t < BYE.hand.at + BYE.hand.len - 1e-6, offH = t < BYE.hand.at - 1e-6 || t > BYE.hand.at + BYE.hand.len + 1e-6;
    const m = handAt('leave', t).mode;
    if ((onH && m !== 'wave') || (offH && m !== 'none') ) handOk = false;
    if (handAt('leave', t, true).mode !== 'none') handOk = false;
    const onB = t > BYE.wave.at + 1e-6 && t < BYE.wave.at + BYE.wave.len - 1e-6, offB = t < BYE.wave.at - 1e-6 || t > BYE.wave.at + BYE.wave.len + 1e-6;
    const b = friendByeAt(t);
    if ((onB && !b) || (offB && b) || friendByeAt(t, true) !== null) byeOk = false;
  }
  report(handOk, `handAt('leave') is wave from ${BYE.hand.at} to ${BYE.hand.at + BYE.hand.len} s and none elsewhere and under hold`);
  report(friendByeAt(1).out === true && !('out' in friendWaveAt(4)), 'friendByeAt carries out: true (arm tips away from the head); friendWaveAt carries no out');
  { const h = friendByeAt(1, true, true); report(!!h && h.hold === true && h.out === true && friendByeAt(1, true, false) === null && friendByeAt(1, true) === null, 'friendByeAt(1, true, true) is a held wave (hold true); friendByeAt(1, true, false) is null'); }
  report(byeOk, `friendByeAt is set from ${BYE.wave.at} to ${BYE.wave.at + BYE.wave.len} s and null elsewhere and under hold`);
  const iv = clip.sources.find((s) => s.id === 'talk_front').intervals, dur = clip.duration_s;
  let bad = 0, nIn = 0;
  for (let t = 0; t <= 74; t += 0.02) {
    if (friendSipAt(t, iv, dur) > 0) { nIn++; if (iv.some(([a, b]) => t >= a - (SIP.margin - 0.001) && t <= b + (SIP.margin - 0.001))) bad++; }
  }
  const st = sipStarts(iv, dur);
  report(bad === 0 && nIn > 0, `the friend never sips while talking or within ${SIP.margin} s of it (${bad} bad samples)`);
  const lastWord = iv[iv.length - 1][1];
  report(st.length === 8 && st.some((s) => s >= 7 && s <= 30) && st.some((s) => s >= 33 && s <= 48) && st.every((s) => s + SIP.len < lastWord), `8 sips (${st.map((s) => s.toFixed(2)).join(', ')}), one in sit-two's clip range, one in sit-mine's, none after his last word (the goodbye, ${lastWord.toFixed(2)} s)`);
}

// story-sound: the clip's conversation sits on the walk's clock (Johnny, 2026-12-11: a hello on the way in, quiet after the goodbye)
{
  const { FRIEND_WAVE } = await import(pathToFileURL(path.join(root, 'web/cafe/acts.js')).href);
  const iv = clip.sources.find((s) => s.id === 'talk_front').intervals;
  const beat = (id) => BEATS.find((b) => b.id === id);
  const enter = beat('enter'), leave = beat('leave'), coffee = beat('coffee'), again = beat('sit-again');
  const words = clip.words.talk_front.map((w) => w.w);
  const hello = iv[0];
  report(hello[0] >= enter.clipStart + 2 && Math.abs(hello[0] - (enter.clipStart + FRIEND_WAVE.at)) <= 0.5 && words.slice(0, 4).join(' ') === 'hey over here hello',
    `the friend's first words ("${words.slice(0, 4).join(' ')}") start at ${hello[0]} s, with his wave (${FRIEND_WAVE.at} s), on the way in`);
  report(iv.filter(([a]) => a < enter.clipStart + enter.len).every(([, b]) => b <= enter.clipStart + enter.len + 0.1), 'the hello is over when the visitor sits down');
  const bye = iv[iv.length - 1], byeAt = leave.clipStart + BYE.say;
  report(Math.abs(bye[0] - byeAt) <= 0.05 && words[words.length - 1] === 'bye', `the spoken "Bye!" starts at ${bye[0]} s, the bubble opens at ${byeAt} s (leave ${leave.clipStart} + BYE.say ${BYE.say})`);
  report(bye[1] <= leave.clipStart + BYE.walk && bye[1] - bye[0] < 1, `the "Bye!" is short (${(bye[1] - bye[0]).toFixed(2)} s) and over before the visitor walks (${leave.clipStart + BYE.walk} s); after it the friend says nothing`);
  report(iv[iv.length - 2][1] <= again.clipStart + again.len, `his last line at the table ends (${iv[iv.length - 2][1]} s) before the leave beat (${again.clipStart + again.len} s)`);
  report(!iv.some(([a, b]) => a < coffee.clipStart + coffee.len && b > coffee.clipStart), 'the friend says nothing while the visitor is at the counter');
  const gaps = iv.slice(1).map(([a], i) => a - iv[i][1]);
  report(gaps.filter((g) => g >= 1).length >= 4 && iv.length >= 8, `a conversation with turns: ${iv.length} lines, ${gaps.filter((g) => g >= 1).length} gaps of a second or more for the visitor's answers`);
}

process.exit(fails ? 1 : 0);
