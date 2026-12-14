import { statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { expect, test } from '@playwright/test';
import { BONE_NAMES, PROP_BONES } from '../src/rig/bones';

const GLB = 'public/models/samurai.glb';

test('optimised samurai model meets the budget and keeps the rig', async () => {
  expect(statSync(GLB).size).toBeLessThanOrEqual(6 * 1024 * 1024);

  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(GLB);
  const root = doc.getRoot();
  const nodeNames = root.listNodes().map((n) => n.getName());

  expect(nodeNames).not.toContain('Floor');
  expect(root.listMeshes().some((m) => m.getName().startsWith('Pants_LP001'))).toBe(false);
  expect(root.listSkins()).toHaveLength(1);
  expect(root.listSkins()[0].listJoints()).toHaveLength(96);
  expect(root.listAnimations().map((a) => a.getName())).toContain('Take 001');
  for (const n of [...Object.values(BONE_NAMES), ...Object.values(PROP_BONES)]) expect(nodeNames).toContain(n);
  for (const t of root.listTextures()) {
    expect(t.getMimeType()).toBe('image/webp');
    const [w, h] = t.getSize()!;
    expect(Math.max(w, h)).toBeLessThanOrEqual(2048);
  }
});
