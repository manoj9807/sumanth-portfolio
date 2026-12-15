import './fonts.css';
import './styles.css';
import './css/slit.css';
import './css/chapters.css';
import { Box3, HemisphereLight, Vector3 } from 'three';
import { readDebugParams } from './debug';
import { createInteraction, GROVE, lungeOffset } from './interaction';
import { createFilm, filmFrame, slashFrame } from './rig/film';
import { createFilmReport } from './rig/filmReport';
import { createBodyVolume, dominantBone } from './rig/bodyVolume';
import { createBlade } from './rig/blade';
import { createSlashAction } from './rig/slashAction';
import { profile } from './content';
import { runIntro, type Intro } from './intro/intro';
import { SLIT_SEAM } from './intro/introFrame';
import { installSiteHook } from './siteHook';
import { createBamboo, groveRise } from './scene/bamboo';
import { createEyes } from './scene/eyes';
import { applyInkReveal, createInkUniforms, MAX_INK_RADIUS } from './scene/inkReveal';
import { loadSamurai } from './scene/samurai';
import { filterSecondaryTracks } from './scene/secondary';
import { createStage } from './scene/stage';
import { createSlashTrail } from './scene/slashTrail';
import { createRain } from './scene/rain';
import { createDrift } from './scene/drift';
import { createLightning } from './scene/lightning';
import { createScroller } from './timeline/scroller';
import { createSnap } from './timeline/snap';
import { mountChapters } from './ui/chapters';
import { sampleTimeline } from './timeline/timeline';
import { mountBambooLabels } from './ui/bambooLabels';
import { mountCards } from './ui/cards';
import { mountCues } from './ui/cues';
import { mountSlit, scrollOpen, SLIT_OPEN_UNTIL } from './ui/slit';
import { mountPanels, type Panels } from './ui/panels';
import { hasWebGL2 } from './webgl';

const DEG = Math.PI / 180;
const MODEL_URL = `${import.meta.env.BASE_URL}models/samurai-film.glb`;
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
const cuesRoot = document.querySelector<HTMLElement>('#cues');
if (!cuesRoot) throw new Error('missing #cues root');
const cues = mountCues(cuesRoot, matchMedia('(hover: none) and (pointer: coarse)').matches);
const slitRoot = document.querySelector<HTMLElement>('#slit');
if (!slitRoot) throw new Error('missing #slit root');
const slit = mountSlit(slitRoot);
/** The intro is over (or was skipped); the start cue waits for this, and the slit follows the scroll after it. */
let started = false;
let introOver = false;
let everCut = false;

/** Scroll position as 0..1 of the track, unless ?p= pins it. */
function scrollTarget(): number {
  if (params.p !== null) return params.p;
  const room = document.documentElement.scrollHeight - window.innerHeight;
  return room > 0 ? Math.min(1, Math.max(0, window.scrollY / room)) : 0;
}

/** Moves the page to progress p: a smooth glide, or an instant jump. */
function scrollToProgress(p: number, smooth: boolean): void {
  const room = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo({ top: p * room, behavior: smooth ? 'smooth' : 'instant' });
}

/** His visible right eye, from the head bone (head-local up, and sideways: negative = his right). */
const EYE_HEIGHT = 0.0175;
const EYE_SIDE = -0.0308;
/** Below this width/height ratio the screen counts as narrow (portrait). */
const NARROW_ASPECT = 0.9;
/** Share of the screen height the picture is lifted by on narrow screens. */
const NARROW_LIFT = 0.16;

