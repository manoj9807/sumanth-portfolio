# Storm and Parchment Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A crooked electric slit, lightning and rain in the sky, drifting leaves and embers, parchment scrolls for
all content, a longer soft-snapping scroll with a chapter bar, a visible start cue, and the model credit behind a
"Credits" control.

**Architecture:** One pure electricity module (seeded bolt generator, palette, strike envelope and clock) feeds a
2D-canvas slit overlay and 3D sky bolts. Weather effects (lightning, rain, drift) are self-contained scene modules,
each one or two draw calls, driven from the main loop and exposed on the site hook for tests. One stop list,
derived from `BEATS`, feeds a small snap controller and the chapter bar. Parchment is pure CSS over a light DOM
wrapper.

**Tech Stack:** TypeScript, Three.js 0.187, Vite, Playwright (unit tests run in Node via
`playwright.unit.config.ts`; e2e in Chromium/SwiftShader at 1280×720).

**Spec:** `docs/superpowers/specs/2026-12-15-storm-and-parchment-polish-design.md` (approved 2026-12-15, with the
credit moved behind a "Credits" control).

## Global Constraints

- No new npm dependencies; three.js 0.187 only.
- Modules imported by `tests/*.test.ts` must be pure: no DOM or WebGL at import time.
- Every behaviour change gets a test that fails first; never weaken an existing assertion.
- `prefers-reduced-motion`: no lightning flashes, no drifting particles or rain motion (hidden), static slit arcs,
  snap glides become instant jumps.
- `?freeze` stops the weather (no strikes; rain, leaves and embers still) as it stops hair and cloth today.
- Flash ceiling: a strike raises the frame's mean relative luminance by at most 0.08; at most 2 flickers per strike.
- Lightning only when `night ≥ 0.95`.
- Grove shot budget: < 150 draw calls, < 150k triangles (existing `e2e/perf.spec.ts`).
- Parchment body text contrast ≥ 4.5:1 on the paper.
- Everything scroll-timed stays in progress units; `#track` goes 900vh → 1600vh.
- Snap only after the visitor's own scrolling rests, within the pull zone, never while a card is open or a slash
  is playing, never after programmatic scrolls, never with `?p=`.
- Keep the exact credit sentence in the DOM (`MODEL_CREDIT`), shown only after "Credits" is opened.
- No commits during execution: the owner approves a commit at the end. Never push.

## Review Focus

1. Resizing the window while the slit is narrow: the canvas must resize to the new viewport and keep the crack
   across the full width with the eye centred (Task 3 e2e).
2. The visitor scrolls again while a snap glide runs: the glide must yield and the next rest re-evaluates
   (Task 7 unit test on the controller with a fake event target).
3. Returning to a background tab after minutes: the strike clock must fire at most one strike, not a burst
   (Task 2 unit test).
4. Keyboard: PageDown, Space, arrows, Home and End count as the visitor's scrolling; Tab does not, so focusing a
   link never triggers a snap (Task 7 unit test).
5. Reduced motion: no strike even when forced, rain and drift hidden, snap instant (Tasks 4–7 e2e under
   `emulateMedia({ reducedMotion: 'reduce' })`).

---

### Task 1: Start cue above the slit

**Files:**
- Modify: `src/styles.css` (`#cues` stacking, line ~633)
- Test: `e2e/cue.spec.ts`

- [ ] **Step 1: Write the failing test** — in `e2e/cue.spec.ts`, `test('the start cue is drawn on top of the black, not under it')`:
  `await ready(page)`, take a screenshot clipped to `[data-cue=start] span:first-child`'s bounding box, decode it
  as `slit.spec.ts`'s `patch()` does, and `expect(pixels.some(([r, g, b]) => r > 120 && g > 110 && b > 100)).toBe(true)`.
- [ ] **Step 2: Run** `npx playwright test e2e/cue.spec.ts -g "on top"` — Expected: FAIL (every pixel black).
- [ ] **Step 3: Implement** — give `#cues` `z-index: 5` (above `#slit`'s 4, below `#intro`'s 10).
- [ ] **Step 4: Run** `npx playwright test e2e/cue.spec.ts` — Expected: 4 passed.

