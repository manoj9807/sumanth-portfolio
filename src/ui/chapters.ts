import { STOPS, type Stop } from '../timeline/stops';

/** A stop counts as reached a hair before the page settles exactly on it. */
const REACHED = 0.002;

/** Index of the last stop the page has reached. */
export function activeChapter(p: number, stops: { p: number }[]): number {
  let i = 0;
  for (let k = 0; k < stops.length; k++) if (stops[k].p <= p + REACHED) i = k;
  return i;
}

export interface Chapters {
  /** `p`: scroll progress; `visible`: the opening is over (intro done, slit open). */
  update(p: number, visible: boolean): void;
}

/**
 * The chapter bar: a thin brush stroke down the right edge that fills with the scroll, and a kanji mark per stop.
 * Each mark is a button that takes the page to its stop.
 */
export function mountChapters(root: HTMLElement, onJump: (p: number) => void, stops: Stop[] = STOPS): Chapters {
  const track = document.createElement('div');
  track.className = 'chapter-track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('div');
  fill.className = 'chapter-fill';
  track.append(fill);
  const list = document.createElement('ol');
  list.className = 'chapter-marks';
  const buttons = stops.map((s) => {
    const li = document.createElement('li');
    li.style.setProperty('--at', s.p.toFixed(4));
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chapter';
    b.setAttribute('aria-label', `Go to ${s.label}`);
    const kanji = document.createElement('span');
    kanji.className = 'chapter-kanji';
    kanji.lang = 'ja';
    kanji.textContent = s.kanji;
    const label = document.createElement('span');
    label.className = 'chapter-label';
    label.textContent = s.label;
    b.append(kanji, label);
    b.addEventListener('click', () => onJump(s.p));
    li.append(b);
    list.append(li);
    return b;
  });
  root.append(track, list);
  root.dataset.visible = 'false';

  let lastP = '';
  let lastActive = -1;
  let lastVisible: boolean | null = null;
  return {
    update(p, visible) {
      const key = p.toFixed(4);
      if (key !== lastP) {
        lastP = key;
        root.style.setProperty('--p', key);
      }
      if (visible !== lastVisible) {
        lastVisible = visible;
        root.dataset.visible = String(visible);
      }
      const active = activeChapter(p, stops);
      if (active !== lastActive) {
        if (lastActive >= 0) buttons[lastActive].removeAttribute('aria-current');
        buttons[active].setAttribute('aria-current', 'step');
        lastActive = active;
      }
      buttons.forEach((b, i) => b.toggleAttribute('data-reached', stops[i].p <= p + REACHED));
    },
  };
}
