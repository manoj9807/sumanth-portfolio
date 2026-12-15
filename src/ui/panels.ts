import type { Profile } from '../content';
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

function build(id: PanelId, profile: Profile): HTMLElement {
  switch (id) {
    case 'name':
      return el('section', { class: 'panel', 'aria-label': 'Introduction' },
        el('h1', {}, profile.name),
        el('p', { class: 'role' }, profile.title),
        el('p', { class: 'lede' }, profile.tagline));
    case 'about':
      return el('section', { class: 'panel', 'aria-label': 'About' },
        el('h2', {}, 'About'), ...profile.about.map((t) => el('p', {}, t)));
    case 'skills':
      return el('section', { class: 'panel', 'aria-label': 'Skills' },
        el('h2', {}, 'Skills'),
        el('dl', {}, ...profile.skills.flatMap((g) => [el('dt', {}, g.group), el('dd', {}, g.items.join(', '))])));
    case 'outro':
      return el('section', { class: 'panel', 'aria-label': 'Contact' },
        el('h2', {}, 'Contact'),
        el('p', {}, el('a', { href: `mailto:${profile.contact.email}` }, profile.contact.email)),
        el('ul', { class: 'links' }, ...profile.contact.links.map((l) => el('li', {}, el('a', { href: l.href, rel: 'noopener' }, l.label)))));
  }
}

const IDS: PanelId[] = ['name', 'about', 'skills', 'outro'];

/**
 * A parchment scroll: the content on its paper between two lacquered rods. Side panels hang (rods top and bottom,
 * the paper unrolling downward); the closing panel is a handscroll (the same two rods, left and right, unrolling
 * from the centre). The rods are decoration.
 */
export function scroll(node: HTMLElement): HTMLElement {
  const paper = el('div', { class: 'paper' }, ...node.childNodes);
  node.append(el('span', { class: 'rod top', 'aria-hidden': 'true' }), paper, el('span', { class: 'rod bottom', 'aria-hidden': 'true' }));
  return node;
}

export function mountPanels(root: HTMLElement, profile: Profile): Panels {
  const panels = IDS.map((id) => {
    const node = scroll(build(id, profile));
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
