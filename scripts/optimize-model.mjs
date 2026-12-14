// Usage: node scripts/optimize-model.mjs <input.gltf> <output.glb>
import { mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { optimizeModel } from './model-pipeline.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node scripts/optimize-model.mjs <input.gltf> <output.glb>');
  process.exit(2);
}

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const before = statSync(input).size;
const doc = await io.read(input);
await optimizeModel(doc);
mkdirSync(dirname(output), { recursive: true });
await io.write(output, doc);
const after = statSync(output).size;
console.log(`wrote ${output}: ${(after / 1048576).toFixed(2)} MB (gltf json was ${(before / 1048576).toFixed(2)} MB, plus bin + textures)`);
