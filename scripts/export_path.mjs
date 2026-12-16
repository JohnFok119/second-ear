// Exports the walk's camera path as per-frame listener poses for the clip timeline (10 frames per second, clip time = story time).
// Frame f is clip time f / fps. Street, wait and end have no clip time and are not exported.
// Frame of the poses: the marks frame (marks-data.js markPosition): seat at the origin, facing -Z, metres. path.js already uses
// this frame (path.js:2-4 "Same world frame as layout.js ... the seat and the listener at the origin facing -Z"), so x, z are copied as they are.
// heading_deg: the facing (look - pos, y ignored) turned from -Z, + = turned left (counter-clockwise from above); same rule as geo.js xzToAz.
// Run: node scripts/export_path.mjs   ->  web/scenes/walk_path.json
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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web/scenes/walk_path.json');
  const wp = buildWalkPath();
  writeFileSync(out, JSON.stringify(wp) + '\n');
  console.log(`wrote ${out}: ${wp.frames.length} frames at ${wp.fps} fps, beats ${Object.keys(wp.beats).join(', ')}`);
}
