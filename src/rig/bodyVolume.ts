import { Bone, Matrix4, Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';

/** A convex outline in 2D, counter-clockwise. */
export type Hull = [number, number][];

const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Convex hull (Andrew's monotone chain), counter-clockwise, collinear points dropped. */
export function convexHull(points: [number, number][]): Hull {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const lower: Hull = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Hull = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Distance from (x, y) to the hull's outline: positive inside, negative outside; -Infinity for a degenerate hull. */
export function hullDepth(hull: Hull, x: number, y: number): number {
  if (hull.length < 3) return -Infinity;
  let inside = Infinity;
  let outside = Infinity;
  let isInside = true;
  for (let i = 0; i < hull.length; i++) {
    const [x0, y0] = hull[i];
    const [x1, y1] = hull[(i + 1) % hull.length];
    const ex = x1 - x0;
    const ey = y1 - y0;
    const len = Math.hypot(ex, ey);
    const side = (ex * (y - y0) - ey * (x - x0)) / len; // > 0: on the inner (left) side of this edge
    if (side < 0) isInside = false;
    inside = Math.min(inside, side);
    const t = Math.max(0, Math.min(1, ((x - x0) * ex + (y - y0) * ey) / (len * len)));
    outside = Math.min(outside, Math.hypot(x - (x0 + t * ex), y - (y0 + t * ey)));
  }
  return isInside ? inside : -outside;
}

/** A shape cut into horizontal slices of height `step` from `h0`, each slice its convex outline. */
export interface SliceStack {
  h0: number;
  step: number;
  hulls: (Hull | null)[];
  /** Each outline's edges as unit inward lines [nx, ny, c] (inside: nx·a + ny·b ≥ c), for the fast inside test. */
  lines: (Float64Array | null)[];
}

/** The hull's edges as inward unit lines, three numbers each. */
function edgeLines(hull: Hull): Float64Array {
  const out = new Float64Array(hull.length * 3);
  for (let i = 0; i < hull.length; i++) {
    const [x0, y0] = hull[i];
    const [x1, y1] = hull[(i + 1) % hull.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / len;
    const ny = (x1 - x0) / len;
    out.set([nx, ny, nx * x0 + ny * y0], i * 3);
  }
  return out;
}

/**
 * Slices points given as [height, a, b]. Each slice's outline also takes in its neighbours' points, so a thin
 * slice with few vertices is not left with a hole.
 */
export function buildSlices(points: [number, number, number][], step: number): SliceStack {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [h] of points) {
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const n = Math.max(1, Math.ceil((hi - lo) / step + 1e-9));
  const bins: [number, number][][] = Array.from({ length: n }, () => []);
  for (const [h, a, b] of points) bins[Math.min(n - 1, Math.floor((h - lo) / step))].push([a, b]);
  const hulls = bins.map((_, i) => {
    const pts = [...(bins[i - 1] ?? []), ...bins[i], ...(bins[i + 1] ?? [])];
    return pts.length >= 3 ? convexHull(pts) : null;
  });
  return { h0: lo, step, hulls, lines: hulls.map((h) => (h && h.length >= 3 ? edgeLines(h) : null)) };
}

/** Depth of [h, a, b] inside the stack: positive inside; -Infinity above, below or where a slice is empty. */
export function stackDepth(stack: SliceStack, h: number, a: number, b: number): number {
  const i = Math.floor((h - stack.h0) / stack.step);
  const hull = i >= 0 && i < stack.hulls.length ? stack.hulls[i] : null;
  return hull ? hullDepth(hull, a, b) : -Infinity;
}

/**
 * Fast inside test: how deep [h, a, b] is inside the stack when it is inside (same value as stackDepth), else
 * some value ≤ 0 (it stops at the first edge the point is outside of).
 */
export function stackInside(stack: SliceStack, h: number, a: number, b: number): number {
  const i = Math.floor((h - stack.h0) / stack.step);
  const lines = i >= 0 && i < stack.lines.length ? stack.lines[i] : null;
  if (!lines) return -1;
  let depth = Infinity;
  for (let k = 0; k < lines.length; k += 3) {
    const d = lines[k] * a + lines[k + 1] * b - lines[k + 2];
    if (d <= 0) return d;
    if (d < depth) depth = d;
  }
  return depth;
}

/** The bone that carries most of a vertex's skin weight. */
export function dominantBone(mesh: SkinnedMesh, i: number): Bone {
  const si = mesh.geometry.attributes.skinIndex;
  const sw = mesh.geometry.attributes.skinWeight;
  let best = 0;
  let bw = -1;
  for (let k = 0; k < 4; k++) {
    const w = sw.getComponent(i, k);
    if (w > bw) [bw, best] = [w, si.getComponent(i, k)];
  }
  return mesh.skeleton.bones[best];
}

export interface BodyVolume {
  /** Re-reads the body bones' current frames. Call after the spine is posed, before asking for depths. */
  refresh(): void;
  /** How deep (world units) a world point is inside the body: positive inside, negative or -Infinity outside. */
  depth(p: Vector3): number;
  /** Same as depth() for a point inside; for a point outside, some value ≤ 0 (much faster: no distance outside). */
  inside(p: Vector3): number;
}

interface Part {
  bone: Bone;
  /** Character up, right and forward in the bone's frame, taken when the volume was built. */
  axes: [Vector3, Vector3, Vector3];
  stack: SliceStack;
  /** Bounding sphere of the stack in the bone's frame: points outside it are skipped without slicing. */
  center: Vector3;
  radius: number;
  /** The bone's current world frame, inverted (rigid: position and rotation, no scale). */
  inv: Quaternion;
  at: Vector3;
}

const vT = new Vector3();

/**
 * The body (torso, neck, head) as one slice stack per body bone, measured from the skinned meshes as they stand
 * now: every vertex mostly skinned to a body bone joins that bone's stack, in the bone's own rigid frame, so each
 * stack bends and twists with its bone.
 */
export function createBodyVolume(meshes: SkinnedMesh[], isBody: (b: Bone) => boolean, root: Object3D, step = 0.02): BodyVolume {
  root.updateMatrixWorld(true);
  const rootQ = root.getWorldQuaternion(new Quaternion());
  const byBone = new Map<Bone, Vector3[]>();
  const v = new Vector3();
  for (const m of meshes) {
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) {
      const bone = dominantBone(m, i);
      if (!isBody(bone)) continue;
      m.getVertexPosition(i, v);
      m.localToWorld(v);
      if (!byBone.has(bone)) byBone.set(bone, []);
      byBone.get(bone)!.push(v.clone());
    }
  }
  const parts: Part[] = [];
  for (const [bone, pts] of byBone) {
    const inv = bone.getWorldQuaternion(new Quaternion()).invert();
    const at = bone.getWorldPosition(new Vector3());
    const axes = [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1)].map((a) =>
      a.applyQuaternion(rootQ).applyQuaternion(inv),
    ) as [Vector3, Vector3, Vector3];
    const inBone = pts.map((p) => p.clone().sub(at).applyQuaternion(inv));
    const local = inBone.map((l) => [l.dot(axes[0]), l.dot(axes[1]), l.dot(axes[2])] as [number, number, number]);
    const center = inBone.reduce((m, l) => m.add(l), new Vector3()).divideScalar(inBone.length);
    const radius = Math.max(...inBone.map((l) => l.distanceTo(center))) + 2 * step;
    parts.push({ bone, axes, stack: buildSlices(local, step), center, radius, inv: inv.clone(), at: at.clone() });
  }
  return {
    refresh() {
      for (const p of parts) {
        p.bone.getWorldQuaternion(p.inv).invert();
        p.bone.getWorldPosition(p.at);
      }
    },
    depth(p) {
      let best = -Infinity;
      for (const part of parts) {
        vT.copy(p).sub(part.at).applyQuaternion(part.inv);
        if (vT.distanceToSquared(part.center) > part.radius * part.radius) continue;
        const [u, x, z] = part.axes;
        const d = stackDepth(part.stack, vT.dot(u), vT.dot(x), vT.dot(z));
        if (d > best) best = d;
      }
      return best;
    },
    inside(p) {
      let best = 0;
      for (const part of parts) {
        vT.copy(p).sub(part.at).applyQuaternion(part.inv);
        if (vT.distanceToSquared(part.center) > part.radius * part.radius) continue;
        const [u, x, z] = part.axes;
        const d = stackInside(part.stack, vT.dot(u), vT.dot(x), vT.dot(z));
        if (d > best) best = d;
      }
      return best;
    },
  };
}

export interface LimbSamples {
  /** Deepest any sample point sits inside the body, with the limb as it stands now (world units); 0 if none is. */
  deepest(body: BodyVolume): number;
  /** Number of sample points. */
  readonly size: number;
}

const vJoint = new Vector3();
const vBase = new Vector3();
const vPart = new Vector3();
const vSkin = new Vector3();
const mOut = new Matrix4();

/** The samples of one mesh: bind-space positions and their four skin influences each. */
interface SampleGroup {
  mesh: SkinnedMesh;
  count: number;
  base: Float32Array;
  index: Uint16Array;
  weight: Float32Array;
  /** Skeleton slots the samples use, and a skinning matrix per slot (bone world × bone inverse), set per check. */
  used: number[];
  skin: Matrix4[];
}

/**
 * A sparse, even sampling of a limb's own vertices (one per `voxel` cube, chosen in the pose it stands in now),
 * for cheap body-overlap checks while an arm is being solved. Each sample is read where the skin puts it, exactly
 * as the full overlap measure reads every vertex: near the armpit the skin blends arm and torso, and a sample
 * carried rigidly by its bone can sit centimetres from the drawn surface. Samples within `skipNear` of `joint`
 * (as both stand at the time of the check) are left out: that is where the limb is meant to meet the body.
 * Skinning is three's linear blend (morph targets aside), with each bone's matrix built once per check.
 */
export function sampleLimb(
  meshes: SkinnedMesh[],
  isLimb: (b: Bone) => boolean,
  joint: Bone,
  skipNear: number,
  voxel = 0.03,
): LimbSamples {
  const at = joint.getWorldPosition(new Vector3());
  const seen = new Set<string>();
  const groups: SampleGroup[] = [];
  const v = new Vector3();
  let size = 0;
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    const si = m.geometry.attributes.skinIndex;
    const sw = m.geometry.attributes.skinWeight;
    const picked: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (!isLimb(dominantBone(m, i))) continue;
      m.getVertexPosition(i, v);
      m.localToWorld(v);
      if (v.distanceTo(at) < skipNear) continue;
      const key = `${Math.floor(v.x / voxel)},${Math.floor(v.y / voxel)},${Math.floor(v.z / voxel)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(i);
    }
    if (picked.length === 0) continue;
    const g: SampleGroup = {
      mesh: m,
      count: picked.length,
      base: new Float32Array(picked.length * 3),
      index: new Uint16Array(picked.length * 4),
      weight: new Float32Array(picked.length * 4),
      used: [],
      skin: [],
    };
    const used = new Set<number>();
    picked.forEach((i, k) => {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).toArray(g.base, k * 3);
      for (let c = 0; c < 4; c++) {
        g.index[k * 4 + c] = si.getComponent(i, c);
        g.weight[k * 4 + c] = sw.getComponent(i, c);
        if (g.weight[k * 4 + c] !== 0) used.add(g.index[k * 4 + c]);
      }
    });
    g.used = [...used];
    g.skin = m.skeleton.bones.map(() => new Matrix4());
    groups.push(g);
    size += picked.length;
  }
  return {
    size,
    deepest(body) {
      joint.getWorldPosition(vJoint);
      let best = 0;
      for (const g of groups) {
        const { bones, boneInverses } = g.mesh.skeleton;
        for (const k of g.used) g.skin[k].multiplyMatrices(bones[k].matrixWorld, boneInverses[k]);
        mOut.multiplyMatrices(g.mesh.matrixWorld, g.mesh.bindMatrixInverse);
        for (let k = 0; k < g.count; k++) {
          vBase.fromArray(g.base, k * 3);
          vSkin.set(0, 0, 0);
          for (let c = 0; c < 4; c++) {
            const w = g.weight[k * 4 + c];
            if (w !== 0) vSkin.addScaledVector(vPart.copy(vBase).applyMatrix4(g.skin[g.index[k * 4 + c]]), w);
          }
          vSkin.applyMatrix4(mOut);
          if (vSkin.distanceTo(vJoint) < skipNear) continue;
          best = Math.max(best, body.inside(vSkin));
        }
      }
      return best;
    },
  };
}
