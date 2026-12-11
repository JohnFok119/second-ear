// Checks the story beat table and state machine (web/cafe/story.js) against the café clip (web/cafe/clip.js). Prints PASS or FAIL lines.
// Run: node scripts/check_story.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { CLIP } from '../web/cafe/clip.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clip = JSON.parse(readFileSync(path.join(root, `web/clips/${CLIP}.json`), 'utf8'));
const S = await import(pathToFileURL(path.join(root, 'web/cafe/story.js')).href);
const { BEATS, CLIP_LEN, tick, act, initialState, beatIndex } = S;

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };

const ORDER = ['street', 'wait', 'enter', 'sit-two', 'switch', 'sit-mine', 'coffee', 'sit-again', 'leave', 'end'];
const SEATS = ['sit-two', 'sit-mine', 'sit-again'];
const ids = BEATS.map((b) => b.id);
const at0 = (id, extra = {}) => ({ ...initialState(), i: beatIndex(id), clicked: true, ...extra });

report(ids.join() === ORDER.join(), `10 beats in order: ${ids.join(', ')}`);
report(CLIP_LEN === clip.duration_s, `CLIP_LEN ${CLIP_LEN} matches ${CLIP}.json duration_s ${clip.duration_s}`);
report(BEATS.every((b) => b.len === null || b.len > 0), 'every non-null len > 0');

const d = S.untouchedFromDoor();
report(d >= 60 && d <= 90 && d === 74 && d === CLIP_LEN, `untouchedFromDoor ${d} in 60..90 (74, the café clip)`);
report(!('untouchedLength' in S), 'no untouchedLength: untouched, the walk has no end (it stands at the door)');

const over = BEATS.filter((b) => b.clipStart !== null && b.id !== 'leave' && b.clipStart + b.len > CLIP_LEN).map((b) => b.id);
report(over.length === 0, `clipStart + len <= ${CLIP_LEN} for clip beats (over: ${over.join(',') || 'none'})`);
const endT = (id) => { const b = BEATS[beatIndex(id)]; return b.clipStart + b.len; };
report(endT('sit-two') === 30, `sit-two ends at t=${endT('sit-two')} (30)`);
report(endT('sit-mine') === 48, `sit-mine ends at t=${endT('sit-mine')} (48)`);
// clip time is story time: each clip beat starts where the one before it ends, so an untouched walk never seeks
const run0 = ['enter', 'sit-two', 'switch', 'sit-mine', 'coffee', 'sit-again', 'leave'].map((id) => BEATS[beatIndex(id)]);
report(run0[0].clipStart === 0 && run0.every((b, k) => k === 0 || b.clipStart === run0[k - 1].clipStart + run0[k - 1].len), 'clipStart of each beat = end of the one before (no seek on an untouched walk)');
report(endT('leave') === CLIP_LEN, `leave ends at t=${endT('leave')} = clip length ${CLIP_LEN}`);
const leftIv = clip.sources.find((s) => s.id === 'talk_left').intervals; // [two-ear sentence, my-ear sentence]
const covers = (id, [a, b]) => { const x = BEATS[beatIndex(id)]; return x.clipStart <= a && x.clipStart + x.len >= b; };
report(leftIv.length === 2, `left talker has two sentences: ${JSON.stringify(leftIv)}`);
report(covers('sit-two', leftIv[0]) && covers('sit-mine', leftIv[1]), 'left talker: first sentence inside sit-two, a different one inside sit-mine (clip ranges)');

// run the clock; returns the final state, the beat ids visited and the story seconds each was entered
function run(state, dt, seconds) {
  const seq = [ids[state.i]], at = [0];
  const n = Math.round(seconds / dt);
  for (let k = 1; k <= n; k++) {
    const p = state.i;
    state = tick(state, dt);
    if (state.i !== p) { seq.push(ids[state.i]); at.push(k * dt); }
  }
  return { state, seq, at };
}

