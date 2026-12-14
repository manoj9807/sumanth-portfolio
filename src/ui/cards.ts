import type { Profile } from '../content';

export type CardId = 'projects' | 'experience' | 'contact';
/** Bamboo order, left to right. */
export const CARD_ORDER: CardId[] = ['projects', 'experience', 'contact'];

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

function body(id: CardId, p: Profile): HTMLElement[] {
  switch (id) {
    case 'projects':
      return p.projects.map((x) =>
        el('article', {}, el('h3', {}, x.link ? el('a', { href: x.link, rel: 'noopener' }, x.title) : x.title),
          el('p', { class: 'meta' }, `${x.role} · ${x.year}`), el('p', {}, x.blurb)));
    case 'experience':
      return p.experience.map((x) =>
        el('article', {}, el('h3', {}, `${x.role}, ${x.company}`), el('p', { class: 'meta' }, x.years), el('p', {}, x.blurb)));
    case 'contact':
      return [
        el('p', {}, el('a', { href: `mailto:${p.contact.email}` }, p.contact.email)),
        el('ul', { class: 'links' }, ...p.contact.links.map((l) => el('li', {}, el('a', { href: l.href, rel: 'noopener' }, l.label)))),
      ];
  }
}

const TITLES: Record<CardId, string> = { projects: 'Projects', experience: 'Experience', contact: 'Contact' };

export function mountCards(root: HTMLElement, profile: Profile): Cards {
  const cards = CARD_ORDER.map((id) => {
    const heading = el('h2', { id: `card-${id}-title`, tabindex: '-1' }, TITLES[id]);
    const close = el('button', { type: 'button', class: 'card-close', 'aria-label': 'Close' }, '×');
    const node = el('section', { class: 'card', 'data-card': id, role: 'dialog', 'aria-labelledby': heading.id }, close, heading, ...body(id, profile));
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
