import './styles.css';
import { readDebugParams } from './debug';
import { installSiteHook } from './siteHook';
import { loadSamurai } from './scene/samurai';
import { filterSecondaryTracks } from './scene/secondary';
import { createStage } from './scene/stage';
import { hasWebGL2 } from './webgl';

const MODEL_URL = `${import.meta.env.BASE_URL}models/samurai.glb`;
const params = readDebugParams(location.search);
const hook = installSiteHook({
  ready: false,
  progress: () => 0,
  settled: () => true,
  stats: () => ({ calls: 0, triangles: 0 }),
});

async function start(): Promise<void> {
  history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (!canvas) throw new Error('missing #scene canvas');
  const stage = createStage(canvas);
  stage.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', () => stage.resize(window.innerWidth, window.innerHeight));
  hook.stats = () => ({ calls: stage.renderer.info.render.calls, triangles: stage.renderer.info.render.triangles });

  const samurai = await loadSamurai(MODEL_URL, () => {});
  stage.scene.add(samurai.root);
  const secondary = samurai.mixer.clipAction(filterSecondaryTracks(samurai.idle));
  if (!params.freeze) secondary.play();

  let last = performance.now();
  stage.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    samurai.mixer.update(dt);
    stage.render();
    hook.ready = true;
  });
}

if (hasWebGL2()) {
  start().catch((err: unknown) => {
    console.error('Could not start the 3D scene:', err);
    document.documentElement.classList.add('no-webgl');
  });
} else {
  document.documentElement.classList.add('no-webgl');
}
