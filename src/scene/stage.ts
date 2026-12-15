import {
  BackSide,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  HalfFloatType,
  HemisphereLight,
  type Material,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** The mist at the horizon; the sky deepens from it to the zenith, and distance fades into it. */
export const MIST = '#26163f';
export const ZENITH = '#07040d';
export const FOG_DENSITY = 0.055;
/** Toward the moon: behind him, up and to the left of the usual view, low enough to sit in frame. */
export const MOON_DIR = new Vector3(-0.4, 0.22, -1).normalize();
/** Only what is meant to glow (eye, moon, seams, trails) is HDR enough to bloom; moonlit hair is not. */
export const BLOOM_THRESHOLD = 1.1;
/** Peak intensity of the light a lightning flash throws on the grove and him (the flash itself is 0..1). */
export const FLASH_LIGHT = 1.6;

export interface Stage {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** 0 = black (only what glows shows), 1 = the full moonlit night. */
  setNight(k: number): void;
  /** A lightning flash of strength k (0..1) from direction `dir`: brightens that side of the sky and lights the scene. */
  setFlash(k: number, dir: Vector3): void;
  /** Makes a world material (ground, grove) come up out of the black with the night. */
  fadeWithNight(material: Material): void;
  render(): void;
  resize(width: number, height: number): void;
}

export function pixelRatioCap(width: number): number {
  return width < 720 ? 1.5 : 2;
}

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w; // on the far plane, behind everything
}`;

// Linear-space colours come in as uniforms; the moon is HDR so the bloom gives it a halo.
const SKY_FRAGMENT = /* glsl */ `
#define FLASH_SKY vec3(0.16, 0.14, 0.3)
uniform vec3 uMist;
uniform vec3 uZenith;
uniform vec3 uMoonDir;
uniform float uNight;
uniform float uFlash;
uniform vec3 uFlashDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 sky = mix(uMist, uZenith, pow(up, 0.55));
  float a = acos(clamp(dot(d, uMoonDir), -1.0, 1.0));
  sky += vec3(0.32, 0.27, 0.55) * exp(-a * 9.0) * 0.35; // glow in the mist around the moon
  sky = mix(sky, vec3(2.0, 1.95, 2.2), smoothstep(0.0085, 0.0068, a));
  // A lightning flash lights the clouds, most on the bolt's side of the sky.
  sky += FLASH_SKY * uFlash * (0.3 + 0.7 * pow(max(dot(d, uFlashDir), 0.0), 3.0));
  gl_FragColor = vec4(sky * uNight, 1.0);
}`;

/** Dark earth with leaf litter, drawn once on a canvas and tiled. */
function earthTexture(): CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#2a2230';
  g.fillRect(0, 0, 512, 512);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const v = 26 + rnd() * 26;
    g.fillStyle = `rgb(${v + 6} ${v} ${v + 10} / ${0.25 + rnd() * 0.5})`;
    g.beginPath();
    g.ellipse(rnd() * 512, rnd() * 512, 1 + rnd() * 5, 1 + rnd() * 3, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // Fallen bamboo leaves: long, thin, pointed, dull straw to brown.
  for (let i = 0; i < 260; i++) {
    const len = 14 + rnd() * 22;
    const w = 1.5 + rnd() * 2.2;
    const tone = 70 + rnd() * 50;
    g.save();
    g.translate(rnd() * 512, rnd() * 512);
    g.rotate(rnd() * Math.PI);
    g.fillStyle = `rgb(${tone} ${tone * 0.82} ${tone * 0.62} / ${0.35 + rnd() * 0.4})`;
    g.beginPath();
    g.moveTo(-len / 2, 0);
    g.quadraticCurveTo(0, -w, len / 2, 0);
    g.quadraticCurveTo(0, w, -len / 2, 0);
    g.fill();
    g.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(10, 10);
  t.anisotropy = 4;
  return t;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap; // three r187 dropped PCFSoftShadowMap
  renderer.localClippingEnabled = true;

  const scene = new Scene();
  scene.background = new Color(0, 0, 0);
  const mist = new Color(MIST);
  const fog = new FogExp2(mist.clone(), FOG_DENSITY);
  scene.fog = fog;
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();

  const night = { value: 1 };
  const flash = { value: 0 };
  const flashDir = new Vector3(0, 0.4, -1).normalize();
  const sky = new Mesh(
    new SphereGeometry(40, 48, 24),
    new ShaderMaterial({
      uniforms: { uMist: { value: mist }, uZenith: { value: new Color(ZENITH) }, uMoonDir: { value: MOON_DIR }, uNight: night, uFlash: flash, uFlashDir: { value: flashDir } },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: BackSide,
      depthWrite: false,
    }),
  );
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const camera = new PerspectiveCamera(35, 1, 0.05, 90);
  camera.position.set(0, 1.15, 4.6);
  camera.lookAt(0, 0.95, 0);

  scene.add(new HemisphereLight(0x4a3378, 0x0b0714, 0.6));

  // Moonlight from behind-left rims him and throws his shadow toward us.
  const moon = new DirectionalLight(0xc9d2ff, 2.2);
  moon.position.copy(MOON_DIR).multiplyScalar(9);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.02;
  scene.add(moon);

  // A low violet fill from the front keeps his face and the moves readable.
  const fill = new DirectionalLight(0x9a7fd6, 1.1);
  fill.position.set(2.5, 1.8, 4);
  scene.add(fill);

  // Lightning: a cold violet-white light from the bolt's side, dark between strikes.
  const flashLight = new DirectionalLight(0xd8ccff, 0);
  flashLight.name = 'lightning-flash';
  scene.add(flashLight);

  const fadeWithNight = (m: Material) => {
    const previous = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (shader, r) => {
      previous(shader, r);
      shader.uniforms.uNight = night;
      for (const anchor of ['#include <common>', '#include <fog_fragment>']) {
        if (!shader.fragmentShader.includes(anchor)) throw new Error(`night fade: shader anchor "${anchor}" not found`);
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight;')
        .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb *= uNight;');
    };
    m.needsUpdate = true;
  };

  const ground = new Mesh(
    new CircleGeometry(40, 72),
    new MeshStandardMaterial({ color: 0x8a7f92, map: earthTexture(), roughness: 0.96, metalness: 0 }),
  );
  ground.name = 'ground';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  fadeWithNight(ground.material);
  scene.add(ground);

  // Linear HDR buffer (MSAA) → bloom on what glows (eye, moon, seams, trails) → tone mapping + sRGB.
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.6, 0.3, BLOOM_THRESHOLD));
  composer.addPass(new OutputPass());
  // Count the whole frame (every pass) in renderer.info, not just the last pass.
  renderer.info.autoReset = false;

  return {
    renderer,
    scene,
    camera,
    setNight(k) {
      const v = Math.min(1, Math.max(0, k));
      night.value = v;
      // He emerges from darkness: distance fades to black until the night comes up.
      fog.color.copy(mist).multiplyScalar(v);
    },
    setFlash(k, dir) {
      const v = Math.min(1, Math.max(0, k));
      flash.value = v;
      flashDir.copy(dir).normalize();
      flashLight.intensity = v * FLASH_LIGHT;
      // Always on (at 0 between strikes): toggling a light's visibility would recompile every material.
      flashLight.position.copy(flashDir).multiplyScalar(10);
    },
    fadeWithNight,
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
