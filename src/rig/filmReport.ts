import { Line3, Quaternion, Vector3, type Bone, type SkinnedMesh } from 'three';
import type { Samurai } from '../scene/samurai';
import { HEAD_AXES, type BoneKey } from './bones';
import { createBodyVolume, dominantBone } from './bodyVolume';
import type { Blade } from './blade';

/** Bones whose vertices make up the body the arms and the sword must stay out of. */
const BODY_BONES: BoneKey[] = ['pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head'];
/** Bones carrying each arm's vertices (the right arm wears the shoulder and forearm armour). */
const LEFT_ARM = /^CATRigLArm(1|2|Palm|Digit)/;
const RIGHT_ARM = /^(CATRigRArm(1|2|Palm|Digit)|Armor0)/;
const LEFT_HAND = /^CATRigLArm(Palm|Digit)/;
const RIGHT_HAND = /^CATRigRArm(Palm|Digit)/;
/** Arm vertices this near the shoulder joint are the armpit fold, where sleeve meets body by design (m). */
export const SHOULDER_ZONE = 0.12;
/** The window ahead of his face, in the figure's own frame (m): no arm or blade should hang in it. */
export const FACE_WINDOW = { halfWidth: 0.08, y: [1.54, 1.78], z: [0.06, 1.2] } as const;
/** The blade's first few cm sit by the hands; its clearance from the body is measured from here to the tip (m). */
const GUARD_SKIP = 0.05;

export interface FilmReport {
  /** Deepest arm vertex inside the torso, per arm (m; ≤ 0 means outside). */
  armInBody: [number, number];
  /** Deepest point of the handle inside the torso (m). */
  handleInBody: number;
  /** Closest any non-arm body vertex comes to the blade (m). */
  bladeClearance: number;
  /** Arm vertices inside the window ahead of his face. */
  faceArms: number;
  /** 2 cm samples of the blade (tsuba to tip) inside the window ahead of his face. */
  faceBlade: number;
  /** Each hand's centre to the handle, between tsuba and pommel (m). */
  gripGap: [number, number];
  /** Upward part of the blade's direction, tsuba to tip (1 = straight up). */
  bladeUp: number;
  /** Each elbow's bend from a straight arm (degrees). */
  elbowBend: [number, number];
  /**
   * Which way each elbow sticks out from the shoulder–wrist line, as a unit vector in his own frame
   * (+x his left, +y up, +z forward).
   */
  elbowDir: [[number, number, number], [number, number, number]];
  /** Horizontal angle from where his body faces to where his face points (degrees, + toward his left). */
  faceYaw: number;
}

type Vert = [SkinnedMesh, number];

