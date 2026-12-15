// Checks the per-beat sound table (web/cafe/storysound.js) against the beat table (web/cafe/story.js). Prints PASS or FAIL lines.
// Run: node scripts/check_story_sound.mjs
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = await import(pathToFileURL(path.join(root, 'web/cafe/story.js')).href);
const Z = await import(pathToFileURL(path.join(root, 'web/cafe/storysound.js')).href);
const { BEATS, initialState, beatIndex, earAt } = S;
const { soundAt, FADE_MS, MUSIC_LEVEL, MUSIC_END } = Z;
const A = await import(pathToFileURL(path.join(root, 'web/cafe/audio.js')).href);
const audioSrc = readFileSync(path.join(root, 'web/cafe/audio.js'), 'utf8');

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const near = (a, b) => Math.abs(a - b) < 1e-9;

const at = (id, local, extra = {}) => ({ ...initialState(), i: beatIndex(id), local, clicked: true, ...extra });
const snd = (id, local) => soundAt(at(id, local));
const is = (id, local, cafe, street) => {
  const s = snd(id, local);
  return near(s.cafe, cafe) && near(s.street, street);
};
const musicIs = (id, local, want) => near(snd(id, local).music, want);
const label =(id, local) => { const s = snd(id, local); return `${id}@${local}: cafe ${s.cafe.toFixed(3)} street ${s.street.toFixed(3)} ear ${s.ear}`; };

report(FADE_MS === 150, `FADE_MS ${FADE_MS} (150)`);

// the ear switch (audio.js): "My ear" is the right ear alone. The left side gets nothing, and no channel crosses over
{
  const two = A.earGains('two'), mine = A.earGains('mine');
  report(two.left === 1 && two.right === 1, `two ears: left ${two.left}, right ${two.right} (1, 1)`);
  report(mine.left === 0 && mine.right === 1, `my ear: left side ${mine.left}, right side ${mine.right} (0, 1: the left side is silent)`);
  const toLeft = [...audioSrc.matchAll(/(\w+)\.connect\(merge, 0, 0\)/g)].map((m) => m[1]);
  const fromRight = [...audioSrc.matchAll(/split\.connect\((\w+), 1\)/g)].map((m) => m[1]);
  const crossed = toLeft.filter((n) => fromRight.includes(n));
  report(toLeft.length >= 1 && crossed.length === 0, `no gain carries the clip's right channel to the left side (left side fed by: ${toLeft.join(', ')}; crossing: ${crossed.join(', ') || 'none'})`);
}

// gains at the start, middle and end of every beat; open-ended beats (len null) use 0, 5 and 20 s
const rules = {
  street: [[0, 0, 1], [5, 0, 1], [10, 0, 1]],
  wait: [[0, 0, 1], [5, 0, 1], [20, 0, 1]],
  enter: [[0, 0.45, 1], [3.5, 0.725, 0], [7, 1, 0]],
  'sit-two': [[0, 1, 0], [11.5, 1, 0], [23, 1, 0]],
  switch: [[0, 1, 0], [1.5, 1, 0], [3, 1, 0]],
  'sit-mine': [[0, 1, 0], [7.5, 1, 0], [15, 1, 0]],
  coffee: [[0, 0.7, 0], [6, 0.7, 0], [12, 0.7, 0]],
  'sit-again': [[0, 1, 0], [3.25, 1, 0], [6.5, 1, 0]],
  leave: [[0, 1, 0], [4.65, 0.5, 0], [7.5, 0, 0.8]],
  end: [[0, 0, 0.6], [10, 0, 0.45], [20, 0, 0.3]],
};
report(Object.keys(rules).join() === BEATS.map((b) => b.id).join(), 'a rule exists for every beat, in beat order');
for (const [id, pts] of Object.entries(rules)) {
  const bad = pts.filter(([t, c, s]) => !is(id, t, c, s)).map(([t]) => label(id, t));
  report(bad.length === 0, `${id}: gains at start, middle, end (${bad.join('; ') || pts.map(([t]) => t).join('/') + ' s ok'})`);
}

// street leaves in the first 1.5 s of enter; leave brings it in only from half way
report(is('enter', 0.75, 0.45 + 0.55 * (0.75 / 7), 0.5) && is('enter', 1.5, 0.45 + 0.55 * (1.5 / 7), 0), 'enter: street ramps 1 to 0 over the first 1.5 s');
report(is('leave', 1.8, 1, 0) && is('leave', 3.225, 0.75, 0) && is('leave', 6.075, 0.25, 0.4), 'leave: café full during the goodbye (1.8 s), then 1 to 0 over the walk, street 0 to 0.8 from half way');
report(is('end', 30, 0, 0.3) && is('end', 100, 0, 0.3), 'end: street holds 0.3 after local 20 s');

