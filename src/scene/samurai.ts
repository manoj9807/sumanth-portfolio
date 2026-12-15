import {
  AnimationClip,
  AnimationMixer,
  Bone,
  Box3,
  Group,
  MeshStandardMaterial,
  SkinnedMesh,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { BONE_NAMES, PROP_BONES, type BoneKey, type PropBoneKey } from '../rig/bones';

export const FIGURE_HEIGHT = 1.8;

export interface Samurai {
  /** Normalised: 1.8 m tall, feet at y = 0, centred on x/z, facing +Z. */
  root: Group;
  bones: Record<BoneKey, Bone>;
  props: Record<PropBoneKey, Bone>;
  meshes: SkinnedMesh[];
  swordMesh: SkinnedMesh;
  scabbardMesh: SkinnedMesh;
  materials: MeshStandardMaterial[];
  idle: AnimationClip;
  /** The baked film authored in Blender: scroll film at frames 0–240, bamboo slash at 300–330 (see rig/film). */
  film: AnimationClip;
  mixer: AnimationMixer;
}

function findBone(model: Group, name: string): Bone {
  const obj = model.getObjectByName(name);
  if (!obj || !(obj as Bone).isBone) throw new Error(`samurai model is missing bone "${name}"`);
  return obj as Bone;
}

/** The mesh whose first vertex is fully bound to the given bone (the props are 100 % rigid). */
function meshBoundTo(meshes: SkinnedMesh[], bone: Bone): SkinnedMesh {
  const found = meshes.find((m) => {
    const idx = m.geometry.getAttribute('skinIndex');
    const w = m.geometry.getAttribute('skinWeight');
    for (let c = 0; c < 4; c++) {
      if (w.getComponent(0, c) > 0.99) return m.skeleton.bones[idx.getComponent(0, c)] === bone;
    }
    return false;
  });
  if (!found) throw new Error(`no mesh is rigidly bound to bone "${bone.name}"`);
  return found;
}

/** Scales to FIGURE_HEIGHT, turns the hips square to +Z, centres the pelvis on x/z and stands the feet on y = 0. */
function normalise(model: Group, bones: Record<BoneKey, Bone>): void {
  model.updateMatrixWorld(true);
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  model.scale.multiplyScalar(FIGURE_HEIGHT / size.y);
  model.updateMatrixWorld(true);
  const hips = bones.lThigh.getWorldPosition(new Vector3()).sub(bones.rThigh.getWorldPosition(new Vector3()));
  model.rotation.y = Math.atan2(hips.z, hips.x);
  model.updateMatrixWorld(true);
  const pelvis = bones.pelvis.getWorldPosition(new Vector3());
  const minY = new Box3().setFromObject(model).min.y;
  model.position.set(-pelvis.x, -minY, -pelvis.z);
  model.updateMatrixWorld(true);
}

export async function loadSamurai(url: string, onProgress: (fraction: number) => void): Promise<Samurai> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url, (e) => {
    if (e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
  });
  onProgress(1);

  const model = gltf.scene;
  const meshes: SkinnedMesh[] = [];
  const materials = new Set<MeshStandardMaterial>();
  model.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) {
      const m = o as SkinnedMesh;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      meshes.push(m);
      materials.add(m.material as MeshStandardMaterial);
    }
  });
  // The hair cards use alpha blending; alpha-to-coverage avoids sorting artefacts and works with the ink discard.
  for (const mat of materials) {
    if (mat.transparent) {
      mat.transparent = false;
      mat.alphaTest = 0.4;
      mat.alphaToCoverage = true;
      mat.depthWrite = true;
    }
  }

  const bones = Object.fromEntries(
    Object.entries(BONE_NAMES).map(([k, name]) => [k, findBone(model, name)]),
  ) as Record<BoneKey, Bone>;
  const props = Object.fromEntries(
    Object.entries(PROP_BONES).map(([k, name]) => [k, findBone(model, name)]),
  ) as Record<PropBoneKey, Bone>;

  const idle = gltf.animations.find((a) => a.name === 'Take 001');
  if (!idle) throw new Error('samurai model is missing its idle clip "Take 001"');
  const film = gltf.animations.find((a) => a.name === 'Samurai');
  if (!film) throw new Error('samurai model is missing its film clip "Samurai"');
  // The file's rest skeleton is Blender's bind layout, not a stance he ever takes: measure him in the film's
  // first frame. This throwaway mixer is never stopped, since stopping would put the rest skeleton back.
  new AnimationMixer(model).clipAction(film).play().getMixer().update(0);

  const root = new Group();
  root.name = 'samurai';
  root.add(model);
  normalise(model, bones);

  return {
    root,
    bones,
    props,
    meshes,
    swordMesh: meshBoundTo(meshes, props.sword),
    scabbardMesh: meshBoundTo(meshes, props.scabbard),
    materials: [...materials],
    idle,
    film,
    mixer: new AnimationMixer(model),
  };
}
