import { Vector3, type Material } from 'three';

/** Ink radius (metres from the eyes) at which the whole figure is revealed. */
export const MAX_INK_RADIUS = 2.4;

export interface InkUniforms {
  uInkOrigin: { value: Vector3 };
  uInkRadius: { value: number };
}

export function createInkUniforms(): InkUniforms {
  return { uInkOrigin: { value: new Vector3() }, uInkRadius: { value: 0 } };
}

const FRAGMENT_HEAD = /* glsl */ `
uniform vec3 uInkOrigin;
uniform float uInkRadius;
varying vec3 vInkWorldPos;
float inkHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float inkNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(inkHash(i), inkHash(i + vec3(1, 0, 0)), f.x), mix(inkHash(i + vec3(0, 1, 0)), inkHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(inkHash(i + vec3(0, 0, 1)), inkHash(i + vec3(1, 0, 1)), f.x), mix(inkHash(i + vec3(0, 1, 1)), inkHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`;

/** Discard beyond the noisy radius; a 4 cm band near the edge sinks into shadow, with a glowing seam at the very edge. */
const FRAGMENT_CUT = /* glsl */ `
// One-sided noise (never below the true distance), so radius 0 hides everything.
float inkD = distance(vInkWorldPos, uInkOrigin) + inkNoise(vInkWorldPos * 7.0) * 0.25;
if (inkD > uInkRadius) discard;
float inkBand = smoothstep(uInkRadius - 0.04, uInkRadius, inkD);
float inkRim = smoothstep(uInkRadius - 0.012, uInkRadius, inkD);`;

// He comes out of the dark: the edge falls to black, and the seam glows mist-lavender (HDR, so the bloom catches it).
const FRAGMENT_TINT = /* glsl */ `
gl_FragColor.rgb = mix(gl_FragColor.rgb * (1.0 - 0.85 * inkBand), vec3(1.7, 1.3, 2.4), inkRim);`;

function insert(src: string, anchor: string, code: string, after: boolean): string {
  if (!src.includes(anchor)) throw new Error(`ink reveal: shader anchor "${anchor}" not found`);
  return src.replace(anchor, after ? `${anchor}\n${code}` : `${code}\n${anchor}`);
}

/** Patches the figure's materials so they appear only inside a spreading, noisy radius around the eye. */
export function applyInkReveal(materials: Material[], u: InkUniforms): void {
  for (const m of materials) {
    const previous = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      previous(shader, renderer);
      shader.uniforms.uInkOrigin = u.uInkOrigin;
      shader.uniforms.uInkRadius = u.uInkRadius;
      shader.vertexShader = insert(shader.vertexShader, '#include <common>', 'varying vec3 vInkWorldPos;', true);
      // After skinning, `transformed` is in model space, so this is the skinned world position.
      shader.vertexShader = insert(shader.vertexShader, '#include <worldpos_vertex>', 'vInkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;', true);
      shader.fragmentShader = insert(shader.fragmentShader, '#include <common>', FRAGMENT_HEAD, true);
      shader.fragmentShader = insert(shader.fragmentShader, '#include <clipping_planes_fragment>', FRAGMENT_CUT, true);
      shader.fragmentShader = insert(shader.fragmentShader, '#include <tonemapping_fragment>', FRAGMENT_TINT, false);
    };
    m.needsUpdate = true;
  }
}
