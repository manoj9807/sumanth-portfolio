/** A tiny read-only window into the running page, used by the end-to-end tests. */
export interface SiteHook {
  ready: boolean;
  progress(): number;
  settled(): boolean;
  stats(): { calls: number; triangles: number };
  /** Figure placement in character space: pelvis position, right→left hip vector, lowest point. */
  probe?(): { pelvis: number[]; hips: number[]; minY: number; head: number[]; eye: number[]; patch: number[] };
  /** Acceptance measures of the pose last applied (metres). */
  poseReport?(): { rightHandError: number; swordError: number; bladeClearance: number; edge: number[]; faceYaw: number };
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
