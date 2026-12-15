import { Object3D, Quaternion, Vector3 } from 'three';

const qAxis = new Quaternion();
const qParent = new Quaternion();
const qParentInv = new Quaternion();
const qRoot = new Quaternion();
const axisWorld = new Vector3();

/**
 * Rotates `bone` by `radians` about `axis`, where the axis is expressed in the character root's space
 * (+Y up, +Z forward). This hides each bone's own local axis convention:
 * local' = parentWorld⁻¹ · R(axis in world) · parentWorld · local.
 */
export function rotateInCharacterSpace(bone: Object3D, characterRoot: Object3D, axis: Vector3, radians: number): void {
  characterRoot.getWorldQuaternion(qRoot);
  axisWorld.copy(axis).applyQuaternion(qRoot).normalize();
  qAxis.setFromAxisAngle(axisWorld, radians);
  if (bone.parent) bone.parent.getWorldQuaternion(qParent);
  else qParent.identity();
  qParentInv.copy(qParent).invert();
  bone.quaternion.premultiply(qParent).premultiply(qAxis).premultiply(qParentInv);
}
