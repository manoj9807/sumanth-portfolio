import { SLIT_SEAM } from '../intro/introFrame';
import { bolt, ELECTRIC, seeded, type Vec2 } from '../scene/electricity';

/** The cut rises this much to the right (radians): a little diagonal reads as a stroke, not a wipe. */
export const CUT_TILT = 0.12;
/** Scroll progress by which the slit has opened all the way. */
export const SLIT_OPEN_UNTIL = 0.05;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Height of the slit left by the cut: about a ninth of the screen, enough to frame the eye. */
export function slitHeight(viewportH: number): number {
  return Math.min(130, Math.max(64, viewportH * 0.11));
}

/** 0 at the top of the page, 1 once the visitor has scrolled SLIT_OPEN_UNTIL; eased. */
export function scrollOpen(progress: number): number {
  const t = clamp01(progress / SLIT_OPEN_UNTIL);
  return t * t * (3 - 2 * t);
}

/** Gap between the halves (px): `cut` parts the black into the slit, `scroll` opens it the rest of the way. */
export function slitGap(cut: number, scroll: number, viewportW: number, viewportH: number): number {
  const slit = slitHeight(viewportH) * clamp01(cut);
  const full = Math.hypot(viewportW, viewportH) * 1.05;
  return slit + (full - slit) * clamp01(scroll);
}

/** How far the crooked cut strays from a straight line (px): enough to read as torn, never enough to hide the eye. */
export function crackAmplitude(viewportH: number): number {
  return Math.min(22, slitHeight(viewportH) * 0.22);
}

/**
 * The crooked line of the cut across a w×h screen, through its centre, rising to the right by CUT_TILT. Straight
 * runs of irregular length meet in sharp kinks that zigzag about the line; near the centre (where the eye looks
 * through) the kinks shrink to under a tenth of the slit, so the eye stays framed. Same seed, same crack.
 */
export function crackEdge(seed: number, w: number, h: number): Vec2[] {
  const rand = seeded(seed);
  const amp = crackAmplitude(h);
  const line = (x: number) => h / 2 - Math.tan(CUT_TILT) * (x - w / 2);
  const end = w * 1.05;
  const pts: Vec2[] = [];
  let x = -w * 0.05;
  let side = rand() < 0.5 ? -1 : 1;
  while (x < end) {
    const near = Math.abs(x - w / 2);
    // 0.3 of the full kink at the centre (0.3 × 0.22 < 0.1 of the slit), rising to full a fifth of the way out.
    const reach = amp * (0.3 + 0.7 * smoothstep(0.08 * w, 0.2 * w, near));
    pts.push([x, line(x) + side * reach * (0.35 + 0.65 * rand())]);
    // Mostly zigzag; now and then two kinks on one side make a longer tear.
    if (rand() < 0.78) side = -side;
    x += 14 + rand() * 46;
  }
  pts.push([end, line(end) + side * amp * 0.5 * rand()]);
  return pts;
}

