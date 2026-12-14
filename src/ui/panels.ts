import { MODEL_CREDIT, type Profile } from '../content';
import type { PanelId } from '../timeline/beats';

export interface Panels {
  setVisibility(v: Record<PanelId, number>): void;
}

type Child = Node | string;
function el(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/** Renders text with every http(s) URL in it as a link; the text itself is unchanged. */
function linkify(text: string): Child[] {
  const out: Child[] = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s)]+/g)) {
    out.push(text.slice(last, m.index), el('a', { href: m[0], rel: 'noopener' }, m[0]));
    last = m.index! + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

function build(id: PanelId, profile: Profile): HTMLElement {
  switch (id) {
    case 'name':
      return el('section', { class: 'panel', 'aria-label': 'Introduction' },
        el('p', { class: 'kicker' }, profile.title),
        el('h1', {}, profile.name),
        el('p', { class: 'lede' }, profile.tagline));
    case 'about':
      return el('section', { class: 'panel', 'aria-label': 'About' },
        el('h2', {}, 'About'), ...profile.about.map((t) => el('p', {}, t)));
    case 'skills':
      return el('section', { class: 'panel', 'aria-label': 'Skills' },
        el('h2', {}, 'Skills'),
        el('dl', {}, ...profile.skills.flatMap((g) => [el('dt', {}, g.group), el('dd', {}, g.items.join(' · '))])));
    case 'outro':
      return el('section', { class: 'panel', 'aria-label': 'Contact' },
        el('h2', {}, 'Contact'),
        el('p', {}, el('a', { href: `mailto:${profile.contact.email}` }, profile.contact.email)),
        el('ul', { class: 'links' }, ...profile.contact.links.map((l) => el('li', {}, el('a', { href: l.href, rel: 'noopener' }, l.label)))),
        el('p', { class: 'credit' }, ...linkify(MODEL_CREDIT)));
  }
}

const IDS: PanelId[] = ['name', 'about', 'skills', 'outro'];

export function mountPanels(root: HTMLElement, profile: Profile): Panels {
  const panels = IDS.map((id) => {
    const node = build(id, profile);
    node.dataset.panel = id;
    root.append(node);
    return { id, node, shown: null as boolean | null };
  });
  const api: Panels = {
    setVisibility(v) {
      for (const p of panels) {
        const value = v[p.id];
        p.node.style.setProperty('--v', value.toFixed(4));
        const shown = value >= 0.5;
        if (shown === p.shown) continue;
        p.shown = shown;
        p.node.setAttribute('aria-hidden', String(!shown));
        p.node.toggleAttribute('inert', !shown);
      }
    },
  };
  api.setVisibility({ name: 0, about: 0, skills: 0, outro: 0 });
  return api;
}
