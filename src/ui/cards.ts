import type { Profile } from '../content';
import { scroll } from './panels';

export type CardId = 'projects' | 'experience' | 'contact';
/** Bamboo order, left to right. */
export const CARD_ORDER: CardId[] = ['projects', 'experience', 'contact'];
/** Each card's title, and the kanji on its bamboo tag and seal. */
export const CARD_META: Record<CardId, { title: string; kanji: string }> = {
  projects: { title: 'Projects', kanji: '作品' },
  experience: { title: 'Background', kanji: '経歴' },
  contact: { title: 'Contact', kanji: '連絡' },
};

export interface Cards {
  open(id: CardId): void;
  close(): void;
  current(): CardId | null;
  /** Document mode (no WebGL): every card shown as a plain section. */
  showAll(): void;
}

type Child = Node | string;
function el(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

const link = (href: string, text: string) => el('a', href.startsWith('mailto:') ? { href } : { href, rel: 'noopener' }, text);

function body(id: CardId, p: Profile): HTMLElement[] {
  switch (id) {
    case 'projects':
      return [
        el('ul', { class: 'entries' }, ...p.projects.map((x) =>
          el('li', { class: 'entry' }, el('h3', {}, x.link ? link(x.link, x.title) : x.title), el('p', {}, x.blurb)))),
      ];
    case 'experience':
      return [
        ...(p.experience.length
          ? [el('h3', { class: 'sub' }, 'Experience'),
             el('ul', { class: 'entries dated' }, ...p.experience.map((x) =>
               el('li', { class: 'entry' }, el('p', { class: 'when' }, x.years),
                 el('div', {}, el('h4', {}, `${x.role}, ${x.company}`), el('p', {}, x.blurb)))))]
          : []),
        el('h3', { class: 'sub' }, 'Education'),
        ...p.education.map((x) => el('div', { class: 'entry' }, el('h4', {}, x.degree), el('p', { class: 'meta' }, `${x.school}, ${x.place}`))),
        el('h3', { class: 'sub' }, 'Currently learning'),
        el('p', {}, p.learning.join(', ')),
        el('h3', { class: 'sub' }, 'Goal'),
        el('p', {}, p.goal),
      ];
    case 'contact':
      return [
        el('p', { class: 'email' }, link(`mailto:${p.contact.email}`, p.contact.email)),
        el('ul', { class: 'links' }, ...p.contact.links.map((l) => el('li', {}, link(l.href, l.label)))),
      ];
  }
}

export function mountCards(root: HTMLElement, profile: Profile): Cards {
  const cards = CARD_ORDER.map((id) => {
    const seal = el('span', { class: 'seal', lang: 'ja', 'aria-hidden': 'true' }, CARD_META[id].kanji);
    const heading = el('h2', { id: `card-${id}-title`, tabindex: '-1' }, seal, CARD_META[id].title);
    const close = el('button', { type: 'button', class: 'card-close', 'aria-label': 'Close' }, '×');
    // A hanging scroll: heading and body on the paper; the close button sits on the scroll, above the paper.
    const node = scroll(el('section', { class: 'card', 'data-card': id, role: 'dialog', 'aria-labelledby': heading.id }, heading, ...body(id, profile)));
    node.prepend(close);
    root.append(node);
    return { id, node, heading, close };
  });
  let current: CardId | null = null;
  let returnFocus: HTMLElement | null = null;
  const setShown = (c: (typeof cards)[number], shown: boolean) => {
    c.node.setAttribute('aria-hidden', String(!shown));
    c.node.toggleAttribute('inert', !shown);
  };
  cards.forEach((c) => setShown(c, false));

  const api: Cards = {
    current: () => current,
    open(id) {
      if (current === id) return;
      returnFocus ??= document.activeElement instanceof HTMLElement ? document.activeElement : null;
      for (const c of cards) setShown(c, c.id === id);
      current = id;
      cards.find((c) => c.id === id)!.heading.focus({ preventScroll: true });
    },
    close() {
      if (current === null) return;
      for (const c of cards) setShown(c, false);
      current = null;
      if (returnFocus?.isConnected && !returnFocus.closest('[hidden]')) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
    },
    showAll() {
      for (const c of cards) {
        setShown(c, true);
        c.close.hidden = true;
      }
    },
  };
  for (const c of cards) c.close.addEventListener('click', () => api.close());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') api.close();
  });
  return api;
}