/** Height of the crack at x (linear between its kinks; held flat beyond its ends). */
export function edgeYAt(edge: Vec2[], x: number): number {
  if (x <= edge[0][0]) return edge[0][1];
  for (let i = 1; i < edge.length; i++) {
    const [x1, y1] = edge[i];
    if (x <= x1) {
      const [x0, y0] = edge[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return edge[edge.length - 1][1];
}

export interface SlitState {
  cut: number;
  scroll: number;
  shake?: [number, number];
  /** Glow of the cut edges. */
  seam?: number;
}

export interface Slit {
  set(s: SlitState): void;
}

/** Which crack the site uses: one fixed shape, so the cut looks the same on every visit. */
const CRACK_SEED = 23;
/** The arcs re-form this often (ms). */
const ARC_MS = 70;
/** Columns this close to the centre (share of the width) carry no arcs: the eye looks through there. */
const EYE_CLEAR = 0.07;
/** Gap-jumping arcs keep further out still. */
const JUMP_CLEAR = 0.12;

/** The polyline of the crack shifted down by dy (and across by dx), as screen points. */
const shifted = (edge: Vec2[], dx: number, dy: number): Vec2[] => edge.map(([x, y]) => [x + dx, y + dy]);

function path(g: CanvasRenderingContext2D, pts: Vec2[]): void {
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
}

/** One electric stroke: a soft violet glow under a thin white-violet core. */
function stroke(g: CanvasRenderingContext2D, lines: Vec2[][], k: number): void {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.shadowColor = ELECTRIC.glow;
  g.shadowBlur = 14;
  g.strokeStyle = ELECTRIC.glow;
  g.globalAlpha = 0.55 * k;
  g.lineWidth = 4;
  g.beginPath();
  for (const l of lines) path(g, l);
  g.stroke();
  g.shadowBlur = 0;
  g.strokeStyle = ELECTRIC.core;
  g.globalAlpha = 0.95 * k;
  g.lineWidth = 1.3;
  g.beginPath();
  for (const l of lines) path(g, l);
  g.stroke();
  g.restore();
}

/** Short arcs crawling along one edge of the crack, clear of the centre columns. */
function crawl(rand: () => number, edge: Vec2[], w: number, count: number): Vec2[][] {
  const out: Vec2[][] = [];
  for (let n = 0, tries = 0; n < count && tries < count * 6; tries++) {
    const span = 2 + Math.floor(rand() * 4);
    const i = Math.floor(rand() * (edge.length - span));
    const a = edge[i];
    const b = edge[i + span];
    if (Math.max(a[0], b[0]) > w * (0.5 - EYE_CLEAR) && Math.min(a[0], b[0]) < w * (0.5 + EYE_CLEAR)) continue;
    const { main, forks } = bolt(rand, a, b, { depth: 4, sway: 0.12, branches: 1 });
    out.push(main, ...forks);
    n++;
  }
  return out;
}

/** The two halves of the black left by the cut, drawn on one canvas above the scene, with electricity on the edges. */
export function mountSlit(root: HTMLElement): Slit {
  const canvas = document.createElement('canvas');
  canvas.className = 'slit-canvas';
  root.append(canvas);
  const g = canvas.getContext('2d');
  if (!g) throw new Error('slit: no 2D canvas context');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let edge: Vec2[] = [];
  let last = '';
  let state: SlitState = { cut: 0, scroll: 0 };

  const fit = () => {
    w = window.innerWidth;
    h = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    edge = crackEdge(CRACK_SEED, w, h);
    last = '';
  };

  const draw = (gap: number, sx: number, sy: number, k: number, tick: number) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const top = shifted(edge, sx, sy - gap / 2);
    const bottom = shifted(edge, sx, sy + gap / 2);
    const far = 1e5;
    g.fillStyle = '#000';
    g.beginPath();
    path(g, top);
    g.lineTo(top[top.length - 1][0], -far);
    g.lineTo(top[0][0], -far);
    g.closePath();
    g.fill();
    g.beginPath();
    path(g, bottom);
    g.lineTo(bottom[bottom.length - 1][0], far);
    g.lineTo(bottom[0][0], far);
    g.closePath();
    g.fill();
    if (k <= 0) return;

    g.globalCompositeOperation = 'lighter';
    // The edges themselves glow faintly, as the straight cut's did.
    g.save();
    g.strokeStyle = ELECTRIC.glow;
    g.globalAlpha = 0.6 * k;
    g.lineWidth = 1.5;
    g.shadowColor = ELECTRIC.glow;
    g.shadowBlur = 10;
    g.beginPath();
    path(g, top);
    path(g, bottom);
    g.stroke();
    g.restore();

    const rand = seeded(tick * 7919 + 13);
    const arcs = [...crawl(rand, top, w, 2 + Math.floor(rand() * 3)), ...crawl(rand, bottom, w, 2 + Math.floor(rand() * 3))];
    // Now and then an arc leaps the gap, well away from the eye.
    if (gap > 8 && rand() < 0.4) {
      const right = rand() < 0.5;
      const x = right ? w * (0.5 + JUMP_CLEAR + rand() * (0.5 - JUMP_CLEAR)) : w * (0.5 - JUMP_CLEAR - rand() * (0.5 - JUMP_CLEAR));
      const a: Vec2 = [x, edgeYAt(top, x)];
      const b: Vec2 = [x + (rand() - 0.5) * gap * 0.6, edgeYAt(bottom, x)];
      const { main, forks } = bolt(rand, a, b, { depth: 4, sway: 0.25, branches: 2 });
      arcs.push(main, ...forks);
    }
    stroke(g, arcs, k);
    g.globalCompositeOperation = 'source-over';
  };

  const render = () => {
    const s = state;
    const gap = slitGap(s.cut, s.scroll, w, h);
    const [sx, sy] = s.shake ?? [0, 0];
    const open = s.scroll >= 1;
    const seam = s.seam ?? 0;
    root.style.setProperty('--gap', `${gap.toFixed(1)}px`);
    root.dataset.open = String(open);
    if (open) {
      last = 'open';
      return;
    }
    // Arcs re-form every ARC_MS; under reduced motion they hold one still shape.
    const tick = reduced ? 0 : Math.floor(performance.now() / ARC_MS);
    const k = clamp01(seam / SLIT_SEAM);
    const key = `${gap.toFixed(1)}|${sx.toFixed(1)}|${sy.toFixed(1)}|${k.toFixed(2)}|${tick}|${w}x${h}`;
    if (key === last) return;
    last = key;
    draw(gap, sx, sy, k, tick);
  };

  fit();
  window.addEventListener('resize', () => {
    fit();
    render();
  });
  return {
    set(s) {
      state = s;
      render();
    },
  };
}