// ear follows story.earAt
const earOk = BEATS.every((b) => {
  const times = b.len === null ? [0, 5, 20] : [0, b.len / 4, b.len / 2, (3 * b.len) / 4, b.len];
  return times.every((t) => soundAt(at(b.id, t)).ear === earAt(at(b.id, t)));
});
report(earOk, 'ear equals story.earAt for every beat and time');
const ears = (id, t) => soundAt(at(id, t)).ear;
report(ears('street', 1) === 'two' && ears('switch', 1) === 'two' && ears('switch', 2) === 'mine' && ears('sit-mine', 1) === 'mine' && ears('end', 1) === 'none', 'ear: two on street, switch flips at 1.5 s, mine on sit-mine, none on end');

// unclicked = silent
const silent = BEATS.every((b, i) => [0, 1, 5].every((t) => {
  const s = soundAt({ ...initialState(), i, local: t, clicked: false });
  return s.cafe === 0 && s.street === 0;
}));
report(silent, 'before the first click every beat is silent');
const tuneSilent = BEATS.every((b, i) => [0, 1, 5].every((t) => soundAt({ ...initialState(), i, local: t, clicked: false }).music === 0));
report(tuneSilent, 'before the first click the tune is 0 on every beat');

// the tune: the walk's score, up on the street and at the door, gone 2.5 s into enter, back quiet on the end card
report(MUSIC_LEVEL > 0 && MUSIC_END > 0 && MUSIC_END < MUSIC_LEVEL, `tune levels: street ${MUSIC_LEVEL}, end card ${MUSIC_END}`);
report(musicIs('street', 0, MUSIC_LEVEL) && musicIs('street', 9, MUSIC_LEVEL) && musicIs('wait', 0, MUSIC_LEVEL) && musicIs('wait', 30, MUSIC_LEVEL), 'tune: MUSIC_LEVEL on street (0, 9 s) and wait (0, 30 s)');
report(musicIs('enter', 0, MUSIC_LEVEL) && musicIs('enter', 1.25, MUSIC_LEVEL / 2) && musicIs('enter', 2.5, 0) && musicIs('enter', 6, 0), 'tune: enter starts at MUSIC_LEVEL, half at 1.25 s, gone at 2.5 s and after');
const seatBeats = [['sit-two', 5], ['switch', 1], ['sit-mine', 5], ['coffee', 5], ['sit-again', 3], ['leave', 1], ['leave', 7]];
const seatBad = seatBeats.filter(([id, t]) => !musicIs(id, t, 0)).map(([id, t]) => `${id}@${t}`);
report(seatBad.length === 0, `tune: 0 in the café, at the counter and on the walk out (${seatBad.join('; ') || seatBeats.map(([id, t]) => `${id}@${t}`).join(' ')})`);
report(musicIs('end', 0, 0) && musicIs('end', 1.5, MUSIC_END / 2) && musicIs('end', 3, MUSIC_END) && musicIs('end', 60, MUSIC_END), 'tune: end card 0 at 0 s, half of MUSIC_END at 1.5 s, MUSIC_END from 3 s on');

// gains in 0..1 and no jump over one 1/60 s tick, on a fine grid inside every beat
const dt = 1 / 60;
let range = true, maxJump = 0, worst = '';
for (const b of BEATS) {
  const end = b.len === null ? 30 : b.len;
  let prev = null;
  for (let t = 0; t < end - 1e-9; t += dt) {
    const s = soundAt(at(b.id, t));
    if (!(s.cafe >= 0 && s.cafe <= 1 && s.street >= 0 && s.street <= 1 && s.music >= 0 && s.music <= 1)) range = false;
    if (prev) {
      const j = Math.max(Math.abs(s.cafe - prev.cafe), Math.abs(s.street - prev.street), Math.abs(s.music - prev.music));
      if (j > maxJump) { maxJump = j; worst = `${b.id}@${t.toFixed(3)}`; }
    }
    prev = s;
  }
}
report(range, 'cafe, street and tune stay inside 0..1 everywhere');
report(maxJump <= 0.2, `no jump over 0.2 between ticks of 1/60 s inside a beat (max ${maxJump.toFixed(4)} at ${worst})`);

process.exit(fails ? 1 : 0);
