// One AudioBuffer, one clock. time() is derived from ctx.currentTime, so scrubbing and
// the visuals can follow it. Ear switch: 'two' = L->L, R->R; 'mine' = R->R only, the left side is silent
// (Johnny, 2026-12-15: "The left ear does not work at all. It should not be receiving any audio."; until then the right channel
// went to both sides).
//
// Story-walk additions (everything above and below that existed before behaves as it did):
//   createAudio(url, { loop, loopLen, ctx, gain })
//     ctx   an existing AudioContext to share (e.g. the cafe's, see api.context()); default: a new one.
//     gain  starting master gain, 0..1 (default 1, so the cafe page is unchanged).
//   api.fadeTo(v, ms)  master GainNode (sits between the ear mixer and the destination) glides to v
//                      (clamped 0..1), about 95% of the way after ms. Safe to call every frame: each
//                      call restarts from the current value. ms <= 0 jumps. Works before the context exists.
//   api.gain()         the master gain last asked for (the target, not the mid-fade value).
//   api.context()      the AudioContext (created on demand) so a second clip can share it.
//   createStreetAudio(url, { ctx, gain })  a second looping clip (seamless loop over the whole buffer)
//                      with its own master gain, ear switch, play, pause, seek, time and fadeTo. Pass the cafe
//                      audio's context: createStreetAudio(u, { ctx: cafe.context(), gain: 0 }).
//                      Browsers need a user gesture: call play() on both inside the same click.

const RAMP_S = 0.02; // gain ramp time constant base (about 20 ms)

function clamp01(v) {
  return Math.min(Math.max(Number.isFinite(v) ? v : 0, 0), 1);
}

/** The ear switch as two gains: how much of the clip's left channel reaches the left side, and of its right channel the right side.
 *  Nothing else is routed: no channel ever crosses to the other side. 'mine' is the right ear alone. */
export function earGains(mode) {
  return { left: mode === 'mine' ? 0 : 1, right: 1 };
}

