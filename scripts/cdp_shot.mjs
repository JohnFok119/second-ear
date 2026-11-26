// One headless-Chrome screenshot at a true CSS viewport width (headless --window-size will not lay out narrower than 500 px).
// Used by capture_pixel_cafe.py for --size p390 and for the real pages (index.html, details.html). Usage: node scripts/cdp_shot.mjs <url> <out.png> <w> <h> [desktop]
// Prints "title: <document.title>" once the page title starts with ready/failed (or "title: " on timeout), then writes the PNG.
// A page with a café mount (index.html) reports ready when the mount is flagged: the title is then "ready errors=<data-cafe-errors>"; a page without one (details.html) is shot after 3 s.
// The 5th argument "desktop" turns mobile emulation off.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [url, out, w, h, kind] = process.argv.slice(2);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const DEBUG = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!existsSync(CHROME)) { console.error('no Chrome'); process.exit(2); }
const prof = mkdtempSync(path.join(tmpdir(), 'cafe-cdp-'));
const proc = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${prof}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let code = 0;
try {
  let wsUrl = null;
  for (let i = 0; i < 100 && !wsUrl; i++) {
    try { wsUrl = (await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { await sleep(200); }
  }
  if (!wsUrl) throw new Error('Chrome did not open a debugging port');
  const ws = new WebSocket(wsUrl);
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('websocket error')); });
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: kind !== 'desktop' });
  await send('Page.navigate', { url });
  let title = '';
  for (let i = 0; i < 600; i++) {
    await sleep(250);
    try {
      title = (await send('Runtime.evaluate', { expression: `(() => { const r = document.querySelector('[data-cafe-ready="1"]'); return r ? 'ready errors=' + r.dataset.cafeErrors : document.title; })()`, returnByValue: true })).result.value || '';
    } catch { title = ''; }
    if (/^(ready|failed)/.test(title)) break;
    if (/\/details\.html/.test(url) && i >= 11) { title = 'ready errors=n/a (see check_details_page)'; break; }
  }
  console.log(`title: ${JSON.stringify(title)}`);
  const iw = (await send('Runtime.evaluate', { expression: 'innerWidth', returnByValue: true })).result.value;
  console.log(`innerWidth: ${iw}`);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  ws.close();
} catch (e) { console.error(String(e)); code = 1; }
proc.kill();
await sleep(500);
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome still holds it */ }
process.exit(code);