### Task 2: Electricity core

**Files:**
- Create: `src/scene/electricity.ts`
- Test: `tests/electricity.test.ts`

**Interfaces:**
- Produces:
  - `type Vec2 = [number, number]`
  - `seeded(seed: number): () => number` — deterministic, values in [0, 1).
  - `bolt(rand: () => number, from: Vec2, to: Vec2, o: { depth: number; sway: number; branches: number }): { main: Vec2[]; forks: Vec2[][] }` — midpoint displacement, perpendicular offset at each level scaled by `sway × segment length`, halving each level; `forks` start on a `main` point.
  - `ELECTRIC = { core: '#f4eeff', glow: '#9a6cff' }` (sRGB hex).
  - `STRIKE_MS = 480`; `strikeEnvelope(ms: number): number` — 0..1, peak exactly 1, two flickers (rise ~80 ms, dip, second peak ≤ 0.7, fade to 0 by `STRIKE_MS`).
  - `createStrikeClock(rand: () => number): { tick(dtSec: number, enabled: boolean): boolean; next(): number }` — delays uniform in [7, 15] s; `tick` returns true at most once per call; disabled never fires and does not advance.

- [ ] **Step 1: Write the failing tests** in `tests/electricity.test.ts`:
  - `bolt is deterministic per seed and ends exactly on its endpoints` — two calls with `seeded(3)` deep-equal; `main[0]` = from, `main.at(-1)` = to.
  - `bolt stays within its sway envelope` — every `main` point's distance from the from→to line ≤ `sway × |to − from|`.
  - `forks branch off the main path` — `forks.length ≤ branches`, each `fork[0]` is in `main`.
  - `the strike envelope peaks at 1, flickers at most twice, and is dark after STRIKE_MS` — sample every 5 ms: max = 1, count of upward crossings of 0.5 ≤ 2, value 0 for `ms ≥ STRIKE_MS` and `ms < 0`.
  - `the strike clock waits 7–15 s, fires once per tick, and never while disabled` — `next()` in [7, 15]; `tick(600, true)` returns true once and `next()` resets into [7, 15]; `tick(600, false)` returns false.
- [ ] **Step 2: Run** `npx playwright test -c playwright.unit.config.ts tests/electricity.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/scene/electricity.ts` to the interface above.
- [ ] **Step 4: Run** the same command — Expected: 5 passed.

### Task 3: Crooked electric slit

**Files:**
- Modify: `src/ui/slit.ts`, `src/styles.css` (slit block, lines ~584–630)
- Test: `tests/slit.test.ts`, `e2e/slit.spec.ts`

**Interfaces:**
- Consumes: `bolt`, `seeded`, `ELECTRIC` (Task 2); existing `slitHeight`, `slitGap`, `scrollOpen`, `CUT_TILT`.
- Produces (pure, in `slit.ts`): `crackEdge(seed: number, w: number, h: number): Vec2[]` — a polyline from x = −0.05w to 1.05w through (w/2, h/2), rising by `CUT_TILT`, jagged with deviation from the tilted line ≤ `crackAmplitude(h) = min(22, slitHeight(h) × 0.22)`, tapered to ≤ `0.1 × slitHeight(h)` within ±0.08w of the centre; `edgeYAt(edge: Vec2[], x: number): number`.
- `mountSlit(root)` keeps its `Slit` interface. It renders into one `<canvas class="slit-canvas">` (DPR capped at 2): the top half is everything above the edge shifted up by gap/2, the bottom half everything below shifted down by gap/2 (plus shake). Arcs: 2–4 bolts hugging each edge, re-rolled every 70 ms, plus a gap-jumping bolt now and then at |x − w/2| > 0.12w. Additive glow in `ELECTRIC` colours, alpha ∝ `seam / SLIT_SEAM`. Static (rolled once) under reduced motion. Hidden when `scroll ≥ 1`. Rebuilds the edge on resize. It still sets `--gap` and `data-open` on the root (the e2e test reads them).

