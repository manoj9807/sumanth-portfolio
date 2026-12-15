import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { Blade } from './rig/blade';
import type { SlashAction, SlashSample } from './rig/slashAction';
import type { Bamboo } from './scene/bamboo';
import type { SlashTrail } from './scene/slashTrail';
import type { BambooLabels } from './ui/bambooLabels';
import { CARD_ORDER, type Cards } from './ui/cards';

export interface InteractionDeps {
  canvas: HTMLCanvasElement;
  camera: Camera;
  bamboo: Bamboo[];
  /** Whole-figure yaw (degrees) that faces each stalk. */
  yaws: number[];
  slash: SlashAction;
  cards: Cards;
  labels: BambooLabels;
  trail: SlashTrail;
  props: Pick<Blade, 'swordSegment'>;
}

/** Delay between the cut and the card appearing, so the top is seen to slide first. */
export const CARD_DELAY_MS = 150;

/**
 * The grove, in character space. The blade reaches at most 1.23 m, so stalks within reach would be swept
 * through without being cut. They stand out of reach instead, and he lunges at the one he cuts: the
 * blade meets it about two thirds along (0.95 m out), and every other stalk stays more than 1.39 m away.
 */
export const GROVE = {
  radius: 1.6,
  headings: [-60, 0, 60],
  height: 2.2,
  cutHeight: 1.1,
  cutTiltDeg: 25,
  lunge: 0.65,
};

/** Where the figure stands while a slash runs: along its yaw toward the target. */
export function lungeOffset(s: SlashSample | null, out: Vector3): Vector3 {
  if (!s) return out.set(0, 0, 0);
  const a = (s.yawDeg * Math.PI) / 180;
  return out.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(GROVE.lunge * s.step);
}

export function createInteraction(d: InteractionDeps) {
  const ray = new Raycaster();
  const ndc = new Vector2();
  const proxies = d.bamboo.map((b) => b.hitProxy);
  let active = false;
  let hover = -1;
  let pending: number | undefined;
  const base = new Vector3();
  const tip = new Vector3();

  const nowSec = () => performance.now() / 1000;

  function pick(i: number) {
    if (!active) return;
    const now = nowSec();
    if (d.bamboo[i].state === 'cut') {
      // Already sliced: just reopen its card (unless a slash is mid-swing).
      if (!d.slash.busy(now)) d.cards.open(CARD_ORDER[i]);
      return;
    }
    d.slash.start(i, now, d.yaws[i]);
  }

  d.slash.onCut((i) => {
    const a = (d.yaws[i] * Math.PI) / 180;
    // The blade sweeps toward the figure's left: +X turned by the yaw.
    d.bamboo[i].cut(new Vector3(Math.cos(a), 0, -Math.sin(a)));
    window.clearTimeout(pending);
    pending = window.setTimeout(() => {
      pending = undefined;
      if (active) d.cards.open(CARD_ORDER[i]);
    }, CARD_DELAY_MS);
  });

  function stalkAt(e: PointerEvent | MouseEvent): number {
    const r = d.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, d.camera);
    const hit = ray.intersectObjects(proxies, false)[0];
    return hit ? proxies.indexOf(hit.object as (typeof proxies)[number]) : -1;
  }

  function setHover(i: number) {
    if (i === hover) return;
    if (hover >= 0) d.bamboo[hover].setHover(false);
    hover = i;
    if (hover >= 0) d.bamboo[hover].setHover(true);
    d.canvas.style.cursor = hover >= 0 ? 'pointer' : '';
  }

  d.canvas.addEventListener('pointermove', (e) => setHover(active ? stalkAt(e) : -1));
  d.canvas.addEventListener('click', (e) => {
    if (!active) return;
    const i = stalkAt(e);
    if (i >= 0) pick(i);
  });

  return {
    pick,
    setActive(on: boolean) {
      if (on === active) return;
      active = on;
      d.labels.setVisible(on);
      if (!on) {
        window.clearTimeout(pending);
        pending = undefined;
        d.cards.close();
        setHover(-1);
      }
    },
    /** Call after the pose is applied: feeds the trail from the blade during the strike (not the windup). */
    update(now: number, s: SlashSample | null) {
      if (s && (s.from === 'slashWindup' || s.from === 'slashMid') && s.to !== 'slashWindup') {
        d.props.swordSegment(base, tip);
        d.trail.push(base, tip, now);
      }
      d.trail.update(now);
    },
  };
}
