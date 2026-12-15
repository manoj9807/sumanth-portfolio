import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';

export interface SlashTrail {
  mesh: Mesh;
  push(base: Vector3, tip: Vector3, nowSec: number): void;
  update(nowSec: number): void;
  count(): number;
}

/** An ink-black ribbon swept by the blade, red along the tip edge, fading with age (visible on white paper). */
export function createSlashTrail(maxPoints = 24, lifetime = 0.18): SlashTrail {
  const pts: { base: Vector3; tip: Vector3; t: number }[] = [];
  const positions = new Float32Array(maxPoints * 2 * 3);
  const age = new Float32Array(maxPoints * 2);
  const edge = new Float32Array(maxPoints * 2);
  for (let i = 0; i < maxPoints; i++) edge[i * 2 + 1] = 1;
  const index: number[] = [];
  for (let i = 0; i < maxPoints - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aAge', new BufferAttribute(age, 1));
  geometry.setAttribute('aEdge', new BufferAttribute(edge, 1));
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aAge;
      attribute float aEdge;
      varying float vAge;
      varying float vEdge;
      void main() {
        vAge = aAge;
        vEdge = aEdge;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vAge;
      varying float vEdge;
      void main() {
        vec3 ink = vec3(0.007);
        vec3 red = vec3(0.68, 0.019, 0.047);
        vec3 color = mix(ink, red, smoothstep(0.8, 0.97, vEdge));
        float alpha = (1.0 - clamp(vAge, 0.0, 1.0)) * smoothstep(0.15, 0.6, vEdge) * 0.85;
        gl_FragColor = vec4(color, alpha);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  return {
    mesh,
    push(base, tip, nowSec) {
      pts.push({ base: base.clone(), tip: tip.clone(), t: nowSec });
      if (pts.length > maxPoints) pts.shift();
    },
    update(nowSec) {
      while (pts.length && nowSec - pts[0].t > lifetime) pts.shift();
      pts.forEach((p, i) => {
        p.base.toArray(positions, i * 6);
        p.tip.toArray(positions, i * 6 + 3);
        age[i * 2] = age[i * 2 + 1] = (nowSec - p.t) / lifetime;
      });
      geometry.setDrawRange(0, Math.max(0, pts.length - 1) * 6);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.aAge.needsUpdate = true;
    },
    count: () => pts.length,
  };
}
