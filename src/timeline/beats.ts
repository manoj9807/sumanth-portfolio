import type { PoseId } from '../rig/poses';

export type BeatId = 'reveal' | 'draw' | 'guard' | 'cut' | 'bamboo' | 'bow';
export type PanelId = 'name' | 'about' | 'skills' | 'outro';
export type Vec3 = [number, number, number];
export interface CameraState {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export interface Beat {
  id: BeatId;
  start: number;
  end: number;
  /** Poses stepped through in the first 60 % of the beat, starting from the previous beat's last pose. */
  poses: PoseId[];
  camera: CameraState;
  /** Used as-is on narrow (portrait) screens instead of camera + NARROW_FOV_BONUS. */
  narrowCamera?: CameraState;
  panel?: PanelId;
}

/** Portrait screens see a sliver horizontally, so every shot opens up by this many degrees. */
export const NARROW_FOV_BONUS = 8;

export const BEATS: Beat[] = [
  { id: 'reveal', start: 0, end: 0.14, poses: ['rest'], camera: { position: [0, 1.15, 4.6], target: [0, 0.95, 0], fov: 35 } },
  { id: 'draw', start: 0.14, end: 0.3, poses: ['halfDrawn', 'drawn'], camera: { position: [1.6, 1.3, 3.6], target: [-0.55, 1.05, 0], fov: 35 }, panel: 'name' },
  // The right hand leaves the scabbard (it stays in the belt) and joins the handle.
  { id: 'guard', start: 0.3, end: 0.46, poses: ['guard'], camera: { position: [-1.8, 1.4, 3.4], target: [0.8, 1.0, 0.25], fov: 35 }, panel: 'about' },
  { id: 'cut', start: 0.46, end: 0.62, poses: ['jodan', 'cutEnd'], camera: { position: [-0.3, 1.6, 3.9], target: [-0.75, 1.1, 0], fov: 35 }, panel: 'skills' },
  { id: 'bamboo', start: 0.62, end: 0.86, poses: ['ready'], camera: { position: [1.55, 2.2, 5.8], target: [-1.05, 1.15, 1.2], fov: 40 },
    // On a phone the whole grove has to fit across a narrow frame: further back, centred, from higher.
    narrowCamera: { position: [1.6, 3.2, 8.5], target: [0, 0.8, 0.8], fov: 50 } },
  // Right hand back to the scabbard mouth, blade back onto the scabbard line, slide it home, bow. Seen from three
  // quarters (head-on, a bow reads as a slouch), aimed low so the figure sits above the closing panel.
  { id: 'bow', start: 0.86, end: 1, poses: ['halfDrawn', 'bow'], camera: { position: [3.0, 1.1, 4.4], target: [0.3, 0.42, 0], fov: 35 }, panel: 'outro' },
];