- [ ] **Step 1: Write the failing unit tests** in `tests/slit.test.ts`:
  - `the crack spans the screen and passes through the centre` — first x ≤ 0, last x ≥ w; `|edgeYAt(edge, w/2) − h/2| ≤ 0.1 × slitHeight(h)` for (1280, 720) and (390, 844).
  - `the crack is crooked but bounded` — max deviation from the tilted line > 4 px and ≤ `crackAmplitude(h)`; the same seed gives the same edge.
- [ ] **Step 2: Write the failing e2e tests** in `e2e/slit.spec.ts`:
  - `the cut crackles with violet electricity` — after `ready`, poll (20 s) a screenshot band of height `gap + 60` centred on the screen, excluding the central 30 % of columns, for a pixel with `b > 150 && b > g + 30`.
  - `resizing keeps the crack across the screen with the eye centred` — `setViewportSize(900, 700)`; expect the canvas's backing width = `round(900 × min(dpr, 2))`; the existing red-eye centre poll passes.
- [ ] **Step 3: Run** `npx playwright test -c playwright.unit.config.ts tests/slit.test.ts` and `npx playwright test e2e/slit.spec.ts` — Expected: the new tests FAIL.
- [ ] **Step 4: Implement** in `src/ui/slit.ts` and replace the `.slit-half` rules with `.slit-canvas` (fixed, full-screen) in `src/styles.css`.
- [ ] **Step 5: Run** both commands, plus `npx playwright test e2e/intro.spec.ts e2e/night.spec.ts` — Expected: all pass.

### Task 4: Lightning in the sky

