import { CARD_META, CARD_ORDER } from './cards';

/** Smallest gap kept between a tag and the edge of the screen (CSS px). */
const EDGE_GAP = 6;

export interface BambooLabels {
  /** Hangs label i from a screen point (CSS px), the top of its stalk. */
  place(i: number, x: number, y: number): void;
  /** A cut stalk's tag carries the cut across it. */
  mark(i: number, cut: boolean): void;
  setVisible(on: boolean): void;
}

/** Tanzaku: paper strips tied to the bamboo, kanji set vertically, the English beneath. */
export function mountBambooLabels(root: HTMLElement, onPick: (i: number) => void): BambooLabels {
  const buttons = CARD_ORDER.map((id, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bamboo-label';
    b.dataset.bamboo = id;
    const strip = document.createElement('span');
    strip.className = 'strip';
    strip.lang = 'ja';
    strip.setAttribute('aria-hidden', 'true');
    strip.textContent = CARD_META[id].kanji;
    const en = document.createElement('span');
    en.className = 'en';
    en.textContent = CARD_META[id].title;
    b.append(strip, en);
    b.addEventListener('click', () => onPick(i));
    root.append(b);
    return b;
  });
  root.hidden = true;
  return {
    place(i, x, y) {
      // Kept on screen: near an edge the tag shifts inward a little rather than being cut off.
      const half = buttons[i].offsetWidth / 2 + EDGE_GAP;
      const cx = Math.min(window.innerWidth - half, Math.max(half, x));
      buttons[i].style.transform = `translate(${cx.toFixed(1)}px, ${y.toFixed(1)}px) translateX(-50%)`;
    },
    mark(i, cut) {
      if (buttons[i].hasAttribute('data-cut') !== cut) buttons[i].toggleAttribute('data-cut', cut);
    },
    setVisible(on) {
      if (root.hidden === !on) return;
      root.hidden = !on;
    },
  };
}
