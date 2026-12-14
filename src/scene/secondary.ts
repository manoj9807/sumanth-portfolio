import { AnimationClip } from 'three';

const SECONDARY = /^(Hair_|Cloth_|Ropes_)/;

/** The idle clip restricted to hair, cloth and rope bones, so it can sway on top of authored body poses. */
export function filterSecondaryTracks(clip: AnimationClip): AnimationClip {
  return new AnimationClip(
    `${clip.name} (secondary)`,
    clip.duration,
    clip.tracks.filter((t) => SECONDARY.test(t.name)),
  );
}
