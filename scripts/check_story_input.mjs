// Drives the story walk (cafe.html?story=1) in real headless Chrome over the DevTools protocol and checks the inputs.
// Run: node scripts/check_story_input.mjs   (Node >= 22 for the global WebSocket; no npm packages). Prints PASS / FAIL lines, exit 1 on FAIL.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, sleep, startServer, waitFor } from './cdp_util.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
let URL = null; // set once the private server is up (a free port per run, so no other test can hold or kill it)

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };

if (typeof WebSocket === 'undefined') { console.log('SKIP node has no global WebSocket (need Node >= 22)'); process.exit(0); }
if (!existsSync(CHROME)) { console.log('SKIP Chrome not found at', CHROME); process.exit(0); }

let server = null, chrome = null;

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map(), listeners = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
    else if (d.method) listeners.forEach((f) => f(d));
  };
  return new Promise((ok, bad) => {
    ws.onerror = () => bad(new Error('websocket error'));
    ws.onopen = () => ok({
      send: (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); }),
      on: (f) => listeners.push(f),
      close: () => ws.close(),
    });
  });
}

const errors = [];
let cdp;
const ev = async (expr) => {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('evaluate failed: ' + expr + ' :: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
const st = () => ev('(() => { const s = window.__cafe.story; return { i: s.i, id: window.__beats ? window.__beats[s.i] : s.i, local: s.local, clicked: s.clicked, paused: s.paused, stay: s.stay }; })()');
const BEAT_IDS = ['street', 'wait', 'enter', 'sit-two', 'switch', 'sit-mine', 'coffee', 'sit-again', 'leave', 'end'];
const beat = async () => BEAT_IDS[(await st()).i];
// wait (up to 4 s) for the story to be on a beat, then return the beat it is on
const waitBeat = async (id) => { await waitFor(async () => (await beat()) === id, 4000, 40); return beat(); };
const waitRect = async (sel, want = true) => { await waitFor(async () => !!(await rectOf(sel)) === want, 4000, 40); return rectOf(sel); };
const act = (a) => ev(`window.__cafe.storyAct(${JSON.stringify(a)})`);
const rectOf = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.hidden || e.offsetParent === null && getComputedStyle(e).position !== 'fixed') return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);

async function click(x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}
async function clickSel(sel) {
  const r = await rectOf(sel);
  if (!r) throw new Error('not visible: ' + sel);
  await click(r.x + r.w / 2, r.y + r.h / 2);
}
const wheel = (dy, x = 640, y = 300) => cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy });
async function key(k) {
  const map = { ArrowRight: [39, 'ArrowRight'], ArrowLeft: [37, 'ArrowLeft'], ' ': [32, 'Space'] };
  const [vk, code] = map[k];
  const base = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === ' ' ? { text: ' ' } : {}) });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}
async function touch(points) {
  const [a, ...rest] = points;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1], id: 1 }] });
  for (const p of rest) { await sleep(30); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] }); }
  await sleep(30);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
// jump to a beat and freeze the story clock so timed beats cannot move under an input test
async function parkAt(id) { await act({ type: 'jump', id }); await act({ type: 'pause' }); await sleep(120); }
const unpark = async () => { await act({ type: 'resume' }); };
const blur = () => ev('document.activeElement && document.activeElement.blur(); true');