export function createAudio(url, opts = {}) {
  const loopLen = opts.loop ? (opts.loopLen || 0) : 0; // seconds; 0 = play once and stop at the end
  // loop window (the street: play the intro once, then repeat only [loopStart, loopEnd]); null = loop from 0 as before
  const win = opts.loop && Number.isFinite(opts.loopStart) && Number.isFinite(opts.loopEnd) && opts.loopEnd > opts.loopStart
    ? { start: opts.loopStart, end: opts.loopEnd } : null;
  let ctx = null;
  let buffer = null;
  let split = null, merge = null;
  let gLL = null, gRR = null; // L->L is gLL, R->R is gRR
  let src = null;
  let startCtxTime = 0; // ctx.currentTime when playback (at startOffset) began
  let startOffset = 0;  // seconds into the clip at startCtxTime
  let pausedAt = 0;
  let isPlaying = false;
  let earMode = 'two';
  let master = null; // master GainNode between merge and destination
  let masterTarget = clamp01(opts.gain === undefined ? 1 : opts.gain);
  const endCbs = [];

  const api = { duration: 0 };

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    ctx = opts.ctx || new AC();
    split = ctx.createChannelSplitter(2);
    merge = ctx.createChannelMerger(2);
    gLL = ctx.createGain();
    gRR = ctx.createGain();
    split.connect(gLL, 0); gLL.connect(merge, 0, 0);
    split.connect(gRR, 1); gRR.connect(merge, 0, 1);
    master = ctx.createGain();
    master.gain.value = masterTarget;
    merge.connect(master);
    master.connect(ctx.destination);
    applyEar(true);
    return ctx;
  }

  function fadeTo(v, ms) {
    masterTarget = clamp01(v);
    if (!master) return; // applied when the context is created
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    if (!(ms > 0)) { master.gain.value = masterTarget; return; }
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.setTargetAtTime(masterTarget, now, ms / 3000);
  }

  function applyEar(immediate) {
    if (!ctx) return;
    const g = earGains(earMode);
    const targets = [[gLL, g.left], [gRR, g.right]];
    const now = ctx.currentTime;
    for (const [g, v] of targets) {
      g.gain.cancelScheduledValues(now);
      if (immediate) { g.gain.value = v; continue; }
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.setTargetAtTime(v, now, RAMP_S / 3);
    }
  }

  const ready = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('audio fetch failed: ' + res.status);
    const data = await res.arrayBuffer();
    ensureCtx();
    buffer = await ctx.decodeAudioData(data);
    api.duration = buffer.duration;
    return api;
  })();

  function clampT(t) {
    const d = buffer ? buffer.duration : 0;
    return Math.min(Math.max(Number.isFinite(t) ? t : 0, 0), d);
  }

  function stopSource() {
    if (!src) return;
    src.onended = null;
    try { src.stop(); } catch (e) { /* already stopped */ }
    try { src.disconnect(); } catch (e) { /* ignore */ }
    src = null;
  }

  function startSource(offset) {
    stopSource();
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    if (loopLen) { // seamless loop: the node wraps to 0 by itself, so no gap and no onEnd
      node.loop = true;
      node.loopStart = win ? win.start : 0;
      node.loopEnd = win ? Math.min(buffer.duration, win.end) : Math.min(buffer.duration, loopLen);
    }
    node.connect(split);
    node.onended = () => {
      if (src !== node) return; // replaced by seek or stopped by pause
      src = null;
      isPlaying = false;
      pausedAt = buffer.duration;
      endCbs.slice().forEach((cb) => cb());
    };
    startOffset = offset;
    startCtxTime = ctx.currentTime;
    node.start(0, offset);
    src = node;
  }

  function time() {
    if (!buffer) return 0;
    if (!isPlaying) return pausedAt;
    const raw = startOffset + (ctx.currentTime - startCtxTime);
    if (win) { // the buffer position: the first pass runs to loopEnd, then it repeats [loopStart, loopEnd)
      const end = Math.min(buffer.duration, win.end);
      return raw < end ? raw : win.start + ((raw - win.start) % (end - win.start));
    }
    if (loopLen) return raw % Math.min(buffer.duration, loopLen);
    return clampT(raw);
  }

  api.ready = ready;
  api.fadeTo = fadeTo;
  api.gain = () => masterTarget;
  api.context = () => ensureCtx();
  api.play = function play() {
    if (!buffer) return;
    ensureCtx();
    if (ctx.state === 'suspended') ctx.resume();
    if (isPlaying) return;
    if (pausedAt >= buffer.duration) pausedAt = 0; // replay from the start after the end
    startSource(pausedAt);
    isPlaying = true;
  };
  api.pause = function pause() {
    if (!buffer || !isPlaying) return;
    pausedAt = time();
    isPlaying = false;
    stopSource();
  };
  api.seek = function seek(t) {
    if (!buffer) return;
    let tt = clampT(t);
    if (loopLen && tt >= Math.min(buffer.duration, win ? win.end : loopLen)) tt = win ? win.start : 0; // looping: the end is the start of the loop
    if (isPlaying) {
      if (tt >= buffer.duration) { // seeking to the very end: stop cleanly and fire onEnd
        stopSource();
        isPlaying = false;
        pausedAt = buffer.duration;
        endCbs.slice().forEach((cb) => cb());
        return;
      }
      startSource(tt);
    } else {
      pausedAt = tt;
    }
  };
  api.time = time;
  api.playing = () => isPlaying;
  api.setEar = function setEar(mode) {
    earMode = mode === 'mine' ? 'mine' : 'two';
    applyEar(false);
  };
  api.ear = () => earMode;
  api.onEnd = function onEnd(cb) {
    if (typeof cb === 'function') endCbs.push(cb);
  };
  return api;
}

// Second looping clip for the street: same graph as createAudio, looping over the whole buffer,
// or over the first opts.loopLen seconds (the tune: an mp3 can decode a few milliseconds longer than its loop).
// opts.loopStart / opts.loopEnd (seconds): play from the start once, then loop only that window; time() is the buffer position.
export function createStreetAudio(url, opts = {}) {
  return createAudio(url, { ...opts, loop: true, loopLen: opts.loopLen || Infinity });
}