const introEl = document.querySelector<HTMLElement>('#intro');
if (!introEl) throw new Error('missing #intro');
// Authoring and screenshot views (?p=, ?frame=, ?cam=) open straight onto the scene.
const skipIntro = params.p !== null || params.frame !== null || params.cam !== null;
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
  if (params.studio) stage.scene.add(new HemisphereLight(0xffffff, 0x8a8478, 3.2));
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
      eyeParts: eyes.group.children.map((c) => c.name),
    };
  };
  // The moves are a baked clip authored in Blender (real IK): scroll scrubs it, a bamboo click plays its slash.
  const film = createFilm(samurai.mixer, samurai.film);
  const props = createBlade(samurai.swordMesh, samurai.props.sword);
  const report = createFilmReport(samurai, props);
  hook.filmReport = (frame) => {
    film.show(frame, null);
    samurai.mixer.update(0);
    return report();
  };
  if (import.meta.env.DEV) Object.assign(window, { __dev: { samurai, film, stage, createBodyVolume, dominantBone } });
  const surface = samurai.meshes.filter((m) => m !== samurai.swordMesh && m !== samurai.scabbardMesh);
  hook.figureBox = () => {
    // Skinned bounds are cached by three.js, so recompute them for the pose on screen now.
    const box = new Box3();
    for (const m of surface) {
      m.computeBoundingBox();
      box.union(m.boundingBox!.clone().applyMatrix4(m.matrixWorld));
    }
    const r = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const c = new Vector3();
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(stage.camera);
      const x = ((c.x + 1) / 2) * window.innerWidth;
      const y = ((1 - c.y) / 2) * window.innerHeight;
      r.left = Math.min(r.left, x);
      r.right = Math.max(r.right, x);
      r.top = Math.min(r.top, y);
      r.bottom = Math.max(r.bottom, y);
    }
    return r;
  };
  const eyes = createEyes(samurai.bones.head, { height: EYE_HEIGHT, side: EYE_SIDE, surface });
  const ink = createInkUniforms();
  applyInkReveal(samurai.materials, ink);
  const secondary = samurai.mixer.clipAction(filterSecondaryTracks(samurai.idle));
  if (!params.freeze) secondary.play();
  // ?frame= pins one frame of the film for authoring; otherwise the scroll drives it.
  const pinned = params.frame;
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
  // Weather: off entirely under reduced motion; held still by ?freeze (for screenshots).
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const weatherTime = (now: number) => (params.freeze ? 0 : now / 1000);
  const rain = createRain({ hidden: calm });
  stage.scene.add(rain.mesh);
  const drift = createDrift(stage, { hidden: calm });
  stage.scene.add(drift.group);
  /** Which stalks were already cut last frame: a new cut sheds leaves from the cut. */
  const wasCut: boolean[] = [];
  const lightning = createLightning(stage.scene);
  hook.weather = {
    strike: () => lightning.strike(),
    pin: (k) => lightning.pin(k),
    flash: () => lightning.state().flash,
    strikes: () => lightning.state().strikes,
    visible: () => ({
      bolt: lightning.state().bolt,
      rain: rain.mesh.visible,
      leaves: drift.leavesVisible(),
      embers: drift.embersVisible(),
    }),
  };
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
    props,
  });
  const labelAt = new Vector3();
  // Soft snap: the visitor's own scrolling, come to rest near a stop, glides the rest of the way.
  createSnap({
    target: window,
    progress: scrollTarget,
    scrollToProgress,
    blocked: () => cards.current() !== null || slash.busy(performance.now() / 1000) || params.p !== null,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  // The chapter bar: a kanji mark per stop, each a button that glides to it (jumps under reduced motion).
  const chaptersRoot = document.querySelector<HTMLElement>('#chapters');
  if (!chaptersRoot) throw new Error('missing #chapters root');
  /** The phone layout (bottom sheets), as in styles.css. */
  const phone = matchMedia('(max-width: 720px)');
  const chapters = mountChapters(chaptersRoot, (p) => scrollToProgress(p, !matchMedia('(prefers-reduced-motion: reduce)').matches));
  // Authoring views (a pinned pose or camera) show no prompts and no slit.
  const authoring = pinned !== null || Boolean(params.cam);
  if (!intro) {
    started = !authoring;
    introOver = true;
  } else
    void intro.done.then(() => {
      started = true;
      introOver = true;
    });

  let last = performance.now();
  stage.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const progress = scroller.update(dt);
    const t = sampleTimeline(progress, narrow);
    const s = slash.sample(now / 1000);
    lungeOffset(s, samurai.root.position);
    // He turns to face the stalk he cuts, and back.
    samurai.root.rotation.y = s ? s.yawDeg * DEG * s.weight : 0;
    film.show(pinned ?? filmFrame(progress), s ? { frame: slashFrame(s.elapsed), weight: s.weight } : null);
    samurai.mixer.update(dt);
    samurai.root.updateMatrixWorld(true);
    interaction.update(now / 1000, s);
    interaction.setActive(t.bambooActive);
    const rise = groveRise(t.beat, t.beatT);
    cues.update({ started, progress: scroller.current(), grove: t.bambooActive && rise >= 1, everCut });
    // Shown once the opening is over (the intro done, the slit opened by the scroll). On a phone it steps aside in
    // the grove, where a mark could sit on a bamboo tag; on wider screens it stays, so "Go to Grove" keeps focus.
    chapters.update(scroller.current(), started && scroller.current() >= SLIT_OPEN_UNTIL && !(t.bambooActive && phone.matches));
    if (introOver) {
      const open = authoring ? 1 : scrollOpen(scroller.current());
      slit.set({ cut: 1, scroll: open, seam: SLIT_SEAM * (1 - open) });
    }
    bamboo.forEach((b, i) => {
      if (b.state === 'cut') everCut = true;
      if (b.state === 'cut' && !wasCut[i]) drift.shed({ x: b.group.position.x, y: GROVE.cutHeight, z: b.group.position.z });
      wasCut[i] = b.state === 'cut';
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
    const inkAmount = pinned !== null ? 1 : t.ink;
    eyes.worldCenter(ink.uInkOrigin.value);
    ink.uInkRadius.value = inkAmount >= 1 ? 1e3 : inkAmount * MAX_INK_RADIUS;
    stage.setNight(pinned !== null ? 1 : t.night);
    const night = pinned !== null ? 1 : t.night;
    // Lightning waits for the full night, never runs under reduced motion, and ?freeze stops its schedule.
    const storm = lightning.update(now, params.freeze ? 0 : dt, stage.camera, night >= 0.95 && !calm);
    stage.setFlash(storm.flash, storm.dir);
    rain.update(weatherTime(now), stage.camera, storm.flash, night);
    drift.update(params.freeze ? 0 : dt, night);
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
  const intro = skipIntro
    ? null
    : runIntro(introEl, loaded, { reducedMotion, onFrame: (f) => slit.set({ cut: f.open, scroll: 0, shake: f.shake, seam: f.seam }) });
  if (!intro) introEl.remove();
  start(intro).catch((err: unknown) => {
    console.error('Could not start the 3D scene:', err);
    showAsDocument(panels);
    resolveLoaded(); // let the intro play out onto the readable document
  });
} else {
  introEl.remove();
  slit.set({ cut: 1, scroll: 1 });
  showAsDocument(panels);
}
