export interface Intro {
  setProgress(fraction: number): void;
  done: Promise<void>;
}

export const INTRO_MS = { flash: 120, sweep: 350, split: 600, fade: 300 };

/**
 * The opening: a 2 px line fills with load progress; on load it flashes, a bright streak sweeps across
 * (the katana), and the two halves slide apart. Scroll is locked until it is over.
 */
export function runIntro(el: HTMLElement, loaded: Promise<void>, opts: { reducedMotion: boolean }): Intro {
  const html = document.documentElement;
  html.style.overflow = 'hidden';
  window.scrollTo(0, 0);

  const part = (cls: string) => {
    const d = document.createElement('div');
    d.className = cls;
    el.append(d);
    return d;
  };
  part('intro-half intro-top');
  part('intro-half intro-bottom');
  const line = part('intro-line');
  const fill = document.createElement('div');
  fill.className = 'intro-fill';
  line.append(fill);
  part('intro-streak');
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-label', 'Loading');

  let resolveDone!: () => void;
  const done = new Promise<void>((r) => (resolveDone = r));
  const timers: number[] = [];
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    timers.forEach(clearTimeout);
    for (const ev of ['click', 'wheel', 'keydown'] as const) window.removeEventListener(ev, skip);
    el.remove();
    html.style.overflow = '';
    resolveDone();
  };
  // Click, wheel or key once the slash has started skips straight to the end.
  const skip = () => {
    if (el.classList.contains('playing')) finish();
  };
  for (const ev of ['click', 'wheel', 'keydown'] as const) window.addEventListener(ev, skip, { passive: true });

  const play = () => {
    fill.style.transform = 'scaleX(1)';
    if (opts.reducedMotion) {
      el.classList.add('fade');
      timers.push(window.setTimeout(finish, INTRO_MS.fade));
      return;
    }
    el.classList.add('playing', 'flash');
    timers.push(window.setTimeout(() => el.classList.add('sweep'), INTRO_MS.flash));
    timers.push(window.setTimeout(() => el.classList.add('split'), INTRO_MS.flash + INTRO_MS.sweep));
    timers.push(window.setTimeout(finish, INTRO_MS.flash + INTRO_MS.sweep + INTRO_MS.split));
  };
  void loaded.then(play);

  return {
    setProgress(f) {
      fill.style.transform = `scaleX(${Math.min(1, Math.max(0, f))})`;
    },
    done,
  };
}
