# Storm and parchment polish — design

Date: 2026-12-15. Branch: `feat/samurai-site`. Builds on the night-grove site and the baked Blender film
(`public/models/samurai-film.glb`); nothing here touches the film or its tests.

## Intent

The site works and the film is right; this pass makes it feel alive and finished. The owner's words:

1. The slit looks artificial: make it crooked and add electricity.
2. Add the same lightning and electricity to the main background.
3. Render the content on parchment, like an old scroll.
4. Make the scroll smooth, and snappy to the parchment contents.
5. Make the scroll even longer.
6. "Scroll to begin" is not visible at the start.
7. A few more enhancements to make it interesting.
8. Remove the long model-credit sentence from the Contact panel.

The owner chose, when asked:
- **Longer** = the same film over more scrolling (track 900vh → 1600vh). No new beats, no new Blender work.
- **Snap** = soft: scroll freely; when the visitor stops near a parchment, the page glides the rest of the way.
- **Extras** = drifting leaves and embers; a chapter progress bar; rain with the lightning. (Not sound.)

## Goals

- **Crooked, electric slit.** The cut becomes a jagged crack (fixed shape, seeded), tilted as today. Both
  halves share the edge, so the opening reads as a crack that has parted. Short arcs of electricity crawl along
  both edges and now and then jump the gap. The eye stays fully visible inside the opening: the narrowest
  vertical opening at the screen's centre column is at least 0.6 × `slitHeight` before the scroll opens it.
  The arcs are strongest while the slit is narrow and die away as the scroll opens it (they follow today's
  `seam` value).
- **Lightning in the sky.** Forked bolts strike in the distance behind the grove, inside the current camera's
  view, every 7–15 s (random). Each strike: the bolt draws in ~80 ms, flickers at most twice, and fades in
  ~400 ms. It briefly lights the sky and the scene from its side, and the rain catches it. Bolts and slit arcs
  share one generator and one palette, so they read as the same electricity. Lightning starts only once the
  night has come up (`night ≥ 0.95`), so the black opening and the reveal stay clean.
