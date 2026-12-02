// Checks the story-game script and its state machine (web/cafe/dialogue-data.js) against the beat table (story.js) and
// web/clips/cafe_v5.json. Prints PASS or FAIL lines. Run: node scripts/check_dialogue.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, 'web/clips/cafe_v5.json'), 'utf8'));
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
report(script['sit-again'].lines.length === 1 && script['sit-again'].lines[0].text === 'Same café. I just struggle a lot more than others.', `the closing line: "${script['sit-again'].lines[0].text}"`);
{
  const bad = [];
  for (const id of ids) {
    for (const [k, l] of script[id].lines.entries()) {
      const tag = `${id}#${k}`;
      if (!['think', 'phone', 'title', 'say', 'receipt'].includes(l.kind)) bad.push(`${tag} kind ${l.kind}`);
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
  report(n.two === two && n.one === one && n.two === 68 && n.one === 11, `scriptNumbers reads the clip: two ears ${n.two}%, one ear ${n.one}% (68, 11)`);
  report(!/\d\s*%/.test(raw) && !/\d\d/.test(raw), 'SCRIPT holds no typed percentage and no number (they come with the receipt of story-walk-C24, from the clip)');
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
  const t = script['sit-two'].lines[0], lt = clip.sources.find((s) => s.id === 'talk_left').intervals;
  const freeFrom = t.at + typeTime(t) + holdTime(t), sitTwo = BEATS[beatIndex('sit-two')], sitMine = BEATS[beatIndex('sit-mine')];
  report(freeFrom <= 7 && script['sit-two'].lines.length === 1 && script.enter.lines.length === 0, `sit-two: the box is empty from ${freeFrom.toFixed(2)} s on, so the eye is on the bubbles while the left talker speaks (${(lt[0][0] - sitTwo.clipStart).toFixed(1)} to ${(lt[0][1] - sitTwo.clipStart).toFixed(1)} s); enter has no line (no tip)`);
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

{ // the receipt at the counter
  const cl = script.coffee.lines, th = cl[0], rc = cl[1], len = BEATS[beatIndex('coffee')].len;
  report(cl.length === 2 && th.kind === 'think' && rc && rc.kind === 'receipt', 'coffee has two lines: the think line, then the receipt');
  report(rc.at >= HANDOVER.give && rc.at < HANDOVER.give + 0.5, `the receipt opens at ${rc.at} s, just after the cup is handed over (HANDOVER.give ${HANDOVER.give} s)`);
  report(th.at + typeTime(th) + holdTime(th) <= rc.at, `the think line has closed (${(th.at + typeTime(th) + holdTime(th)).toFixed(2)} s) before the receipt opens (${rc.at} s)`);
  report(rc.at + D.RECEIPT_HOLD_S <= len && holdTime(rc) === D.RECEIPT_HOLD_S, `the receipt closes at ${(rc.at + D.RECEIPT_HOLD_S).toFixed(2)} s, at or before the beat's ${len} s`);
  const st = at0('coffee', { local: 8 }), d = D.dialogueAt(st, opts), v = dialogueView(d, st, opts);
  report(v.kind === 'receipt' && v.text === 'Two ears 68%. One ear 11%.', `untouched at coffee 8 s the receipt shows: "${v.text}"`);
  // NOTE (brief C24 said: first press action === null, second 'next'): the receipt is the LAST line of the beat, so dialoguePress closes it AND asks for next at once, like any last line
  const r1 = dialoguePress(d, st, opts);
  report(r1.d.shown === null && dialogueView(r1.d, st, opts).kind === null && r1.action === 'next', `a press on the receipt puts it away; being the beat's last line, the same press gives next (action ${r1.action})`);
  report(Object.values(D.RECEIPT).every((w) => typeof w === 'string' && !/\d\d|%/.test(w)), 'RECEIPT has no % and no two-digit number in any value (the numbers come from the clip; "1 coffee" keeps its single 1)');
}

{ // the receipt waits for the cup
  const anch = ids.flatMap((id) => script[id].lines.map((l, k) => ({ id, k, l }))).filter((x) => x.l.anchored);
  report(anch.length === 1 && anch[0].id === 'coffee' && anch[0].l.kind === 'receipt' && anch[0].l.anchored === true, `only the coffee receipt is anchored (${anch.map((x) => `${x.id}#${x.k}`).join(', ')})`);
  const ci = beatIndex('coffee'), mk = (local, paused = false) => ({ ...initialState(), i: ci, clicked: true, local, paused });
  let d = dialogueTick(initialDialogue(), mk(0.7), 0.1, opts);
  report(d.shown && d.shown.k === 0, 'running, coffee 0.7 s: the think line shows');
  const p1 = dialoguePress(d, mk(0.7), opts);
  report(p1.action === null && p1.d.shown && p1.d.shown.k === 0, 'a press at 0.7 s finishes the typing');
  const p2 = dialoguePress(p1.d, mk(1.3), opts);
  report(p2.action === null && p2.d.shown === null && p2.d.k === 1, `a second press at 1.3 s only closes the think line, the receipt does not open (k ${p2.d.k}, shown ${p2.d.shown})`);
  const t63 = dialogueTick(p2.d, mk(6.3), 0.05, opts);
  report(t63.shown === null, 'at 6.3 s the receipt is still not shown');
  const t64 = dialogueTick(p2.d, mk(6.4), 0.05, opts);
  report(t64.shown && t64.shown.k === 1 && dialogueView(t64, mk(6.4), opts).kind === 'receipt', 'at 6.4 s the receipt opens with the cup');
  const p3 = dialoguePress(p2.d, mk(3), opts);
  report(p3.action === null && p3.d.k === 1 && p3.d.shown === null, 'running, nothing shown, a press at 3 s does nothing (action null, k 1, shown null)');
  const t64b = dialogueTick(p3.d, mk(6.4), 0.05, opts);
  const p5 = t64b.shown ? dialoguePress(t64b, mk(6.4), opts) : null;
  report(t64b.shown && t64b.shown.k === 1 && p5.d.shown === null && p5.action === 'next', 'from there the tick at 6.4 s opens the receipt, a press on it closes it and gives next');
  const typed = { beat: 'coffee', k: 0, shown: { k: 0, age: typeTime(script.coffee.lines[0]) } };
  const p4 = dialoguePress(typed, mk(1.3, true), opts);
  report(p4.action === null && p4.d.shown && p4.d.shown.k === 1, 'paused at 1.3 s, a press opens the receipt at once');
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
      const before = d, i0 = story.i, v0 = dialogueView(d, story, o);
      const r = dialoguePress(d, story, o);
      d = r.d;
      const lines = script[ids[i0]].lines;
      if (v0.kind && !v0.done) { // still typing: the press only finishes the typing of the same line
        const v1 = dialogueView(d, story, o);
        if (r.action || v1.k !== v0.k || !v1.done || v1.typed !== v0.text || v1.ring !== 0) broken.push(`t=${time.toFixed(2)} press while typing did more than finish ${ids[i0]}#${v0.k}`);
      } else {
        const nextK = before.beat === ids[i0] ? (before.shown ? before.shown.k + 1 : before.k) : 0;
        const waitsNext = nextK < lines.length && lines[nextK].anchored && story.local < lines[nextK].at; // an anchored line not yet due: the press leaves it to the clock
        if (nextK < lines.length) { if (waitsNext ? (r.action || d.shown) : (r.action || !d.shown || d.shown.k !== nextK || d.shown.age !== 0)) broken.push(`t=${time.toFixed(2)} press did not open ${ids[i0]}#${nextK}`); }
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
  const fast = walk({ dt: 1 / 60, seconds: 30, press: () => true, start: { ...initialState(), clicked: false } });
  report(fast.broken.length === 0 && fast.opened.join() === all.join() && ids[fast.story.i] === 'end',
    `a press on every frame still shows all ${all.length} lines once and ends on the end beat (broken: ${fast.broken[0] || 'none'})`);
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
  d = dialogueTick(r.d, s1, 2.25, opts); v = dialogueView(d, s1, opts);
  report(Math.abs(v.ring - 0.5) < 1e-9, `half way through the 4.5 s hold the ring is ${v.ring.toFixed(3)} (0.5)`);
  const held = dialogueTick(d, { ...s1, paused: true }, 3, opts);
  report(dialogueView(held, s1, opts).ring === v.ring, 'paused: the ring is frozen');
  const closed = dialogueTick(d, s1, 2.25, opts);
  report(closed.shown === null && closed.k === 1, 'the line closes when the hold is over and k moves on');
  r = dialoguePress(d, s1, opts);
  report(r.action === 'next' && r.d.shown === null && r.d.k === 1, 'a press on the finished last line of a beat closes it and asks for the story\'s next');
}
{ // a press on a finished line opens the beat's next line at once
  const st = at0('street');
  const d = dialogueTick(initialDialogue(), st, 0, opts);
  const r = dialoguePress(d, st, opts), v = dialogueView(r.d, st, opts);
  report(d.shown && d.shown.k === 0 && r.action === null && v.kind === 'think' && v.k === 1 && v.typed === '' && !v.done, 'a press on the chapter card opens the next line of the beat at once (the inner voice, before its `at`)');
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
  const r = dialoguePress(d, st, o);
  report(r.action === 'next', 'reduced motion: one press closes the line');
}
{ // Stay loops the beat, the lines do not replay
  const r = walk({ dt: 1 / 60, seconds: 120, start: act(at0('sit-two'), { type: 'stay' }) });
  report(r.opened.join() === 'sit-two#0' && ids[r.story.i] === 'sit-two', `Stay for 120 s on sit-two: its line shows once, nothing replays (${r.opened.join(' ')})`);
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
  report(d.shown === null && r.d.shown && r.d.shown.k === 0 && r.action === null, 'paused (reduced motion start): no line opens by itself, a press opens the first one');
}
{ // dialogueAt = the untouched walk at that moment (used for stills)
  const cases = [['street', 1, 0], ['street', 4, 1], ['street', 9.5, null], ['wait', 1, 0], ['wait', 3, 1], ['wait', 5, 2], ['wait', 9, null], ['sit-two', 9, null], ['sit-two', 17, null], ['sit-mine', 6, 0], ['leave', 3, null], ['end', 12, null]];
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
  report(st.length === 4 && st.some((s) => s >= 7 && s <= 30) && st.some((s) => s >= 33 && s <= 48), `4 sips (${st.map((s) => s.toFixed(2)).join(', ')}), one in sit-two's clip range and one in sit-mine's`);
}

process.exit(fails ? 1 : 0);
