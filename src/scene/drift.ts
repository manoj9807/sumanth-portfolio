import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import type { Stage } from './stage';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}
export interface Leaf {
  p: Vec3Like;
  v: Vec3Like;
  spin: number;
  age: number;
}
export interface Ember {
  p: Vec3Like;
  v: Vec3Like;
  life: number;
  age: number;
}
/** Leaves drift through a box around him: `half` metres to each side, from the ground up to `y`. */
export interface DriftBox {
  y: number;
  half: number;
}

/** A falling leaf never drops faster than this (m/s): it flutters down, it does not fall like a stone. */
const LEAF_TERMINAL = 0.9;
const LEAF_SETTLE = 0.55;
const DRIFT_BOX: DriftBox = { y: 5, half: 4 };
const LEAVES = 48;
const SHED_SLOTS = 12;
const EMBERS = 30;

/** One step of a drifting leaf: settles toward a slow fall, sways in the wind, starts again at the top. */
export function stepLeaf(l: Leaf, dt: number, wind: number, rand: () => number, box: DriftBox): void {
  l.age += dt;
  l.v.y += (-LEAF_SETTLE - l.v.y) * Math.min(1, dt * 1.5);
  l.v.y = Math.max(-LEAF_TERMINAL, Math.min(LEAF_TERMINAL, l.v.y));
  const sway = Math.sin(l.age * 1.7 + l.spin) * 0.45;
  l.p.x += (wind + sway) * dt;
  l.p.y += l.v.y * dt;
  l.p.z += (l.v.z + Math.cos(l.age * 1.3) * 0.2) * dt;
  l.spin += dt * 2.2;
  if (l.p.x > box.half) l.p.x -= 2 * box.half;
  if (l.p.x < -box.half) l.p.x += 2 * box.half;
  l.p.z = Math.max(-box.half, Math.min(box.half, l.p.z));
  if (l.p.y < 0) {
    l.p.x = (rand() * 2 - 1) * box.half;
    l.p.y = box.y * (0.8 + 0.2 * rand());
    l.p.z = (rand() * 2 - 1) * box.half;
    l.v.y = 0;
    l.age = 0;
  }
  l.p.y = Math.min(box.y, l.p.y);
}

/** The leaves a cut stalk throws off: ten, at the cut, flung a little outward and up. */
export function spawnShed(at: Vec3Like, rand: () => number): Leaf[] {
  return Array.from({ length: 10 }, () => {
    const a = rand() * Math.PI * 2;
    const r = 0.05 + rand() * 0.2;
    return {
      p: { x: at.x + Math.cos(a) * r, y: at.y + (rand() - 0.5) * 0.2, z: at.z + Math.sin(a) * r },
      v: { x: Math.cos(a) * 0.6, y: 0.3 + rand() * 0.3, z: Math.sin(a) * 0.6 },
      spin: rand() * 6,
      age: 0,
    };
  });
}

/** One step of an ember: rises slowly with a wobble, and starts again near his feet when it burns out. */
export function stepEmber(e: Ember, dt: number, rand: () => number): void {
  e.age += dt;
  if (e.age >= e.life) {
    e.p.x = (rand() - 0.5) * 1.6;
    e.p.y = 0.2 + rand() * 0.6;
    e.p.z = (rand() - 0.5) * 1.6;
    e.v.y = 0.15 + rand() * 0.2;
    e.life = 2.5 + rand() * 2.5;
    e.age = 0;
  }
  e.v.y = Math.max(0.15, Math.min(0.35, e.v.y));
  e.p.x += Math.sin(e.age * 2.3 + e.life) * 0.08 * dt;
  e.p.y += e.v.y * dt;
}

/** How bright an ember is over its life: up, then out. */
const emberGlow = (e: Ember) => Math.sin((Math.PI * e.age) / e.life);

function leafGeometry(): ShapeGeometry {
  // A bamboo leaf: long, narrow, pointed (about 12 cm).
  const s = new Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.012, 0.04, 0, 0.12);
  s.quadraticCurveTo(-0.012, 0.04, 0, 0);
  return new ShapeGeometry(s, 4);
}

function emberSprite(): CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

export interface Drift {
  group: Group;
  /** dt 0 holds everything still (?freeze); `night` brings it up with the night. */
  update(dt: number, night: number): void;
  /** A stalk was cut at `at`: shed a burst of leaves there. */
  shed(at: Vec3Like): void;
  leavesVisible(): boolean;
  embersVisible(): boolean;
}

