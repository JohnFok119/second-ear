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
{
  const bad = [];
  for (const id of ids) {
    for (const [k, l] of script[id].lines.entries()) {
      const tag = `${id}#${k}`;
      if (!['think', 'info', 'title'].includes(l.kind)) bad.push(`${tag} kind ${l.kind}`);
      if (!(typeof l.at === 'number' && l.at >= 0)) bad.push(`${tag} at ${l.at}`);
      if (!l.text || l.text.length > D.MAX_CHARS) bad.push(`${tag} text is ${l.text ? l.text.length : 0} characters`);
      if (l.kind === 'think' && l.who !== 'Me') bad.push(`${tag} think line is not "Me"`);
      if (l.kind === 'info' && !l.who) bad.push(`${tag} fact card has no title`);
      if (l.kind === 'title' && !l.sub) bad.push(`${tag} chapter card has no subtitle`);
      if (/[{}]/.test([l.who, l.text, l.sub].join(''))) bad.push(`${tag} has an unfilled {token}`);
    }
  }
  const longest = Math.max(...ids.flatMap((id) => script[id].lines.map((l) => l.text.length)));
  report(bad.length === 0, `every line: known kind, at >= 0, 1 to ${D.MAX_CHARS} characters (longest ${longest}), name / title / subtitle present (bad: ${bad.join('; ') || 'none'})`);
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
  report(!/\d\s*%/.test(raw) && /\{two\}%/.test(raw) && /\{one\}%/.test(raw), 'SCRIPT holds {two}% and {one}% tokens, no typed percentage');
  report(script['sit-two'].lines[1].text.includes(`${two}%`) && script['sit-mine'].lines[1].text.includes(`${one}%`), 'fillScript puts the clip numbers in the two fact cards');
}

// ---------- timing: every line fits when nobody presses ----------
{
  const bad = [];
  for (const b of BEATS) {
    const lines = script[b.id].lines;
    for (const [k, l] of lines.entries()) {
      const end = l.at + typeTime(l) + holdTime(l);
      const limit = k + 1 < lines.length ? lines[k + 1].at : b.len;
      if (limit === null) { bad.push(`${b.id}#${k} sits on an open-ended beat`); continue; }
      if (!(end < limit)) bad.push(`${b.id}#${k} ends at ${end.toFixed(2)} s, limit ${limit}`);
    }
  }
  report(bad.length === 0, `untouched, every line closes before the next one opens and before its beat ends (bad: ${bad.join('; ') || 'none'})`);
  const t = script['sit-two'].lines[0], lt = clip.sources.find((s) => s.id === 'talk_left').intervals;
  const freeFrom = t.at + typeTime(t) + holdTime(t), sitTwo = BEATS[beatIndex('sit-two')], sitMine = BEATS[beatIndex('sit-mine')];
  report(freeFrom <= 7 && script['sit-two'].lines[1].at >= lt[0][1] - sitTwo.clipStart, `sit-two: the box is empty from ${freeFrom.toFixed(2)} s until the left talker has finished (${(lt[0][1] - sitTwo.clipStart).toFixed(1)} s)`);
  const m = script['sit-mine'].lines[0], v0 = lt[1][0] - sitMine.clipStart, v1 = lt[1][1] - sitMine.clipStart;
  report(m.at < v1 && m.at + typeTime(m) + holdTime(m) > v0, `sit-mine: the inner-voice line is on screen while the left voice speaks (${v0.toFixed(1)} to ${v1.toFixed(1)} s)`);
}
report(BEATS[beatIndex('wait')].len === 6 && S.untouchedLength() === 90, `wait is 6 s and the untouched walk is ${S.untouchedLength()} s (90)`);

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

for (const dt of [1 / 60, 0.1]) { // 0.1 s is the longest step cafe.js ever hands on
  const r = walk({ dt, seconds: 100 });
  report(r.opened.join() === all.join(), `untouched (dt ${dt.toFixed(3)}): every line shows once, in order (${r.opened.length} of ${all.length})`);
  report(r.endAt !== null && Math.abs(r.endAt - 90) <= dt + 1e-6, `untouched (dt ${dt.toFixed(3)}): reaches the end at ${r.endAt === null ? 'never' : r.endAt.toFixed(2)} s (90)`);
}

