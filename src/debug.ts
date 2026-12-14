export interface DebugCamera {
  position: [number, number, number];
  target: [number, number, number];
}

export interface DebugParams {
  /** Fixed scroll progress in [0, 1], or null to follow the real scroll position. */
  p: number | null;
  /** Pause secondary motion and blinking for deterministic screenshots. */
  freeze: boolean;
  /** Show one pose statically (validated against the pose library by the caller). */
  pose: string | null;
  /** Override the camera: `cam=px,py,pz,tx,ty,tz`. */
  cam: DebugCamera | null;
  /** JSON object of pose overrides merged onto the shown pose (for tuning). */
  tweak: Record<string, unknown> | null;
}

function readTweak(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function readCam(raw: string | null): DebugCamera | null {
  if (!raw) return null;
  const n = raw.split(',').map(Number);
  if (n.length !== 6 || n.some((v) => !Number.isFinite(v))) return null;
  return { position: [n[0], n[1], n[2]], target: [n[3], n[4], n[5]] };
}

export function readDebugParams(search: string): DebugParams {
  const q = new URLSearchParams(search);
  const raw = q.get('p');
  const n = raw === null || raw.trim() === '' ? Number.NaN : Number(raw);
  return {
    p: Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null,
    freeze: q.has('freeze'),
    pose: q.get('pose') || null,
    cam: readCam(q.get('cam')),
    tweak: readTweak(q.get('tweak')),
  };
}
