// Drives the story walk (cafe.html?story=1) in real headless Chrome over the DevTools protocol and checks the inputs.
// Run: node scripts/check_story_input.mjs   (Node >= 22 for the global WebSocket; no npm packages). Prints PASS / FAIL lines, exit 1 on FAIL.
// The rule it checks (story-sound-C1): outside the door a press (click, tap, Space, Enter, Right, wheel down, swipe up) never moves the
// walk to the next beat; it only finishes the typing of the line on screen, or closes that line, and the next line opens by itself at
// its own time. At the door (`wait`) a press is one step: each press brings the next phone message, and with none left it walks in.
// Left and wheel up still go back a beat. A held clock (parkAt) opens no line by itself, so a test that needs a line on screen runs the
// clock (jump + resume) and holds it (pause) once the line is up.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchChrome, sleep, startServer, waitFor } from './cdp_util.mjs';
import { CLIP as CLIP_NAME, SCENE } from '../web/cafe/clip.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
let URL = null; // set once the private server is up (a free port per run, so no other test can hold or kill it)
// the script the page must show: web/cafe/dialogue-data.js with the two numbers of the café clip (web/cafe/clip.js) filled in
const DLG = await import(pathToFileURL(path.join(ROOT, 'web/cafe/dialogue-data.js')).href);
const HAND = await import(pathToFileURL(path.join(ROOT, 'web/cafe/hand.js')).href);
const CLIP = JSON.parse(readFileSync(path.join(ROOT, `web/clips/${CLIP_NAME}.json`), 'utf8'));
const SCRIPT = DLG.fillScript(CLIP);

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
async function key(k, modifiers = 0, autoRepeat = false) {
  const map = { ArrowRight: [39, 'ArrowRight'], ArrowLeft: [37, 'ArrowLeft'], ' ': [32, 'Space'], Enter: [13, 'Enter'], Tab: [9, 'Tab'] };
  const [vk, code] = map[k];
  const base = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(autoRepeat ? { autoRepeat: true } : {}), ...(k === ' ' ? { text: ' ' } : k === 'Enter' ? { text: '\r' } : {}) });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}
async function touch(points) {
  const [a, ...rest] = points;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a[0], y: a[1], id: 1 }] });
  for (const p of rest) { await sleep(30); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] }); }
  await sleep(30);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
