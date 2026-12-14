import { expect, test } from '@playwright/test';
import { Vector3 } from 'three';
import { createSlashTrail } from '../src/scene/slashTrail';

test('the trail keeps the newest points and fades them out', () => {
  const tr = createSlashTrail(24, 0.18);
  for (let i = 0; i < 30; i++) tr.push(new Vector3(0, i / 100, 0), new Vector3(1, i / 100, 0), i / 100);
  expect(tr.count()).toBe(24);
  tr.update(10);
  expect(tr.count()).toBe(0);
});
