import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NeutralToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const PAPER = '#F4F1EA';
export const SHADOW_OPACITY = 0.18;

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
  scene.background = new Color(PAPER);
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

  return {
    renderer,
    scene,
    camera,
    keyLight,
    shadowPlane,
    render() {
      renderer.render(scene, camera);
    },
    resize(width, height) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioCap(width)));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
  };
}
