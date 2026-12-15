import { expect, test } from '@playwright/test';
import { cueState } from '../src/ui/cues';

const base = { started: true, progress: 0, grove: false, everCut: false };

test('the start cue shows at the top once the intro is over, and leaves on the first scroll', () => {
  expect(cueState({ ...base, started: false }).start).toBe(false);
  expect(cueState(base).start).toBe(true);
  expect(cueState({ ...base, progress: 0.05 }).start).toBe(false);
});

test('the grove hint shows in a grown grove until the first cut', () => {
  expect(cueState(base).grove).toBe(false);
  expect(cueState({ ...base, progress: 0.74, grove: true }).grove).toBe(true);
  expect(cueState({ ...base, progress: 0.74, grove: true, everCut: true }).grove).toBe(false);
});