/** Measures the pose the figure is in: call after the mixer has posed him. Builds its body volume on first use. */
export function createFilmReport(s: Samurai, props: Blade): () => FilmReport {
  const meshes = s.meshes.filter((m) => m !== s.swordMesh && m !== s.scabbardMesh);
  const pick = (test: (b: Bone) => boolean): Vert[] => {
    const out: Vert[] = [];
    for (const m of meshes) for (let i = 0; i < m.geometry.attributes.position.count; i++) if (test(dominantBone(m, i))) out.push([m, i]);
    return out;
  };
  const leftArm = pick((b) => LEFT_ARM.test(b.name));
  const rightArm = pick((b) => RIGHT_ARM.test(b.name));
  const leftHand = pick((b) => LEFT_HAND.test(b.name));
  const rightHand = pick((b) => RIGHT_HAND.test(b.name));
  const body = pick((b) => !LEFT_ARM.test(b.name) && !RIGHT_ARM.test(b.name));
  const bodyBones = new Set<Bone>(BODY_BONES.map((k) => s.bones[k]));
  let volume: ReturnType<typeof createBodyVolume> | null = null;

  const v = new Vector3();
  const w = new Vector3();
  const world = ([m, i]: Vert, out: Vector3) => m.localToWorld(m.getVertexPosition(i, out));
  const inFace = (p: Vector3) => {
    s.root.worldToLocal(w.copy(p));
    return Math.abs(w.x) < FACE_WINDOW.halfWidth && w.y > FACE_WINDOW.y[0] && w.y < FACE_WINDOW.y[1] && w.z > FACE_WINDOW.z[0] && w.z < FACE_WINDOW.z[1];
  };

  return () => {
    s.root.updateMatrixWorld(true);
    volume ??= createBodyVolume(meshes, (b) => bodyBones.has(b), s.root);
    volume.refresh();
    const vol = volume;
    const overlap = (verts: Vert[], shoulder: Bone) => {
      const sh = shoulder.getWorldPosition(new Vector3());
      let best = -Infinity;
      for (const x of verts) {
        world(x, v);
        if (v.distanceTo(sh) >= SHOULDER_ZONE) best = Math.max(best, vol.depth(v));
      }
      return best;
    };

    const base = new Vector3();
    const tip = new Vector3();
    props.swordSegment(base, tip);
    const tsuba = props.tsubaWorld(new Vector3());
    const pommel = props.pommelWorld(new Vector3());

    let handleInBody = -Infinity;
    const steps = Math.ceil(tsuba.distanceTo(pommel) / 0.01);
    for (let i = 0; i <= steps; i++) handleInBody = Math.max(handleInBody, vol.depth(v.lerpVectors(tsuba, pommel, i / steps)));

    const blade = new Line3(base.clone().add(tip.clone().sub(base).setLength(GUARD_SKIP)), tip.clone());
    const near = new Vector3();
    let gap2 = Infinity;
    for (const x of body) gap2 = Math.min(gap2, blade.closestPointToPoint(world(x, v), true, near).distanceToSquared(v));

    let faceArms = 0;
    for (const x of leftArm) if (inFace(world(x, v))) faceArms++;
    for (const x of rightArm) if (inFace(world(x, v))) faceArms++;
    let faceBlade = 0;
    const len = base.distanceTo(tip);
    for (let d = 0; d <= len; d += 0.02) if (inFace(v.lerpVectors(base, tip, d / len))) faceBlade++;

    const handle = new Line3(tsuba, pommel);
    const gripGap = (verts: Vert[]) => {
      const c = new Vector3();
      for (const x of verts) c.add(world(x, v));
      c.divideScalar(verts.length);
      return handle.closestPointToPoint(c, true, near).distanceTo(c);
    };

    const elbow = (upper: Bone, fore: Bone, hand: Bone) => {
      const a = s.root.worldToLocal(upper.getWorldPosition(new Vector3()));
      const e = s.root.worldToLocal(fore.getWorldPosition(new Vector3()));
      const h = s.root.worldToLocal(hand.getWorldPosition(new Vector3()));
      const bend = 180 - (a.clone().sub(e).angleTo(h.clone().sub(e)) * 180) / Math.PI;
      const out = e.clone().sub(new Line3(a, h).closestPointToPoint(e, false, new Vector3())).normalize();
      return { bend, dir: out.toArray() as [number, number, number] };
    };
    const q = new Quaternion();
    const face = HEAD_AXES.forward.clone().applyQuaternion(s.bones.head.getWorldQuaternion(q)).setY(0).normalize();
    const ahead = new Vector3(0, 0, 1).applyQuaternion(s.root.getWorldQuaternion(q)).setY(0).normalize();
    const faceYaw = (Math.atan2(face.x * ahead.z - face.z * ahead.x, face.dot(ahead)) * 180) / Math.PI;

    const le = elbow(s.bones.lUpperArm, s.bones.lForearm, s.bones.lHand);
    const re = elbow(s.bones.rUpperArm, s.bones.rForearm, s.bones.rHand);

    return {
      armInBody: [overlap(leftArm, s.bones.lUpperArm), overlap(rightArm, s.bones.rUpperArm)],
      handleInBody,
      bladeClearance: Math.sqrt(gap2),
      faceArms,
      faceBlade,
      gripGap: [gripGap(leftHand), gripGap(rightHand)],
      bladeUp: tip.clone().sub(tsuba).normalize().y,
      elbowBend: [le.bend, re.bend],
      elbowDir: [le.dir, re.dir],
      faceYaw,
    };
  };
}
