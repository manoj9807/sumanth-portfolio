export interface Scroller {
  current(): number;
  update(dt: number): number;
  settled(): boolean;
}

/** Eases a value toward a moving target: frame-rate independent exponential smoothing. */
export function createScroller(getTarget: () => number, damping = 6): Scroller {
  let value = getTarget();
  return {
    current: () => value,
    update(dt) {
      value += (getTarget() - value) * (1 - Math.exp(-damping * dt));
      return value;
    },
    settled: () => Math.abs(getTarget() - value) < 0.0005,
  };
}