- **Parchment.** The four panels (name, About, Skills, Contact) and the three cards (Projects, Background,
  Contact) are aged parchment with lacquered rods: dark ink text on paper, over the dark scene.
  - Side panels and cards are hanging scrolls: the top rod stays put and the bottom rod rolls down as the paper
    opens (driven by the panel's `--v` as today; cards by their open state).
  - The Contact (outro) panel is a horizontal handscroll that unrolls from its centre outward.
  - The bamboo tags take the same paper.
  - In each panel's snap frame, its parchment must not cover the figure (today Skills covers most of him).
- **Scroll.** Track 1600vh. Soft snap to six stops: the top, name, About, Skills, the grove, and the end. Snap
  only after a visitor's own scrolling (wheel, touch, keys) comes to rest, and only within a pull zone around a
  stop; never during scrolling, never after a programmatic scroll (tests, chapter jumps), never with `?p=`.
  The glide is a smooth scroll that the existing progress easing follows.
- **"Scroll to begin" visible.** Root cause: `#cues` (z-index 3) sits under `#slit` (z-index 4), so the black
  half covers it; the e2e test passes because `toBeVisible` ignores occlusion. Fix the stacking and add a test
  that reads the cue's pixels.
- **Drifting leaves and embers.** A few dozen bamboo leaves tumble and drift through the frame; a few faint red
  embers rise near him (red is the colour of the cut in this design). Cutting a stalk sheds a burst of leaves
  from the cut.
- **Chapter progress bar.** A thin brush-stroke bar on the right edge fills with progress. Six marks, one per
  stop, each a kanji: 始 start, 名 name, 志 About, 技 Skills, 竹 grove, 礼 end. Each is a button (≥ 44×44,
  English accessible name such as "Go to Skills", English label on hover or focus) that smooth-scrolls to its
  stop. Hidden during the intro and while the slit is still closed.
- **Rain.** Light rain falls, slanted with the wind, faded by the fog, brighter for an instant in each
  lightning flash.

## Non-goals

- No change to the film, the moves, the Blender scripts, the film e2e tests or the slash.
- No sound. No new content or profile copy. No new npm dependencies (three.js only; licence policy).
- No ground splashes, puddles or wet shading.
- The thin white lines near his feet at progress 0.08 are left for another pass.

## Anti-goals (failure even if it technically works)

- Parchment that is hard to read: body text needs at least 4.5:1 contrast on the paper.
- Lightning that blinds or could trigger photosensitive seizures: at most 2 flickers per strike (under 3 flashes
  per second), dim flashes (no white-out), none at all with `prefers-reduced-motion`.
- A snap that fights the visitor: pulling while they scroll, or yanking them from far away.
- Effects that drop the frame rate: the grove shot stays inside the existing e2e budget (< 150 draw calls,
  < 150k triangles); each new effect is one or two draw calls.
- Electricity that covers the eye at the opening.

## Constraints

- Three.js 0.187, Vite, TypeScript; unit tests in `tests/` (Playwright unit config), e2e in `e2e/`. Every
  behaviour change gets a test that fails first; never weaken an existing assertion.
- `prefers-reduced-motion`: no lightning flashes, no drifting particles or rain motion, static slit arcs, snap
  glides become instant jumps.
- Determinism for tests: weather state (time to next strike, current flash) is readable on the site hook, and
  `?freeze` stops the weather (no strikes, particles and rain still) the same way it stops the hair and cloth
  today. Pixel-reading e2e tests (`night`, `slit`, `intro`) must not flake on a random flash.
- Accessibility as today: keyboard focus visible, real buttons, `aria-hidden` on decoration.
- Mobile (< 720 px): panels and cards stay bottom sheets, now parchment with a rod on top; the chapter bar
  shrinks but keeps 44 px targets.
- Commits and pushes only with the owner's approval; work stays on `feat/samurai-site`.

## Approaches considered (the builder's picks; the owner left the how to me)

**Slit.** (a) A full-screen 2D canvas overlay that draws both black halves with the jagged edge and the arcs
each frame — one element, full control, pure geometry functions to unit-test. (b) CSS clip-path halves plus an
SVG overlay for arcs — keeps today's DOM but splits the shape across two systems. (c) A WebGL pass — overkill,
and the slit must sit above the intro overlay. **Pick: (a).** The canvas only draws while the slit is visible;
once open it hides as today. The `Slit` interface (`set(s)`) and `slitGap` stay, so the intro and main loop
need no change.

**Lightning.** (a) Bolt ribbons as meshes far behind the grove, HDR-coloured so the existing bloom makes them
glow, plus a sky flash uniform and a brief flash light. (b) Bolts drawn procedurally in the sky shader — hard
to make convincing forks. (c) A 2D overlay in front of the canvas — wrong depth: bolts would cross him.
**Pick: (a).** Bolts ignore fog (the sky does too) and sit inside the current shot's view.

**Parchment.** (a) CSS: layered gradients, a static SVG-noise data URI for fibre and stains, irregular
deckled edges, rods as pseudo-elements; no per-frame filters. (b) Photographic paper textures — asset licensing
and bytes. (c) Scrolls as 3D objects in the scene — text accessibility and a large build. **Pick: (a).**

**Snap.** (a) A small JS controller: after user-initiated scrolling rests (`scrollend`, with a debounce
fallback), find the nearest stop within a pull zone and smooth-scroll to it. (b) CSS `scroll-snap-type:
y proximity` with stop markers in `#track` — the pull distance is browser-defined and it re-snaps after
programmatic scrolls, which would move every e2e position. **Pick: (a).**

## Shared pieces the builder should keep single

- One electricity module (bolt generator: midpoint displacement with branches, seeded random; one palette:
  white-violet core, violet glow) used by the slit canvas (2D points) and the sky bolts (3D points).
- One list of stops, derived from `BEATS` (the middle of each panel beat's fully-open window, the grove once it
  has risen, 0 and 1), used by the snap controller and the chapter bar.

## The model credit — needs the owner's decision

The samurai model is CC BY-NC 4.0. Its one condition is crediting the author, so deleting the credit outright
would put the site in breach. The licence accepts a link to the attribution. **Proposal:** remove the sentence
from the Contact parchment and add a small "Credits" control at its foot that reveals the same attribution
(model, author, licence, links). The no-WebGL document keeps it too. The panels e2e test keeps asserting the
attribution is present, now behind the control.

## Calls made after the builder check (the owner can overrule any)

- **Units.** Everything timed by the scroll stays in progress units (`BEATS`, `SLIT_OPEN_UNTIL` = 0.05,
  `START_CUE_UNTIL`, e2e `toProgress` positions), so the film, the slit opening and the cues all stretch together
  with the longer track; no beat is retuned and no existing e2e position moves.
- **Snap and the grove.** No snap while a card is open or a slash is playing; it resumes once both are done.
  The top stop stays: gliding back to the top re-closes the slit onto the eye, which is today's tested behaviour.
- **"Not covering the figure", measured.** At 1280×720 and 1440×900, in each panel's snap frame, the panel's
  rect may overlap the figure's on-screen box (the samurai's world bounding box projected through the camera)
  by at most 10 % of that box's area. Phones are exempt: their panels are bottom sheets and the picture is
  already lifted above them.
- **Flash ceiling.** A strike may raise the frame's mean relative luminance by at most 0.08 (below WCAG's 10 %
  change that counts as a flash at all), with at most 2 flickers per strike. Tested by forcing a strike through
  the site hook and comparing the mean luminance of the screen at its peak against just before it; the flash
  envelope is a pure function with its own unit test.

## Left to the builder

Exact paper colours and texture, rod styling, arc and bolt counts and thickness, leaf shape and count, rain
density, pull-zone size, glide timing, chapter-bar styling, and how each effect fades with the night — within
the goals, anti-goals and constraints above.
