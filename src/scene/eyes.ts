import {
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Raycaster,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { HEAD_AXES } from '../rig/bones';

/** HDR red: well above the bloom threshold, and not tone-mapped, so it glows. */
export const EYE_COLOR = new Color(8, 0.25, 0.25);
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

/** A shallow oval dome, base on z = 0 and bulging toward +z. */
function dome(halfWidth: number, halfHeight: number, rise: number): SphereGeometry {
  const r = (halfHeight * halfHeight + rise * rise) / (2 * rise);
  const theta = Math.asin(halfHeight / r);
  const g = new SphereGeometry(r, 32, 8, 0, Math.PI * 2, 0, theta);
  g.rotateX(Math.PI / 2); // cap axis +Y → +Z
  g.translate(0, 0, -r * Math.cos(theta));
  g.scale(halfWidth / halfHeight, 1, 1);
  return g;
}

export interface EyeOptions {
  /** Height of the eye line above the head bone, along the head's up axis (m). */
  height: number;
  /** Distance between the eye and the patch centres (m). */
  spacing: number;
  /** Meshes to snap onto (the blindfold); without them the eye sits at the head-local point. */
  surface?: Object3D[];
}

export interface Eyes {
  group: Group;
  /** The patch's materials, so a reveal effect can treat them like the figure's. */
  materials: MeshStandardMaterial[];
  update(timeSec: number): void;
  /** World-space midpoint between the eye and the patch (the reveal spreads from here). */
  worldCenter(out: Vector3): Vector3;
  eyeWorld(out: Vector3): Vector3;
  patchWorld(out: Vector3): Vector3;
}

/** Orientation whose z is `normal` and whose y is `up`, flattened onto the surface. */
function surfaceFrame(normal: Vector3, up: Vector3): Quaternion {
  const z = normal.clone().normalize();
  const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  const x = new Vector3().crossVectors(y, z);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

/**
 * One glowing almond eye on his left and a lacquered, bronze-rimmed patch over his right, both laid on
 * the blindfold. Placed along the head bone's own axes (so the idle clip's turned head doesn't matter),
 * snapped onto `surface` along the face direction, built in world metres and then attached to the head
 * (the head's space is scaled by the model's normalisation; attach() compensates).
 */
export function createEyes(head: Object3D, o: EyeOptions): Eyes {
  let top: Object3D = head;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  const forward = HEAD_AXES.forward.clone().transformDirection(head.matrixWorld);
  const up = HEAD_AXES.up.clone().transformDirection(head.matrixWorld);
  const side = HEAD_AXES.left.clone().transformDirection(head.matrixWorld);
  const origin = head.getWorldPosition(new Vector3());
  const ray = new Raycaster();

  /** A world point on the face (his left for +1), snapped onto the blindfold, with the surface normal there. */
  function onFace(sign: number) {
    const point = origin.clone().addScaledVector(up, o.height).addScaledVector(side, (sign * o.spacing) / 2);
    const normal = forward.clone();
    if (o.surface?.length) {
      ray.set(point.clone().addScaledVector(forward, 0.3), forward.clone().negate());
      const hit = ray.intersectObjects(o.surface, false)[0];
      if (hit) {
        point.copy(hit.point);
        if (hit.face) {
          const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
          // Keep it facing out of the face even on a ragged triangle.
          if (n.dot(forward) > 0.3) normal.copy(n);
        }
      }
    }
    return { point, normal };
  }

  const group = new Group();
  group.name = 'eyes';

  const left = onFace(1);
  const eye = new Mesh(almond(0.0135, 0.0052), new MeshBasicMaterial({ color: EYE_COLOR, toneMapped: false }));
  eye.position.copy(left.point).addScaledVector(left.normal, 0.004);
  eye.quaternion.copy(surfaceFrame(left.normal, up));
  eye.rotateZ(0.17); // outer corner (toward his left, +x here) up
  group.add(eye);

  const right = onFace(-1);
  const lacquer = new MeshStandardMaterial({ color: 0x17111d, roughness: 0.3, metalness: 0.35 });
  const bronze = new MeshStandardMaterial({ color: 0xb08d57, roughness: 0.38, metalness: 1 });
  const patch = new Group();
  patch.name = 'eye-patch';
  patch.add(new Mesh(dome(0.026, 0.021, 0.007), lacquer));
  const rim = new Mesh(new TorusGeometry(0.021, 0.0017, 8, 40), bronze);
  rim.scale.x = 0.026 / 0.021;
  patch.add(rim);
  // Sunk a little, so its edge never floats off the curve of the blindfold.
  patch.position.copy(right.point).addScaledVector(right.normal, -0.0015);
  patch.quaternion.copy(surfaceFrame(right.normal, up));
  group.add(patch);
  head.attach(group);

  const a = new Vector3();
  return {
    group,
    materials: [lacquer, bronze],
    update(timeSec) {
      eye.scale.y = Math.max(0.06, 1 - blinkAmount(timeSec, 7));
    },
    eyeWorld: (out) => eye.getWorldPosition(out),
    patchWorld: (out) => patch.getWorldPosition(out),
    worldCenter(out) {
      eye.getWorldPosition(out);
      return out.add(patch.getWorldPosition(a)).multiplyScalar(0.5);
    },
  };
}
