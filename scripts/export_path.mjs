// Exports the walk's camera path as per-frame listener poses for the clip timeline (10 frames per second, clip time = story time).
// Frame f is clip time f / fps. Street, wait and end have no clip time and are not exported.
// Frame of the poses: the marks frame (marks-data.js markPosition): seat at the origin, facing -Z, metres. path.js already uses
// this frame (path.js:2-4 "Same world frame as layout.js ... the seat and the listener at the origin facing -Z"), so x, z are copied as they are.
// heading_deg: the facing (look - pos, y ignored) turned from -Z, + = turned left (counter-clockwise from above); same rule as geo.js xzToAz.
// Also writes web/scenes/street_path.json: the street clip's 30 s listener track (10 s street walk, then standing at the door, no sway).
// Run: node scripts/export_path.mjs   ->  web/scenes/walk_path.json, web/scenes/street_path.json
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BEATS } from '../web/cafe/story.js';
import { poseAt, BEAT_TIME } from '../web/cafe/path.js';

export const FPS = 10;
const r3 = (v) => Math.round(v * 1000) / 1000 + 0; // + 0 turns -0 into 0

export function buildWalkPath() {
  const frames = [], beats = {};
  for (const b of BEATS) {
    if (b.clipStart === null) continue;
    const f0 = Math.round(b.clipStart * FPS), f1 = Math.round((b.clipStart + b.len) * FPS) - 1;
    if (f0 !== frames.length) throw new Error(`beat ${b.id} starts at frame ${f0} but ${frames.length} frames are done`);
    for (let f = f0; f <= f1; f++) {
      const u = (f / FPS - b.clipStart) / BEAT_TIME[b.id];
      const { pos, look } = poseAt(b.id, u);
      const heading = (Math.atan2(-(look.x - pos.x), -(look.z - pos.z)) * 180) / Math.PI;
      frames.push([r3(pos.x), r3(pos.z), r3(heading)]);
    }
    beats[b.id] = [f0, f1];
  }
  return { fps: FPS, frame_units: 'marks frame: seat at origin, -Z forward, metres', frames, beats };
}

const headingOf = ({ pos, look }) => (Math.atan2(-(look.x - pos.x), -(look.z - pos.z)) * 180) / Math.PI;

export function buildStreetPath() {
  const frames = [];
  for (let f = 0; f < 100; f++) {
    const p = poseAt('street', f / 100); // 10 s walk, u = clip time / 10
    frames.push([r3(p.pos.x), r3(p.pos.z), r3(headingOf(p))]);
  }
  const w = poseAt('wait', 0); // sin(0) = 0: the wait pose without sway
  for (let f = 100; f < 300; f++) frames.push([r3(w.pos.x), r3(w.pos.z), r3(headingOf(w))]);
  return { fps: FPS, frames };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web/scenes/walk_path.json');
  const wp = buildWalkPath();
  writeFileSync(out, JSON.stringify(wp) + '\n');
  console.log(`wrote ${out}: ${wp.frames.length} frames at ${wp.fps} fps, beats ${Object.keys(wp.beats).join(', ')}`);
  const sp = buildStreetPath();
  const sout = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web/scenes/street_path.json');
  writeFileSync(sout, JSON.stringify(sp) + '\n');
  console.log(`wrote ${sout}: ${sp.frames.length} frames at ${sp.fps} fps`);
}