// jump to a beat and freeze the story clock so timed beats cannot move under an input test (one evaluate: no frame may tick
// between the jump and the pause, or a line due at 0 s would already be open)
async function parkAt(id) { await ev(`window.__cafe.storyAct(${JSON.stringify({ type: 'jump', id })}); window.__cafe.storyAct({ type: 'pause' }); true`); await sleep(120); }
const unpark = async () => { await act({ type: 'resume' }); };
// jump to a beat with the clock running and wait for the beat's first line to open by itself; the clock is left running
const runToLine = async (id) => { await act({ type: 'jump', id }); await act({ type: 'resume' }); await waitFor(async () => !!(await ds()).shown, 6000, 30); };
const blur = () => ev('document.activeElement && document.activeElement.blur(); true');
// the script: what dialogueView says, the raw state, and what the screen really shows (the one visible box and its words)
const dv = () => ev('window.__cafe.dialogue');
const ds = () => ev('window.__cafe.dialogueState');
const press = () => ev('window.__cafe.press(); true'); // one press, without going through an input device
const DOM_BOX = `(() => {
  const vis = (e) => e && !e.hidden && e.getBoundingClientRect().width > 0;
  const q = (s) => document.querySelector(s), txt = (s) => q(s).textContent;
  if (vis(q('.story-talk'))) return { kind: 'think', who: txt('.story-talk-who'), text: txt('.story-talk-typed') + txt('.story-talk-rest'), typed: txt('.story-talk-typed'), more: getComputedStyle(q('.story-talk-more')).visibility === 'visible' };
  if (vis(q('.story-thread')) && getComputedStyle(q('.story-thread')).visibility === 'visible') { // the message thread, placed over the raised phone
    const msgs = [...document.querySelectorAll('.story-thread .story-msg')].map((e) => ({ from: e.classList.contains('me') ? 'me' : 'them', text: e.textContent }));
    const last = msgs[msgs.length - 1];
    return { kind: 'phone', who: txt('.story-thread-name'), from: last.from, text: last.text, n: msgs.length, msgs };
  }
  if (vis(q('.cafe-bub.say'))) return { kind: 'say', text: txt('.cafe-bub.say .cafe-bub-t'), who: ${JSON.stringify(DLG.FRIEND)} };
  if (vis(q('.story-chapter'))) return { kind: 'title', text: txt('.story-chapter-title'), sub: txt('.story-chapter-sub') };
  return { kind: null };
})()`;
const box = () => ev(DOM_BOX);
const objText = () => ev(`(() => { const e = document.querySelector('.story-obj'); return e.hidden ? null : e.textContent; })()`);
// a phone line: the newest bubble carries its words on its sender's side, under the friend's name
const sameLine = (b, l) => b.kind === l.kind && b.text === l.text && (l.kind === 'say' ? b.who === l.who : l.kind === 'title' ? (b.sub || null) === (l.sub || null) : l.kind === 'phone' ? b.from === l.from && b.who === DLG.FRIEND : b.who === l.who);
const threadRect = () => rectOf('.story-thread');
// the toy font comes from the web: load its three weights before anything is measured
const loadFont = () => ev("Promise.all([...['500','600','700'].map((w) => document.fonts.load(w + ' 16px Fredoka')), document.fonts.load('700 16px \"Courier Prime\"')]).then(() => true).catch(() => false)");
// one press at the door walks in; the thread may still have messages to bring first, so up to five presses
const walkIn = async () => { for (let n = 0; n < 5 && (await beat()) !== 'enter'; n++) { await press(); await sleep(80); } };
const overlap = (a, b) => !!a && !!b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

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
  // the walk under test is the moving one: Chrome takes "reduce motion" from Windows, and Windows turns its animations off in a
  // Remote Desktop session, where the page then rightly opens paused with whole lines and every timing check below fails
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await cdp.send('Page.navigate', { url: URL });
  const ready = !!(await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('.story-ui') && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300));
  report(ready, 'page ready (story mode, webgl scene built)');
  if (!ready) return;
  await loadFont();
  await sleep(1000);

  // 1. opens on the street
  const s0 = await st();
  await sleep(1200);
  const s1 = await st();
  report(BEAT_IDS[s0.i] === 'street' && !s0.clicked && !s0.paused, `opens on street, unclicked, not paused (beat=${BEAT_IDS[s0.i]} clicked=${s0.clicked})`);
  report(s1.local > s0.local, `street clock advances (local ${s0.local.toFixed(2)} -> ${s1.local.toFixed(2)})`);

  // 2. a click on empty stage is a press: outside the door it only finishes the typing of the line on screen or closes it, and
  // never moves the walk; the next line opens by itself at its own time (so from here the clock runs, or no line would open)
  await parkAt('street');
  report((await box()).kind === null && (await objText()) === null, 'street, frozen at its start: no box yet, no objective');
  const L = SCRIPT.street.lines;
  const f0 = await st();
  await click(640, 200); await sleep(200);
  let c = await st(), b = await box(), v = await dv();
  report(c.clicked === true && BEAT_IDS[c.i] === 'street' && c.local === f0.local && b.kind === null && (await ds()).shown === null,
    `a click with no line on screen changes nothing: the beat stays street, no line opens (clicked is set; beat=${BEAT_IDS[c.i]} clicked=${c.clicked})`);
  await act({ type: 'jump', id: 'street' }); await act({ type: 'resume' });
  await waitFor(async () => (await box()).kind === 'title', 3000, 30);
  b = await box();
  report(sameLine(b, L[0]), `street on a running clock: the chapter card opens by itself (${JSON.stringify(b)})`);
  await click(640, 200); await waitFor(async () => (await box()).kind === null, 3000, 30);
  c = await st(); let sd = await ds();
  report(BEAT_IDS[c.i] === 'street' && sd.shown === null && sd.k === 1 && c.local < L[1].at, `click 1 closes the chapter card; the beat stays street and the clock goes on, the click does not open the next line (local ${c.local.toFixed(2)}, k ${sd.k})`);
  await waitFor(async () => !!(await ds()).shown, 5000, 30);
  c = await st(); b = await box();
  report(sameLine(b, L[1]) && c.local >= L[1].at && (await beat()) === 'street', `the first thought opens by itself at its own time (${L[1].at} s; local ${c.local.toFixed(2)} s): "${b.text}"`);
  await click(640, 200); await waitFor(async () => (await dv()).done, 3000, 30);
  b = await box(); sd = await ds();
  report(b.kind === 'think' && b.typed === L[1].text && b.more && sd.shown && sd.shown.k === 1 && (await beat()) === 'street', `click 2 finishes the typing and shows the move-on marker; the beat stays (typed "${b.typed}")`);
  await click(640, 200); await waitFor(async () => (await ds()).shown === null, 3000, 30);
  sd = await ds();
  report(sd.k === 2 && (await beat()) === 'street' && (await box()).kind === null, `click 3 closes the line; the beat stays and the second thought is not opened by the click (k ${sd.k})`);
  await waitFor(async () => !!(await ds()).shown, 5000, 30);
  c = await st(); b = await box();
  report(sameLine(b, L[2]) && c.local >= L[2].at && (await beat()) === 'street', `the second thought opens by itself at its own time (${L[2].at} s; local ${c.local.toFixed(2)} s): "${b.text}"`);
  await click(640, 200); await waitFor(async () => (await dv()).done, 3000, 30);
  b = await box();
  report(b.kind === 'think' && b.typed === L[2].text && b.more && (await beat()) === 'street', `click 4 finishes its typing; the beat stays (typed "${b.typed}")`);
  await click(640, 200); await waitFor(async () => (await ds()).shown === null, 3000, 30);
  report(L.length === 3 && (await beat()) === 'street' && (await ds()).k === 3, `click 5 closes it; the beat stays (got ${await beat()})`);
  await click(640, 200); await sleep(200);
  report((await beat()) === 'street', `click 6, no line left on street: the walk is not cut forward (got ${await beat()})`);
  await waitFor(async () => (await beat()) === 'wait', 9000, 60);
  report((await beat()) === 'wait' && (await st()).clicked === true, `the walk reaches the door by itself and stops there, also for a visitor who has clicked (got ${await beat()})`);
  await parkAt('wait');
  report((await objText()) === SCRIPT.wait.obj, `the objective follows the beat ("${await objText()}")`);
  // at the door (clock still frozen): one message per press on the phone, then the press with nothing left walks in
  const WL = SCRIPT.wait.lines, doorSeen = [];
  for (let k = 0; k < WL.length; k++) {
    await click(300, 430); await waitFor(async () => (await box()).n === k + 1, 3000, 40);
    b = await box();
    doorSeen.push(sameLine(b, WL[k]) && b.n === k + 1 && b.msgs.every((m, j) => m.text === WL[j].text && m.from === WL[j].from) && (await beat()) === 'wait');
  }
  report(doorSeen.length === 3 && doorSeen.every(Boolean), `at the door, presses 1 to 3 bring the three messages onto the phone, one each, theirs and mine on their own sides (${JSON.stringify((await box()).msgs)})`);
  await click(300, 430); await waitBeat('enter');
  report((await beat()) === 'enter' && !(await threadRect()), `press 4 at the door walks in and the thread is gone (got ${await beat()})`);
  // live clock: the line types by itself, then the hold ring fills, and Pause freezes it
  await act({ type: 'jump', id: 'sit-two' }); await act({ type: 'resume' });
  await waitFor(async () => (await dv()).kind === 'think', 4000, 30);
  const ty0 = (await dv()).typed.length; await sleep(300); const ty1 = (await dv()).typed.length;
  report(ty1 > ty0, `sit-two: the inner-voice line types by itself (${ty0} -> ${ty1} letters in 0.3 s)`);
  await waitFor(async () => (await dv()).ring > 0, 4000, 40);
  const ring0 = (await dv()).ring; await sleep(400); const ring1 = (await dv()).ring;
  await clickSel('.story-pause'); await waitFor(async () => (await st()).paused, 3000, 40);
  const ring2 = (await dv()).ring; await sleep(600); const ring3 = (await dv()).ring;
  const holdVar = parseFloat(await ev(`document.querySelector('.story-ui').style.getPropertyValue('--hold')`));
  report(ring1 > ring0 && ring3 === ring2 && Math.abs(holdVar - ring3) < 0.002, `the hold ring fills (${ring0.toFixed(2)} -> ${ring1.toFixed(2)}), Pause freezes it (${ring2.toFixed(3)} = ${ring3.toFixed(3)}), and the page draws it from that value (--hold ${holdVar})`);
  await clickSel('.story-pause'); await waitFor(async () => !(await st()).paused, 3000, 40);

  // 3. wait beat: the small "tap" hint
  await parkAt('wait'); // frozen; the door has no end of its own (see 8b)
  const cr = await waitRect('.story-tap');
  report(!!cr && cr.w > 0, 'on wait: the tap hint is visible');
  const tapFont = await ev(`parseFloat(getComputedStyle(document.querySelector('.story-tap')).fontSize)`);
  report(!!cr && cr.h >= 56 && cr.w >= 120 && tapFont >= 26, `on wait: the tap hint is large (${cr ? Math.round(cr.w) + ' x ' + Math.round(cr.h) : 'none'} px, letters ${tapFont} px)`);
  report((await box()).kind === null && !(await rectOf('.story-talk')), 'on wait, before any message: no thread and no talk box (the phone shows its feed)');
  await press(); await press(); await press(); // the three door messages
  await waitFor(async () => (await box()).n === 3, 3000, 40);
  const tr = await threadRect(), wr = await rectOf('.story-tap'), br = await rectOf('.story-ctrls'), or = await rectOf('.story-obj');
  const th = await ev(`(() => { const l = document.querySelector('.story-thread-list'), t = document.querySelector('.story-thread'); return { spill: l.scrollHeight - l.clientHeight, side: t.scrollWidth - t.clientWidth,
    font: Math.min(...[...t.querySelectorAll('.story-thread-name, .story-msg')].map((e) => parseFloat(getComputedStyle(e).fontSize))) }; })()`);
  report(sameLine(await box(), SCRIPT.wait.lines[2]) && !!tr && tr.w >= 150 && tr.x >= 0 && tr.y >= 0 && tr.x + tr.w <= 1280 && tr.y + tr.h <= 800, `on wait: the thread shows the three messages on the phone, inside the view (${tr ? [tr.x, tr.y, tr.w, tr.h].map(Math.round) : 'no thread'})`);
  report(th.spill <= 0 && th.side <= 0 && th.font >= 14, `on wait: the three messages fit the phone's thread area, type at least 14 px (spill ${th.spill} px, smallest type ${th.font} px)`);
  report(!!tr && !!wr && !overlap(tr, wr) && !overlap(tr, br) && !overlap(tr, or), 'on wait: the thread is clear of the tap hint, the control chips and the objective');
  // where the chat screen really is: its mesh's own corners through three's world matrices and Vector3.project (not hand.js's
  // threadRect, which placed the thread), the part above THREAD_FROM, as the rectangle inside the four projected corners
  const anchor = await ev(`(() => {
    const c = window.__cafe, cam = c.camera, V = cam.position.constructor, s = document.querySelector('.cafe-stage');
    let m = null;
    c.hand.group.traverse((o) => { if (o.isMesh && o.visible && o.material.map && o.geometry.type === 'PlaneGeometry') m = o; });
    if (!m) return null;
    cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const hx = m.geometry.parameters.width / 2, hy = m.geometry.parameters.height / 2, y0 = -hy + 2 * hy * ${HAND.THREAD_FROM};
    let left = -Infinity, right = Infinity, top = -Infinity, bottom = Infinity;
    for (const [x, y] of [[-hx, y0], [hx, y0], [-hx, hy], [hx, hy]]) {
      const p = m.localToWorld(new V(x, y, 0)).project(cam), px = (p.x * 0.5 + 0.5) * s.clientWidth, py = (-p.y * 0.5 + 0.5) * s.clientHeight;
      if (x < 0) left = Math.max(left, px); else right = Math.min(right, px);
      if (y > y0) top = Math.max(top, py); else bottom = Math.min(bottom, py);
    }
    return { x: left, y: top, w: right - left, h: bottom - top, raise: c.hand.raise };
  })()`);
  const near2 = (a, b) => Math.abs(a - b) <= 2;
  report(!!anchor && anchor.raise === 1 && !!tr && near2(anchor.x, tr.x) && near2(anchor.y, tr.y) && near2(anchor.w, tr.w) && near2(anchor.h, tr.h),
    `on wait: the thread sits on the 3D phone's chat screen, as three.js itself projects that mesh (mesh ${anchor ? [anchor.x, anchor.y, anchor.w, anchor.h].map(Math.round) : 'not found'}, thread ${tr ? [tr.x, tr.y, tr.w, tr.h].map(Math.round) : 'none'})`);
  // back from the café to the door on a running clock: the phone is down on its feed from the first frames, not left raised
  // by the earlier visit and gliding down (read two frames after the step back, before the first message is due)
  await unpark();
  await walkIn(); await waitBeat('enter'); await sleep(200);
  const again = await ev(`(() => { window.__cafe.storyAct({ type: 'prev' }); return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const c = window.__cafe; res({ i: c.story.i, local: c.story.local, raise: c.hand.raise, thread: c.dialogue.thread.length, mode: c.hand.mode }); }))); })()`);
  report(BEAT_IDS[again.i] === 'wait' && again.mode === 'phone' && again.local < 0.5 && again.raise === 0 && again.thread === 0, `back at the door after walking in: the phone is down on its feed at once (beat ${BEAT_IDS[again.i]}, ${again.local.toFixed(2)} s in, raise ${again.raise}, thread ${again.thread})`);
  await walkIn();
  report((await waitBeat('enter')) === 'enter', `a press at the door leads to enter (got ${await beat()})`);
  await unpark();

  // 4. wheel: down is a press (finishes the typing, then closes the line, never moves the walk outside the door); up goes back a beat
  await runToLine('sit-again'); await blur();
  await wheel(120); await sleep(100); await wheel(120); await waitFor(async () => (await dv()).done, 3000, 40); await sleep(300);
  await act({ type: 'pause' });
  const w2 = await ds(), wv = await dv();
  report((await beat()) === 'sit-again' && !!w2.shown && w2.shown.k === 0 && wv.done === true && wv.typed === wv.text, `two wheel events 100 ms apart -> one press: the typing is finished and the line is still up (beat ${await beat()}, shown ${JSON.stringify(w2.shown)})`);
  await sleep(700);
  await wheel(120); await waitFor(async () => (await ds()).shown === null, 3000, 40); await sleep(300);
  const w3 = await ds();
  report((await beat()) === 'sit-again' && w3.k === 1, `wheel down on the finished line closes it; the beat stays and the next line is not opened (beat ${await beat()}, k ${w3.k})`);
  await sleep(700);
  await wheel(-120); await waitBeat('coffee');
  report((await beat()) === 'coffee', `wheel up -> previous beat (got ${await beat()})`);

  // 5. keys, canvas not focused: Space, Enter and ArrowRight are presses: they finish the typing of the line on screen or close it, and never move the walk
  await runToLine('sit-again'); await blur();
  await key(' '); await waitFor(async () => (await dv()).done, 3000, 40);
  await act({ type: 'pause' }); // the finished line stays exactly as it is while the held keys are tried
  const kb = await box();
  report((await beat()) === 'sit-again' && sameLine(kb, SCRIPT['sit-again'].lines[0]) && kb.typed === kb.text, `Space finishes the typing of the line on screen, the beat stays (got ${await beat()}, "${kb.typed}")`);
  // a held key is one press: auto-repeat keydowns change nothing (the finished line is still up)
  const rep0 = JSON.stringify(await ds());
  for (const rk of [' ', 'Enter', 'ArrowRight']) {
    await key(rk, 0, true); await sleep(150);
    const nowS = await ds();
    report((await beat()) === 'sit-again' && !!nowS.shown && nowS.shown.k === JSON.parse(rep0).shown.k && nowS.k === JSON.parse(rep0).k,
      `a held ${rk === ' ' ? 'Space' : rk} (auto-repeat keydown) is not a press: the dialogue is unchanged (${JSON.stringify(nowS)})`);
  }
  await key('Enter'); await waitFor(async () => (await ds()).shown === null, 3000, 40);
  const ke = await ds();
  report((await beat()) === 'sit-again' && ke.k === 1, `Enter closes the finished line; the beat stays and the next line is not opened by the press (got ${await beat()}, k ${ke.k})`);
  await key('ArrowRight'); await sleep(200);
  report((await beat()) === 'sit-again' && JSON.stringify(await ds()) === JSON.stringify(ke), `ArrowRight with no line on screen changes nothing: same beat, same script (got ${await beat()})`);
  await act({ type: 'resume' }); await ev(`window.__cafe.story.local = ${SCRIPT['sit-again'].lines[1].at - 0.05}; true`);
  await waitFor(async () => { const o = await ds(); return !!o.shown && o.shown.k === 1; }, 3000, 30); // the second line opens by itself at its own time
  await key('ArrowRight'); await waitFor(async () => (await dv()).done, 3000, 40);
  const kr = await box();
  report((await beat()) === 'sit-again' && sameLine(kr, SCRIPT['sit-again'].lines[1]) && kr.typed === kr.text, `ArrowRight finishes the typing of the second line, the beat stays (got ${await beat()}, "${kr.typed}")`);
  await act({ type: 'pause' });
  // ArrowLeft goes back a beat and replays the lines of the beat it goes back to
  await parkAt('leave'); await key('ArrowLeft'); await waitBeat('sit-again'); await sleep(150);
  const back = await ds();
  report(back.beat === 'sit-again' && back.k === 0 && back.shown === null, `ArrowLeft goes back and that beat's lines start from the top (${JSON.stringify(back)})`);
  report((await beat()) === 'sit-again', `ArrowLeft -> prev (got ${await beat()})`);
  // with the canvas focused (a click on it focuses it when it is focusable) keys must still work
  await parkAt('leave');
  await ev(`(() => { const c = document.querySelector('canvas'); if (c) c.focus(); return document.activeElement && document.activeElement.tagName; })()`);
  await key('ArrowRight'); await sleep(300);
  console.log(`INFO ArrowRight with canvas focused: beat=${await beat()}`);

  // 5b. touch: a swipe up is a press except on a seated beat, a swipe down is nothing, a tap is a press everywhere
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await sleep(300);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const UP = [[640, 600], [640, 560], [640, 520], [640, 480]], DOWN = [[640, 480], [640, 520], [640, 560], [640, 600]];
  await parkAt('wait'); await blur();
  let t0s = await ds();
  await touch(UP); await sleep(300);
  let t1s = await ds();
  report((await beat()) === 'wait' && !same(t0s, t1s) && t1s.shown && t1s.shown.k === 0, `5b a: on the door a swipe up of 120 px is one press (script ${JSON.stringify(t0s)} -> ${JSON.stringify(t1s)})`);
  await touch(DOWN); await sleep(300);
  let t2s = await ds();
  report((await beat()) === 'wait' && same(t1s, t2s), `5b b: on the door a swipe down of 120 px changes nothing (beat ${await beat()}, script ${JSON.stringify(t2s)})`);
  await parkAt('sit-two'); await blur();
  t0s = await ds();
  await touch(UP); await sleep(300);
  t1s = await ds();
  report((await beat()) === 'sit-two' && same(t0s, t1s), `5b c1: on sit-two a vertical swipe up of 120 px changes neither the beat nor the script (beat ${await beat()}, script ${JSON.stringify(t1s)})`);
  await runToLine('sit-two'); await blur(); // a tap needs a line on screen: the first one opens by itself at 0.5 s
  t0s = await dv();
  await touch([[640, 400]]); await waitFor(async () => (await dv()).done, 3000, 40);
  await act({ type: 'pause' });
  t2s = await ds(); const t2v = await dv();
  report((await beat()) === 'sit-two' && !!t2s.shown && t2s.shown.k === 0 && t0s.done === false && t2v.done && t2v.typed === t2v.text, `5b c2: on sit-two a tap is still a press: it finishes the typing of the line on screen and the beat stays (script ${JSON.stringify(t2s)})`);
  await touch([[500, 400], [560, 404], [620, 408], [650, 410]]); await sleep(300);
  const t3s = await ds();
  report((await beat()) === 'sit-two' && same(t2s, t3s), `5b d: on sit-two a sideways drag of 150 px changes neither the beat nor the script (beat ${await beat()}, script ${JSON.stringify(t3s)})`);
  await runToLine('street'); await blur(); // the title card is the first line: a swipe up outside the seat is a press, it closes the card and does not cut the walk
  const e0 = await st();
  await touch(UP); await waitFor(async () => (await ds()).shown === null, 3000, 40); await sleep(200);
  const e1 = await st(), e1s = await ds();
  report((await beat()) === 'street' && e1s.k === 1 && e1.local < e0.local + 1.5, `5b e: on street a swipe up of 120 px closes the chapter card; the beat stays street and the walk is not cut forward (local ${e0.local.toFixed(2)} -> ${e1.local.toFixed(2)}, script ${JSON.stringify(e1s)})`);
  await act({ type: 'pause' });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await sleep(300);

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
  const n = DLG.scriptNumbers(JSON.parse(readFileSync(path.join(ROOT, `web/clips/${CLIP_NAME}.json`), 'utf8')));
  const rows = await ev(`Array.from(document.querySelectorAll('.story-end .story-slip-row:not(.story-slip-right)')).map((e) => e.textContent)`);
  report(rows.length === 2 && rows[0].endsWith(`${n.two}%`) && rows[1].endsWith(`${n.one}%`), `end: the "found" rows end with the clip numbers (${JSON.stringify(rows)})`);
  const rrows = await ev(`Array.from(document.querySelectorAll('.story-end .story-slip-right')).map((e) => e.textContent)`);
  report(rrows.length === 2 && rrows[0].endsWith(`${n.twoRight}%`) && rrows[1].endsWith(`${n.oneRight}%`), `end: the "guesses that were right" rows end with the clip numbers (${JSON.stringify(rrows)})`);
  const bars = await ev(`Array.from(document.querySelectorAll('.story-end .story-slip-bar > span')).map((e) => e.style.width)`);
  report(bars.length === 4 && bars[0] === `${n.two}%` && bars[1] === `${n.one}%` && bars[2] === `${n.twoRight}%` && bars[3] === `${n.oneRight}%`, `end: the four bars are as wide as the numbers (${JSON.stringify(bars)})`);
  const links = await ev(`Array.from(document.querySelectorAll('.story-end-links a')).map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel])`);
  report(links.length === 1 && links[0][1] === 'https://github.com/JohnFok119/second-ear' && links[0][2] === '_blank' && /noopener/.test(links[0][3]), `end: one link, to the code (${JSON.stringify(links)})`);
  report((await box()).kind === null && (await objText()) === null, 'end: no script box and no objective');
  report(!!(await rectOf('.story-pause')) && (await ev(`document.querySelectorAll('.story-dot').length`)) === 0 && (await ev(`document.querySelectorAll('.story-continue').length`)) === 0, 'end: Pause stays, no dots');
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
  await waitBeat('wait'); await sleep(1500);
  report((await beat()) === 'wait' && (await st()).clicked === true, `walking in again, the walk stops at the door too (got ${await beat()})`);
  await act({ type: 'pause' });

  // 8. phone
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await sleep(800);
  await runToLine('sit-again');
  await touch([[195, 500]]); await waitFor(async () => (await dv()).done, 3000, 40);
  await act({ type: 'pause' });
  report((await beat()) === 'sit-again' && (await box()).kind === 'think' && (await box()).typed === (await box()).text, `phone: a tap is a press, it finishes the typing of the line on screen and the beat stays (beat ${await beat()})`);
  await parkAt('sit-again');
  await touch([[195, 600], [195, 560], [195, 520], [195, 480]]); await sleep(300);
  report((await beat()) === 'sit-again' && (await ds()).shown === null, `phone: a vertical swipe up on a seat beat is the head turn, not a press (beat ${await beat()})`);
  await runToLine('leave'); // the friend's "Bye!" is the one line of leave
  await touch([[195, 600], [195, 560], [195, 520], [195, 480]]); await sleep(300);
  const sl = await ds();
  report((await beat()) === 'leave' && sl.shown === null && sl.k === 1, `phone: swipe up closes the "Bye!" and does not move the walk: same beat, no next beat (got ${await beat()}, script ${JSON.stringify(sl)})`);
  await touch([[195, 600], [195, 560], [195, 520], [195, 480]]); await sleep(300);
  report((await beat()) === 'leave', `phone: swipe up with no line left on leave does not cut the walk forward (got ${await beat()})`);
  await act({ type: 'pause' });
  await parkAt('sit-mine');
  await touch([[80, 400], [130, 404], [200, 408], [280, 410]]); await sleep(300);
  report((await beat()) === 'sit-mine' && (await ds()).shown === null, `phone: horizontal drag on a seat beat is not a press: same beat, no line opened (got ${await beat()})`);
  await touch([[195, 300], [195, 360], [195, 420]]); await sleep(300);
  report((await beat()) === 'sit-mine' && (await ds()).shown === null, `phone: vertical swipe down is nothing: same beat, no line opened (got ${await beat()})`);
  const sw = await ev('document.documentElement.scrollWidth');
  report(sw <= 390, `scrollWidth ${sw} <= 390`);
  const vw = await ev('innerWidth');
  report(vw === 390, `layout viewport is 390 wide (innerWidth ${vw})`);

  // every beat, and on it every line of the script (opened by presses on the frozen clock): on screen, readable, clear of the chips
  // and of each other. Run on the phone (390 wide, touch) and on the desktop (1280 wide).
  // Open line k of the beat we are parked on. At the door a press brings the next message. Elsewhere the line opens by itself at its
  // own `at`: close the line before it with a press, let the clock run just long enough (set local to the `at`), hold it again, and
  // finish the typing of a think line with one press.
  const showLine = async (id, k) => {
    if (id === 'wait') { await press(); return; }
    const line = SCRIPT[id].lines[k];
    for (let n = 0; n < 3 && (await ds()).shown; n++) await press();
    await ev(`window.__cafe.storyAct({ type: 'resume' }); window.__cafe.story.local = ${line.at}; true`);
    await waitFor(async () => { const o = await ds(); return !!o.shown && o.shown.k === k; }, 3000, 20);
    await act({ type: 'pause' });
    if (line.kind === 'think') await press();
  };
  const sweep = async (label, maxRows) => {
    for (const id of BEAT_IDS) {
      await parkAt(id);
      if (id === 'end') await ev(`window.__cafe.story.local = 2; true`); // past the card delay
      await sleep(900); // the end card fades in over 600 ms
      const lines = SCRIPT[id].lines;
      for (let k = -1; k < lines.length; k++) { // k = -1: the beat before any line
        if (k < 0 && lines.length) continue;
        if (k >= 0) { await showLine(id, k); await sleep(350); } // open line k (a think line is also finished by one press)
        const tag = k < 0 ? `${label} ${id}` : `${label} ${id} line ${k + 1}`;
        if (k >= 0) { const shown = await box(); report(sameLine(shown, lines[k]) && (await beat()) === id, `${tag}: the screen shows "${lines[k].text.slice(0, 40)}" (${shown.kind})`); }
        const info = await ev(`(() => {
          const W = innerWidth, H = innerHeight, bad = [], small = [], hit = [];
          // the caption chip slides above the talk box over 0.2 s; on the frozen clock headless Chrome can stop drawing frames mid-slide,
          // so the slide is finished here and the resting layout is what gets measured
          { const cb = document.querySelector('.cafe-bottom'); if (cb && cb.getAnimations) for (const an of cb.getAnimations()) { try { an.finish(); } catch { /* endless */ } } }
          const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
          const all = (sel) => [...document.querySelectorAll(sel)].filter(vis);
          const rc = (e) => e.getBoundingClientRect();
          for (const e of all('.cafe-bub.say, .story-talk, .story-talk-face, .story-thread, .story-msg, .story-chapter-title, .story-chapter-sub, .story-obj, .story-tap, .story-end, .story-end-slip, .story-end-links, .story-end-links a, .story-again, .story-btn, .story-ctrls, .story-bar, .cafe-em, .cafe-caption')) {
            const r = rc(e);
            if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) bad.push(e.className + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
          }
          for (const e of all('.story-talk-who, .story-talk-text, .story-thread-name, .story-msg, .story-chapter-title, .story-chapter-sub, .story-obj, .story-tap, .story-end-links a, .story-again, .story-btn, .story-slip-row, .story-slip em, .story-slip-head, .cafe-em-n, .cafe-caption, .cafe-hint')) {
            if (parseFloat(getComputedStyle(e).fontSize) < 14) small.push(e.className + ' ' + getComputedStyle(e).fontSize);
          }
          const talkEl = document.querySelector('.story-talk'), text = document.querySelector('.story-talk-text'), who = document.querySelector('.story-talk-who');
          const talkUp = !!talkEl && vis(talkEl);
          const talk = talkUp ? rc(talkEl) : null;
          if (talk && who && vis(who)) { const w = rc(who); talk.top = Math.min(talk.top, w.top); } // the "Me" tab sits on the top edge
          const over = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const check = (name, A, sels) => { // every visible A against every visible element of the selectors
            for (const sel of sels) for (const e of all(sel)) for (const a of A) if (over(a, rc(e))) hit.push(name + ' over ' + sel + (e.textContent ? ' "' + e.textContent.trim().slice(0, 16) + '"' : '') + ' (top/bottom ' + [a.top, a.bottom, rc(e).top, rc(e).bottom].map(Math.round).join(' ') + ')');
          };
          const one = (sel) => all(sel).map(rc);
          if (talk) check('talk box', [talk], ['.cafe-bub.edge', '.cafe-mark-chip', '.cafe-em', '.story-ctrls', '.story-obj', '.cafe-caption', '.cafe-hint', '.story-tap']);
          check('ear meters', one('.cafe-em'), ['.story-obj', '.story-ctrls', '.story-tap']);
          check('objective', one('.story-obj'), ['.story-ctrls']);
          const thread = document.querySelector('.story-thread'), list = document.querySelector('.story-thread-list');
          if (thread && vis(thread)) { // the message thread on the phone: clear of everything else on screen, and its messages fit
            check('thread', [rc(thread)], ['.story-tap', '.story-ctrls', '.story-obj', '.story-talk', '.cafe-em']);
            if (list.scrollHeight > list.clientHeight || thread.scrollWidth > thread.clientWidth) hit.push('the messages do not fit the thread area');
            if (rc(thread).width < 150) hit.push('thread only ' + Math.round(rc(thread).width) + ' px wide');
          }
          const edges = all('.cafe-bub.edge'); // pinned bubbles: none on top of another, none squeezed into a narrow column
          for (let x = 0; x < edges.length; x++) {
            const ra = rc(edges[x]), tx = edges[x].querySelector('.cafe-bub-t'), words = tx ? tx.textContent.trim() : '';
            if (ra.width < 96 && words.length > 12) hit.push('pinned bubble only ' + Math.round(ra.width) + ' px wide: "' + words.slice(0, 20) + '"');
            for (let y = x + 1; y < edges.length; y++) if (over(ra, rc(edges[y]))) hit.push('pinned bubbles overlap each other (' + edges[x].dataset.talker + ', ' + edges[y].dataset.talker + ')');
          }
          if (talkUp && window.__cafe.hand.mode !== 'none') hit.push('the hand (' + window.__cafe.hand.mode + ') is up with the talk box');
          const rows = talkUp ? Math.round(rc(text).height / parseFloat(getComputedStyle(text).lineHeight)) : 0;
          const ch = document.querySelector('.story-chapter');
          const cine = ch && vis(ch) ? { cine: ch.classList.contains('cine'), ears: all('.story-chapter-art .story-art-ear > svg:not(.cafe-em-x)').length, text: document.querySelector('.cafe-stage').innerText } : null;
          return { bad, small, hit, rows, cine };
        })()`);
        report(info.bad.length === 0, `${tag}: story UI inside the viewport${info.bad.length ? ' :: ' + info.bad.join('; ') : ''}`);
        report(info.small.length === 0, `${tag}: story text >= 14 px${info.small.length ? ' :: ' + info.small.join('; ') : ''}`);
        report(info.hit.length === 0, `${tag}: nothing overlaps (talk box, chips, objective, meters, tap hint, thread, hand) and the thread's messages fit${info.hit.length ? ' :: ' + info.hit.join('; ') : ''}`);
        if (k >= 0 && lines[k].kind === 'think') report(info.rows >= 1 && info.rows <= maxRows, `${tag}: the talk box holds the line in ${info.rows} rows at ${label === 'phone' ? 390 : 1280} px (at most ${maxRows})`);
        if (k >= 0 && lines[k].art === 'ears') report(!!info.cine && info.cine.cine && info.cine.ears === 2 && !/Left ear: off/.test(info.cine.text), `${tag}: the switch card is cinema bars with two ear icons and no "Left ear: off" (${JSON.stringify({ cine: info.cine && info.cine.cine, ears: info.cine && info.cine.ears })})`);
      }
    }
  };
  await sweep('phone', 4);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await sleep(800);
  await sweep('desktop', 2);
  { // two voices pinned on one side at once (sit-mine, clip 39 s): the bubbles stack, none on top of another
    await parkAt('sit-mine'); await ev(`window.__cafe.story.local = 6; true`); await sleep(300);
    const pb = await ev(`(() => [...document.querySelectorAll('.cafe-bub.edge')].filter((e) => !e.hidden && e.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect();
      return { talker: e.dataset.talker, side: e.classList.contains('edge-l') ? 'l' : 'r', x: r.x, y: r.y, w: r.width, h: r.height, label: e.querySelector('.cafe-bub-l').textContent }; }))()`);
    const sideCount = (sd) => pb.filter((b) => b.side === sd).length;
    let clash = 0;
    for (let x = 0; x < pb.length; x++) for (let y = x + 1; y < pb.length; y++) if (overlap(pb[x], pb[y])) clash++;
    console.log('INFO probe sit-mine local 6, 1280x800: ' + JSON.stringify(pb.map((b) => [b.talker, b.side, b.label, Math.round(b.y), Math.round(b.w)])));
    report(Math.max(sideCount('l'), sideCount('r')) >= 2 && clash === 0, `sit-mine at 6 s: at least two pinned bubbles on one side and none overlaps (left ${sideCount('l')}, right ${sideCount('r')}, overlaps ${clash})`);
  }

  // 8b. the door waits: untouched and unclicked, the walk shows the street lines and the three messages, then stands at the door
  // with the feed on the phone. One press there (a real click) starts the sound and the rest plays by itself, 74 s to the end
  // card (real time, so this step alone takes a minute and three quarters)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.send('Page.navigate', { url: URL });
  await sleep(500);
  await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('.story-ui') && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300);
  await loadFont();
  const seen = [], opened = [], domBad = [], objs = {}, onScreen = new Set();
  let inviteOnWait = null, sawTap = false, clickedEarly = false, lastLine = null, endCard = false, endWall = null;
  // the glide of the phone is watched inside the page, on every frame (sampling it from here could miss its 0.35 s)
  await ev(`(() => { window.__raise = { mid: 0, max: 0 }; const f = () => { const h = window.__cafe && window.__cafe.hand; if (h) { const r = h.raise; if (r > 0 && r < 1) window.__raise.mid++; window.__raise.max = Math.max(window.__raise.max, r); } requestAnimationFrame(f); }; requestAnimationFrame(f); return true; })()`);
  // one sample of the story, the script and the screen; a phone message counts as on screen once the raised phone carries it
  // (the thread appears when the phone is up, about a third of a second after the message opens)
  const sample = async () => {
    const s = await ev(`(() => { const s = window.__cafe.story, v = window.__cafe.dialogue, o = document.querySelector('.story-obj'); return { i: s.i, local: s.local, clicked: s.clicked, kind: v.kind, k: v.k, thread: v.thread.length, raise: window.__cafe.hand.raise, obj: o.hidden ? null : o.textContent, box: ${DOM_BOX} }; })()`);
    const id = BEAT_IDS[s.i];
    if (seen[seen.length - 1] !== id) { seen.push(id); objs[id] = s.obj; }
    const lineKey = s.kind ? `${id}#${s.k}` : null;
    if (lineKey && lineKey !== lastLine) {
      opened.push(lineKey);
      if (s.kind !== 'phone' && !sameLine(s.box, SCRIPT[id].lines[s.k])) domBad.push(`${lineKey}: screen shows ${JSON.stringify(s.box)}`);
    }
    if (lineKey && s.kind === 'phone' && sameLine(s.box, SCRIPT[id].lines[s.k]) && s.box.n === s.k + 1 && s.raise === 1) onScreen.add(lineKey);
    lastLine = lineKey;
    return { ...s, id };
  };
  const tStart = Date.now();
  let s = null;
  while (Date.now() - tStart < 24000) { // 10 s of street, then 14 s at the door: twice the 7.5 s the thread takes
    s = await sample();
    if (s.clicked) clickedEarly = true;
    if (s.id === 'wait' && inviteOnWait === null) {
      inviteOnWait = await ev(`(() => { const b = document.querySelector('.story-sound'); const r = b.getBoundingClientRect(); return { text: b.textContent, shown: r.width > 0 && !b.hidden, filled: getComputedStyle(b).backgroundColor }; })()`);
      sawTap = !!(await rectOf('.story-tap'));
    }
    await sleep(80);
  }
  const allLines = BEAT_IDS.flatMap((id) => SCRIPT[id].lines.map((l, k) => `${id}#${k}`));
  const doorLines = allLines.filter((x) => /^(street|wait)#/.test(x)), waitLines = allLines.filter((x) => x.startsWith('wait#'));
  report(seen.join() === 'street,wait' && s.id === 'wait' && s.local > 10, `untouched and unclicked: the walk reaches the door and stands there (saw ${seen.join(',')}; ${s.local.toFixed(1)} s at the door so far)`);
  report(opened.join() === doorLines.join(), `untouched: the street lines and the three door messages show once, in order (${opened.join(' ')})`);
  const glide = await ev('window.__raise');
  report(waitLines.every((x) => onScreen.has(x)) && glide.max === 1 && glide.mid >= 4, `untouched: each message is on the raised phone, its sender's side, under "${DLG.FRIEND}" (${[...onScreen].join(' ')}); the phone glides up and down (${glide.mid} frames mid way)`);
  report(s.kind === null && s.thread === 0 && s.box.kind === null && s.raise === 0, `untouched: after the messages the phone is back down on its feed (thread ${s.thread}, raise ${s.raise})`);
  report(!clickedEarly, 'untouched: clicked is never set (no click, no sound)');
  report(!!inviteOnWait && inviteOnWait.shown && inviteOnWait.text === 'Turn sound on' && /255, 207, 90/.test(inviteOnWait.filled), `unclicked on wait: the Sound button reads "Turn sound on" in the filled gold style (${JSON.stringify(inviteOnWait)})`);
  report(sawTap, 'unclicked on wait: the tap hint is there');
  // the one press of the visit: a real click on empty stage at the door
  await click(300, 430);
  const pressWall = Date.now();
  await waitBeat('enter');
  const soundOk = !!(await waitFor(() => ev(`!!(window.__cafe.audio && window.__cafe.audio.playing())`), 8000, 100));
  const chip = await ev(`(() => { const b = document.querySelector('.story-sound'); return { text: b.textContent, invite: b.classList.contains('story-sound-invite') }; })()`);
  report((await st()).clicked && soundOk && !chip.invite && chip.text === 'Sound: on', `the press at the door walks in and starts the sound (clicked ${(await st()).clicked}, audio playing ${soundOk}, chip "${chip.text}")`);
  while (Date.now() - pressWall < 95000) {
    s = await sample();
    if (s.id === 'end') {
      if (endWall === null) endWall = Date.now();
      if (await rectOf('.story-end')) { endCard = true; break; }
    }
    await sleep(100);
  }
  report(seen.join() === BEAT_IDS.join(), `after the one press: every beat by itself (saw ${seen.join(',')})`);
  report(opened.join() === allLines.join(), `one press at the door: every line of the script shows once, in order (${opened.length} of ${allLines.length}: ${opened.join(' ')})`);
  report(domBad.length === 0, `each line is on screen in its own box with its words${domBad.length ? ' :: ' + domBad.join('; ') : ''}`);
  report(BEAT_IDS.every((id) => objs[id] === SCRIPT[id].obj), `the objective line matches the script on every beat (${JSON.stringify(objs)})`);
  const took = endWall ? (endWall - pressWall) / 1000 : NaN;
  report(endCard && took >= 74 - 1.5 && took <= 74 + 4, `one press at the door: the walk reaches the end and its card by itself, ${took.toFixed(1)} s after the press (74 s of café clip)`);

  // 8c. direction words follow the head: left talker (az +90) speaking at sit-two u 0.3 (clip 13.9 s), head yaw 0 / 90 / 180 / 270
  const WANT = { 0: 'on your left', 90: 'ahead', 180: 'on your right', 270: 'behind you' }; // source az 90 minus head yaw
  const WANT_LAUGH = { 0: 'behind you', 90: 'on your left', 180: 'ahead', 270: 'behind you' }; // laugh_behind az 159.6
  for (const yaw of [0, 90, 180, 270]) {
    await cdp.send('Page.navigate', { url: URL + `&beat=sit-two&u=0.3&still=1&yaw=${yaw}` });
    await sleep(500);
    await waitFor(() => ev(`!!(window.__cafe && window.__cafe.camera && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300);
    await loadFont();
    await sleep(500);
    const r = await ev(`(async () => {
      const md = await import('./cafe/marks-data.js'), hd = await import('./cafe/hearing-data.js');
      const clip = await (await fetch('clips/${CLIP_NAME}.json')).json(), scene = await (await fetch('scenes/${SCENE}.json')).json();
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

  // 9. sound in a real browser: index.html live story, a press at the wait beat, then 20 s of café sound
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.send('Page.navigate', { url: URL.replace('cafe.html?story=1', 'index.html') });
  await sleep(500);
  const ready2 = !!(await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300));
  report(ready2, 'index.html live: story ready');
  await loadFont();
  const contShown = !!(await waitFor(async () => !!(await rectOf('.story-tap')), 20000, 100));
  report(contShown, 'index.html live: the tap hint shows at the wait beat');
  for (let n = 0; n < 5 && (await beat()) !== 'enter'; n++) { await click(300, 430); await sleep(150); } // the door brings its messages one press at a time, then walks in
  await waitBeat('enter');
  await sleep(1500);
  const aud = () => ev(`(() => { const a = window.__cafe.audio, s = window.__cafe.story; return { has: !!a, playing: !!(a && a.playing()), time: a ? a.time() : null, i: s.i, local: s.local }; })()`);
  const clipStarts = [null, null, 0, 7, 30, 33, 48, 60, 66.5, null]; // story.js BEATS clipStart per beat (street, wait and end have no café clip)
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
  report(res.some((n) => /clips\/street\.mp3/.test(n)) && res.some((n) => n.includes(`clips/${CLIP_NAME}.mp3`)) && res.some((n) => /clips\/tune\.mp3/.test(n)), 'index.html live: street, tune and café audio files all three loaded');
  const tuneState = await ev(`(() => { const m = window.__cafe.music; return { has: !!m, playing: !!(m && m.playing()) }; })()`);
  report(tuneState.has && tuneState.playing, `index.html live: the tune (window.__cafe.music) exists and is playing once the café sound runs (has ${tuneState.has}, playing ${tuneState.playing})`);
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

  // 10. no WebGL: the fallback page lists the script's lines as numbered steps under the still image
  await cdp.send('Page.navigate', { url: URL + '&nowebgl=1' });
  await sleep(500);
  const ready3 = !!(await waitFor(() => ev(`!!(document.querySelector('[data-cafe-fallback="1"]') && document.querySelector('.story-steps-list li'))`), 45000, 300));
  report(ready3, 'no WebGL: the page marks itself as the fallback and shows the steps list');
  if (ready3) {
    const got = await ev(`Array.from(document.querySelectorAll('.story-steps-list li')).map((e) => e.textContent)`);
    const want = BEAT_IDS.flatMap((id) => SCRIPT[id].lines.filter((l) => l.kind !== 'title').map((l) => (l.kind === 'phone' || l.kind === 'say' ? `${l.who}: ${l.text}` : l.text)));
    report(got.length === want.length && got.every((t, k) => t === want[k]), `no WebGL: the steps list is every script line that is not a title, in order, phone and say as "Name: text" (${got.length} of ${want.length})`);
    const rsent = DLG.resultText(DLG.scriptNumbers(CLIP));
    const rcount = await ev(`document.body.innerText.split(${JSON.stringify(rsent)}).length - 1`);
    report(rcount === 1, `no WebGL: the result sentence "${rsent}" is printed exactly once on the page (${rcount})`);
    report(!!(await ev(`!!document.querySelector('.cafe-fallback')`)), 'no WebGL: the still image .cafe-fallback is there');
  }


  // 11. access: WCAG 2.2 target size (2.5.8), focus visible (2.4.7), no keyboard trap (2.1.2), Pause stops timed content (2.2.1, 2.2.2)
  // the visible controls inside .cafe-root: not hidden, has a box, not visibility:hidden, not pointer-events:none
  const ctrlsExpr = (focusable) => `(() => [...document.querySelectorAll('.cafe-root button, .cafe-root a[href], .cafe-root [role="button"]')].filter((e) => {
    if (${focusable} && e.disabled) return false; // a disabled button (the ear chip off a seat beat) cannot take focus or a click, so Tab skips it by design
    if (e.hidden || e.closest('[hidden]') || e.getClientRects().length === 0) return false;
    const c = getComputedStyle(e); return c.visibility !== 'hidden' && c.pointerEvents !== 'none';
  }))()`;
  const CTRLS = ctrlsExpr(false), TABCTRLS = ctrlsExpr(true);
  const ctrlList = (focusable = false) => ev(`(() => { const all = ${focusable ? TABCTRLS : CTRLS}; return all.map((e) => { const r = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase(), cls: typeof e.className === 'string' ? e.className : '', text: (e.textContent || '').trim().slice(0, 30), w: r.width, h: r.height }; }); })()`);
  const SIZES = { '1280 x 800': [1280, 800, false], '390 x 844': [390, 844, true] };
  const setSize = async (name) => {
    const [w, h, mobile] = SIZES[name];
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await sleep(600);
  };
  const freshStory = async () => {
    await cdp.send('Page.navigate', { url: URL });
    await sleep(500);
    const ok = !!(await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('.story-ui') && document.querySelector('[data-cafe-ready="1"]'))`), 45000, 300));
    if (ok) { await loadFont(); await sleep(800); }
    return ok;
  };
  // each state: park there with the clock frozen, then the page shows what it shows
  const goState = async (state) => {
    if (state === 'door') { await parkAt('wait'); }
    else if (state === 'seated') { await parkAt('sit-two'); }
    else { await parkAt('end'); await act({ type: 'resume' }); await waitRect('.story-end'); await sleep(300); await act({ type: 'pause' }); }
    await sleep(500);
    await blur();
  };
  await setSize('1280 x 800');
  const ready11 = await freshStory();
  report(ready11, 'access: page ready');
  if (ready11) {
    // a. target size
    for (const size of Object.keys(SIZES)) {
      await setSize(size);
      for (const state of ['door', 'seated', 'end']) {
        await goState(state);
        const list = await ctrlList();
        const bad = list.filter((c) => c.w < 24 || c.h < 24);
        const min = list.reduce((m, c) => (Math.min(c.w, c.h) < Math.min(m.w, m.h) ? c : m), list[0] || { w: 0, h: 0 });
        if (bad.length === 0 && list.length > 0) report(true, `access: target size at ${size}, ${state}: ${list.length} controls, smallest ${min.w.toFixed(1)} x ${min.h.toFixed(1)}`);
        else if (list.length === 0) report(false, `access: target size at ${size}, ${state}: no visible control found`);
        for (const c of bad) report(false, `access: target size at ${size}, ${state}: ${c.tag}.${c.cls} "${c.text}" is ${c.w.toFixed(1)} x ${c.h.toFixed(1)} (needs 24 x 24)`);
      }
    }
    await setSize('1280 x 800');
    // b and c. real Tab presses: focus ring on every control, every control reached, no trap, Tab is not a press
    const active = () => ev(`(() => { const a = document.activeElement; if (!a || a === document.body) return { id: 'body' }; const c = getComputedStyle(a); const all = ${TABCTRLS}; const k = all.indexOf(a); return { id: k >= 0 ? 'c' + k : 'other:' + a.tagName + '.' + a.className, ctrl: k >= 0, outlineStyle: c.outlineStyle, outlineWidth: c.outlineWidth, text: (a.textContent || '').trim().slice(0, 20) }; })()`);
    for (const state of ['seated', 'end']) {
      await goState(state);
      const listed = await ctrlList(true), total = listed.length;
      const b0 = await st(), d0 = await ds();
      const reached = new Set(), noRing = [], trapped = [];
      let prev = 'body';
      for (let n = 0; n < 40; n++) {
        await key('Tab'); await sleep(60);
        const a = await active();
        if (a.id === prev && a.id !== 'body') trapped.push(a.id);
        if (a.ctrl) {
          reached.add(a.id);
          if (a.outlineStyle === 'none' || !(parseFloat(a.outlineWidth) >= 2)) noRing.push(`${a.id} "${a.text}" outline ${a.outlineStyle} ${a.outlineWidth}`);
        }
        prev = a.id;
        if (reached.size === total && n >= total + 1) break;
      }
      const b1 = await st(), d1 = await ds();
      report(noRing.length === 0 && reached.size > 0, `access: focus visible on ${state}: ${reached.size} controls reached by Tab, each with an outline >= 2 px${noRing.length ? ' :: ' + noRing.join(' | ') : ''}`);
      report(reached.size === total, `access: Tab reaches every visible control on ${state} (${reached.size} of ${total})${reached.size < total ? ' :: missed ' + listed.filter((c, k) => !reached.has('c' + k)).map((c) => `${c.tag}.${c.cls} "${c.text}"`).join(' | ') : ''}`);
      report(trapped.length === 0, `access: no keyboard trap on ${state} (no element held focus over two Tab presses${trapped.length ? ' :: ' + trapped.join(',') : ''})`);
      report(b1.i === b0.i && JSON.stringify(d1) === JSON.stringify(d0), `access: Tab is not a press on ${state} (beat ${BEAT_IDS[b0.i]} -> ${BEAT_IDS[b1.i]}, dialogue ${JSON.stringify(d0)} -> ${JSON.stringify(d1)})`);
      const before = await active();
      await key('Tab', 8); await sleep(80);
      const after = await active();
      report(before.id !== after.id, `access: Shift+Tab moves focus to a different element on ${state} (${before.id} -> ${after.id})`);
      await blur();
    }
    // d. Pause stops timed content
    await parkAt('leave'); await act({ type: 'click' }); await act({ type: 'resume' }); // clicked: an untouched walk stands at the door
    await ev(`window.__cafe.story.local = 1.0; true`);
    await clickSel('.story-pause'); await waitFor(async () => (await st()).paused, 3000, 40);
    await sleep(400);
    report((await box()).kind === 'say', 'access: on leave, paused, the "Bye!" bubble is up');
    const l0 = await st();
    await sleep(3000);
    const l1 = await st();
    report((await box()).kind === 'say' && l1.i === l0.i && l1.local === l0.local, `access: paused for 3 s (SAY_HOLD_S ${DLG.SAY_HOLD_S}), the bubble is still up and the beat and time have not moved (beat ${BEAT_IDS[l1.i]}, local ${l0.local.toFixed(2)} -> ${l1.local.toFixed(2)})`);
    await clickSel('.story-pause'); await waitFor(async () => !(await st()).paused, 3000, 40); // the real Play: the page's own clock runs again (storyAct alone does not restart it)
    await act({ type: 'pause' });
  }
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // 12. Pause holds the street's clock: the people and cars outside follow it, so a jump of that clock is a jump on screen
  {
    await parkAt('street'); await act({ type: 'click' }); await act({ type: 'resume' });
    await clickSel('.story-pause'); await waitFor(async () => (await st()).paused, 3000, 40);
    await clickSel('.story-pause'); await waitFor(async () => !(await st()).paused, 3000, 40); // the real Play: the page's own clock runs
    await sleep(1500);
    const tvRun = await ev('window.__cafe.getStreetT()');
    await clickSel('.story-pause'); await waitFor(async () => (await st()).paused, 3000, 40);
    await sleep(300);
    const tv1 = await ev('window.__cafe.getStreetT()');
    await sleep(1200);
    const tv2 = await ev('window.__cafe.getStreetT()');
    report(tvRun > 1 && tv1 >= tvRun && tv1 - tvRun < 0.6 && tv2 === tv1, `pause: the street clock stops where it was and holds (running ${tvRun.toFixed(2)} s, paused ${tv1.toFixed(2)} s, 1.2 s later ${tv2.toFixed(2)} s)`);
    await clickSel('.story-pause'); await waitFor(async () => !(await st()).paused, 3000, 40);
    await sleep(700);
    const tv3 = await ev('window.__cafe.getStreetT()');
    report(tv3 > tv1 && tv3 - tv1 < 2, `pause: on Play the street clock carries on from there (${tv1.toFixed(2)} -> ${tv3.toFixed(2)} s)`);
    await act({ type: 'pause' });
  }

  // 13. loading (the real page, index.html, on a slow line): from the first paint to the first frame there is a loading card and
  // no café control, no button; then the walk plays by itself
  {
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: 300 * 1024, uploadThroughput: 300 * 1024 });
    cdp.send('Page.navigate', { url: URL.replace('cafe.html?story=1', 'index.html') }).catch(() => {});
    await sleep(150);
    const seen = { card: 0, mounted: 0, bad: [], samples: 0 };
    const probe = `(() => {
      const root = document.getElementById('cafe-root');
      if (!root || location.pathname.indexOf('index.html') < 0) return null; // the new page is not there yet
      const vis = (e) => { if (!e || e.getClientRects().length === 0) return false; const c = getComputedStyle(e); return c.visibility !== 'hidden' && c.display !== 'none'; };
      const card = document.querySelector('.story-load');
      return { ready: root.dataset.cafeReady === '1', mounted: root.classList.contains('cafe-root'), card: !!card && !card.classList.contains('gone') && vis(card),
        shown: [...root.querySelectorAll('button, input, a[href], .cafe-intro, .cafe-bar, .cafe-cue')].filter(vis).map((e) => e.tagName.toLowerCase() + '.' + (e.id || e.className)) };
    })()`;
    const t0 = Date.now();
    let ready = false;
    while (!ready && Date.now() - t0 < 120000) {
      const p = await ev(probe).catch(() => null);
      if (p) {
        ready = p.ready;
        if (!ready) { seen.samples++; if (p.card) seen.card++; if (p.mounted) seen.mounted++; for (const s of p.shown) if (!seen.bad.includes(s)) seen.bad.push(s); }
      }
      await sleep(50);
    }
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
    report(ready && seen.samples >= 10 && seen.mounted >= 3, `loading: the page was watched while it loaded (${seen.samples} looks before the first frame, ${seen.mounted} of them after the café script had built its page)`);
    report(seen.card === seen.samples, `loading: the loading card is up the whole time (${seen.card} of ${seen.samples} looks)`);
    report(seen.bad.length === 0, `loading: no café control and no button shows while it loads${seen.bad.length ? ' :: ' + seen.bad.join(' | ') : ''}`);
    await sleep(1300);
    const after = await ev(`({ card: !!document.querySelector('.story-load'), cls: document.getElementById('cafe-root').classList.contains('story-loading'), i: window.__cafe.story.i, paused: window.__cafe.story.paused, local: window.__cafe.story.local,
      title: document.querySelector('.story-chapter-title') ? document.querySelector('.story-chapter-title').textContent : null })`);
    report(!after.card && !after.cls, 'loading: the card is gone once the first frame is up');
    report(after.i === 0 && !after.paused && after.local > 0.3, `loading: the walk plays by itself right after (beat ${BEAT_IDS[after.i]}, ${after.local.toFixed(2)} s in, not paused)`);
  }

  // 14. a tap never cuts the walk forward: five real clicks on empty stage, 120 ms apart, on every beat outside the door, with the clock running
  {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await sleep(500);
    for (const id of ['street', 'enter', 'sit-two', 'sit-mine', 'coffee', 'sit-again', 'leave']) {
      await act({ type: 'jump', id }); await act({ type: 'resume' });
      const a0 = await st();
      await sleep(300);
      for (let n = 0; n < 5; n++) { await click(640, 200); await sleep(120); }
      const a1 = await st();
      report(BEAT_IDS[a1.i] === id && a1.local - a0.local < 1.5, `14. ${id}: five clicks on empty stage 120 ms apart leave the walk where it is (beat ${BEAT_IDS[a1.i]}, local ${a0.local.toFixed(2)} -> ${a1.local.toFixed(2)} s)`);
    }
    // sit-two: a click finishes the typing of the first line, the next click closes it, and the second line comes only at its own time
    const S2 = SCRIPT['sit-two'].lines;
    await act({ type: 'jump', id: 'sit-two' }); await act({ type: 'resume' });
    await waitFor(async () => (await ds()).shown && (await ds()).shown.k === 0, 3000, 20);
    await click(640, 200); await waitFor(async () => (await dv()).done, 3000, 20);
    const g1 = await box(), g1s = await ds();
    report(g1.kind === 'think' && g1.typed === S2[0].text && !!g1s.shown && g1s.shown.k === 0 && (await beat()) === 'sit-two', `14. sit-two: one click finishes the typing of the first line (typed "${g1.typed}")`);
    await click(640, 200); await waitFor(async () => (await box()).kind === null, 3000, 20);
    const gc = await st(), gcs = await ds();
    report((await box()).kind === null && gcs.shown === null && gcs.k === 1 && (await beat()) === 'sit-two', `14. sit-two: the next click closes it (box ${(await box()).kind}, k ${gcs.k}, local ${gc.local.toFixed(2)} s)`);
    await sleep(300);
    const gl = await st(), gls = await ds();
    report(S2[1].at - gl.local > 0.6 ? gls.shown === null && (await box()).kind === null : true, `14. sit-two: 0.3 s after the closing click the second line is not on screen (its \`at\` is ${S2[1].at} s; local ${gl.local.toFixed(2)} s)`);
    await waitFor(async () => !!(await ds()).shown, 6000, 20);
    const go = await st(), gos = await ds();
    report(gos.shown.k === 1 && go.local >= S2[1].at && go.local < S2[1].at + 1 && sameLine(await box(), S2[1]), `14. sit-two: the second line appears only once local has reached its \`at\` (${S2[1].at} s; local ${go.local.toFixed(2)} s)`);
    await act({ type: 'pause' });
  }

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