{ // pressed runs: a press never skips a line. A visitor who has pressed has clicked, so story.js skips the wait beat.
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const visited = (o) => [...new Set(o.map((x) => x.split('#')[0]))];
  let worst = '', total = 0, lines = 0;
  for (let n = 0; n < 200; n++) {
    const gap = 0.05 + rnd() * 3; // mean time between presses for this run
    let nextPress = rnd() * gap * 2;
    const r = walk({ dt: 1 / 60, seconds: 100, start: { ...initialState(), clicked: true },
      press: (time) => { if (time < nextPress) return false; nextPress = time + 0.02 + rnd() * gap * 2; return true; } });
    total += r.presses; lines += r.opened.length;
    const want = visited(r.opened).flatMap((id) => script[id].lines.map((l, k) => `${id}#${k}`));
    const noWait = all.filter((x) => !x.startsWith('wait#'));
    if (r.broken.length) worst = r.broken[0];
    else if (r.opened.join() !== want.join() || r.opened.join() !== noWait.join()) worst = `run ${n}: opened ${r.opened.join(' ')}`;
    else if (ids[r.story.i] !== 'end') worst = `run ${n}: did not reach the end`;
    if (worst) break;
  }
  report(!worst, `200 pressed runs (${total} presses, random timing): every press moves one step, every line of the walk shows once, none skipped${worst ? ' :: ' + worst : ''}`);

  // pressing as fast as possible
  const fast = walk({ dt: 1 / 60, seconds: 30, press: () => true, start: { ...initialState(), clicked: false } });
  report(fast.broken.length === 0 && fast.opened.join() === all.join() && ids[fast.story.i] === 'end',
    `a press on every frame (story not marked clicked, so the wait beat is walked too) still shows all ${all.length} lines once and ends on the end beat (broken: ${fast.broken[0] || 'none'})`);
  // the wait beat itself, for a visitor standing at the door: its line shows, then the press with no line left walks in
  let st = { ...initialState(), i: beatIndex('wait') }, d = dialogueTick(initialDialogue(), st, 0, opts);
  const seen = [dialogueView(d, st, opts).text];
  let r = dialoguePress(d, st, opts); const typedOut = dialogueView(r.d, st, opts).done && !r.action;
  r = dialoguePress(r.d, st, opts);
  st = act(st, { type: r.action });
  report(seen[0] === script.wait.lines[0].text && typedOut && r.action === 'next' && ids[st.i] === 'enter' && st.clicked, 'wait: the line opens at once, press 1 finishes the typing, press 2 walks in (story next = Continue)');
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
  report(r.action === null && r.d.shown && r.d.shown.k === 1 && dialogueView(r.d, s1, opts).kind === 'info', 'a press on a finished line opens the next line of the beat at once (the fact card, before its `at`)');
  v = dialogueView(r.d, s1, opts);
  report(v.done && v.typed === v.text && v.who === 'Two ears', 'a fact card appears whole, with its title');
  r = dialoguePress(r.d, s1, opts);
  report(r.action === 'next' && r.d.shown === null && r.d.k === 2, 'a press with no line left asks for the story\'s next');
}
{ // chapter card: 2.2 s hold, no typing
  const st = at0('switch');
  let d = dialogueTick(initialDialogue(), st, 0, opts);
  const v = dialogueView(d, st, opts);
  d = dialogueTick(d, st, 2.1, opts);
  const open = d.shown !== null;
  d = dialogueTick(d, st, 0.2, opts);
  report(v.kind === 'title' && v.text === 'Now my ear' && v.sub === 'Left ear: off' && v.done && open && d.shown === null, 'a chapter card shows whole with its subtitle and closes after 2.2 s');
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
  report(r.opened.join() === 'sit-two#0,sit-two#1' && ids[r.story.i] === 'sit-two', `Stay for 120 s on sit-two: its two lines show once, nothing replays (${r.opened.join(' ')})`);
}
{ // prev and restart replay the lines; paused beats wait for a press
  let st = at0('sit-mine', { local: 14.9 }), d = { beat: 'sit-mine', k: 2, shown: null };
  st = act(st, { type: 'prev' });
  d = dialogueTick(d, st, 0, opts);
  report(d.beat === 'switch' && d.k === 0 && d.shown && d.shown.k === 0, 'prev: the earlier beat starts its lines from the top');
  st = act({ ...initialState(), i: beatIndex('end'), local: 5, clicked: true }, { type: 'restart' });
  d = dialogueTick({ beat: 'end', k: 0, shown: null }, st, 0, opts);
  report(d.beat === 'street' && d.shown && d.shown.k === 0, 'restart: the street lines play again');
  const ps = at0('sit-two', { paused: true });
  d = dialogueTick(initialDialogue(), ps, 30, opts);
  const r = dialoguePress(d, ps, opts);
  report(d.shown === null && r.d.shown && r.d.shown.k === 0 && r.action === null, 'paused (reduced motion start): no line opens by itself, a press opens the first one');
}
{ // dialogueAt = the untouched walk at that moment (used for stills)
  const cases = [['street', 1, 0], ['street', 4, 1], ['street', 9.5, null], ['sit-two', 9, null], ['sit-two', 17, 1], ['sit-mine', 6, 0], ['leave', 3, null], ['end', 12, null]];
  const bad = cases.filter(([id, local, k]) => { const d = D.dialogueAt(at0(id, { local }), opts); return (d.shown ? d.shown.k : null) !== k; });
  const d = D.dialogueAt(at0('street', { local: 4 }), opts);
  report(bad.length === 0 && Math.abs(d.shown.age - 1.4) < 0.03, `dialogueAt gives the untouched line at a beat time (bad: ${bad.map((c) => c.join('@')).join(' ') || 'none'}; street@4 line age ${d.shown.age.toFixed(2)} s, 1.4)`);
}

process.exit(fails ? 1 : 0);
