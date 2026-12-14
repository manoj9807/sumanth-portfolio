/** A tiny read-only window into the running page, used by the end-to-end tests. */
export interface SiteHook {
  ready: boolean;
  progress(): number;
  settled(): boolean;
  stats(): { calls: number; triangles: number };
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