// the door: no length, everyone stops there, only a press moves on
report(BEATS[beatIndex('wait')].len === null && BEATS.filter((b) => b.len === null).map((b) => b.id).join() === 'wait,end', 'wait has no length (only wait and end are open-ended)');
report(BEATS.every((b) => !('line' in b)), 'no beat carries a `line`: the words live in dialogue-data.js');
let r = run(initialState(), 0.5, 1000);
report(r.seq.join() === 'street,wait' && ids[r.state.i] === 'wait' && Math.abs(r.at[1] - 10) <= 0.05 && Math.abs(r.state.local - 990) <= 0.05, `untouched (clicked=false): the walk reaches the door at s=${r.at[1]} (10) and still stands there after 1000 s (local ${r.state.local})`);
r = run({ ...initialState(), clicked: true }, 0.5, 1000);
report(r.seq.join() === 'street,wait' && ids[r.state.i] === 'wait', 'a visitor who clicked on the street also stops at the door (no skip)');
{
  const p = run({ ...initialState(), paused: true }, 0.5, 100);
  report(p.seq.join() === 'street', 'paused (reduced motion) untouched story does not move on by itself');
  for (const type of ['continue', 'next']) {
    for (const clicked of [false, true]) {
      const c = act({ ...initialState(), i: beatIndex('wait'), local: 31, clicked }, { type });
      report(ids[c.i] === 'enter' && c.clicked === true && c.local === 0, `${type} on wait (clicked=${clicked}) walks in at once and sets clicked (the press at the door starts the sound)`);
    }
  }
  const n = act({ ...initialState(), i: beatIndex('street'), local: 3, clicked: true }, { type: 'next' });
  const b = act({ ...initialState(), i: beatIndex('enter'), local: 3, clicked: true }, { type: 'prev' });
  report(ids[n.i] === 'wait' && ids[b.i] === 'wait', 'next from street and prev from enter both land on the door, clicked or not');
}

// one press at the door, then hands off: the rest plays by itself, 74 s to the end
r = run(act({ ...initialState(), i: beatIndex('wait'), local: 12 }, { type: 'next' }), 0.5, 200);
const endAt = r.at[r.seq.indexOf('end')];
report(r.seq.join() === ORDER.slice(2).join() && Math.abs(endAt - 74) <= 0.05 && ids[r.state.i] === 'end', `after the press at the door the walk runs by itself to the end at s=${endAt} (74), then the end holds`);

// every beat change (and jump/restart) lands on a beat start: local 0, stay off
const bad = [];
const actions = [{ type: 'next' }, { type: 'prev' }, { type: 'restart' }, ...ids.map((id) => ({ type: 'jump', id }))];
for (const clicked of [false, true]) {
  for (let i = 0; i < BEATS.length; i++) {
    for (const a of actions) {
      const n = act({ ...initialState(), i, local: 1.3, clicked, stay: true }, a);
      if (n.i !== i || a.type === 'jump' || a.type === 'restart') {
        if (n.local !== 0 || n.stay !== false) bad.push(`${ids[i]}/${a.type}${a.id ?? ''}`);
      }
    }
  }
}
report(bad.length === 0, `next/prev/jump/restart land on a beat start with local 0 (bad: ${bad.join(' ') || 'none'})`);

report(SEATS.every((id) => {
  const s = run(act(at0(id), { type: 'stay' }), 0.5, 1000).state;
  return s.i === beatIndex(id) && s.local < BEATS[s.i].len;
}), 'stay on a seat beat holds it for 1000 s (local wraps)');

const full = (st) => run(st, 0.5, 200).seq.join();
report(ids.filter((id) => !SEATS.includes(id) && id !== 'end').every((id) => (
  full(at0(id, { stay: true })) === full(at0(id))
)), 'stay on a non-seat beat has no effect on beat progression');

const rs = act({ ...initialState(), i: 5, clicked: false }, { type: 'restart' });
report(ids[rs.i] === 'street' && rs.clicked === true && rs.local === 0, 'restart lands on street (the walk-up along street A), clicked true');

const sw = (local) => S.earAt(at0('switch', { local }));
report(sw(1.4) === 'two' && sw(1.5) === 'mine' && sw(2.9) === 'mine', 'earAt on switch flips at half (1.5 s)');

const fine = run(at0('enter'), 1 / 60, 90), coarse = run(at0('enter'), 0.5, 90);
report(fine.seq.join() === ORDER.slice(2).join() && fine.seq.join() === coarse.seq.join() && fine.at.every((t, k) => Math.abs(t - coarse.at[k]) <= 0.5), '1/60 s steps and 0.5 s steps give the same beat sequence from the door to the end');

report(S.clipTimeAt(at0('leave', { local: 7.5 })) === 0 && S.clipTimeAt(at0('coffee', { local: 2 })) === 50 && S.clipTimeAt(initialState()) === null, 'clipTimeAt = clipStart + local, wraps mod 74 and is null without café sound');
report(S.changed({ i: 1 }, { i: 2 }) && !S.changed({ i: 1 }, { i: 1 }), 'changed() compares beat index');

process.exit(fails ? 1 : 0);
