export type RGB = [number, number, number];

/** three.js NeutralToneMapping (Khronos PBR Neutral), ported from tonemapping_pars_fragment. */
export function neutralToneMap(input: RGB, exposure = 1): RGB {
  const startCompression = 0.8 - 0.04;
  const desaturation = 0.15;
  let c = input.map((v) => v * exposure) as RGB;
  const x = Math.min(...c);
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c = c.map((v) => v - offset) as RGB;
  const peak = Math.max(...c);
  if (peak < startCompression) return c;
  const d = 1 - startCompression;
  const newPeak = 1 - (d * d) / (peak + d - startCompression);
  c = c.map((v) => (v * newPeak) / peak) as RGB;
  const g = 1 - 1 / (desaturation * (peak - newPeak) + 1);
  return c.map((v) => v + (newPeak - v) * g) as RGB;
}

/** The linear colour that NeutralToneMapping turns into `target` (fixed-point iteration; the map is monotone). */
export function inverseNeutralToneMap(target: RGB): RGB {
  let c: RGB = [...target];
  for (let i = 0; i < 100; i++) {
    const m = neutralToneMap(c);
    c = c.map((v, k) => v + (target[k] - m[k])) as RGB;
  }
  return c;
}
