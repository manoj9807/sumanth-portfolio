export interface DebugParams {
  /** Fixed scroll progress in [0, 1], or null to follow the real scroll position. */
  p: number | null;
  /** Pause secondary motion and blinking for deterministic screenshots. */
  freeze: boolean;
  /** Show one pose statically (validated against the pose library by the caller). */
  pose: string | null;
}

export function readDebugParams(search: string): DebugParams {
  const q = new URLSearchParams(search);
  const raw = q.get('p');
  const n = raw === null || raw.trim() === '' ? Number.NaN : Number(raw);
  return {
    p: Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null,
    freeze: q.has('freeze'),
    pose: q.get('pose') || null,
  };
}
