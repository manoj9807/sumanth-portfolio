// Optimises the Sketchfab samurai for the web: drops the display floor and the
// duplicate trousers, re-encodes every texture as WebP no larger than maxSize,
// and applies lossless meshopt compression. Uses only @gltf-transform/core and
// /extensions plus @jsquash (Apache-2.0) so no LGPL code is involved.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';

const require = createRequire(import.meta.url);

// jSquash codecs build ImageData objects; Node has no DOM, so provide the minimal shape they use.
if (typeof globalThis.ImageData === 'undefined') {
  globalThis.ImageData = class ImageData {
    constructor(data, width, height) {
      this.data = data;
      this.width = width;
      this.height = height;
      this.colorSpace = 'srgb';
    }
  };
}

let codecs;
async function loadCodecs() {
  if (codecs) return codecs;
  const wasm = (rel) => readFileSync(require.resolve(rel));
  const png = await import('@jsquash/png/decode.js');
  await png.init(await WebAssembly.compile(wasm('@jsquash/png/codec/pkg/squoosh_png_bg.wasm')));
  const resize = await import('@jsquash/resize');
  await resize.initResize(await WebAssembly.compile(wasm('@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm')));
  const webp = await import('@jsquash/webp/encode.js');
  await webp.init({ wasmBinary: wasm('@jsquash/webp/codec/enc/webp_enc.wasm') });
  codecs = { decodePng: png.decode, resize: resize.default, encodeWebp: webp.default };
  return codecs;
}

/** True when nothing but the document root refers to the property. */
function unused(prop) {
  return prop.listParents().every((p) => p.propertyType === 'Root');
}

function removeNode(node) {
  for (const child of node.listChildren()) removeNode(child);
  node.dispose();
}

/** Disposes meshes, materials, textures and accessors that nothing references any more, and dead animation channels. */
function pruneUnused(doc) {
  const root = doc.getRoot();
  for (const anim of root.listAnimations()) {
    for (const ch of anim.listChannels()) if (!ch.getTargetNode()) ch.dispose();
    for (const s of anim.listSamplers()) if (unused(s)) s.dispose();
  }
  for (const mesh of root.listMeshes()) if (unused(mesh)) mesh.dispose();
  for (const mat of root.listMaterials()) if (unused(mat)) mat.dispose();
  for (const tex of root.listTextures()) if (unused(tex)) tex.dispose();
  for (const acc of root.listAccessors()) if (unused(acc)) acc.dispose();
}

/**
 * @param {import('@gltf-transform/core').Document} doc
 * @param {{ maxSize?: number, quality?: number, normalQuality?: number }} [opts]
 */
export async function optimizeModel(doc, { maxSize = 2048, quality = 82, normalQuality = 90 } = {}) {
  const root = doc.getRoot();

  const floor = root.listNodes().find((n) => n.getName() === 'Floor');
  if (floor) removeNode(floor);
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (node.getName() === 'Pants_LP001' || (mesh && mesh.getName().startsWith('Pants_LP001'))) removeNode(node);
  }
  const floorMat = root.listMaterials().find((m) => m.getName() === 'Floor_wire_177027088');
  if (floorMat) floorMat.dispose();
  pruneUnused(doc);

  const normalTextures = new Set(root.listMaterials().map((m) => m.getNormalTexture()).filter(Boolean));
  const { decodePng, resize, encodeWebp } = await loadCodecs();
  for (const tex of root.listTextures()) {
    if (tex.getMimeType() !== 'image/png') continue;
    const bytes = tex.getImage();
    let img = await decodePng(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    if (scale < 1) {
      img = await resize(img, {
        width: Math.round(img.width * scale),
        height: Math.round(img.height * scale),
        method: 'lanczos3',
        premultiply: false,
        linearRGB: false,
      });
    }
    const webp = await encodeWebp(img, { quality: normalTextures.has(tex) ? normalQuality : quality, method: 4 });
    tex.setImage(new Uint8Array(webp)).setMimeType('image/webp').setURI(tex.getURI().replace(/\.png$/i, '.webp'));
  }
  doc.createExtension(EXTTextureWebP).setRequired(true);

  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  return doc;
}
