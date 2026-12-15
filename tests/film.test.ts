import { AnimationClip, AnimationMixer, Object3D, VectorKeyframeTrack } from 'three';
import { expect, test } from '@playwright/test';
import { createFilm, FILM, filmFrame, slashFrame } from '../src/rig/film';
import { SLASH } from '../src/rig/slashAction';

test('scroll progress maps linearly onto the 240 scroll frames, clamped', () => {
  expect(filmFrame(0)).toBe(0);
  expect(filmFrame(0.5)).toBe(120);
  expect(filmFrame(1)).toBe(FILM.scrollEnd);
  expect(filmFrame(-0.2)).toBe(0);
  expect(filmFrame(1.7)).toBe(FILM.scrollEnd);
});

test('the slash reaches each keyed frame at its phase boundary and holds the cut', () => {
  expect(slashFrame(0)).toBe(300);
  expect(slashFrame(SLASH.windup)).toBe(308);
  expect(slashFrame(SLASH.impact)).toBe(314);
  expect(slashFrame(SLASH.strike)).toBe(319);
  expect(slashFrame((SLASH.strike + SLASH.hold) / 2)).toBe(319);
  expect(slashFrame(SLASH.end)).toBe(330);
  expect(slashFrame(5)).toBe(330);
  expect(slashFrame(-1)).toBe(300);
  expect(slashFrame((SLASH.impact + SLASH.strike) / 2)).toBeCloseTo(316.5, 6);
});

/** A clip moving one bone along x by the frame number, across the whole baked range, plus a hair track. */
function frameClip(): { target: Object3D; mixer: AnimationMixer; clip: AnimationClip } {
  const target = new Object3D();
  const pelvis = new Object3D();
  pelvis.name = 'CATRigHub001_01';
  const hair = new Object3D();
  hair.name = 'Hair_01_016';
  target.add(pelvis, hair);
  const frames = Array.from({ length: FILM.slashEnd + 1 }, (_, f) => f);
  const track = new VectorKeyframeTrack('CATRigHub001_01.position', frames.map((f) => f / FILM.fps), frames.flatMap((f) => [f, 0, 0]));
  const sway = new VectorKeyframeTrack('Hair_01_016.position', [0, 1], [0, 0, 0, 0, 0, 0]);
  return { target: pelvis, mixer: new AnimationMixer(target), clip: new AnimationClip('Samurai', -1, [track, sway]) };
}
const value = (o: Object3D) => o.position.x;

test('show() poses the scroll film at a frame, including its last one', () => {
  const { target, mixer, clip } = frameClip();
  const film = createFilm(mixer, clip);
  for (const f of [0, 34, 120.5, 239, 240]) {
    film.show(f, null);
    mixer.update(0.016);
    expect(value(target)).toBeCloseTo(f, 4);
  }
});

test('show() plays the slash part for frames past the scroll film, and blends it by weight', () => {
  const { target, mixer, clip } = frameClip();
  const film = createFilm(mixer, clip);
  film.show(314, null);
  mixer.update(0);
  expect(value(target)).toBeCloseTo(314, 4);
  film.show(180, { frame: 320, weight: 0.25 });
  mixer.update(0);
  expect(value(target)).toBeCloseTo(0.75 * 180 + 0.25 * 320, 3);
  film.show(180, { frame: 320, weight: 1 });
  mixer.update(0);
  expect(value(target)).toBeCloseTo(320, 4);
});

test('the film leaves hair, cloth and rope bones to the idle sway', () => {
  const { mixer, clip } = frameClip();
  createFilm(mixer, clip);
  const bound = (mixer as unknown as { _bindings: { binding: { path: string } }[] })._bindings.map((b) => b.binding.path);
  expect(bound.some((p) => p.startsWith('Hair_'))).toBe(false);
  expect(bound.some((p) => p.startsWith('CATRigHub001_01'))).toBe(true);
});
