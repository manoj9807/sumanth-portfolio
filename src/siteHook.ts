import type { FilmReport } from './rig/filmReport';
/** A tiny read-only window into the running page, used by the end-to-end tests. */
export interface SiteHook {
  ready: boolean;
  progress(): number;
  settled(): boolean;
  stats(): { calls: number; triangles: number };
  /** Figure placement in character space: pelvis position, right→left hip vector, lowest point. */
  probe?(): { pelvis: number[]; hips: number[]; minY: number; head: number[]; eye: number[]; eyeParts: string[] };
  /** Acceptance measures of the pose last applied (metres). */
  /** Poses him at a frame of the baked film (0–240 scroll, 300–330 slash) and measures that pose. */
  filmReport?(frame: number): FilmReport;
  /** His on-screen box (CSS px): the posed body's bounding box (no sword or scabbard) projected through the camera. */
  figureBox?(): { left: number; top: number; right: number; bottom: number };
  /** The weather, for tests and authoring: force or pin a lightning flash, and see which effects are drawing. */
  weather?: {
    strike(): void;
    /** Holds the flash at k (0..1) until called with null. */
    pin(k: number | null): void;
    flash(): number;
    /** Strikes fired since the page loaded (forced or scheduled). */
    strikes(): number;
    visible(): { bolt: boolean; rain: boolean; leaves: boolean; embers: boolean };
  };
}

declare global {
  interface Window {
    __site?: SiteHook;
  }
}

export function installSiteHook(hook: SiteHook): SiteHook {
  window.__site = hook;
  return hook;
}
