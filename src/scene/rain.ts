import { AdditiveBlending, BufferAttribute, BufferGeometry, type Camera, LineSegments, ShaderMaterial, Vector3 } from 'three';

/** Light rain: drops in a box that follows the camera (metres), falling at `speed` m/s, slanted by `wind` m/s. */
export const RAIN = { count: 1800, box: [16, 10, 16] as [number, number, number], speed: 9, wind: 1.6 };
/** Streak length (m): about one frame of fall at 9 m/s, stretched so it reads as rain. */
const STREAK = 0.32;

/** Height of a drop that started at y0 and has fallen for t seconds, wrapped into [0, height). Mirrors the shader. */
export function dropY(y0: number, t: number, speed: number, height: number): number {
  const y = (y0 - t * speed) % height;
  return y < 0 ? y + height : y;
}

// Every drop's position comes from its seed and the time, so the CPU never touches the buffer after creation.
// x and z wrap around the camera, so the rain stays put in the world while the box follows the shot.
const VERTEX = /* glsl */ `
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform float uSpeed;
uniform float uWind;
attribute vec3 aSeed;
attribute float aEnd;
varying float vFade;
varying float vEnd;
void main() {
  float fall = uSpeed * (0.8 + 0.4 * fract(aSeed.x * 7.13 + aSeed.z * 3.7));
  float y = mod(aSeed.y * uBox.y - uTime * fall, uBox.y);
  float drift = uTime * uWind * (fall / uSpeed);
  float x = uCam.x + mod(aSeed.x * uBox.x + drift - uCam.x + 0.5 * uBox.x, uBox.x) - 0.5 * uBox.x;
  float z = uCam.z + mod(aSeed.z * uBox.z - uCam.z + 0.5 * uBox.z, uBox.z) - 0.5 * uBox.z;
  vec3 head = vec3(x, y, z);
  vec3 dir = normalize(vec3(uWind, -fall, 0.0));
  vec3 p = head - dir * ${STREAK.toFixed(2)} * aEnd;
  float d = length(head - uCam);
  // Faded like the fog (FogExp2 at the stage's density), and kept off the lens.
  vFade = exp(-pow(0.055 * d, 2.0)) * smoothstep(0.4, 1.6, d);
  vEnd = aEnd;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform float uBright;
varying float vFade;
varying float vEnd;
void main() {
  gl_FragColor = vec4(vec3(0.58, 0.56, 0.74) * uBright * vFade * (1.0 - 0.75 * vEnd), 1.0);
}`;

export interface Rain {
  mesh: LineSegments;
  /** `flash` 0..1 brightens the drops for a lightning strike; `night` 0..1 brings them up with the night. */
  update(timeSec: number, camera: Camera, flash: number, night: number): void;
}

/** One draw call of line streaks. `hidden` (reduced motion) keeps it from ever drawing. */
export function createRain(o: { hidden?: boolean } = {}): Rain {
  const n = RAIN.count;
  const seeds = new Float32Array(n * 2 * 3);
  const ends = new Float32Array(n * 2);
  let s = 1234567;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const seed = [rnd(), rnd(), rnd()];
    for (let k = 0; k < 2; k++) {
      seeds.set(seed, (i * 2 + k) * 3);
      ends[i * 2 + k] = k;
    }
  }
  const geometry = new BufferGeometry();
  // three needs a position attribute to count vertices; the shader places them.
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 2 * 3), 3));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));
  geometry.setAttribute('aEnd', new BufferAttribute(ends, 1));
  const uniforms = {
    uTime: { value: 0 },
    uCam: { value: new Vector3() },
    uBox: { value: new Vector3(...RAIN.box) },
    uSpeed: { value: RAIN.speed },
    uWind: { value: RAIN.wind },
    uBright: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new LineSegments(geometry, material);
  mesh.name = 'rain';
  mesh.frustumCulled = false; // the shader moves every vertex, so the geometry's bounds mean nothing
  mesh.visible = false;
  return {
    mesh,
    update(timeSec, camera, flash, night) {
      mesh.visible = !o.hidden && night > 0.01;
      if (!mesh.visible) return;
      uniforms.uTime.value = timeSec;
      uniforms.uCam.value.copy(camera.position);
      uniforms.uBright.value = night * (0.22 + 1.1 * Math.min(1, Math.max(0, flash)));
    },
  };
}
