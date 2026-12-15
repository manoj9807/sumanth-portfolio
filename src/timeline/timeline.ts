import type { PoseId } from '../rig/poses';
import { BEATS, NARROW_FOV_BONUS, type Beat, type BeatId, type CameraState, type PanelId, type Vec3 } from './beats';

/** Where the film opens: straight on his glowing eye (measured at the top of the film), framed by the slit. */
export const EYES_CAMERA: CameraState = { position: [-0.03, 1.653, 0.62], target: [-0.03, 1.653, 0], fov: 30 };

export interface TimelineSample {
  beat: BeatId;
  beatT: number;
  poseFrom: PoseId;
  poseTo: PoseId;
  poseT: number;
  camera: CameraState;
  /** 0..1 progress of the reveal spreading over him from the eye. */
  ink: number;
  /** 0 = black, 1 = the full night (sky, ground, mist); comes up just behind the reveal. */
  night: number;
  panels: Record<PanelId, number>;
  bambooActive: boolean;
}

/** Share of each beat spent moving; the rest holds. */
const MOVE = 0.6;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
// Exact at both ends, so a held shot equals its beat camera.
const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** The narrow-screen version of a shot: wider, and aimed at his own axis (no side panel to leave room for). */
const widened = (c: CameraState): CameraState => ({ position: c.position, target: [0, c.target[1], 0], fov: c.fov + NARROW_FOV_BONUS });
const shotOf = (b: Beat, narrow: boolean): CameraState => (narrow ? (b.narrowCamera ?? widened(b.camera)) : b.camera);

/** `narrow`: a portrait screen, which gets wider shots (and the grove its own framing). */
export function sampleTimeline(progress: number, narrow = false): TimelineSample {
  const p = clamp01(progress);
  let i = BEATS.findIndex((b) => p < b.end);
  if (i < 0) i = BEATS.length - 1;
  const beat = BEATS[i];
  const beatT = clamp01((p - beat.start) / (beat.end - beat.start));
  const move = clamp01(beatT / MOVE);

  const chain: PoseId[] = [i > 0 ? BEATS[i - 1].poses.at(-1)! : beat.poses[0], ...beat.poses];
  const steps = beat.poses.length;
  let poseFrom: PoseId;
  let poseTo: PoseId;
  let poseT: number;
  if (move >= 1) {
    poseFrom = poseTo = chain.at(-1)!;
    poseT = 1;
  } else {
    const seg = Math.min(steps - 1, Math.floor(move * steps));
    poseFrom = chain[seg];
    poseTo = chain[seg + 1];
    poseT = smoothstep(0, 1, move * steps - seg);
  }

  const opening = narrow ? { ...EYES_CAMERA, fov: EYES_CAMERA.fov + NARROW_FOV_BONUS } : EYES_CAMERA;
  const from = i > 0 ? shotOf(BEATS[i - 1], narrow) : opening;
  const to = shotOf(beat, narrow);
  const k = smoothstep(0, 1, move);
  const camera: CameraState = {
    position: lerp3(from.position, to.position, k),
    target: lerp3(from.target, to.target, k),
    fov: lerp(from.fov, to.fov, k),
  };

  const panels: Record<PanelId, number> = { name: 0, about: 0, skills: 0, outro: 0 };
  if (beat.panel) {
    const fadeOut = beat.panel === 'outro' ? 0 : smoothstep(0.92, 1, beatT);
    panels[beat.panel] = smoothstep(0.35, 0.55, beatT) * (1 - fadeOut);
  }

  return {
    beat: beat.id,
    beatT,
    poseFrom,
    poseTo,
    poseT,
    camera,
    ink: i === 0 ? smoothstep(0.15, 0.95, beatT) : 1,
    night: i === 0 ? smoothstep(0.35, 0.95, beatT) : 1,
    panels,
    bambooActive: beat.id === 'bamboo',
  };
}