**Files:**
- Create: `src/scene/lightning.ts`
- Modify: `src/scene/stage.ts` (sky `uFlash` uniform, flash light, `setFlash`), `src/main.ts`, `src/siteHook.ts`, `src/debug.ts` (freeze doc)
- Test: `tests/lightning.test.ts`, `e2e/weather.spec.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `stage.setFlash(k: number, dir: Vector3): void` — sky brightens toward `dir` by `k`; a flash `DirectionalLight` from `dir`, intensity `k × FLASH_LIGHT`.
  - `boltPlacement(camYawRad: number, hfovRad: number, rand: () => number): { from: Vector3; to: Vector3; normal: Vector3 }` (pure, exported) — 28 m from the camera, yaw within ±0.35 × hfov of the view, top y ∈ [11, 15], bottom y ∈ [1, 3].
  - `createLightning(scene: Scene): { update(dtSec: number, camera: PerspectiveCamera, enabled: boolean): { flash: number; dir: Vector3 }; strike(): void; pin(k: number | null): void; state(): { flash: number; next: number } }` — one ribbon mesh (bolt + forks, camera-facing, `fog: false`, additive, HDR colour so bloom catches it), rebuilt per strike.
  - Site hook: `weather?: { strike(): void; pin(k: number | null): void; flash(): number; visible(): { bolt: boolean; rain: boolean; leaves: boolean; embers: boolean } }`.
  - In `main.ts`: `enabled = night ≥ 0.95 && !reducedMotion && !params.freeze`; `strike()` is a no-op under reduced motion.

- [ ] **Step 1: Write the failing unit test** `tests/lightning.test.ts`: `bolts strike inside the shot, far behind the grove` — for 50 seeds at yaw 0.3 and hfov 1.0: the from→camera horizontal angle is within ±0.35 rad of yaw; distance 28 ± 0.5 m; from.y ∈ [11, 15]; to.y ∈ [1, 3].
- [ ] **Step 2: Write the failing e2e tests** in `e2e/weather.spec.ts` (helpers: mean relative luminance of a 64×36 screenshot, as WCAG computes it):
  - `a lightning flash stays dim: mean luminance rises by at most 0.08` — `/?p=0.5&freeze`; pin(0) → L0; pin(1) → L1; expect `L1 − L0` in (0.005, 0.08].
  - `no lightning before the night is up` — `/?p=0.02&freeze`, `strike()`, expect `flash()` = 0 after one frame.
  - `reduced motion: a forced strike does nothing` — `emulateMedia({ reducedMotion: 'reduce' })`, `/?p=0.5`, `strike()`, expect `flash()` = 0.
- [ ] **Step 3: Run** `npx playwright test -c playwright.unit.config.ts tests/lightning.test.ts` and `npx playwright test e2e/weather.spec.ts` — Expected: FAIL.
- [ ] **Step 4: Implement** `lightning.ts`, `stage.setFlash`, the hook, and the main-loop wiring.
- [ ] **Step 5: Run** both, plus `npx playwright test e2e/night.spec.ts e2e/perf.spec.ts` — Expected: all pass.

### Task 5: Rain

**Files:**
- Create: `src/scene/rain.ts`
- Modify: `src/main.ts`
- Test: `tests/rain.test.ts`, `e2e/weather.spec.ts`

**Interfaces:**
- Produces: `RAIN = { count: 1800, box: [16, 10, 16], speed: 9, wind: 1.6 }`; `dropY(y0: number, t: number, speed: number, height: number): number` (pure: falls and wraps within [0, height)); `createRain(): { mesh: LineSegments; update(timeSec: number, camera: Camera, flash: number, night: number): void }` — one `LineSegments` with a `ShaderMaterial`; positions animated in the vertex shader from per-drop seeds, the box following the camera; brightness `night × (0.22 + 1.1 × flash)`, faded with distance. Hidden under reduced motion; time held under `?freeze`.

- [ ] **Step 1: Write the failing tests**: unit `drops fall and wrap inside the box` (`dropY(9, 0.5, 9, 10)` = 4.5; result always in [0, 10) for t ∈ [0, 100]); e2e `rain falls once the night is up` (`/?p=0.5&freeze`: `visible().rain` true; `/?p=0.01&freeze`: false; reduced motion: false).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** the tests plus `e2e/perf.spec.ts` — Expected: pass.

### Task 6: Drifting leaves and embers

**Files:**
- Create: `src/scene/drift.ts`
- Modify: `src/main.ts` (stalk standing→cut transition calls `shed`)
- Test: `tests/drift.test.ts`, `e2e/weather.spec.ts`

**Interfaces:**
- Produces: `type Leaf = { p: Vector3Like; v: Vector3Like; spin: number; age: number }`; `stepLeaf(l: Leaf, dt: number, wind: number, rand: () => number, box: { y: number }): void` (pure: falls at most 0.9 m/s, sways, respawns at the box top when below the ground); `stepEmber(...)` (rises 0.15–0.35 m/s, fades, respawns); `createDrift(stage: Stage): { group: Group; update(dt: number, camera: Camera, night: number): void; shed(at: Vector3): void }` — 48 drifting leaves plus up to 12 shed, one `InstancedMesh` (leaf shape, double-sided, `fadeWithNight`); 30 embers as one `Points` (HDR red so bloom catches them). Hidden under reduced motion; frozen under `?freeze`.

- [ ] **Step 1: Write the failing tests**: unit `a leaf falls gently and respawns at the top` (after 100 steps of 0.1 s, |v.y| ≤ 0.9 and y ∈ [0, box.y]); `shed adds leaves at the cut` (after `shed(at)` with a stub group, 10 leaves sit within 0.3 m of `at`; pure helper `spawnShed(at, rand): Leaf[]`); e2e `leaves and embers drift at night, not under reduced motion` (`visible().leaves` and `.embers`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** the tests plus `e2e/bamboo.spec.ts e2e/perf.spec.ts` — Expected: pass.

### Task 7: Longer scroll and soft snap

**Files:**
- Create: `src/timeline/stops.ts`, `src/timeline/snap.ts`
- Modify: `src/styles.css` (`#track` → 1600vh), `src/main.ts`
- Test: `tests/stops.test.ts`, `tests/snap.test.ts`, `e2e/snap.spec.ts`

