import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  type Scene,
  Vector3,
} from 'three';
import { bolt, createStrikeClock, ELECTRIC, seeded, strikeEnvelope, type Vec2 } from './electricity';

/** Bolts strike this far from the camera (m): well behind the grove, inside the sky dome (radius 40). */
export const BOLT_DISTANCE = 28;
/** Bolts land within this share of the horizontal field of view either side of where the camera looks. */
const SPREAD = 0.35;
/** The bolt draws down from the cloud over this long (ms). */
const DRAW_MS = 80;
/** HDR gain of the core (bloom catches it) and of the wide glow around it. */
const CORE_GAIN = 4;
const GLOW_GAIN = 0.45;
const CORE_WIDTH = 0.12;
const GLOW_WIDTH = 0.7;

/**
 * Where the next bolt strikes, for a camera looking along heading `camYawRad` (atan2(x, z) of its view) with
 * horizontal field of view `hfovRad`. x and z are offsets from the camera; y is height in the world.
 */
export function boltPlacement(
  camYawRad: number,
  hfovRad: number,
  rand: () => number,
): { from: Vector3; to: Vector3; normal: Vector3 } {
  const heading = camYawRad + (rand() * 2 - 1) * SPREAD * hfovRad;
  const dist = BOLT_DISTANCE + (rand() - 0.5) * 0.8;
  const dir = new Vector3(Math.sin(heading), 0, Math.cos(heading));
  const side = new Vector3(dir.z, 0, -dir.x);
  const from = dir.clone().multiplyScalar(dist).setY(11 + rand() * 4);
  const to = dir
    .clone()
    .multiplyScalar(dist)
    .addScaledVector(side, (rand() - 0.5) * 6)
    .setY(1 + rand() * 2);
  return { from, to, normal: dir.clone().negate() };
}

export interface Lightning {
  /** `enabled`: the night is up and motion is allowed. dt 0 (?freeze) stops the automatic strikes. */
  update(nowMs: number, dtSec: number, camera: PerspectiveCamera, enabled: boolean): { flash: number; dir: Vector3 };
  /** Strike now, if lightning is allowed at the moment. */
  strike(): void;
  /** Hold the flash at k (0..1), for screenshots and tests; null lets it run again. */
  pin(k: number | null): void;
  state(): { flash: number; next: number; strikes: number; bolt: boolean };
}

/** Distant forked lightning: one additive ribbon mesh, rebuilt per strike, plus the flash it throws on the night. */
export function createLightning(scene: Scene): Lightning {
  const rand = seeded(20261215);
  const clock = createStrikeClock(rand);
  const geometry = new BufferGeometry();
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: false, // the sky ignores the fog too: the bolt is seen through the mist
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'lightning';
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  const core = new Color(ELECTRIC.core).multiplyScalar(CORE_GAIN);
  const glow = new Color(ELECTRIC.glow).multiplyScalar(GLOW_GAIN);
  const dir = new Vector3(0, 0.4, -1).normalize();
  const view = new Vector3();
  let vertexCount = 0;
  let built = false;
  let strikeAt: number | null = null;
  let pinned: number | null = null;
  let allowed = false;
  let strikes = 0;
  let flash = 0;
  let lastCamera: PerspectiveCamera | null = null;
  let now = 0;

  /** Lays a new bolt (and its forks) as camera-facing ribbons somewhere in the current shot. */
  const build = (camera: PerspectiveCamera) => {
    camera.getWorldDirection(view);
    const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const p = boltPlacement(Math.atan2(view.x, view.z), hfov, rand);
    const side = new Vector3(p.normal.z, 0, -p.normal.x).negate();
    const base = new Vector3(p.from.x + camera.position.x, 0, p.from.z + camera.position.z);
    const toSide = new Vector3(p.to.x - p.from.x, 0, p.to.z - p.from.z).dot(side);
    const path = bolt(rand, [0, p.from.y], [toSide, p.to.y], { depth: 6, sway: 0.16, branches: 3 });
    const at = (q: Vec2) => base.clone().addScaledVector(side, q[0]).setY(q[1]);
    const pos: number[] = [];
    const col: number[] = [];
    const ribbon = (line: Vec2[], width: number, c: Color) => {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nu = (-(b[1] - a[1]) / len) * width * 0.5;
        const nv = ((b[0] - a[0]) / len) * width * 0.5;
        const quad = [at([a[0] + nu, a[1] + nv]), at([a[0] - nu, a[1] - nv]), at([b[0] + nu, b[1] + nv]), at([b[0] - nu, b[1] - nv])];
        for (const k of [0, 1, 2, 2, 1, 3]) {
          pos.push(quad[k].x, quad[k].y, quad[k].z);
          col.push(c.r, c.g, c.b);
        }
      }
    };
    // Main path first, top to bottom, so a growing draw range reads as the bolt coming down; forks after it.
    ribbon(path.main, GLOW_WIDTH, glow);
    ribbon(path.main, CORE_WIDTH, core);
    for (const f of path.forks) {
      ribbon(f, GLOW_WIDTH * 0.5, glow);
      ribbon(f, CORE_WIDTH * 0.6, core);
    }
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    vertexCount = pos.length / 3;
    // The flash comes from the bolt's side of the sky.
    dir.copy(at(path.main[Math.floor(path.main.length / 2)])).sub(camera.position).normalize();
    built = true;
  };

  return {
    update(nowMs, dtSec, camera, enabled) {
      now = nowMs;
      lastCamera = camera;
      allowed = enabled;
      if (pinned === null && clock.tick(dtSec, enabled)) {
        build(camera);
        strikeAt = nowMs;
        strikes++;
      }
      if (pinned !== null) {
        if (!built) build(camera);
        flash = pinned;
        geometry.setDrawRange(0, vertexCount);
      } else if (strikeAt !== null) {
        const ms = nowMs - strikeAt;
        flash = enabled ? strikeEnvelope(ms) : 0;
        const drawn = Math.min(1, ms / DRAW_MS);
        geometry.setDrawRange(0, Math.floor((vertexCount * drawn) / 3) * 3);
        if (flash <= 0 && ms > DRAW_MS) strikeAt = null;
      } else {
        flash = 0;
      }
      mesh.visible = built && flash > 0.001;
      material.color.setScalar(flash);
      return { flash, dir };
    },
    strike() {
      if (!allowed || !lastCamera) return;
      build(lastCamera);
      strikeAt = now;
      strikes++;
    },
    pin(k) {
      pinned = k === null ? null : Math.min(1, Math.max(0, k));
    },
    state: () => ({ flash, next: clock.next(), strikes, bolt: mesh.visible }),
  };
}
