import {
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Raycaster,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import { HEAD_AXES } from '../rig/bones';

/** HDR reds, not tone-mapped, so the bloom makes them glow: a hot iris inside a dimmer glowing eye. */
export const EYE_COLOR = new Color(5, 0.15, 0.2);
const OPENING_COLOR = new Color(1.4, 0.03, 0.06);
const CORE_COLOR = new Color(7, 1.6, 1.2);
const BLINK_SLOT = 4; // one blink per 4 s slot...
const BLINK_JITTER = 1.5; // ...at a seeded offset, so starts are 2.5–5.5 s apart
const BLINK_FIRST = 0.6;
const BLINK_DURATION = 0.14;

function hash01(seed: number, k: number): number {
  let h = Math.imul(seed | 0, 374761393) + Math.imul(k | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 0 = open, 1 = closed. Deterministic for a seed: a 140 ms close-and-open every 2.5–5.5 s. */
export function blinkAmount(timeSec: number, seed: number): number {
  if (timeSec < 0) return 0;
  const k = Math.floor(timeSec / BLINK_SLOT);
  const start = k * BLINK_SLOT + BLINK_FIRST + BLINK_JITTER * hash01(seed, k);
  const local = timeSec - start;
  return local >= 0 && local < BLINK_DURATION ? Math.sin((Math.PI * local) / BLINK_DURATION) : 0;
}

function almond(halfWidth: number, halfHeight: number): ShapeGeometry {
  const s = new Shape();
  s.moveTo(-halfWidth, 0);
  s.quadraticCurveTo(0, halfHeight * 2, halfWidth, 0);
  s.quadraticCurveTo(0, -halfHeight * 2, -halfWidth, 0);
  return new ShapeGeometry(s, 12);
}

export interface EyeOptions {
  /** His visible right eye, from the head bone along the head's own axes (m): up, and sideways (negative = his right). */
  height: number;
  side: number;
  /** The face to lay it on; without it the eye sits at the head-local point. */
  surface?: Object3D[];
}

export interface Eyes {
  group: Group;
  update(timeSec: number): void;
  /** World position of the eye (the reveal spreads from here). */
  worldCenter(out: Vector3): Vector3;
  eyeWorld(out: Vector3): Vector3;
}

/** Orientation whose z is `normal` and whose y is `up`, flattened onto the surface. */
function surfaceFrame(normal: Vector3, up: Vector3): Quaternion {
  const z = normal.clone().normalize();
  const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  const x = new Vector3().crossVectors(y, z);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

/**
 * His one visible eye (the right; the model's own band covers the left) glows red: a dim almond filling the
 * eye opening with a hot iris in it. Placed along the head bone's own axes (so the idle clip's turned head
 * doesn't matter), snapped onto the face along the face direction, built in world metres and then attached
 * to the head (whose space is scaled by the model's normalisation; attach() compensates).
 */
export function createEyes(head: Object3D, o: EyeOptions): Eyes {
  let top: Object3D = head;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  const forward = HEAD_AXES.forward.clone().transformDirection(head.matrixWorld);
  const up = HEAD_AXES.up.clone().transformDirection(head.matrixWorld);
  const side = HEAD_AXES.left.clone().transformDirection(head.matrixWorld);
  const point = head.getWorldPosition(new Vector3()).addScaledVector(up, o.height).addScaledVector(side, o.side);
  const normal = forward.clone();
  if (o.surface?.length) {
    const hit = new Raycaster(point.clone().addScaledVector(forward, 0.3), forward.clone().negate()).intersectObjects(o.surface, false)[0];
    if (hit) {
      point.copy(hit.point);
      const n = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);
      // Keep it facing out of the face even on a ragged triangle.
      if (n && n.dot(forward) > 0.3) normal.copy(n);
    }
  }

  const group = new Group();
  group.name = 'eyes';
  const eye = new Group();
  eye.name = 'eye';
  const glow = (geometry: ShapeGeometry, color: Color, z: number) => {
    const m = new Mesh(geometry, new MeshBasicMaterial({ color, toneMapped: false }));
    m.position.z = z;
    eye.add(m);
  };
  // Sized to his eye opening (about 27 × 6 mm, narrowed): the iris and its hot core stay inside the lids.
  glow(almond(0.0128, 0.0031), OPENING_COLOR, 0);
  glow(almond(0.0058, 0.0028), EYE_COLOR, 0.0004);
  glow(almond(0.0024, 0.0017), CORE_COLOR, 0.0008);
  eye.position.copy(point).addScaledVector(normal, 0.0015);
  eye.quaternion.copy(surfaceFrame(normal, up));
  eye.rotateZ(-0.17); // the opening slopes down toward his nose
  group.add(eye);
  head.attach(group);

  return {
    group,
    update(timeSec) {
      eye.scale.y = Math.max(0.06, 1 - blinkAmount(timeSec, 7));
    },
    eyeWorld: (out) => eye.getWorldPosition(out),
    worldCenter: (out) => eye.getWorldPosition(out),
  };
}