**Interfaces:**
- Produces:
  - `type StopId = 'top' | 'name' | 'about' | 'skills' | 'grove' | 'end'`; `STOPS: { id: StopId; p: number; kanji: string; label: string }[]` — top 0 (始, Start); name/about/skills at `beat.start + 0.735 × (beat.end − beat.start)` of draw/guard/cut (名 Name, 志 About, 技 Skills); grove at bamboo beatT 0.5 (竹 Grove); end 1 (礼 Contact).
  - `SNAP_PULL = 0.035`; `snapTarget(p: number, stops: number[], pull: number): number | null` — nearest stop within `pull`, or null if none or already within 0.0005.
  - `createSnap(d: { target: EventTarget; progress(): number; scrollToProgress(p: number, smooth: boolean): void; blocked(): boolean; reducedMotion: boolean; restMs?: number }): { dispose(): void }` — user intent set by `wheel`, `touchmove`, and `keydown` for PageUp, PageDown, Space, ArrowUp, ArrowDown, Home, End (not Tab); on `scrollend` (or `restMs` = 180 ms debounce after the last `scroll`) with intent and not blocked: glide to `snapTarget`; intent clears after each rest; new intent during a glide supersedes it.
  - In `main.ts`: target `window`; blocked = `cards.current() !== null || slash.busy(now) || params.p !== null`.

- [ ] **Step 1: Write the failing unit tests**:
  - `stops sit inside each panel's fully-open window and the grove is risen` — for name/about/skills, `sampleTimeline(stop.p).panels[id] = 1`; `groveRise('bamboo', …)` at the grove stop = 1; top = 0; end = 1; strictly increasing.
  - `snapTarget pulls only from nearby` — `snapTarget(STOPS[2].p + 0.02, ps, SNAP_PULL)` = that stop; `+ 0.05` → null; exactly on a stop → null.
  - `the snap controller glides after the visitor's own scroll rests, not after programmatic scrolls` — fake `EventTarget`; dispatch `scroll` alone → no glide; `wheel` then `scrollend` → one glide to the stop; `keydown` Tab then `scrollend` → none; `keydown` PageDown then `scrollend` → glide; blocked → none; reduced motion → `smooth = false`.
- [ ] **Step 2: Write the failing e2e test** `e2e/snap.spec.ts`: `stopping near a parchment glides it fully open` — scroll programmatically to `STOPS[3].p − 0.02` (no snap: progress stays there after 1 s), then `page.mouse.wheel(0, 40)` and wait settled: `|progress − STOPS[3].p| < 0.002` and the Skills panel `aria-hidden="false"`. Also: `the scroll is about 16 screens long` — `scrollHeight / innerHeight ≈ 16 ± 0.1`.
- [ ] **Step 3: Run** `npx playwright test -c playwright.unit.config.ts tests/stops.test.ts tests/snap.test.ts` and `npx playwright test e2e/snap.spec.ts` — Expected: FAIL.
- [ ] **Step 4: Implement** `stops.ts`, `snap.ts`, the track height and the wiring.
- [ ] **Step 5: Run** both, plus `npx playwright test e2e/scroll.spec.ts e2e/intro.spec.ts e2e/cue.spec.ts` — Expected: all pass.

### Task 8: Chapter progress bar

**Files:**
- Create: `src/ui/chapters.ts`
- Modify: `index.html` (`<nav id="chapters" aria-label="Chapters"></nav>`), `src/main.ts`, `src/styles.css`
- Test: `tests/chapters.test.ts`, `e2e/chapters.spec.ts`

**Interfaces:**
- Consumes: `STOPS` (Task 7).
- Produces: `activeChapter(p: number, stops: { p: number }[]): number` (pure: index of the last stop with `stop.p ≤ p + 0.002`); `mountChapters(root: HTMLElement, onJump: (p: number) => void): { update(p: number, visible: boolean): void }` — a vertical brush-stroke bar on the right edge, its fill scaled by `p`; one `<button>` per stop (≥ 44×44, `aria-label="Go to <label>"`, kanji as text, English label on hover or focus), `aria-current="step"` on the active one. Visible when `started && p ≥ SLIT_OPEN_UNTIL`. Clicking calls `onJump(stop.p)`, which smooth-scrolls (instant under reduced motion). On phones it sits on the right in the upper half, above the bottom sheets.

