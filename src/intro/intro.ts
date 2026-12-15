import { CUT_TILT } from '../ui/slit';
import { INTRO_SLOW, INTRO_TOTAL, introFrame, type IntroFrame } from './introFrame';

export interface Intro {
  setProgress(fraction: number): void;
  done: Promise<void>;
}

/** Reduced motion: the loading screen simply fades onto the slit. */
export const INTRO_FADE_MS = 300;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
}

export interface IntroOptions {
  reducedMotion: boolean;
  /** Each frame of the slash (and the final one, even when skipped): drives the black halves of the slit. */
  onFrame?(f: IntroFrame): void;
}

/**
 * The opening, on black: a thin line fills with load progress; on load a white-hot blade arc with a violet
 * glow tears across, throwing sparks; the impact flashes, shakes and sends a shockwave along the cut; then the
 * black parts along it into a slit with the eye glowing inside. Scroll is locked until it is over.
 */
export function runIntro(el: HTMLElement, loaded: Promise<void>, opts: IntroOptions): Intro {
  const html = document.documentElement;
  html.style.overflow = 'hidden';
  window.scrollTo(0, 0);

  const canvas = document.createElement('canvas');
  canvas.className = 'intro-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  el.append(canvas);
  const line = document.createElement('div');
  line.className = 'intro-line';
  const fill = document.createElement('div');
  fill.className = 'intro-fill';
  line.append(fill);
  el.append(line);
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-label', 'Loading');
  const ctx = canvas.getContext('2d');

  let resolveDone!: () => void;
  const done = new Promise<void>((r) => (resolveDone = r));
  let timer = 0;
  let raf = 0;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    for (const ev of ['click', 'wheel', 'keydown'] as const) window.removeEventListener(ev, skip);
    window.removeEventListener('resize', size);
    document.removeEventListener('visibilitychange', onHidden);
    opts.onFrame?.(introFrame(INTRO_TOTAL));
    el.remove();
    html.style.overflow = '';
    resolveDone();
  };
  // Click, wheel or key once the slash has started skips straight to the end.
  const skip = () => {
    if (el.classList.contains('playing')) finish();
  };
  for (const ev of ['click', 'wheel', 'keydown'] as const) window.addEventListener(ev, skip, { passive: true });

  let w = 0;
  let h = 0;
  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const sparks: Spark[] = [];
  let lastHead = 0;

  /** Draws one frame. The cut runs through the centre; `ux, uy` along it, `nx, ny` its upward normal. */
  const draw = (f: IntroFrame, now: number) => {
    if (!ctx) return;
    const ux = Math.cos(CUT_TILT);
    const uy = -Math.sin(CUT_TILT);
    const nx = uy;
    const ny = -ux;
    const cx = w / 2;
    const cy = h / 2;
    const reach = Math.hypot(w, h) / 2 + 60;
    const along = (s: number) => [cx + ux * (s * 2 - 1) * reach, cy + uy * (s * 2 - 1) * reach] as const;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(f.shake[0], f.shake[1]);


    ctx.globalCompositeOperation = 'lighter';
    // The blade's arc: a crescent from the fading tail to the head, thickest just behind the point.
    if (f.head > f.tail + 0.002) {
      const steps = 48;
      const thick = Math.min(26, h * 0.035);
      const bow = Math.min(22, h * 0.03);
      const edge = (side: number, scale: number) => {
        const pts: [number, number][] = [];
        for (let i = 0; i <= steps; i++) {
          const k = i / steps;
          const s = f.tail + (f.head - f.tail) * k;
          const [px, py] = along(s);
          const width = thick * scale * k ** 1.6 * (1 - k ** 10);
          const lift = bow * Math.sin(Math.PI * k) * (1 - f.tail);
          pts.push([px + nx * (lift + side * width), py + ny * (lift + side * width)]);
        }
        return pts;
      };
      for (const [scale, color, blur] of [
        [3.2, 'rgb(110 60 210 / 0.35)', 40],
        [1.7, 'rgb(190 160 255 / 0.65)', 18],
        [0.75, 'rgb(255 255 255 / 0.95)', 6],
      ] as const) {
        const top = edge(1, scale);
        const bottom = edge(-1, scale).reverse();
        ctx.beginPath();
        top.concat(bottom).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.shadowColor = color;
        ctx.shadowBlur = blur;
        ctx.fillStyle = color;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      // A hot flare at the point.
      const [hx, hy] = along(f.head);
      const flare = ctx.createRadialGradient(hx, hy, 0, hx, hy, thick * 3);
      flare.addColorStop(0, 'rgb(255 255 255 / 0.9)');
      flare.addColorStop(0.3, 'rgb(200 170 255 / 0.45)');
      flare.addColorStop(1, 'rgb(120 70 220 / 0)');
      ctx.fillStyle = flare;
      ctx.fillRect(hx - thick * 3, hy - thick * 3, thick * 6, thick * 6);
    }

    // Sparks thrown off the point while it travels.
    if (f.head > lastHead && f.head < 1) {
      const [hx, hy] = along(f.head);
      for (let i = 0; i < 7; i++) {
        const spread = (Math.random() - 0.5) * 1.3;
        const speed = 0.5 + Math.random() * 1.1;
        sparks.push({
          x: hx,
          y: hy,
          vx: (ux * Math.cos(spread) - nx * Math.sin(spread)) * speed,
          vy: (uy * Math.cos(spread) - ny * Math.sin(spread)) * speed - 0.15,
          born: now,
          life: 280 + Math.random() * 380,
        });
      }
    }
    lastHead = f.head;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      const age = (now - s.born) / INTRO_SLOW; // sparks fly in the same slow motion as the blade
      if (age > s.life) {
        sparks.splice(i, 1);
        continue;
      }
      const x = s.x + s.vx * age;
      const y = s.y + s.vy * age + 0.0009 * age * age; // gravity
      const fade = 1 - age / s.life;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - s.vx * 14, y - (s.vy + 0.0018 * age) * 14);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = `rgb(255 ${210 + 40 * fade} ${235} / ${fade})`;
      ctx.stroke();
    }

    // Impact: a flash along the whole cut and a shockwave running out from the centre.
    if (f.flash > 0) {
      const [ax, ay] = along(0);
      const [bx, by] = along(1);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineWidth = 3 + 30 * f.flash;
      ctx.strokeStyle = `rgb(200 175 255 / ${0.35 * f.flash})`;
      ctx.stroke();
      const k = 1 - f.flash;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 30 + k * w * 0.7, 6 + k * h * 0.16, -CUT_TILT, 0, Math.PI * 2);
      ctx.lineWidth = 2 + 6 * f.flash;
      ctx.strokeStyle = `rgb(185 166 217 / ${0.55 * f.flash})`;
      ctx.stroke();
    }
    ctx.restore();
  };

  // Animation frames stop in a hidden tab; never leave the page locked behind a paused intro.
  const onHidden = () => {
    if (document.hidden && el.classList.contains('playing')) finish();
  };
  document.addEventListener('visibilitychange', onHidden);

  const play = () => {
    fill.style.transform = 'scaleX(1)';
    if (document.hidden) {
      finish();
      return;
    }
    if (opts.reducedMotion || !ctx) {
      el.classList.add('fade');
      timer = window.setTimeout(finish, INTRO_FADE_MS);
      return;
    }
    size();
    window.addEventListener('resize', size);
    el.classList.add('playing');
    const start = performance.now();
    const tick = () => {
      if (finished) return;
      const now = performance.now();
      const f = introFrame(now - start);
      if (f.phase === 'done') {
        window.removeEventListener('resize', size);
        finish();
        return;
      }
      if (f.phase !== 'windup') el.classList.add('cutting');
      opts.onFrame?.(f);
      draw(f, now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
  void loaded.then(play);

  return {
    setProgress(f) {
      fill.style.transform = `scaleX(${Math.min(1, Math.max(0, f))})`;
    },
    done,
  };
}
