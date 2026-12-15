export interface DebugCamera {
  position: [number, number, number];
  target: [number, number, number];
}

export interface DebugParams {
  /** Fixed scroll progress in [0, 1], or null to follow the real scroll position. */
  p: number | null;
  /** Pause secondary motion, blinking and the weather (no lightning strikes; rain, leaves and embers held still). */
  freeze: boolean;
  /** A frame of the baked film to pin him at (0–240 scroll film, 300–330 slash), for authoring. */
  frame: number | null;
  /** Override the camera: `cam=px,py,pz,tx,ty,tz`. */
  cam: DebugCamera | null;
  /** Flat, bright authoring light, so hands and joints read in screenshots. */
  studio: boolean;
}

/** Last frame of the baked film (the end of the slash). */
const LAST_FRAME = 330;

function readFrame(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= LAST_FRAME ? n : null;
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
    frame: readFrame(q.get('frame')),
    cam: readCam(q.get('cam')),
    studio: q.has('studio'),
  };
}
