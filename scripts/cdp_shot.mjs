// One headless-Chrome screenshot at a true CSS viewport width (headless --window-size will not lay out narrower than 500 px).
// Used by capture_pixel_cafe.py for --size p390 and for the real pages (index.html, details.html). Usage: node scripts/cdp_shot.mjs <url> <out.png> <w> <h> [desktop]
// Prints "title: <document.title>" once the page title starts with ready/failed (or "title: " on timeout), then writes the PNG.
// A page with a café mount (index.html) reports ready when the mount is flagged: the title is then "ready errors=<data-cafe-errors>"; a page without one (details.html) is shot after 3 s.
// The 5th argument "desktop" turns mobile emulation off.
import { existsSync, writeFileSync } from 'node:fs';
import { launchChrome, sleep } from './cdp_util.mjs';

const [url, out, w, h, kind] = process.argv.slice(2);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
if (!existsSync(CHROME)) { console.error('no Chrome'); process.exit(2); }
let chrome = null;
let code = 0;
try {
  chrome = await launchChrome(CHROME); // free debugging port + unique profile per run
  const wsUrl = chrome.wsUrl;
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
  // the toy font comes from the web: load its weights and let the layout settle before the shot
  await send('Runtime.evaluate', { expression: `Promise.all([...['500','600','700'].map((w) => document.fonts.load(w + ' 16px Fredoka')), document.fonts.load('700 16px "Courier Prime"')]).then(() => true).catch(() => false)`, awaitPromise: true, returnByValue: true });
  await sleep(400);
  const fontOk = (await send('Runtime.evaluate', { expression: `document.fonts.check('600 16px Fredoka')`, returnByValue: true })).result.value;
  console.log(fontOk ? 'fonts: Fredoka ok' : 'fonts: Fredoka missing');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  ws.close();
} catch (e) { console.error(String(e)); code = 1; }
if (chrome) await chrome.cleanup();
process.exit(code);
