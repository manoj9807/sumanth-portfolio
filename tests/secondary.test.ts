import { AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { expect, test } from '@playwright/test';
import { filterSecondaryTracks } from '../src/scene/secondary';

test('keeps only hair, cloth and rope tracks', () => {
  const q = [0, 0, 0, 1];
  const clip = new AnimationClip('Take 001', 1, [
    new QuaternionKeyframeTrack('Hair_01_016.quaternion', [0], q),
    new QuaternionKeyframeTrack('CATRigLArm1_023.quaternion', [0], q),
    new VectorKeyframeTrack('Cloth_03_082.position', [0], [0, 0, 0]),
    new VectorKeyframeTrack('Ropes_01_070.scale', [0], [1, 1, 1]),
  ]);
  expect(filterSecondaryTracks(clip).tracks.map((t) => t.name)).toEqual([
    'Hair_01_016.quaternion',
    'Cloth_03_082.position',
    'Ropes_01_070.scale',
  ]);
});
