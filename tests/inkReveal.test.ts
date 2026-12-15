import { expect, test } from '@playwright/test';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { applyInkReveal, createInkUniforms } from '../src/scene/inkReveal';

test('patches materials to discard outside the ink radius', () => {
  const mat = new MeshStandardMaterial();
  const u = createInkUniforms();
  applyInkReveal([mat], u);
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
  };
  mat.onBeforeCompile(shader as never, undefined as never);
  expect(shader.vertexShader).toContain('vInkWorldPos');
  expect(shader.fragmentShader).toContain('uInkRadius');
  expect(shader.fragmentShader).toContain('discard');
  expect(shader.uniforms.uInkRadius).toBe(u.uInkRadius);
  // Every anchor the patch relies on was found (no silent no-op).
  expect(shader.vertexShader).toMatch(/vInkWorldPos\s*=/);
  // On the night stage the edge glows (an HDR rim the bloom picks up) rather than inking.
  expect(shader.fragmentShader).toMatch(/inkRim/);
  expect(shader.fragmentShader).not.toMatch(/vec3\(0\.0070\)/);
});