/** Drifting bamboo leaves (one instanced draw) and faint red embers (one points draw). `hidden`: reduced motion. */
export function createDrift(stage: Pick<Stage, 'fadeWithNight'>, o: { hidden?: boolean } = {}): Drift {
  let seed = 9001;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const group = new Group();
  group.name = 'drift';
  group.visible = false;

  const leafMat = new MeshStandardMaterial({ color: 0x8a8a4e, roughness: 0.85, metalness: 0, side: DoubleSide });
  stage.fadeWithNight(leafMat);
  const leafMesh = new InstancedMesh(leafGeometry(), leafMat, LEAVES + SHED_SLOTS);
  leafMesh.name = 'leaves';
  leafMesh.frustumCulled = false;
  group.add(leafMesh);
  const leaves: Leaf[] = Array.from({ length: LEAVES }, () => ({
    p: { x: (rand() * 2 - 1) * DRIFT_BOX.half, y: rand() * DRIFT_BOX.y, z: (rand() * 2 - 1) * DRIFT_BOX.half },
    v: { x: 0, y: -LEAF_SETTLE, z: (rand() - 0.5) * 0.2 },
    spin: rand() * 6,
    age: rand() * 10,
  }));
  const shedLeaves: (Leaf | null)[] = Array.from({ length: SHED_SLOTS }, () => null);
  let nextShed = 0;

  const emberGeo = new BufferGeometry();
  const emberPos = new Float32Array(EMBERS * 3);
  const emberCol = new Float32Array(EMBERS * 3);
  emberGeo.setAttribute('position', new BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('color', new BufferAttribute(emberCol, 3));
  const emberColor = new Color();
  const emberMat = new PointsMaterial({
    size: 0.035,
    map: emberSprite(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const embers = new Points(emberGeo, emberMat);
  embers.name = 'embers';
  embers.frustumCulled = false;
  group.add(embers);
  const emberState: Ember[] = Array.from({ length: EMBERS }, () => ({
    p: { x: (rand() - 0.5) * 1.6, y: 0.2 + rand() * 1.6, z: (rand() - 0.5) * 1.6 },
    v: { x: 0, y: 0.15 + rand() * 0.2, z: 0 },
    life: 2.5 + rand() * 2.5,
    age: rand() * 2.5,
  }));

  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const pos = new Vector3();
  const one = new Vector3(1, 1, 1);
  const zero = new Vector3(0, 0, 0);
  const place = (i: number, l: Leaf | null) => {
    if (!l) {
      m.compose(pos.set(0, -10, 0), q.identity(), zero);
    } else {
      e.set(l.spin, l.spin * 0.7, l.spin * 1.3);
      m.compose(pos.set(l.p.x, l.p.y, l.p.z), q.setFromEuler(e), one);
    }
    leafMesh.setMatrixAt(i, m);
  };

  return {
    group,
    update(dt, night) {
      group.visible = !o.hidden && night > 0.01;
      if (!group.visible) return;
      for (const l of leaves) stepLeaf(l, dt, 0.35, rand, DRIFT_BOX);
      leaves.forEach((l, i) => place(i, l));
      shedLeaves.forEach((l, i) => {
        if (l) {
          l.v.y -= 2.5 * dt; // flung up, then caught by the air
          l.v.y = Math.max(-LEAF_TERMINAL, l.v.y);
          l.v.x *= 1 - Math.min(1, dt * 1.2);
          l.v.z *= 1 - Math.min(1, dt * 1.2);
          l.p.x += l.v.x * dt;
          l.p.y += l.v.y * dt;
          l.p.z += l.v.z * dt;
          l.spin += dt * 4;
          if (l.p.y <= 0) shedLeaves[i] = null;
        }
        place(LEAVES + i, shedLeaves[i]);
      });
      leafMesh.instanceMatrix.needsUpdate = true;
      // Red is the colour of the cut here; HDR so the bloom gives each ember a soft halo.
      emberColor.setRGB(3.2, 0.75, 0.4).multiplyScalar(night * 0.6);
      emberState.forEach((s, i) => {
        stepEmber(s, dt, rand);
        emberPos.set([s.p.x, s.p.y, s.p.z], i * 3);
        const k = emberGlow(s);
        emberCol.set([emberColor.r * k, emberColor.g * k, emberColor.b * k], i * 3);
      });
      emberGeo.attributes.position.needsUpdate = true;
      emberGeo.attributes.color.needsUpdate = true;
    },
    shed(at) {
      for (const l of spawnShed(at, rand)) {
        shedLeaves[nextShed] = l;
        nextShed = (nextShed + 1) % SHED_SLOTS;
      }
    },
    leavesVisible: () => group.visible,
    embersVisible: () => group.visible,
  };
}
