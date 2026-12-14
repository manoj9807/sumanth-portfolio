/** Everything the page says about the person, from Sumanth's portfolio notes. */
export interface Profile {
  name: string;
  title: string;
  tagline: string;
  about: string[];
  skills: { group: string; items: string[] }[];
  projects: { title: string; blurb: string; link?: string }[];
  /** Jobs, newest first. Empty until there is one; the Background card shows education and learning either way. */
  experience: { company: string; role: string; years: string; blurb: string }[];
  education: { degree: string; school: string; place: string }[];
  learning: string[];
  goal: string;
  contact: { email: string; links: { label: string; href: string }[] };
}

export const profile: Profile = {
  name: 'Sumanth',
  title: 'Environment Artist, Technical Artist and XR Developer',
  tagline: 'Every environment tells a story. My goal is to build worlds players never want to leave.',
  about: [
    "I'm a B.Tech Information Technology student from Chennai, India, passionate about creating immersive worlds using Unreal Engine and Blender. I enjoy combining art and technology to build realistic environments, virtual experiences and interactive applications.",
    'My goal is to become a professional Environment Artist and Technical Artist in the gaming industry while exploring AR/VR and procedural workflows.',
    'Away from the editor: guitar, the gym, cinematic photography, manga and manhwa.',
  ],
  skills: [
    { group: '3D', items: ['Blender', 'Sculpting', 'Hard surface modeling', 'Environment design', 'UV unwrapping', 'Texturing', 'Lighting', 'Rendering'] },
    { group: 'Game engine', items: ['Unreal Engine 5', 'Blueprints', 'Lumen', 'Nanite', 'Niagara', 'Landscape', 'PCG (learning)'] },
    { group: 'Programming', items: ['Python', 'C++', 'Java', 'HTML', 'CSS'] },
    { group: 'XR', items: ['Unity', 'AR Foundation', 'Vuforia'] },
    { group: 'Tools', items: ['Substance Painter', 'Git and GitHub', 'Visual Studio Code', 'Photoshop', 'Quixel Megascans'] },
  ],
  projects: [
    { title: 'Bharatyatra', blurb: 'AI-powered virtual heritage platform built with Unreal Engine, Blender and Convai AI.' },
    { title: 'Virtual Thanjavur', blurb: 'Historical recreation focused on realism and storytelling.' },
    { title: 'AR Heritage Experience', blurb: 'Interactive heritage exploration in augmented reality.' },
    { title: 'Procedural Building Generator', blurb: 'Generates optimized 3D buildings from blueprints.' },
    { title: 'VR Horror Game', blurb: 'Indian-house horror where the ghost’s behavior depends on the lighting.' },
  ],
  experience: [],
  education: [{ degree: 'B.Tech Information Technology', school: 'Jeppiaar Institute of Technology', place: 'Tamil Nadu, India' }],
  learning: ['Advanced Unreal Engine', 'Substance Designer', 'Houdini', 'PCG Framework', 'Material creation', 'Technical art pipeline', 'AAA environment workflow'],
  goal: 'To become a Senior Environment Artist / Technical Artist working on AAA games and immersive XR experiences, building cinematic, believable worlds that tell stories.',
  // PLACEHOLDER: the portfolio notes leave the email and every profile link blank ("Add your link").
  contact: {
    email: 'you@example.com',
    links: [
      { label: 'ArtStation', href: 'https://www.artstation.com/' },
      { label: 'GitHub', href: 'https://github.com/' },
      { label: 'LinkedIn', href: 'https://www.linkedin.com/' },
      { label: 'YouTube', href: 'https://www.youtube.com/' },
    ],
  },
};

/** The model's required attribution, verbatim from its license.txt (CC-BY-NC-4.0). */
export const MODEL_CREDIT =
  'This work is based on "Samurai" (https://sketchfab.com/3d-models/samurai-abada939487c4912b790bd28a5248b6e) by Mikhail_Kozyrev (https://sketchfab.com/m_kozyrev) licensed under CC-BY-NC-4.0 (http://creativecommons.org/licenses/by-nc/4.0/)';
