import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Plane,
  Quaternion,
  Vector3,
} from 'three';

export const STALK_RADIUS = 0.045;
const NODE_SPACING = 0.35;
const GRAVITY = 9.81;

export interface BambooOptions {
  position: Vector3;
  height: number;
  cutHeight: number;
  cutTiltDeg: number;
  seed: number;
}

export interface Bamboo {
  group: Group;
  top: Group;
  hitProxy: Mesh;
  state: 'standing' | 'cut';
  cut(direction: Vector3): void;
  update(dt: number): void;
  setHover(on: boolean): void;
  /** 0 = sunk below the floor (hidden), 1 = standing. Reaching 0 regrows a cut stalk. */
  setRise(k: number): void;
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** How far the grove has sprouted: up early in the bamboo beat, back down at the start of the bow. */
export function groveRise(beat: string, beatT: number): number {
  if (beat === 'bamboo') return smoothstep(0, 0.4, beatT);
  if (beat === 'bow') return 1 - smoothstep(0, 0.2, beatT);
  return 0;
}

function rand(seed: number): () => number {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

/** A closed cylinder from y0 to y1 with swollen, darker nodes and a green gradient (vertex colours). */
function stalkGeometry(y0: number, y1: number, totalHeight: number, offset: number): BufferGeometry {
  const h = y1 - y0;
  const g = new CylinderGeometry(STALK_RADIUS, STALK_RADIUS, h, 14, Math.max(2, Math.ceil(h / 0.015)));
  g.translate(0, (y0 + y1) / 2, 0);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const low = new Color('#3d6a2c');
  const high = new Color('#93b860');
  const node = new Color('#2b4a1d');
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const phase = (((y - offset) % NODE_SPACING) + NODE_SPACING) % NODE_SPACING;
    const bulge = Math.exp(-((Math.min(phase, NODE_SPACING - phase) / 0.012) ** 2));
    pos.setX(i, pos.getX(i) * (1 + 0.14 * bulge));
    pos.setZ(i, pos.getZ(i) * (1 + 0.14 * bulge));
    c.copy(low).lerp(high, Math.min(1, y / totalHeight)).lerp(node, bulge * 0.8);
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Narrow drooping leaves fanned out from a point. */
function leafGeometry(at: Vector3, count: number, r: () => number): BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.6;
    const len = 0.16 + r() * 0.06;
    const dir = new Vector3(Math.cos(a), -0.35 - r() * 0.3, Math.sin(a)).normalize();
    const side = new Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.014);
    const mid = at.clone().addScaledVector(dir, len * 0.45);
    const tip = at.clone().addScaledVector(dir, len);
    for (const p of [at, mid.clone().add(side), tip, at, tip, mid.clone().sub(side)]) pts.push(p.x, p.y, p.z);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
  g.computeVertexNormals();
  return g;
}

/** Pale elliptical face where the stalk was cut (circle stretched along the dip). */
function capMesh(tiltRad: number, ground: Plane): Mesh {
  const m = new Mesh(
    new CircleGeometry(STALK_RADIUS * 1.02, 24),
    new MeshStandardMaterial({ color: '#b5a77c', roughness: 0.95, side: DoubleSide, clippingPlanes: [ground] }),
  );
  m.geometry.scale(1, 1 / Math.cos(tiltRad), 1);
  m.visible = false;
  return m;
}

export function createBamboo(o: BambooOptions): Bamboo {
  const r = rand(o.seed);
  const tilt = (o.cutTiltDeg * Math.PI) / 180;
  const overlap = STALK_RADIUS * 1.2 * Math.tan(tilt) + 0.01;
  const nodeOffset = r() * NODE_SPACING;
  const group = new Group();
  group.name = 'bamboo';
  group.position.copy(o.position);

  // Everything is clipped at the floor, so the stalks can sprout up through it.
  const ground = new Plane(new Vector3(0, 1, 0), -o.position.y);
  const material = () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, clipShadows: true });
  const bottomMat = material();
  const topMat = material();
  const bottom = new Mesh(stalkGeometry(0, o.cutHeight + overlap, o.height, nodeOffset), bottomMat);
  bottom.castShadow = true;
  group.add(bottom);

  // The top piece pivots about its own middle, so it can tumble.
  const pivotY = (o.cutHeight + o.height) / 2;
  const top = new Group();
  top.position.set(0, pivotY, 0);
  const topStalk = new Mesh(stalkGeometry(o.cutHeight - overlap, o.height, o.height, nodeOffset), topMat);
  topStalk.geometry.translate(0, -pivotY, 0);
  topStalk.castShadow = true;
  const leafMat = new MeshStandardMaterial({ color: '#5f8f3a', roughness: 0.7, side: DoubleSide, clipShadows: true, clippingPlanes: [ground] });
  top.add(topStalk);
  top.add(new Mesh(leafGeometry(new Vector3(0, o.height - pivotY - 0.12, 0), 4, r), leafMat));
  top.add(new Mesh(leafGeometry(new Vector3(0, o.height - pivotY - 0.42, 0), 3, r), leafMat));
  group.add(top);

  // Complementary clipping planes, kept in each piece's own space and re-derived in world space every frame.
  const bottomLocal = new Plane(new Vector3(0, -1, 0), o.cutHeight);
  const topLocal = new Plane(new Vector3(0, 1, 0), -(o.cutHeight - pivotY));
  const bottomWorld = new Plane();
  const topWorld = new Plane();
  bottomMat.clippingPlanes = [bottomWorld, ground];
  topMat.clippingPlanes = [topWorld, ground];
  const standingBottom = bottomLocal.clone();
  const standingTop = topLocal.clone();

  const bottomCap = capMesh(tilt, ground);
  const topCap = capMesh(tilt, ground);
  bottomCap.position.set(0, o.cutHeight, 0);
  topCap.position.set(0, o.cutHeight - pivotY, 0);
  group.add(bottomCap);
  top.add(topCap);

  const hitProxy = new Mesh(new CylinderGeometry(0.15, 0.15, o.height, 8), new MeshBasicMaterial({ visible: false }));
  hitProxy.position.y = o.height / 2;
  group.add(hitProxy);

  let phase: 'standing' | 'slide' | 'fall' | 'rest' = 'standing';
  const velocity = new Vector3();
  const downhill = new Vector3();
  const spinAxis = new Vector3();
  let spin = 0;
  let turned = 0;
  let slid = 0;
  const box = new Box3();
  const q = new Quaternion();

  function syncPlanes() {
    group.updateMatrixWorld(true);
    bottomWorld.copy(bottomLocal).applyMatrix4(bottom.matrixWorld);
    topWorld.copy(topLocal).applyMatrix4(topStalk.matrixWorld);
  }
  syncPlanes();

  const api: Bamboo = {
    group,
    top,
    hitProxy,
    state: 'standing',
    cut(direction) {
      if (api.state === 'cut') return;
      api.state = 'cut';
      // Direction into the group's frame, horizontal.
      const d = direction.clone().applyQuaternion(group.getWorldQuaternion(new Quaternion()).invert()).setY(0).normalize();
      // The plane dips along d: n ∝ up + tan(tilt)·d.
      const n = new Vector3(0, 1, 0).addScaledVector(d, Math.tan(tilt)).normalize();
      bottomLocal.setFromNormalAndCoplanarPoint(n.clone().negate(), new Vector3(0, o.cutHeight, 0));
      topLocal.setFromNormalAndCoplanarPoint(n, new Vector3(0, o.cutHeight - pivotY, 0));
      // Caps lie on the plane, stretched along the dip.
      const align = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n);
      const stretchAxis = new Vector3(0, 1, 0).applyQuaternion(align);
      const roll = new Quaternion().setFromUnitVectors(stretchAxis, d.clone().projectOnPlane(n).normalize());
      bottomCap.quaternion.copy(roll).multiply(align);
      topCap.quaternion.copy(bottomCap.quaternion);
      bottomCap.visible = topCap.visible = true;
      downhill.copy(d).multiplyScalar(Math.cos(tilt)).addScaledVector(new Vector3(0, 1, 0), -Math.sin(tilt));
      spinAxis.crossVectors(new Vector3(0, 1, 0), d).normalize();
      phase = 'slide';
    },
    update(dt) {
      if (phase === 'slide') {
        velocity.addScaledVector(downhill, GRAVITY * Math.sin(tilt) * dt);
        top.position.addScaledVector(velocity, dt);
        slid += velocity.length() * dt;
        // Once it has slid off the stump it falls freely, tipping over along the cut.
        if (slid > (STALK_RADIUS * 1.5) / Math.cos(tilt)) {
          phase = 'fall';
          spin = 3;
        }
      } else if (phase === 'fall') {
        velocity.y -= GRAVITY * dt;
        top.position.addScaledVector(velocity, dt);
        if (turned < Math.PI / 2) {
          const step = Math.min(spin * dt, Math.PI / 2 - turned);
          top.quaternion.premultiply(q.setFromAxisAngle(spinAxis, step));
          turned += step;
          spin += 5 * dt;
        }
        group.updateMatrixWorld(true);
        box.setFromObject(top);
        if (box.min.y < group.position.y) {
          top.position.y -= box.min.y - group.position.y;
          velocity.y = 0;
          velocity.multiplyScalar(Math.max(0, 1 - 8 * dt));
          if (turned >= Math.PI / 2 - 1e-6 && velocity.lengthSq() < 1e-4) phase = 'rest';
        }
      }
      syncPlanes();
    },
    setRise(k) {
      group.position.y = o.position.y - (o.height + 0.1) * (1 - k);
      group.visible = k > 0.001;
      if (k <= 0 && api.state === 'cut') {
        api.state = 'standing';
        phase = 'standing';
        top.position.set(0, pivotY, 0);
        top.quaternion.identity();
        velocity.set(0, 0, 0);
        spin = turned = slid = 0;
        bottomLocal.copy(standingBottom);
        topLocal.copy(standingTop);
        bottomCap.visible = topCap.visible = false;
      }
      syncPlanes();
    },
    setHover(on) {
      const e = on ? 0x1d2a10 : 0x000000;
      bottomMat.emissive.setHex(e);
      topMat.emissive.setHex(e);
    },
  };
  return api;
}
