// Loads web/details.html (the write-up + the earlier viewer) in real headless Chrome over the DevTools protocol and checks it:
// no console errors or exceptions, the sections are there, no café mount, the link back to the walk, then again with the advanced viewer open.
// Run: node scripts/check_details_page.mjs   (Node >= 22 for the global WebSocket; no npm packages). Prints PASS / FAIL lines, exit 1 on FAIL.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, sleep, startServer, waitFor } from './cdp_util.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
let BASE = null; // private server on a free port, set in main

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
  await waitFor(() => ev(`document.readyState === 'complete'`), 30000, 100);
  await sleep(3000); // the check is "no errors after 3 s": late errors are the point, so this stays a fixed settle
}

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
  server = await startServer(ROOT);
  BASE = `http://127.0.0.1:${server.port}`;
  await run();
} catch (e) {
  report(false, 'check crashed: ' + (e && e.stack || e));
} finally {
  try { cdp && cdp.close(); } catch { /* closing */ }
  if (chrome) await chrome.cleanup();
  if (server) { try { server.proc.kill(); } catch { /* gone */ } }
}
process.exit(fails ? 1 : 0);
