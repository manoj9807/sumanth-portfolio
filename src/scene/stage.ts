import {
  Color,
  DirectionalLight,
  HalfFloatType,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  NeutralToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { inverseNeutralToneMap } from './toneInverse';

export const PAPER = '#F4F1EA';
export const SHADOW_OPACITY = 0.18;
export const BLOOM_THRESHOLD = 1.25;

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  keyLight: DirectionalLight;
  shadowPlane: Mesh<PlaneGeometry, ShadowMaterial>;
  render(): void;
  resize(width: number, height: number): void;
}

export function pixelRatioCap(width: number): number {
  return width < 720 ? 1.5 : 2;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new Scene();
  // OutputPass tone-maps everything, background included; pre-compensate so the paper stays exactly PAPER.
  const paper = new Color(PAPER);
  const bg = inverseNeutralToneMap([paper.r, paper.g, paper.b]);
  scene.background = new Color().setRGB(bg[0], bg[1], bg[2], LinearSRGBColorSpace);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const camera = new PerspectiveCamera(35, 1, 0.05, 60);
  camera.position.set(0, 1.15, 4.6);
  camera.lookAt(0, 0.95, 0);

  scene.add(new HemisphereLight(0xffffff, 0xd9d2c3, 0.7));

  const keyLight = new DirectionalLight(0xfff3e2, 2.4);
  keyLight.position.set(2.2, 5, 3.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 15 });
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rim = new DirectionalLight(0xffffff, 1.3);
  rim.position.set(-3, 3.5, -4);
  scene.add(rim);

  const shadowPlane = new Mesh(new PlaneGeometry(30, 30), new ShadowMaterial({ opacity: SHADOW_OPACITY }));
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  // Linear HDR buffer (MSAA) → bloom on the HDR eyes only → tone mapping + sRGB.
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // Threshold sits above the pre-compensated paper (luminance ~1.1) and below the HDR eyes (~1.9).
  composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.8, 0.4, BLOOM_THRESHOLD));
  composer.addPass(new OutputPass());
  // Count the whole frame (every pass) in renderer.info, not just the last pass.
  renderer.info.autoReset = false;

  return {
    renderer,
    scene,
    camera,
    keyLight,
    shadowPlane,
    render() {
      renderer.info.reset();
      composer.render();
    },
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio, pixelRatioCap(width));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
  };
}