- [ ] **Step 1: Write the failing tests**: unit `activeChapter picks the stop you have reached` (0 → 0; `STOPS[3].p` → 3; 1 → 5); e2e `the chapter bar appears after the opening and jumps to a chapter` (hidden at `toProgress(0)`; visible at 0.3; six buttons each ≥ 44×44; click "Go to Skills" → settles within 0.002 of `STOPS[3].p`, Skills panel shown, that button `aria-current="step"`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** the tests plus `e2e/mobile.spec.ts` — Expected: pass.

### Task 9: Parchment scrolls and the credit control

**Files:**
- Modify: `src/ui/panels.ts`, `src/ui/cards.ts`, `src/styles.css`, `src/main.ts` (hook `figureBox`), `src/siteHook.ts`, `src/timeline/beats.ts` (only if a camera must move to clear the figure)
- Test: `e2e/panels.spec.ts`, `e2e/parchment.spec.ts`

**Interfaces:**
- Consumes: `STOPS` (Task 7).
- Produces:
  - DOM: each panel and card is `[rod.top][div.paper > content][rod.bottom]`. The paper is revealed top-down by `--v` (cards: by open state), with the bottom rod riding the reveal edge. The outro unrolls horizontally from its centre, with rods left and right. Bamboo tags take the paper.
  - CSS tokens: `--parch` (paper base), `--parch-edge`, `--parch-ink` (body), `--parch-faded`, `--seal` (deep vermilion), `--rod`. A static SVG-noise data URI for fibre; gradient vignette and stains; irregular deckled edge via `mask-image`; no per-frame filters. Use the frontend-design skill for the styling.
  - Credit: `<details class="credits"><summary>Credits</summary><p>…linkified MODEL_CREDIT…</p></details>` at the foot of the outro, in place of `p.credit`.
  - Site hook: `figureBox?(): { left: number; top: number; right: number; bottom: number }` — the samurai's world bounding box projected through the camera, in CSS px.
  - Mobile (< 720 px): bottom sheets keep their layout, now on parchment with a top rod. No-WebGL document: fully open parchment.

- [ ] **Step 1: Write the failing tests**:
  - `e2e/panels.spec.ts` — keep every existing assertion; add `the credit hides behind a Credits control` (at `/?p=1`: the credit sentence is not visible; click `summary` "Credits" → the sentence is visible and still contains the exact text).
  - `e2e/parchment.spec.ts` — `panel text is dark ink on parchment with at least 4.5:1 contrast` (for each panel at its stop, the computed `color` of a `p` against `--parch` ≥ 4.5); `parchment never covers him` (at 1280×720 and 1440×900, for name/about/skills/end at their stops, overlap of the panel's `.paper` rect with `figureBox()` ≤ 10 % of the box's area).
- [ ] **Step 2: Run** `npx playwright test e2e/panels.spec.ts e2e/parchment.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** — panel side and width first; move the cut beat's camera only if overlap stays above 10 %. If a camera moves, rerun `e2e/film.spec.ts` to show the film is untouched.
- [ ] **Step 4: Run** the tests plus `e2e/mobile.spec.ts e2e/scroll.spec.ts e2e/bamboo.spec.ts` — Expected: pass.

### Task 10: Whole-site verification

- [ ] `npx tsc --noEmit` → exit 0. `npm test` → all pass. `npm run licenses` → pass.
- [ ] `npx playwright test` (full e2e, output to a scratch file) → all pass; report any failure by name.
- [ ] A contact sheet of the real site (`?p=` at the six stops, plus the slit at the top and a pinned flash) reviewed by eye. Temporary scripts are deleted afterwards.
- [ ] Final whole-branch review by a fresh reviewer; fix Critical/Important findings test-first.
- [ ] Report to the owner, including failures, skips and rulings. Ask before any commit.
