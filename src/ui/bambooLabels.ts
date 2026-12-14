import { CARD_ORDER } from './cards';

const LABELS: Record<string, { jp: string; en: string }> = {
  projects: { jp: '作品', en: 'Projects' },
  experience: { jp: '経歴', en: 'Experience' },
  contact: { jp: '連絡', en: 'Contact' },
};

export interface BambooLabels {
  /** Positions label i at a screen point (CSS px): the label sits just above it. */
  place(i: number, x: number, y: number): void;
  setVisible(on: boolean): void;
}

export function mountBambooLabels(root: HTMLElement, onPick: (i: number) => void): BambooLabels {
  const buttons = CARD_ORDER.map((id, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bamboo-label';
    b.dataset.bamboo = id;
    const jp = document.createElement('span');
    jp.className = 'jp';
    jp.lang = 'ja';
    jp.textContent = LABELS[id].jp;
    const en = document.createElement('span');
    en.className = 'en';
    en.textContent = LABELS[id].en;
    b.append(jp, en);
    b.addEventListener('click', () => onPick(i));
    root.append(b);
    return b;
  });
  root.hidden = true;
  return {
    place(i, x, y) {
      buttons[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    },
    setVisible(on) {
      if (root.hidden === !on) return;
      root.hidden = !on;
    },
  };
}
