import './fonts.css';
import './styles.css';
import { Box3, Vector3 } from 'three';
import { readDebugParams } from './debug';
import { createInteraction, GROVE, lungeOffset } from './interaction';
import { createPoseRig } from './rig/poseRig';
import { createSlashAction } from './rig/slashAction';
import { profile } from './content';
import { runIntro, type Intro } from './intro/intro';
import { blendPoses, isPoseId, POSES, type Pose } from './rig/poses';
import { installSiteHook } from './siteHook';
import { createBamboo, groveRise } from './scene/bamboo';
import { createEyes } from './scene/eyes';
import { applyInkReveal, createInkUniforms, MAX_INK_RADIUS } from './scene/inkReveal';
import { loadSamurai } from './scene/samurai';
import { filterSecondaryTracks } from './scene/secondary';
import { createStage, SHADOW_OPACITY } from './scene/stage';
import { createSlashTrail } from './scene/slashTrail';
import { createScroller } from './timeline/scroller';
import { sampleTimeline } from './timeline/timeline';
import { mountBambooLabels } from './ui/bambooLabels';
import { mountCards } from './ui/cards';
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
const cardsRoot = document.querySelector<HTMLElement>('#cards');
const labelsRoot = document.querySelector<HTMLElement>('#bamboo-labels');
if (!cardsRoot || !labelsRoot) throw new Error('missing #cards or #bamboo-labels root');
const cards = mountCards(cardsRoot, profile);

/** Scroll position as 0..1 of the track, unless ?p= pins it. */
function scrollTarget(): number {
  if (params.p !== null) return params.p;
  const room = document.documentElement.scrollHeight - window.innerHeight;
  return room > 0 ? Math.min(1, Math.max(0, window.scrollY / room)) : 0;
}

/** Eye line above the head bone (head-local up), and eye-to-patch spacing; snapped onto the blindfold. */
const EYE_HEIGHT = 0.027;
const EYE_SPACING = 0.065;
/** Below this width/height ratio the screen counts as narrow (portrait). */
const NARROW_ASPECT = 0.9;
/** Share of the screen height the picture is lifted by on narrow screens. */
const NARROW_LIFT = 0.16;

const introEl = document.querySelector<HTMLElement>('#intro');
if (!introEl) throw new Error('missing #intro');
// Authoring and screenshot views (?p=, ?pose=, ?cam=) open straight onto the scene.
const skipIntro = params.p !== null || params.pose !== null || params.cam !== null;
let resolveLoaded!: () => void;
const loaded = new Promise<void>((r) => (resolveLoaded = r));

function showAsDocument(p: Panels): void {
  document.documentElement.classList.add('no-webgl');
  p.setVisibility({ name: 1, about: 1, skills: 1, outro: 1 });
  cards.showAll();
}

async function start(intro: Intro | null): Promise<void> {
  history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (!canvas) throw new Error('missing #scene canvas');
  const stage = createStage(canvas);
  // Portrait screens get wider shots, lifted so the figure clears the bottom-sheet panels.
  let narrow = false;
  const layout = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    stage.resize(w, h);
    narrow = w / h < NARROW_ASPECT;
    if (narrow) stage.camera.setViewOffset(w, h, 0, h * NARROW_LIFT, w, h);
    else stage.camera.clearViewOffset();
  };
  layout();
  window.addEventListener('resize', layout);
  hook.stats = () => ({ calls: stage.renderer.info.render.calls, triangles: stage.renderer.info.render.triangles });

  const samurai = await loadSamurai(MODEL_URL, (f) => intro?.setProgress(f));
  stage.scene.add(samurai.root);
  hook.probe = () => {
    const pelvis = samurai.root.worldToLocal(samurai.bones.pelvis.getWorldPosition(new Vector3()));
    const hips = samurai.root
      .worldToLocal(samurai.bones.lThigh.getWorldPosition(new Vector3()))
      .sub(samurai.root.worldToLocal(samurai.bones.rThigh.getWorldPosition(new Vector3())));
    const local = (v: Vector3) => samurai.root.worldToLocal(v).toArray();
    return {
      pelvis: pelvis.toArray(),
      hips: hips.toArray(),
      minY: new Box3().setFromObject(samurai.root).min.y,
      head: local(samurai.bones.head.getWorldPosition(new Vector3())),
      eye: local(eyes.eyeWorld(new Vector3())),
      patch: local(eyes.patchWorld(new Vector3())),
    };
  };
  const rig = createPoseRig(samurai, BASE_POSE_TIME);
  hook.poseReport = () => rig.report();
  if (import.meta.env.DEV) Object.assign(window, { __dev: { samurai, rig } });
  const surface = samurai.meshes.filter((m) => m !== samurai.swordMesh && m !== samurai.scabbardMesh);
  const eyes = createEyes(samurai.bones.head, { height: EYE_HEIGHT, spacing: EYE_SPACING, surface });
  const ink = createInkUniforms();
  applyInkReveal([...samurai.materials, ...eyes.materials], ink);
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

  // The bamboo grove, sprouting in its beat; clicking a stalk (or its label) makes him lunge and cut it.
  const bamboo = GROVE.headings.map((h, i) => {
    const a = (h * Math.PI) / 180;
    const b = createBamboo({
      position: new Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(GROVE.radius),
      height: GROVE.height,
      cutHeight: GROVE.cutHeight,
      cutTiltDeg: GROVE.cutTiltDeg,
      seed: i + 1,
    });
    b.setRise(0);
    stage.scene.add(b.group);
    return b;
  });
  const slash = createSlashAction();
  const trail = createSlashTrail();
  stage.scene.add(trail.mesh);
  const labels = mountBambooLabels(labelsRoot!, (i) => interaction.pick(i));
  const interaction = createInteraction({
    canvas,
    camera: stage.camera,
    bamboo,
    yaws: GROVE.headings,
    slash,
    cards,
    labels,
    trail,
    props: rig.props,
  });
  const labelAt = new Vector3();

  let last = performance.now();
  stage.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    samurai.mixer.update(dt);
    const t = sampleTimeline(scroller.update(dt), narrow);
    const scrollPose = staticPose ?? blendPoses(POSES[t.poseFrom], POSES[t.poseTo], t.poseT);
    const s = slash.sample(now / 1000);
    lungeOffset(s, samurai.root.position);
    rig.apply(s ? blendPoses(scrollPose, { ...blendPoses(POSES[s.from], POSES[s.to], s.t), yaw: s.yawDeg }, s.weight) : scrollPose);
    interaction.update(now / 1000, s);
    interaction.setActive(t.bambooActive);
    const rise = groveRise(t.beat, t.beatT);
    bamboo.forEach((b, i) => {
      b.setRise(rise);
      b.update(dt);
      if (t.bambooActive) {
        // A cut stalk's tag hangs from the stump.
        const top = b.state === 'cut' ? GROVE.cutHeight : GROVE.height;
        labels.mark(i, b.state === 'cut');
        labelAt.set(b.group.position.x, b.group.position.y + top, b.group.position.z).project(stage.camera);
        labels.place(i, ((labelAt.x + 1) / 2) * window.innerWidth, ((1 - labelAt.y) / 2) * window.innerHeight);
      }
    });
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
