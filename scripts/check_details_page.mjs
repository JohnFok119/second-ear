// Loads web/details.html (the write-up + the earlier viewer) in real headless Chrome over the DevTools protocol and checks it:
// no console errors or exceptions, the sections are there, no café mount, the link back to the walk, then again with the advanced viewer open.
// Run: node scripts/check_details_page.mjs   (Node >= 22 for the global WebSocket; no npm packages). Prints PASS / FAIL lines, exit 1 on FAIL.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 8781, DEBUG = 9341;
const BASE = `http://127.0.0.1:${PORT}`;

let fails = 0;
const report = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (typeof WebSocket === 'undefined') { console.log('SKIP node has no global WebSocket (need Node >= 22)'); process.exit(0); }
if (!existsSync(CHROME)) { console.log('SKIP Chrome not found at', CHROME); process.exit(0); }

async function serverUp() { try { return (await fetch(`${BASE}/details.html`)).ok; } catch { return false; } }
const procs = [];
let prof = null;
async function ensureServer() {
  if (await serverUp()) return;
  const venv = path.join(ROOT, '.venv', 'Scripts', 'python.exe');
  const py = existsSync(venv) ? venv : 'python';
  procs.push(spawn(py, ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', path.join(ROOT, 'web')], { stdio: 'ignore' }));
  for (let i = 0; i < 50 && !(await serverUp()); i++) await sleep(200);
}
async function launch() {
  prof = mkdtempSync(path.join(tmpdir(), 'details-check-'));
  procs.push(spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${prof}`, '--window-size=1280,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' }));
  for (let i = 0; i < 100; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('Chrome did not open a debugging port');
}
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

let cdp;
let errors = [];
const ev = async (expr) => {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('evaluate failed: ' + expr);
  return r.result.value;
};
async function load(url) {
  errors = [];
  await cdp.send('Page.navigate', { url });
  await sleep(3000);
}

async function run() {
  cdp = await connect(await launch());
  cdp.on((d) => {
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('console.error: ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    if (d.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !/favicon/.test(d.params.entry.url || '')) errors.push('log: ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
  });
  await cdp.send('Runtime.enable'); await cdp.send('Log.enable'); await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  await load(`${BASE}/details.html`);
  report(errors.length === 0, `details.html: no console errors or exceptions after 3 s${errors.length ? ' :: ' + errors.slice(0, 5).join(' | ') : ''}`);
  const info = await ev(`({
    problem: !!document.querySelector('#problem'), how: !!document.querySelector('#how'), adv: !!document.querySelector('#advanced-view #advanced'),
    cafe: !!document.querySelector('#cafe-root, .cafe-hero, #showcase'),
    back: Array.from(document.querySelectorAll('a')).some((a) => a.getAttribute('href') === 'index.html' && /Walk through the café/.test(a.textContent)),
    showcasePill: Array.from(document.querySelectorAll('nav a')).filter((a) => a.getAttribute('href') === '#showcase').length,
    scrolls: document.documentElement.scrollHeight > innerHeight,
    player: !!document.querySelector('#hear-play') && !!document.querySelector('#toy-svg'),
  })`);
  report(info.problem && info.how && info.adv, '#problem, #advanced-view (with #advanced) and #how are present');
  report(info.player, 'problem.js parts are there (Play café sound button, drag-the-sound toy)');
  report(!info.cafe, 'no café mount on details.html (no #cafe-root, no #showcase)');
  report(info.showcasePill === 0, 'no nav pill points at #showcase');
  report(info.back, 'the line back to the walk links to index.html');
  report(info.scrolls, 'the page scrolls (it is not the locked stage)');
  const sw = await ev('document.documentElement.scrollWidth');
  report(sw <= 1280, `no sideways overflow at 1280 (scrollWidth ${sw})`);

  await load(`${BASE}/details.html?advanced=1`);
  const advOk = await ev(`new Promise((res) => { let n = 0; const t = setInterval(() => { n++; const c = document.querySelector('#view'); if ((c && c.width > 0) || n > 40) { clearInterval(t); res(!!c && c.width > 0); } }, 250); })`);
  await sleep(1500);
  report(advOk, 'advanced viewer canvas is drawn with ?advanced=1');
  report(errors.length === 0, `details.html?advanced=1: no console errors or exceptions${errors.length ? ' :: ' + errors.slice(0, 5).join(' | ') : ''}`);
}

try {
  await ensureServer();
  await run();
} catch (e) {
  report(false, 'check crashed: ' + (e && e.stack || e));
} finally {
  try { cdp && cdp.close(); } catch { /* closing */ }
  for (const p of procs) { try { p.kill(); } catch { /* gone */ } }
  await sleep(500);
  if (prof) { try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome still holds it */ } }
}
process.exit(fails ? 1 : 0);
