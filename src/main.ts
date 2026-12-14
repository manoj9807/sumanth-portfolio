import './styles.css';
import { Box3, Vector3 } from 'three';
import { readDebugParams } from './debug';
import { createPoseRig } from './rig/poseRig';
import { profile } from './content';
import { runIntro, type Intro } from './intro/intro';
import { blendPoses, isPoseId, POSES, type Pose } from './rig/poses';
import { installSiteHook } from './siteHook';
import { createEyes } from './scene/eyes';
import { applyInkReveal, createInkUniforms, MAX_INK_RADIUS } from './scene/inkReveal';
import { loadSamurai } from './scene/samurai';
import { filterSecondaryTracks } from './scene/secondary';
import { createStage, SHADOW_OPACITY } from './scene/stage';
import { createScroller } from './timeline/scroller';
import { sampleTimeline } from './timeline/timeline';
import { mountPanels, type Panels } from './ui/panels';
import { hasWebGL2 } from './webgl';

/** Idle-clip time frozen as the base every pose is layered on. */
const BASE_POSE_TIME = 0;
const MODEL_URL = `${import.meta.env.BASE_URL}models/samurai.glb`;
const params = readDebugParams(location.search);
const hook = installSiteHook({
  ready: false,
  progress: () => 0,
  settled: () => true,
  stats: () => ({ calls: 0, triangles: 0 }),
});

const panelsRoot = document.querySelector<HTMLElement>('#panels');
if (!panelsRoot) throw new Error('missing #panels root');
const panels = mountPanels(panelsRoot, profile);

/** Scroll position as 0..1 of the track, unless ?p= pins it. */
function scrollTarget(): number {
  if (params.p !== null) return params.p;
  const room = document.documentElement.scrollHeight - window.innerHeight;
  return room > 0 ? Math.min(1, Math.max(0, window.scrollY / room)) : 0;
}

/** Eyes on the blindfold, in character space (z is snapped onto the blindfold by raycast). */
const EYE_CENTER = new Vector3(0, 1.655, 0.06);
const EYE_SPACING = 0.065;

const introEl = document.querySelector<HTMLElement>('#intro');
if (!introEl) throw new Error('missing #intro');
// Authoring and screenshot views (?p=, ?pose=, ?cam=) open straight onto the scene.
const skipIntro = params.p !== null || params.pose !== null || params.cam !== null;
let resolveLoaded!: () => void;
const loaded = new Promise<void>((r) => (resolveLoaded = r));

function showAsDocument(p: Panels): void {
  document.documentElement.classList.add('no-webgl');
  p.setVisibility({ name: 1, about: 1, skills: 1, outro: 1 });
}

async function start(intro: Intro | null): Promise<void> {
  history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (!canvas) throw new Error('missing #scene canvas');
  const stage = createStage(canvas);
  stage.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', () => stage.resize(window.innerWidth, window.innerHeight));
  hook.stats = () => ({ calls: stage.renderer.info.render.calls, triangles: stage.renderer.info.render.triangles });

  const samurai = await loadSamurai(MODEL_URL, (f) => intro?.setProgress(f));
  stage.scene.add(samurai.root);
  hook.probe = () => {
    const pelvis = samurai.root.worldToLocal(samurai.bones.pelvis.getWorldPosition(new Vector3()));
    const hips = samurai.root
      .worldToLocal(samurai.bones.lThigh.getWorldPosition(new Vector3()))
      .sub(samurai.root.worldToLocal(samurai.bones.rThigh.getWorldPosition(new Vector3())));
    return { pelvis: pelvis.toArray(), hips: hips.toArray(), minY: new Box3().setFromObject(samurai.root).min.y };
  };
  const rig = createPoseRig(samurai, BASE_POSE_TIME);
  hook.poseReport = () => rig.report();
  if (import.meta.env.DEV) Object.assign(window, { __dev: { samurai, rig } });
  const surface = samurai.meshes.filter((m) => m !== samurai.swordMesh && m !== samurai.scabbardMesh);
  const eyes = createEyes(samurai.bones.head, EYE_CENTER, EYE_SPACING, samurai.root, surface);
  const ink = createInkUniforms();
  applyInkReveal(samurai.materials, ink);
  const secondary = samurai.mixer.clipAction(filterSecondaryTracks(samurai.idle));
  if (!params.freeze) secondary.play();
  // ?pose= (with optional ?tweak=) pins one pose for authoring; otherwise the scroll timeline drives it.
  const chosen = params.pose && isPoseId(params.pose) ? POSES[params.pose] : null;
  const staticPose: Pose | null =
    chosen && params.tweak
      ? { ...chosen, ...params.tweak, bones: { ...chosen.bones, ...(params.tweak.bones as Pose['bones'] | undefined) } }
      : chosen;
  const scroller = createScroller(scrollTarget);
  hook.progress = () => scroller.current();
  hook.settled = () => scroller.settled();
  if (params.cam) {
    stage.camera.position.set(...params.cam.position);
    stage.camera.lookAt(...params.cam.target);
  }

  let last = performance.now();
  stage.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    samurai.mixer.update(dt);
    const t = sampleTimeline(scroller.update(dt));
    rig.apply(staticPose ?? blendPoses(POSES[t.poseFrom], POSES[t.poseTo], t.poseT));
    if (!params.cam) {
      const cam = stage.camera;
      cam.position.set(...t.camera.position);
      cam.lookAt(...t.camera.target);
      if (cam.fov !== t.camera.fov) {
        cam.fov = t.camera.fov;
        cam.updateProjectionMatrix();
      }
    }
    panels.setVisibility(t.panels);
    // A pinned pose is for looking at the figure, so show all of it.
    const inkAmount = staticPose ? 1 : t.ink;
    eyes.worldCenter(ink.uInkOrigin.value);
    ink.uInkRadius.value = inkAmount >= 1 ? 1e3 : inkAmount * MAX_INK_RADIUS;
    stage.shadowPlane.material.opacity = SHADOW_OPACITY * inkAmount;
    eyes.update(now / 1000);
    stage.render();
    if (!hook.ready) {
      hook.ready = true;
      resolveLoaded();
    }
  });
}

if (hasWebGL2()) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const intro = skipIntro ? null : runIntro(introEl, loaded, { reducedMotion });
  if (!intro) introEl.remove();
  start(intro).catch((err: unknown) => {
    console.error('Could not start the 3D scene:', err);
    showAsDocument(panels);
    resolveLoaded(); // let the intro play out onto the readable document
  });
} else {
  introEl.remove();
  showAsDocument(panels);
}
