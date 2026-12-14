import { Color, Group, Mesh, MeshBasicMaterial, Object3D, Quaternion, Raycaster, Shape, ShapeGeometry, Vector3 } from 'three';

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

export interface Eyes {
  group: Group;
  update(timeSec: number): void;
  /** World-space midpoint between the eyes (the ink spreads from here). */
  worldCenter(out: Vector3): Vector3;
}

/**
 * Two glowing almond eyes on the blindfold. Placed in character space (snapped onto `surface` along
 * the character's forward axis when given), then attached to the head so they follow it.
 */
export function createEyes(head: Object3D, center: Vector3, spacing: number, root: Object3D, surface: Object3D[] = []): Eyes {
  root.updateMatrixWorld(true);
  const rootQ = root.getWorldQuaternion(new Quaternion());
  const forward = new Vector3(0, 0, 1).applyQuaternion(rootQ);
  const material = new MeshBasicMaterial({ color: EYE_COLOR, toneMapped: false });
  const geometry = almond(0.0135, 0.0052);
  const group = new Group();
  group.name = 'eyes';
  const ray = new Raycaster();
  const meshes = [-1, 1].map((side) => {
    const world = root.localToWorld(center.clone().add(new Vector3((side * spacing) / 2, 0, 0)));
    if (surface.length) {
      ray.set(world.clone().addScaledVector(forward, 0.5), forward.clone().negate());
      const hit = ray.intersectObjects(surface, false)[0];
      if (hit) world.copy(hit.point);
    }
    world.addScaledVector(forward, 0.004);
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(world);
    mesh.quaternion.copy(rootQ);
    mesh.rotateZ(side * 0.17); // outer corners up
    group.add(mesh);
    return mesh;
  });
  head.attach(group);
  const a = new Vector3();
  return {
    group,
    update(timeSec) {
      const open = Math.max(0.06, 1 - blinkAmount(timeSec, 7));
      for (const m of meshes) m.scale.y = open;
    },
    worldCenter(out) {
      meshes[0].getWorldPosition(out);
      return out.add(meshes[1].getWorldPosition(a)).multiplyScalar(0.5);
    },
  };
}
