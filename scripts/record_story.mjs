// Records the untouched story walk (index.html, live story mode) from the street to the end card, silent, as an mp4.
// Usage: node scripts/record_story.mjs <desktop|phone> <out.mp4> [seconds|clicks]
//   With the word `clicks` the visitor clicks through: one click on the empty stage (the door point) every 1.5 s until the end card shows (error after 120 s), then 3 s on the card.
//   With [seconds] the recording is a short one: it stops that long after the screencast starts, with no door click and no wait for the end card.
//   desktop = 1280x800, phone = 390x844 (device metrics, mobile emulation). Node >= 22 (global WebSocket), Chrome and ffmpeg on PATH.
// The visitor is simulated by one click on the empty stage once the door has played its three messages and the phone is back on its feed (since story-walk-C20 the door has no end of its own: without this click the walk would stand there). Frames come from Page.startScreencast
// (jpeg + the real capture timestamps), then ffmpeg's concat demuxer holds each frame for its real duration and resamples to a steady rate.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, sleep, startServer, waitFor } from './cdp_util.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FPS = 30;
const [kind, out, secArg] = process.argv.slice(2);
const CLICKS = secArg === 'clicks';
const SHORT_S = secArg && !CLICKS ? Number(secArg) : null;
const SIZES = { desktop: [1280, 800, false], phone: [390, 844, true] };
if (!SIZES[kind] || !out) { console.error('usage: node scripts/record_story.mjs <desktop|phone> <out.mp4> [seconds|clicks]'); process.exit(2); }
if (SHORT_S !== null && !(SHORT_S > 0)) { console.error('seconds must be a positive number'); process.exit(2); }
if (!existsSync(CHROME)) { console.error('no Chrome'); process.exit(2); }
const [W, H, mobile] = SIZES[kind];

const frames = []; // { file, t }
const work = mkdtempSync(path.join(tmpdir(), 'story-rec-'));
let server = null, chrome = null, ws = null, code = 0;
try {
  server = await startServer(ROOT);
  chrome = await launchChrome(CHROME, [`--window-size=${W},${H}`]);
  ws = new WebSocket(chrome.wsUrl);
  let id = 0; const pending = new Map(); const errors = [];
  let onFrame = null;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    else if (d.method === 'Page.screencastFrame') onFrame && onFrame(d.params);
    else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('websocket error')); });
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;
  const rectOf = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);

  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.port}/index.html` });
  const ready = await waitFor(() => ev(`!!(window.__cafe && window.__cafe.story && document.querySelector('[data-cafe-ready="1"]'))`), 60000, 200);
  if (!ready) throw new Error('story did not become ready');

  onFrame = (p) => {
    const file = path.join(work, `f${String(frames.length).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(p.data, 'base64'));
    frames.push({ file, t: p.metadata.timestamp });
    send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
  };
  await send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

  if (SHORT_S !== null) await sleep(SHORT_S * 1000);
  else if (CLICKS) {
    // a clicked-through run: the same empty-stage point as the door click, every 1.5 s, until the end card shows
    const [cx, cy] = [300, 430];
    const t0 = Date.now();
    while (!(await rectOf('.story-end'))) {
      if (Date.now() - t0 > 120000) throw new Error('the end card never showed within 120 s of clicking');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(1500);
    }
    await sleep(3000); // hold on the card
  } else {
    // the visitor: one click on the empty stage once the wait beat has played its messages (thread gone, feed back)
    const atDoor = await waitFor(() => ev(`!!(window.__cafe.dialogue && window.__cafe.dialogue.thread.length === 0 && window.__cafe.story.i === 1 && /* the wait beat */  window.__cafe.story.local > 8)`), 60000, 100);
    if (!atDoor) throw new Error('the wait beat never finished its messages');
    const [cx, cy] = [300, 430];
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', buttons: 0, clickCount: 1 });

    const end = await waitFor(() => rectOf('.story-end'), 180000, 200);
    if (!end) throw new Error('the end card never showed');
    await sleep(3000); // hold on the card
  }
  await send('Page.stopScreencast');
  if (errors.length) console.log('exceptions:', errors.slice(0, 3).join(' | '));
  if (frames.length < 2) throw new Error('no frames captured');

  const span = frames[frames.length - 1].t - frames[0].t;
  console.log(`captured ${frames.length} frames over ${span.toFixed(1)} s = ${(frames.length / span).toFixed(1)} frames/s (screencast changes only)`);
  // concat list: each frame lasts until the next one's timestamp; the last one is held for one output frame
  let list = '';
  frames.forEach((f, i) => {
    const dur = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].t - f.t) : 1 / FPS;
    list += `file '${f.file.replace(/\\/g, '/')}'\nduration ${dur.toFixed(4)}\n`;
  });
  list += `file '${frames[frames.length - 1].file.replace(/\\/g, '/')}'\n`;
  const listFile = path.join(work, 'list.txt');
  writeFileSync(listFile, list);
  const outAbs = path.resolve(out);
  let crf = 23;
  for (;;) {
    await new Promise((res, rej) => {
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
        '-vf', `fps=${FPS},scale=in_range=pc:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-crf', String(crf), '-preset', 'medium', '-movflags', '+faststart', '-an', outAbs], { stdio: 'inherit' });
      ff.on('exit', (c) => (c === 0 ? res() : rej(new Error('ffmpeg exit ' + c))));
    });
    const mb = statSync(outAbs).size / 1e6;
    console.log(`wrote ${outAbs} (${mb.toFixed(1)} MB, crf ${crf}, ${FPS} fps)`);
    if (mb < 25 || crf >= 36) break;
    crf += 4;
  }
} catch (e) { console.error(String(e && e.stack || e)); code = 1; }
try { ws && ws.close(); } catch { /* closing */ }
if (chrome) await chrome.cleanup();
if (server) { try { server.proc.kill(); } catch { /* gone */ } }
try { rmSync(work, { recursive: true, force: true }); } catch { /* temp */ }
process.exit(code);