async function run() {
  chrome = await launchChrome(CHROME, ['--window-size=1280,800']);
  cdp = await connect(chrome.wsUrl);
  cdp.on((d) => {
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('console.error: ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    if (d.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !/favicon/.test(d.params.entry.url || '')) errors.push('log: ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
  });
  await cdp.send('Runtime.enable'); await cdp.send('Log.enable'); await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: URL });
  const ready = !!(await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('.story-ui') && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300));
  report(ready, 'page ready (story mode, webgl scene built)');
  if (!ready) return;
  await sleep(1000);

  // 1. opens on the street
  const s0 = await st();
  await sleep(1200);
  const s1 = await st();
  report(BEAT_IDS[s0.i] === 'street' && !s0.clicked && !s0.paused, `opens on street, unclicked, not paused (beat=${BEAT_IDS[s0.i]} clicked=${s0.clicked})`);
  report(s1.local > s0.local, `street clock advances (local ${s0.local.toFixed(2)} -> ${s1.local.toFixed(2)})`);

  // 2. click on empty stage
  await click(640, 200);
  await waitFor(async () => (await st()).clicked, 4000, 40);
  await waitBeat('enter');
  const c = await st();
  console.log(`INFO click on empty stage from street: beat=${BEAT_IDS[c.i]} clicked=${c.clicked}`);
  report(c.clicked === true, 'click on empty stage sets clicked');
  report(BEAT_IDS[c.i] === 'enter', `click on empty stage from street lands on enter (got ${BEAT_IDS[c.i]})`);

  // 3. wait beat: Continue
  await parkAt('wait'); // frozen: the wait beat now ends by itself after 4 s (see 8b)
  const cr = await waitRect('.story-continue');
  report(!!cr && cr.w > 0, 'on wait: Continue button visible');
  if (cr) await clickSel('.story-continue');
  report((await waitBeat('enter')) === 'enter', `Continue leads to enter (got ${await beat()})`);
  await unpark();

  // 3b. dot click jumps
  await parkAt('street'); await unpark(); // dots exist; jump by clicking the dot for sit-two (4th dot, wait has none)
  await act({ type: 'pause' });
  const dotIdx = await ev(`Array.from(document.querySelectorAll('.story-dot')).findIndex((d) => d.getAttribute('aria-label') === 'Two ears')`);
  await click(...(await ev(`(() => { const r = document.querySelectorAll('.story-dot')[${dotIdx}].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`)));
  await waitBeat('sit-two');
  report((await beat()) === 'sit-two', `dot click jumps to sit-two (got ${await beat()})`);

  // 4. wheel
  await parkAt('sit-two'); await blur();
  await wheel(120); await waitBeat('switch');
  report((await beat()) === 'switch', `wheel down once -> next beat (got ${await beat()})`);
  await sleep(700);
  await parkAt('sit-two'); await sleep(700);
  await wheel(120); await sleep(100); await wheel(120); await waitBeat('switch'); await sleep(200);
  report((await beat()) === 'switch', `two wheel events 100 ms apart -> one step (got ${await beat()})`);
  await sleep(700);
  await wheel(-120); await waitBeat('sit-two');
  report((await beat()) === 'sit-two', `wheel up -> previous beat (got ${await beat()})`);

  // 5. keys, canvas not focused
  await parkAt('sit-two'); await blur();
  await key('ArrowRight'); await waitBeat('switch');
  report((await beat()) === 'switch', `ArrowRight -> next (got ${await beat()})`);
  await key('ArrowLeft'); await waitBeat('sit-two');
  report((await beat()) === 'sit-two', `ArrowLeft -> prev (got ${await beat()})`);
  await key(' '); await waitBeat('switch');
  report((await beat()) === 'switch', `Space -> next (got ${await beat()})`);
  // with the canvas focused (a click on it focuses it when it is focusable) keys must still work
  await parkAt('sit-two');
  await ev(`(() => { const c = document.querySelector('canvas'); if (c) c.focus(); return document.activeElement && document.activeElement.tagName; })()`);
  await key('ArrowRight'); await sleep(300);
  console.log(`INFO ArrowRight with canvas focused: beat=${await beat()}`);

  // 6. Stay
  await parkAt('sit-two'); await unpark();
  report(!!(await waitRect('.story-stay')), 'Stay visible on a seat beat');
  await clickSel('.story-stay'); await waitFor(async () => (await st()).stay === true, 3000, 40);
  report((await st()).stay === true, 'Stay button sets stay');
  await ev(`window.__cafe.story.local = 24.2; true`);
  await sleep(3200);
  const held = await st();
  report(BEAT_IDS[held.i] === 'sit-two' && held.local < 25, `Stay holds past the beat length of 25 s (beat=${BEAT_IDS[held.i]} local=${held.local.toFixed(2)})`);
  await clickSel('.story-stay'); await waitFor(async () => (await st()).stay === false, 3000, 40);
  report((await st()).stay === false, 'Move on clears stay');
  await ev(`window.__cafe.story.local = 24.2; true`);
  await waitFor(async () => (await beat()) !== 'sit-two', 6000, 50);
  report((await beat()) !== 'sit-two', `without Stay the beat ends and moves on (got ${await beat()})`);
  for (const id of ['street', 'enter', 'switch', 'coffee', 'leave', 'end']) {
    await parkAt(id);
    if (await rectOf('.story-stay')) report(false, `Stay hidden on ${id}`);
  }
  report(true, 'Stay hidden on non-seat beats (street, enter, switch, coffee, leave, end)');

  // 7. Pause / Play
  await act({ type: 'jump', id: 'sit-two' }); await act({ type: 'resume' }); await waitRect('.story-pause'); await sleep(300);
  await clickSel('.story-pause'); await waitFor(async () => (await st()).paused, 3000, 40);
  const p0 = await st(); await sleep(900); const p1 = await st();
  report(p0.paused && p1.local === p0.local, `Pause stops local (${p0.local.toFixed(2)} -> ${p1.local.toFixed(2)})`);
  const label = await ev(`document.querySelector('.story-pause').textContent`);
  report(label === 'Play', `Pause button reads Play while paused (got ${label})`);
  await clickSel('.story-pause'); await waitFor(async () => !(await st()).paused, 3000, 40); await sleep(900);
  const p2 = await st();
  report(!p2.paused && p2.local > p1.local, `Play resumes (local ${p1.local.toFixed(2)} -> ${p2.local.toFixed(2)})`);

  // 7b. end card: appears after the walk delay, links, Walk in again
  await parkAt('end');
  const card0 = await rectOf('.story-end');
  report(!card0, 'end: card is hidden at the start of the beat (before the delay)');
  await act({ type: 'resume' });
  await waitRect('.story-end'); await sleep(300);
  await act({ type: 'pause' }); await sleep(900);
  const card1 = await rectOf('.story-end');
  report(!!card1 && card1.w > 0, `end: card appears after the delay (local ${(await st()).local.toFixed(2)})`);
  const line = await ev(`document.querySelector('.story-end-line').textContent`);
  report(/68%/.test(line) && /11%/.test(line), `end: result line carries the clip numbers (${line})`);
  const links = await ev(`Array.from(document.querySelectorAll('.story-end-links a')).map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel])`);
  report(links.length === 2 && links[0][1] === 'details.html' && links[1][1] === 'https://github.com/JohnFok119/second-ear' && links[1][2] === '_blank' && /noopener/.test(links[1][3]), `end: links have the right hrefs (${JSON.stringify(links)})`);
  const storyLine = await ev(`getComputedStyle(document.querySelector('.story-line')).display === 'none' || !document.querySelector('.story-line').textContent`);
  report(storyLine, 'end: the story line is hidden');
  report(!!(await rectOf('.story-pause')) && (await ev(`document.querySelectorAll('.story-dot').length`)) > 0, 'end: dots and Pause stay');
  // a click on a link must not advance or restart (cancel the navigation so the page stays)
  await ev(`document.querySelectorAll('.story-end-links a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault())); true`);
  const before = await st();
  await clickSel('.story-end-links a'); await sleep(300);
  const afterLink = await st();
  report(BEAT_IDS[afterLink.i] === 'end' && afterLink.local >= before.local, `end: a click on a link does not advance or restart (beat=${BEAT_IDS[afterLink.i]})`);
  // Walk in again
  await act({ type: 'resume' });
  await clickSel('.story-again'); await waitBeat('street');
  const r0 = await st();
  report(BEAT_IDS[r0.i] === 'street' && r0.clicked === true, `Walk in again -> street, clicked (beat=${BEAT_IDS[r0.i]} clicked=${r0.clicked})`);
  report(!(await rectOf('.story-end')), 'Walk in again: the end card is gone');
  await ev(`window.__cafe.story.local = 9.9; true`);
  await waitBeat('enter');
  report((await beat()) === 'enter', `after the street beat the wait is skipped and the walk goes to enter (got ${await beat()})`);
  await act({ type: 'pause' });

  // 8. phone
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await sleep(800);
  await parkAt('sit-two');
  await touch([[195, 600], [195, 560], [195, 520], [195, 480]]); await waitBeat('switch');
  report((await beat()) === 'switch', `phone: vertical swipe up -> next (got ${await beat()})`);
  await parkAt('sit-mine');
  await touch([[80, 400], [130, 404], [200, 408], [280, 410]]); await sleep(300);
  report((await beat()) === 'sit-mine', `phone: horizontal drag on a seat beat does not change beat (got ${await beat()})`);
  await touch([[195, 300], [195, 360], [195, 420]]); await waitFor(async () => (await beat()) !== 'sit-mine', 3000, 40);
  report((await beat()) === 'sit-two' || (await beat()) === 'switch', `phone: vertical swipe down -> prev (got ${await beat()})`);
  const sw = await ev('document.documentElement.scrollWidth');
  report(sw <= 390, `scrollWidth ${sw} <= 390`);
  const vw = await ev('innerWidth');
  report(vw === 390, `layout viewport is 390 wide (innerWidth ${vw})`);

  for (const id of BEAT_IDS) {
    await parkAt(id);
    if (id === 'end') await ev(`window.__cafe.story.local = 2; true`); // past the card delay
    await sleep(900); // the story line fades in after 280 ms, the end card after 600 ms
    const info = await ev(`(() => {
      const W = innerWidth, H = innerHeight, bad = [], small = [];
      const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      for (const e of document.querySelectorAll('.story-line, .story-end, .story-end-line, .story-end-links, .story-end-links a, .story-again, .story-wait, .story-wait-note, .story-continue, .story-dots, .story-dot, .story-btn, .story-ctrls, .story-bar')) {
        if (!vis(e)) continue;
        const r = e.getBoundingClientRect();
        if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) bad.push(e.className + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
      }
      for (const e of document.querySelectorAll('.story-line, .story-end-line, .story-end-links a, .story-again, .story-wait-note, .story-continue, .story-btn')) {
        if (vis(e) && parseFloat(getComputedStyle(e).fontSize) < 14) small.push(e.className + ' ' + getComputedStyle(e).fontSize);
      }
      const line = document.querySelector('.story-line'), wait = document.querySelector('.story-wait');
      const boxes = [line, wait].filter((e) => e && vis(e)).map((e) => e.getBoundingClientRect());
      const hit = [];
      for (const c of document.querySelectorAll('.cafe-bub.edge, .cafe-mark-chip')) {
        if (!vis(c)) continue;
        const r = c.getBoundingClientRect();
        for (const b of boxes) if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) hit.push(c.textContent.trim().slice(0, 24) + ' @' + Math.round(r.top));
      }
      return { bad, small, hit };
    })()`);
    report(info.bad.length === 0, `phone ${id}: story UI inside the viewport${info.bad.length ? ' :: ' + info.bad.join('; ') : ''}`);
    report(info.small.length === 0, `phone ${id}: story text >= 14 px${info.small.length ? ' :: ' + info.small.join('; ') : ''}`);
    report(info.hit.length === 0, `phone ${id}: story line does not overlap edge chips${info.hit.length ? ' :: ' + info.hit.join('; ') : ''}`);
  }

  // 8b. the walk carries on by itself: untouched and unclicked, the story passes wait and reaches enter, then sit-two
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.send('Page.navigate', { url: URL });
  await sleep(500);
  await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('.story-ui') && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300);
  const seen = [];
  let inviteOnWait = null, sawContinue = false, clickedEarly = false;
  const tStart = Date.now();
  while (Date.now() - tStart < 40000) {
    const s = await st();
    const id = BEAT_IDS[s.i];
    if (seen[seen.length - 1] !== id) seen.push(id);
    if (s.clicked) clickedEarly = true;
    if (id === 'wait' && inviteOnWait === null) {
      inviteOnWait = await ev(`(() => { const b = document.querySelector('.story-sound'); const r = b.getBoundingClientRect(); return { text: b.textContent, shown: r.width > 0 && !b.hidden, filled: getComputedStyle(b).backgroundColor }; })()`);
      sawContinue = !!(await rectOf('.story-continue'));
    }
    if (id === 'sit-two') break;
    await sleep(100);
  }
  report(seen.join() === 'street,wait,enter,sit-two', `untouched and unclicked: street, wait, enter, sit-two by itself, no click (saw ${seen.join(',')})`);
  report(!clickedEarly, 'the walk went on without setting clicked (no click, no sound)');
  report(!!inviteOnWait && inviteOnWait.shown && inviteOnWait.text === 'Turn sound on' && /255, 179, 71/.test(inviteOnWait.filled), `unclicked on wait: the Sound button reads "Turn sound on" in the filled accent style (${JSON.stringify(inviteOnWait)})`);
  report(sawContinue, 'unclicked on wait: Continue is still there');
  const inviteLater = await ev(`document.querySelector('.story-sound').textContent`);
  report(inviteLater === 'Turn sound on', `still unclicked on sit-two: the control still invites (${inviteLater})`);
  await clickSel('.story-sound');
  await waitFor(async () => (await st()).clicked, 4000, 40);
  await sleep(600);
  const afterInvite = await ev(`(() => { const b = document.querySelector('.story-sound'); return { text: b.textContent, invite: b.classList.contains('story-sound-invite') }; })()`);
  report((await st()).clicked && !afterInvite.invite && /^Sound: (on|off)$/.test(afterInvite.text), `after the click the control is the plain Sound chip (${afterInvite.text})`);

  // 8c. direction words follow the head: left talker (az +90) speaking at sit-two u 0.3 (clip 13.9 s), head yaw 0 / 90 / 180 / 270
  const WANT = { 0: 'on your left', 90: 'ahead', 180: 'on your right', 270: 'behind you' }; // source az 90 minus head yaw
  const WANT_LAUGH = { 0: 'behind you', 90: 'on your left', 180: 'ahead', 270: 'behind you' }; // laugh_behind az 159.6
  for (const yaw of [0, 90, 180, 270]) {
    await cdp.send('Page.navigate', { url: URL + `&beat=sit-two&u=0.3&still=1&yaw=${yaw}` });
    await sleep(500);
    await waitFor(() => ev(`!!(window.__cafe && window.__cafe.camera && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300);
    await sleep(500);
    const r = await ev(`(async () => {
      const md = await import('./cafe/marks-data.js'), hd = await import('./cafe/hearing-data.js');
      const clip = await (await fetch('clips/cafe_v5.json')).json(), scene = await (await fetch('scenes/coffee_shop_v5.json')).json();
      const cam = window.__cafe.camera; cam.updateMatrixWorld();
      const stage = document.querySelector('.cafe-stage'), w = stage.clientWidth, h = stage.clientHeight;
      const t = window.__cafe.getT(), V = cam.position.constructor;
      const d = md.marksAt(clip, scene, t, 'two'), dist = new Map(d.truth.map((s) => [s.id, s.dist]));
      const exp = new Map();
      for (const g of d.guesses) { // marks.js rule: a guess that is off-screen or behind becomes an edge chip, labelled from the live camera
        const p = md.markPosition(g.az, g.el, g.id !== null && dist.has(g.id) ? dist.get(g.id) : md.MARK_DEFAULT_DIST);
        const l = cam.worldToLocal(new V(p.x, p.y, p.z)), n = new V(p.x, p.y, p.z).project(cam);
        const x = (n.x * 0.5 + 0.5) * w, y = (-n.y * 0.5 + 0.5) * h, behind = l.z >= 0;
        if (!(behind || x < 0 || x > w || y < 0 || y > h)) continue;
        const left = behind ? l.x <= 0 : x < w / 2;
        let word = hd.dirLabel(Math.atan2(l.x, -l.z) * 180 / Math.PI);
        if (word === 'ahead' && !behind && (x < 0 || x > w)) word = left ? 'on your left' : 'on your right';
        const k = (left ? 'l|' : 'r|') + word; exp.set(k, (exp.get(k) || 0) + 1);
      }
      const expChips = [...exp.entries()].map(([k, n]) => k.split('|')[1] + (n > 1 ? ' ×' + n : '')).sort();
      const vis = (e) => e && !e.hidden && e.offsetParent !== null;
      const bub = document.querySelector('.cafe-bub[data-talker="talk_left"]');
      return { bubVisible: vis(bub), bubEdge: bub.classList.contains('edge'), bubLabel: bub.querySelector('.cafe-bub-l').textContent,
        chips: [...document.querySelectorAll('.cafe-mark-chip')].filter(vis).map((c) => c.textContent.trim()).sort(), expChips,
        caption: document.querySelector('.cafe-caption').textContent };
    })()`);
    const want = WANT[yaw];
    report(r.bubVisible && (want === 'ahead' ? !r.bubEdge : r.bubEdge && r.bubLabel === want), `yaw ${yaw}: left talker bubble ${want === 'ahead' ? 'is on screen (ahead)' : `is pinned and says "${want}"`} (seen: ${r.bubEdge ? r.bubLabel : 'on screen'})`);
    report(JSON.stringify(r.chips) === JSON.stringify(r.expChips), `yaw ${yaw}: mark chips ${JSON.stringify(r.chips)} match the live directions ${JSON.stringify(r.expChips)}`);
    report(r.caption.includes(`Talking, ${want}`) && r.caption.includes(`Laugh, ${WANT_LAUGH[yaw]}`) && !/on my |in front|, behind(?! you)/.test(r.caption), `yaw ${yaw}: caption "${r.caption}" says Talking, ${want} / Laugh, ${WANT_LAUGH[yaw]}`);
  }
  await cdp.send('Page.navigate', { url: URL });

  // 9. sound in a real browser: index.html live story, Continue at the wait beat, then 20 s of café sound
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.send('Page.navigate', { url: URL.replace('cafe.html?story=1', 'index.html') });
  await sleep(500);
  const ready2 = !!(await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300));
  report(ready2, 'index.html live: story ready');
  const contShown = !!(await waitFor(async () => !!(await rectOf('.story-continue')), 20000, 100));
  report(contShown, 'index.html live: Continue shows at the wait beat');
  if (contShown) await clickSel('.story-continue');
  await waitBeat('enter');
  await sleep(1500);
  const aud = () => ev(`(() => { const a = window.__cafe.audio, s = window.__cafe.story; return { has: !!a, playing: !!(a && a.playing()), time: a ? a.time() : null, i: s.i, local: s.local }; })()`);
  const clipStarts = [null, null, 0, 7, 30, 33, 48, 60, 68, null]; // story.js BEATS clipStart per beat (wait: a timed 4 s beat with no café clip)
  const CLIP_LEN = 74;
  let prev = null, maxDrift = 0, played = true, samples = 0, advanced = false;
  for (let k = 0; k < 20; k++) {
    const a = await aud();
    if (!a.has || !a.playing) played = false;
    const cs = clipStarts[a.i];
    if (cs !== null && a.time !== null && prev && prev.i === a.i) { // skip a sample right after a beat change: the clip seeks behind a short fade
      const want = (cs + a.local) % CLIP_LEN;
      let d = Math.abs(a.time - want); d = Math.min(d, CLIP_LEN - d);
      maxDrift = Math.max(maxDrift, d); samples++;
    }
    if (prev && prev.time !== null && a.time !== prev.time) advanced = true;
    prev = a;
    await sleep(1000);
  }
  report(played, 'index.html live: café audio exists and reports playing for 20 s');
  report(advanced, 'index.html live: café audio time() advances');
  report(samples >= 8 && maxDrift <= 0.3, `index.html live: café audio time tracks the story clip time within 0.3 s (worst drift ${maxDrift.toFixed(3)} s over ${samples} samples)`);
  const res = await ev(`performance.getEntriesByType('resource').map((r) => r.name)`);
  report(res.some((n) => /clips\/street\.mp3/.test(n)) && res.some((n) => /clips\/cafe_v5\.mp3/.test(n)), 'index.html live: street and café audio files both loaded');
  // plain cafe.html (not story): Play makes time advance, slider max is 74
  await cdp.send('Page.navigate', { url: URL.replace('?story=1', '') });
  await sleep(500);
  await waitFor(() => ev(`!!(window.__cafe && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300);
  const smax = await ev(`document.querySelector('#cafe-time').max`);
  report(smax === '74', `cafe.html plain: slider max is 74 (got ${smax})`);
  // the page is alive and silent on load; Pause then Play: Play also starts the sound (the visitor's gesture)
  await clickSel('#cafe-play'); await sleep(300); // pause
  const g0 = await ev(`window.__cafe.getT()`); await sleep(600);
  report((await ev(`window.__cafe.getT()`)) === g0, 'cafe.html plain: Pause holds the clip time');
  await clickSel('#cafe-play'); // Play
  await sleep(300); const g1 = await ev(`window.__cafe.getT()`); await sleep(1500); const g2 = await ev(`window.__cafe.getT()`);
  report(g2 - g1 > 1, `cafe.html plain: clicking Play makes the clip time advance (${g1.toFixed(2)} -> ${g2.toFixed(2)})`);
  await waitFor(() => ev(`!!(window.__cafe.audio && window.__cafe.audio.playing())`), 8000, 100);
  const t0 = await ev(`window.__cafe.audio.time()`); await sleep(2000); const t1 = await ev(`window.__cafe.audio.time()`);
  report(t1 - t0 > 1.5, `cafe.html plain: after Play the audio plays and its time advances (${t0.toFixed(2)} -> ${t1.toFixed(2)})`);

  await sleep(300);
  report(errors.length === 0, `no console errors or exceptions during the run${errors.length ? ' :: ' + errors.slice(0, 5).join(' | ') : ''}`);
}

try {
  server = await startServer(ROOT);
  URL = `http://127.0.0.1:${server.port}/cafe.html?story=1`;
  await run();
} catch (e) {
  report(false, 'check crashed: ' + (e && e.stack || e));
} finally {
  try { cdp && cdp.close(); } catch { /* closing */ }
  if (chrome) await chrome.cleanup();
  if (server) { try { server.proc.kill(); } catch { /* gone */ } }
}
process.exit(fails ? 1 : 0);
