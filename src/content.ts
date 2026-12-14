/** Everything the page says about the person. PLACEHOLDER copy: replace with the real profile. */
export interface Profile {
  name: string;
  title: string;
  tagline: string;
  about: string[];
  skills: { group: string; items: string[] }[];
  projects: { title: string; role: string; year: string; blurb: string; link?: string }[];
  experience: { company: string; role: string; years: string; blurb: string }[];
  contact: { email: string; links: { label: string; href: string }[] };
}

export const profile: Profile = {
  name: 'Your Name',
  title: 'Game Developer',
  tagline: 'Gameplay, feel and the systems underneath.',
  about: [
    'Placeholder: a sentence or two on what you build and why players remember it.',
    'Placeholder: the engines, genres and kinds of teams you do your best work in.',
  ],
  skills: [
    { group: 'Engines', items: ['Unity', 'Unreal Engine', 'Godot'] },
    { group: 'Languages', items: ['C#', 'C++', 'TypeScript'] },
    { group: 'Craft', items: ['Gameplay systems', 'Combat feel', 'Tools', 'Shaders'] },
  ],
  projects: [
    { title: 'Project One', role: 'Gameplay programmer', year: '2026', blurb: 'Placeholder: what it is and what you did.' },
    { title: 'Project Two', role: 'Solo developer', year: '2025', blurb: 'Placeholder: what it is and what you did.' },
    { title: 'Project Three', role: 'Tools engineer', year: '2024', blurb: 'Placeholder: what it is and what you did.' },
  ],
  experience: [
    { company: 'Studio A', role: 'Gameplay Engineer', years: '2024 – now', blurb: 'Placeholder: the work and its impact.' },
    { company: 'Studio B', role: 'Junior Programmer', years: '2022 – 2024', blurb: 'Placeholder: the work and its impact.' },
  ],
  contact: {
    email: 'you@example.com',
    links: [
      { label: 'GitHub', href: 'https://github.com/' },
      { label: 'LinkedIn', href: 'https://www.linkedin.com/' },
      { label: 'itch.io', href: 'https://itch.io/' },
    ],
  },
};

/** The model's required attribution, verbatim from its license.txt (CC-BY-NC-4.0). */
export const MODEL_CREDIT =
  'This work is based on "Samurai" (https://sketchfab.com/3d-models/samurai-abada939487c4912b790bd28a5248b6e) by Mikhail_Kozyrev (https://sketchfab.com/m_kozyrev) licensed under CC-BY-NC-4.0 (http://creativecommons.org/licenses/by-nc/4.0/)';
