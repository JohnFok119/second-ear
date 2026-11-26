// Shared helpers for the real-Chrome scripts: a free port per run, a private http server for web/, a Chrome with its own
// user-data-dir, and a polling wait. Nothing here is shared between runs, so parallel or leftover processes cannot collide.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  });
}

// Polls fn() until it returns something truthy; returns it, or null after timeoutMs.
export async function waitFor(fn, timeoutMs = 10000, stepMs = 50) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch { /* not yet */ }
    if (Date.now() >= end) return null;
    await sleep(stepMs);
  }
}

// Starts python -m http.server on a fresh free port serving <root>/web. Returns { port, proc }.
export async function startServer(root) {
  const port = await freePort();
  const venv = path.join(root, '.venv', 'Scripts', 'python.exe');
  const py = existsSync(venv) ? venv : 'python';
  const proc = spawn(py, ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '-d', path.join(root, 'web')], { stdio: 'ignore' });
  const up = await waitFor(async () => (await fetch(`http://127.0.0.1:${port}/`)).ok, 15000, 100);
  if (!up) { try { proc.kill(); } catch { /* gone */ } throw new Error('http server did not start'); }
  return { port, proc };
}

// Starts headless Chrome on a fresh free debugging port and a unique profile. Returns { wsUrl, proc, port, cleanup }.
export async function launchChrome(chrome, extraArgs = []) {
  const port = await freePort();
  const prof = mkdtempSync(path.join(tmpdir(), 'cdp-run-'));
  const proc = spawn(chrome, ['--headless=new', '--hide-scrollbars', '--use-angle=d3d11', '--mute-audio',
    `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run', ...extraArgs, 'about:blank'], { stdio: 'ignore' });
  const cleanup = async () => {
    try { proc.kill(); } catch { /* gone */ }
    if (process.platform === 'win32' && proc.pid) {
      await new Promise((r) => { const k = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); k.on('exit', r); k.on('error', r); });
    }
    for (let i = 0; i < 20; i++) {
      try { rmSync(prof, { recursive: true, force: true }); return; } catch { await sleep(250); }
    }
  };
  const wsUrl = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl, 30000, 150);
  if (!wsUrl) { await cleanup(); throw new Error('Chrome did not open a debugging port'); }
  return { wsUrl, proc, port, cleanup };
}
