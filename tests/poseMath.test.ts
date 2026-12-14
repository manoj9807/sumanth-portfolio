import { Object3D, Quaternion, Vector3 } from 'three';
import { expect, test } from '@playwright/test';
import { rotateInCharacterSpace } from '../src/rig/poseMath';

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

function chain() {
  const root = new Object3D();
  const a = new Object3D();
  const b = new Object3D();
  root.add(a);
  a.add(b);
  a.quaternion.setFromAxisAngle(Z, Math.PI / 2);
  b.position.set(1, 0, 0);
  root.updateMatrixWorld(true);
  return { root, a, b };
}

test('rotates about a character-space axis whatever the parent orientation', () => {
  const { root, b } = chain();
  const before = b.getWorldQuaternion(new Quaternion());
  rotateInCharacterSpace(b, root, X, Math.PI / 2);
  root.updateMatrixWorld(true);
  const expected = new Quaternion().setFromAxisAngle(X, Math.PI / 2).multiply(before);
  expect(b.getWorldQuaternion(new Quaternion()).angleTo(expected)).toBeLessThan(1e-6);
});

test('axis follows a rotated character root', () => {
  const { root, b } = chain();
  root.rotation.y = Math.PI / 2;
  root.updateMatrixWorld(true);
  const before = b.getWorldQuaternion(new Quaternion());
  rotateInCharacterSpace(b, root, X, 0.3);
  root.updateMatrixWorld(true);
  const axisWorld = X.clone().applyQuaternion(root.quaternion);
  const expected = new Quaternion().setFromAxisAngle(axisWorld, 0.3).multiply(before);
  expect(b.getWorldQuaternion(new Quaternion()).angleTo(expected)).toBeLessThan(1e-6);
});
