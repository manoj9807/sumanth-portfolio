# Night Grove Redesign Plan

> Executed inline (superpowers:executing-plans). Supersedes the look of the samurai-portfolio plan; its scroll
> engine, beats, bamboo slicing, content and tests stay.

**Goal:** Re-skin and re-stage the scroll film as a moonlit ancient bamboo grove in dark purple, open on black
with a glowing katana slash that splits the screen, make the bamboo look real, and rebuild the moves for a
left-handed swordsman whose scabbard lives in his belt.

**Spec:** `docs/superpowers/specs/2026-12-14-samurai-portfolio-design.md` (Look section revised 2026-12-14).

**Decisions (user, 2026-12-14):** black opening; slice like the glowing slash VFX on iStock "sword cutting"
(bright tapered arc, glow, sparks, shockwave, split); dark purple; "10 BC" = moonlit ancient grove (user picked);
realistic bamboo; left-handed moves re-authored by hand (no downloads); a "scroll to begin" cue; one glowing
eye and a patch (done in a573f74).

## Global Constraints

- No new dependencies. Licences as before (MIT/Apache/BSD/ISC; OFL fonts; CC BY-NC model with credit).
- Every change keeps or adds tests; the suite runs once per task before its commit; visual checks by screenshot.
- Budgets: draw calls < 150 and triangles < 150k at the busiest shot (e2e/perf.spec.ts).
- Reduced motion respected; scroll locked during the intro; tags/cards keyboard-usable.

### Task 1: Night stage and the emergence from darkness

- Sky dome (deep-violet gradient, a moon with halo), exponential violet fog, dark earth ground that takes
  shadows, moonlight from behind-left plus a low violet front fill, environment map from the sky.
- `setNight(k)`: 0 = black (only the eye shows), 1 = full scene; driven by the reveal beat.
- The reveal shader keeps its noisy radius from the eye but draws a glowing lavender rim instead of ink.
- Remove the paper-colour compensation (`toneInverse.ts`, `e2e/paper.spec.ts`); add `e2e/night.spec.ts`
  (black at p = 0 after the intro, dark violet at p = 0.5). Page colour tokens swapped to night/ivory.

### Task 2: Opening slice, start cue and grove hint

- `#intro` becomes a canvas: black, a thin loading line; on load a tapered white-hot arc with violet glow
  sweeps across, sparks and a shockwave, slight shake, then the black splits along the cut and the halves
  slide apart (glowing seams) onto the eye. Skip on click/wheel/key; reduced motion = 300 ms fade.
- Pure `introFrame(ms)` (phases, offsets, shake) unit-tested; e2e: black while loading, intro removed, scroll
  lock, reduced motion.
- `[data-cue=start]` "Scroll to begin" ("Swipe up to begin" on touch) after the intro, hidden once scrolled,
  back at the top; `[data-cue=grove]` "Click a bamboo to cut it" ("Tap …") in the grove until the first cut.
  e2e/cue.spec.ts.

### Task 3: Realistic bamboo and the grove

- Generated culm textures (fibres, mottling, waxy bloom under nodes, ridged nodes, normal map), taper,
  per-stalk variation, leaf sprays on thin branches; a hollow cut face (culm wall ring + dark interior).
- Background grove: instanced stalks and leaf cards behind and beside him, fading into the fog, gentle sway.
- Tests: bamboo unit tests extended (hollow cap ring, variation by seed); perf budget holds.

### Task 4: Moves for a left-hander

- Belt anchor: the scabbard sits in the obi at his right hip (mouth front-right, angled back and down, edge
  up) whenever it is not in his hands; it never floats.
- Re-authored poses: rest → tuck (scabbard into the belt) → draw (left hand across the body, right hand pulls
  the scabbard back) → guard (two-handed) → diagonal cut → ready → horizontal slash with a forward step →
  return the blade to the belted scabbard → bow. Bent-knee stance via leg IK.
- Tests: e2e/poses.spec.ts keeps hand/blade/face checks and adds "scabbard within 2 cm of the belt anchor"
  for belted poses.

### Task 5: Dark purple UI, glowing trail, finish

- Palette night #0B0714, deep violet #1A0F2E, mist lavender #B9A6D9, bronze-gold #C9A45C, ivory text
  #EDE6D6, eye red; Shippori Mincho + Zen Kaku Gothic New kept. Panels, tags and cards restyled for night.
- Slash trail glows (additive, lavender-white core, red edge).
- Favicon; `PCFShadowMap` (three 0.187 removed PCFSoft); README and CREDITS; final verification
  (licences, unit, e2e, build, sizes) and the screenshot set.
