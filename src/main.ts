import './styles.css';
import { Box3, Vector3 } from 'three';
import { readDebugParams } from './debug';
import { createPoseRig } from './rig/poseRig';
import { isPoseId, POSES, type Pose } from './rig/poses';
import { installSiteHook } from './siteHook';
import { loadSamurai } from './scene/samurai';
import { filterSecondaryTracks } from './scene/secondary';
import { createStage } from './scene/stage';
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
  const secondary = samurai.mixer.clipAction(filterSecondaryTracks(samurai.idle));
  if (!params.freeze) secondary.play();
  const chosen = params.pose && isPoseId(params.pose) ? POSES[params.pose] : POSES.rest;
  const staticPose: Pose = params.tweak
    ? { ...chosen, ...params.tweak, bones: { ...chosen.bones, ...(params.tweak.bones as Pose['bones'] | undefined) } }
    : chosen;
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
    rig.apply(staticPose);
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
