// The story camera (tasks/story-walk/ARCHITECTURE.md, "Camera"): on walking and standing beats it puts the camera on
// path.js's pose; on seated beats it hands the camera to firstperson.js (the 360 degree look) and takes it back with a
// short blend. No three import: it only calls methods of the camera it is given.
import { BEATS } from './story.js';
import { poseAt, BEAT_TIME, doorHoldAt } from './path.js';

const BLEND_S = 0.8; // seconds to glide from the seated look onto the path (leave: the visitor may be looking anywhere)
const smooth = (p) => { p = Math.min(1, Math.max(0, p)); return p * p * (3 - 2 * p); };

// `world` is optional: when given, the door is held open for the visitor on the passes the scene does not cover (leave, end).
export function createStoryCam(camera, firstPerson, world = null) {
  let was = null;    // 'seat' | 'path' | null: who held the camera last frame
  let blend = null;  // { t, pos, quat } the camera as the seat look left it

  function pathPose(state) {
    const b = BEATS[state.i];
    const T = BEAT_TIME[b.id];
    const u = b.id === 'wait' ? (state.local % 10) / 10 : Math.min(1, state.local / T);
    return poseAt(b.id, u);
  }

  function update(state, dt = 0) {
    const b = BEATS[state.i];
    if (b.cam === 'seat') {
      if (was !== 'seat') { firstPerson.reset(); firstPerson.enable(); }
      was = 'seat';
      blend = null;
      firstPerson.update();
      if (world) world.setDoorHold(0);
      return;
    }
    if (was === 'seat') { // taking the camera back: remember the seated look, then glide
      blend = { t: 0, pos: camera.position.clone(), quat: camera.quaternion.clone() };
      firstPerson.disable();
    } else if (was === null) {
      firstPerson.disable();
    }
    was = 'path';
    const { pos, look } = pathPose(state);
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(look.x, look.y, look.z);
    if (blend) {
      blend.t += dt;
      const k = smooth(blend.t / BLEND_S);
      const toPos = camera.position.clone(), toQuat = camera.quaternion.clone();
      camera.position.lerpVectors(blend.pos, toPos, k);
      camera.quaternion.copy(blend.quat).slerp(toQuat, k);
      if (blend.t >= BLEND_S) blend = null;
    }
    if (world) world.setDoorHold(b.id === 'leave' || b.id === 'end' ? doorHoldAt(camera.position.x, camera.position.z) : 0);
  }

  return { update, pathPose };
}
