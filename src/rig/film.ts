import { AnimationUtils, type AnimationAction, type AnimationClip, type AnimationMixer } from 'three';
import { withoutSecondaryTracks } from '../scene/secondary';
import { SLASH } from './slashAction';

/**
 * The baked film: one clip authored in Blender with real IK, sampled every frame. Frames 0–240 are the scroll
 * film (frame = progress × 240, beats as in BEATS); 300–330 are the bamboo slash, from the ready pose back to it.
 */
export const FILM = { fps: 24, scrollEnd: 240, slashStart: 300, slashEnd: 330 } as const;

/** The slash's keyed frames against seconds since the click: ready, wind-up, blade mid-cut, cut end, held, ready. */
const SLASH_KEYS: [number, number][] = [
  [0, 300],
  [SLASH.windup, 308],
  [SLASH.impact, 314],
  [SLASH.strike, 319],
  [SLASH.hold, 319],
  [SLASH.end, 330],
];

/** The scroll film's frame at a scroll progress. */
export function filmFrame(progress: number): number {
  return Math.min(1, Math.max(0, progress)) * FILM.scrollEnd;
}

/** The slash's frame at some seconds after the click; between keys it runs evenly, keeping Blender's easing. */
export function slashFrame(elapsed: number): number {
  if (elapsed <= 0) return SLASH_KEYS[0][1];
  for (let i = 1; i < SLASH_KEYS.length; i++) {
    const [t1, f1] = SLASH_KEYS[i];
    if (elapsed <= t1) {
      const [t0, f0] = SLASH_KEYS[i - 1];
      return f0 + ((elapsed - t0) / (t1 - t0)) * (f1 - f0);
    }
  }
  return SLASH_KEYS[SLASH_KEYS.length - 1][1];
}

export interface Film {
  /**
   * Poses him at a frame of the film (a frame past the scroll film plays the slash part outright), with an
   * optional slash blended over it by weight. Takes effect at the mixer's next update.
   */
  show(frame: number, slash: { frame: number; weight: number } | null): void;
}

/** Plays the baked film on the mixer, leaving hair, cloth and rope bones to the idle sway. */
export function createFilm(mixer: AnimationMixer, clip: AnimationClip): Film {
  const body = withoutSecondaryTracks(clip);
  // subclip's end frame is exclusive: one past the last frame keeps it.
  const part = (name: string, from: number, to: number): AnimationAction => {
    const a = mixer.clipAction(AnimationUtils.subclip(body, name, from, to + 1, FILM.fps));
    a.play();
    a.paused = true;
    return a;
  };
  const scroll = part('scroll', 0, FILM.scrollEnd);
  const cut = part('slash', FILM.slashStart, FILM.slashEnd);
  const at = (a: AnimationAction, frame: number, from: number, weight: number) => {
    a.time = (frame - from) / FILM.fps;
    a.setEffectiveWeight(weight);
  };
  return {
    show(frame, slash) {
      if (frame >= FILM.slashStart) {
        at(cut, Math.min(frame, FILM.slashEnd), FILM.slashStart, 1);
        at(scroll, 0, 0, 0);
        return;
      }
      const w = slash ? Math.min(1, Math.max(0, slash.weight)) : 0;
      at(scroll, Math.min(frame, FILM.scrollEnd), 0, 1 - w);
      at(cut, slash ? Math.min(Math.max(slash.frame, FILM.slashStart), FILM.slashEnd) : FILM.slashStart, FILM.slashStart, w);
    },
  };
}
