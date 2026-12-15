# Samurai Scroll Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A scroll-driven Three.js portfolio in which a blindfolded samurai with glowing red eyes performs sword moves that reveal a game developer's profile, plus three click-to-slice bamboo stalks that open cards.

**Architecture:** Vite + TypeScript single page. A fixed full-screen WebGL canvas sits under real HTML text panels. A pure `sampleTimeline(p)` turns scroll progress into pose, camera, ink and panel state. A pose rig blends authored key poses (character-space bone rotations layered on one frozen frame of the model's idle clip) and drives the sword and scabbard as rigid props. A real-time slash action overrides the scroll pose for bamboo hits.

**Tech Stack:** three 0.187 · vite 8 · typescript 7 · vitest 5 + jsdom · @playwright/test 1.66 · @gltf-transform 4.5 + meshoptimizer 1.3 + @jsquash (png/resize/webp) for the asset pipeline · @fontsource (Shippori Mincho B1, Zen Kaku Gothic New).

**Spec:** `docs/superpowers/specs/2026-12-14-samurai-portfolio-design.md`

## Global Constraints

- Dependency licenses MIT / Apache-2.0 / BSD / ISC only (fonts: OFL-1.1, flagged to the user). No `sharp` (libvips binary is LGPL-3.0).
- Optimised model `public/models/samurai.glb` ≤ 6 MB; every texture WebP, ≤ 2048 px per side.
- Model credit, verbatim: `This work is based on "Samurai" (https://sketchfab.com/3d-models/samurai-abada939487c4912b790bd28a5248b6e) by Mikhail_Kozyrev (https://sketchfab.com/m_kozyrev) licensed under CC-BY-NC-4.0 (http://creativecommons.org/licenses/by-nc/4.0/)`. Shown in the outro panel and in `CREDITS.md`.
- Colours: paper `#F4F1EA`, ink `#141414`, red `#D7263D`. Background pixels must render within ±3 of `#F4F1EA`.
- Units: metres; figure normalised to 1.8 m tall, feet at y = 0, centred on x/z, facing +Z.
- No runtime requests to third-party hosts (fonts self-hosted).
- All profile copy lives in `src/content.ts` (placeholders until the user supplies text).
- `prefers-reduced-motion: reduce` → intro is a 300 ms fade; everything else unchanged.
- Device-pixel-ratio cap: 2 on desktop, 1.5 when `innerWidth < 720`.
- Git: local repo only, branch `feat/samurai-site`, stage explicit paths, never push.
- Playwright Chromium launch args: `--use-angle=swiftshader --enable-unsafe-swiftshader` (WebGL in headless).

## Review Focus

1. Fast scrubbing and jumps (End key, scrollbar drag to bottom then back): after settling, pose, camera and panels match the new position and no panel is left stuck. Pinned in Task 4 (`e2e/scroll.spec.ts`: jump to p = 1, then p = 0.26, and only `name` is visible).
2. Clicking a bamboo again, or another bamboo, mid-slash is ignored until the slash ends, so there is never a double card. Pinned in Task 6 (unit test plus `e2e/bamboo.spec.ts`).
3. Scrolling away while a card is open or a slash is running: the card closes on leaving the bamboo beat, and the pose blends back to the scroll pose without a jump. Pinned in Task 6 (`e2e/bamboo.spec.ts`; the `weight` ramp in the `slashAction` unit test).
4. Resizing the window or rotating a phone mid-scroll: the canvas re-fits with no stretching and respects the DPR cap. Pinned in Task 2 (`e2e/smoke.spec.ts` resize case).
5. A slow connection with the user scrolling during load: the page stays at the top while the intro covers it, and scrolling works once the intro ends. Pinned in Task 5 (`e2e/intro.spec.ts` with a delayed GLB route).

---

### Task 1: Project scaffold, licence guard and model pipeline

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`
- Create: `scripts/check-licenses.mjs`, `scripts/model-pipeline.mjs`, `scripts/optimize-model.mjs`
- Create: `src/rig/bones.ts`
- Create: `public/models/samurai.glb` (generated)
- Test: `tests/model.test.ts`

**Interfaces:**
- Produces: `type BoneKey`, `BONE_NAMES: Record<BoneKey, string>`, `type PropBoneKey = 'sword' | 'scabbard'`, `PROP_BONES: Record<PropBoneKey, string>`. Mapping (verbatim from the model):
  pelvis `CATRigHub001_01`, spine1 `CATRigSpine1_011`, spine2 `CATRigSpine2_012`, chest `CATRigHub002_013`, neck1 `CATRigSpine1_014`, neck2 `CATRigSpine2_00`, head `CATRigHub003_015`, lClavicle `CATRigLArmCollarbone_022`, lUpperArm `CATRigLArm1_023`, lForearm `CATRigLArm2_024`, lHand `CATRigLArmPalm_025`, rClavicle `CATRigRArmCollarbone_042`, rUpperArm `CATRigRArm1_043`, rForearm `CATRigRArm2_044`, rHand `CATRigRArmPalm_045`, lThigh `CATRigLLeg1_02`, lCalf `CATRigLLeg2_03`, lFoot `CATRigLLegAnkle_04`, rThigh `CATRigRLeg1_06`, rCalf `CATRigRLeg2_07`, rFoot `CATRigRLegAnkle_08`; props: sword `Katana_02_041`, scabbard `Katana_01_061`.
- Produces: `npm run model`, `npm test`, `npm run e2e`, `npm run build`, `npm run licenses`.
- Produces: `optimizeModel(doc: Document, opts?: { maxSize?: number; quality?: number; normalQuality?: number }): Promise<Document>` (defaults 2048 / 82 / 90).

- [ ] **Step 1:** `git init`, then `git checkout -b feat/samurai-site`. Write a `.gitignore` covering `node_modules/`, `dist/`, `assets/raw/`, `test-results/`, `playwright-report/` and `*.stackdump`.
- [ ] **Step 2:** Create `package.json` with the Tech Stack versions, `"type": "module"` and these scripts: `dev`, `build` (`tsc --noEmit && vite build`), `preview`, `test` (`vitest run`), `e2e` (`playwright test`), `model` (`node scripts/optimize-model.mjs assets/raw/samurai/scene.gltf public/models/samurai.glb`), `licenses` (`node scripts/check-licenses.mjs`). Run `npm install`, then `npx playwright install chromium`.
- [ ] **Step 3:** Write `scripts/check-licenses.mjs`. It walks every `node_modules/**/package.json` and exits 1, listing the offenders, if any `license` matches `/GPL|AGPL|LGPL|SSPL|Commons-Clause/i`. It also prints, without failing, any licence outside {MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, OFL-1.1, CC0-1.0, BlueOak-1.0.0, Python-2.0}.
- [ ] **Step 4:** Run `npm run licenses`. Expected: exit 0. If it prints anything outside the list, report it to the user.
- [ ] **Step 5: Write the failing test** `tests/model.test.ts`. It reads the GLB with `NodeIO`, registered with `ALL_EXTENSIONS` and the meshopt decoder.

```ts
test('optimised samurai model meets the budget and keeps the rig', async () => {
  expect(statSync(GLB).size).toBeLessThanOrEqual(6 * 1024 * 1024);
  const root = doc.getRoot();
  const nodeNames = root.listNodes().map(n => n.getName());
  expect(nodeNames).not.toContain('Floor');
  expect(root.listMeshes().some(m => m.getName().startsWith('Pants_LP001'))).toBe(false);
  expect(root.listSkins()).toHaveLength(1);
  expect(root.listSkins()[0].listJoints()).toHaveLength(96);
  expect(root.listAnimations().map(a => a.getName())).toContain('Take 001');
  for (const n of [...Object.values(BONE_NAMES), ...Object.values(PROP_BONES)]) expect(nodeNames).toContain(n);
  for (const t of root.listTextures()) {
    expect(t.getMimeType()).toBe('image/webp');
    const [w, h] = t.getSize()!; expect(Math.max(w, h)).toBeLessThanOrEqual(2048);
  }
});
```

- [ ] **Step 6:** Run `npx vitest run tests/model.test.ts`. Expected: FAIL (the GLB doesn't exist yet).
- [ ] **Step 7:** Implement `optimizeModel` in `scripts/model-pipeline.mjs`:
  - Remove node `Floor` and its subtree, the `Pants_LP001` node and mesh, and material `Floor_wire_177027088`.
  - For each PNG texture: decode with `@jsquash/png`, downscale to ≤ `maxSize` with `@jsquash/resize` (lanczos3), and encode with `@jsquash/webp`. Use `normalQuality` for textures used as `normalTexture` and `quality` for the rest.
  - Set `image/webp`, require `EXT_texture_webp`, then `prune()`, `dedup()` and `meshopt({ encoder: MeshoptEncoder, level: 'medium' })`.
  - jSquash in Node: initialise each codec from its `.wasm` file read with `fs`.

  Then write `scripts/optimize-model.mjs` (reads input, calls `optimizeModel`, writes GLB, prints size) and run `npm run model`.
- [ ] **Step 8:** Run `npx vitest run tests/model.test.ts`. Expected: PASS. Note the GLB size for the final report.
- [ ] **Step 9: Commit:** `git add .gitignore package.json package-lock.json tsconfig.json vite.config.ts vitest.config.ts scripts/check-licenses.mjs scripts/model-pipeline.mjs scripts/optimize-model.mjs src/rig/bones.ts tests/model.test.ts public/models/samurai.glb docs/superpowers/specs/2026-12-14-samurai-portfolio-design.md docs/superpowers/plans/2026-12-14-samurai-portfolio.md`, then `git commit -m "chore: scaffold project and optimised samurai model"`.

### Task 2: Stage, samurai loading and debug hooks

**Files:**
- Create: `index.html`, `src/main.ts`, `src/styles.css`, `src/webgl.ts`, `src/debug.ts`, `src/siteHook.ts`
- Create: `src/scene/stage.ts`, `src/scene/samurai.ts`, `src/scene/secondary.ts`
- Create: `playwright.config.ts`
- Test: `tests/debug.test.ts`, `tests/secondary.test.ts`, `e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: `BONE_NAMES`, `PROP_BONES` (Task 1).
- Produces:
  - `createStage(canvas: HTMLCanvasElement): Stage` → `{ renderer; scene; camera: PerspectiveCamera; keyLight: DirectionalLight; shadowPlane: Mesh<PlaneGeometry, ShadowMaterial>; render(): void; resize(w: number, h: number): void }`. Uses `NeutralToneMapping`, a `RoomEnvironment` PMREM, a PCF-soft 2048 shadow map, and `localClippingEnabled = true`.
  - `loadSamurai(url: string, onProgress: (fraction: number) => void): Promise<Samurai>` → `{ root: Group; bones: Record<BoneKey, Bone>; props: Record<PropBoneKey, Bone>; meshes: SkinnedMesh[]; swordMesh: SkinnedMesh; scabbardMesh: SkinnedMesh; materials: MeshStandardMaterial[]; idle: AnimationClip; mixer: AnimationMixer }`. It normalises per Global Constraints, and all meshes cast shadows.
  - `filterSecondaryTracks(clip: AnimationClip): AnimationClip` keeps only tracks whose node name matches `/^(Hair_|Cloth_|Ropes_)/`.
  - `readDebugParams(search: string): { p: number | null; freeze: boolean; pose: string | null }`.
  - `hasWebGL2(): boolean`.
  - `window.__site: SiteHook = { ready: boolean; progress(): number; settled(): boolean; stats(): { calls: number; triangles: number } }`. Later tasks wire `progress` and `settled`; until then they return 0 and true.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/debug.test.ts
expect(readDebugParams('?p=0.42&freeze')).toEqual({ p: 0.42, freeze: true, pose: null });
expect(readDebugParams('?p=7').p).toBe(1);
expect(readDebugParams('?p=-3').p).toBe(0);
expect(readDebugParams('?p=abc').p).toBeNull();
expect(readDebugParams('?pose=guard').pose).toBe('guard');
expect(readDebugParams('')).toEqual({ p: null, freeze: false, pose: null });
// tests/secondary.test.ts — clip with tracks Hair_01_016.quaternion, CATRigLArm1_023.quaternion,
// Cloth_03_082.position, Ropes_01_070.scale
expect(filterSecondaryTracks(clip).tracks.map(t => t.name)).toEqual(
  ['Hair_01_016.quaternion', 'Cloth_03_082.position', 'Ropes_01_070.scale']);
```

```ts
// e2e/smoke.spec.ts
test('loads with no errors and renders', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
  expect(errors).toEqual([]);
  expect(await page.locator('canvas').boundingBox()).toMatchObject({ width: 1280, height: 720 });
});
test('re-fits canvas on resize', async ({ page }) => {
  await page.goto('/'); await page.waitForFunction(() => window.__site?.ready);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => {
    const c = document.querySelector('canvas')!;
    return [c.clientWidth, c.width === Math.round(390 * Math.min(devicePixelRatio, 1.5))];
  })).toEqual([390, true]);
});
```

- [ ] **Step 2:** Run `npx vitest run tests/debug.test.ts tests/secondary.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement the modules named in Interfaces. `main.ts` must:
  - Add class `no-webgl` to `<html>` and stop if `!hasWebGL2()`.
  - Set `history.scrollRestoration = 'manual'` and scroll to the top.
  - Create the stage and load `/models/samurai.glb` with `MeshoptDecoder`.
  - Play `filterSecondaryTracks(idle)` on loop, unless `freeze`.
  - Render every frame, set `__site.ready = true` after the first frame that includes the model, and resize on `resize`.

  Write `playwright.config.ts` with webServer `npm run build && npm run preview -- --port 4173 --strictPort`, baseURL `http://localhost:4173`, Chromium only, the launch args from Global Constraints, viewport 1280×720, and timeout 90 s.
- [ ] **Step 4:** Run `npx vitest run` and `npx playwright test e2e/smoke.spec.ts`. Expected: PASS.
- [ ] **Step 5: Visual check.** Take a Playwright screenshot of `/?freeze` and confirm: the whole figure is visible and upright, faces the camera, stands on a soft shadow, and the background pixel matches `#F4F1EA` ±3. Fix normalisation or orientation if not.
- [ ] **Step 6: Commit** the files listed above with `git commit -m "feat: stage and samurai loading"`.

### Task 3: Pose rig and the move library

**Files:**
- Create: `src/rig/poseMath.ts`, `src/rig/poses.ts`, `src/rig/poseRig.ts`, `src/rig/props.ts`
- Modify: `src/main.ts` (apply `?pose=` statically)
- Test: `tests/poseMath.test.ts`, `tests/poses.test.ts`

**Interfaces:**
- Consumes: `Samurai`, `BoneKey` (Tasks 1–2).
- Produces:
  - `rotateInCharacterSpace(bone: Object3D, characterRoot: Object3D, axis: Vector3, radians: number): void`.
  - `type Vec3Deg = readonly [number, number, number]` (degrees about character X, then Y, then Z).
  - `type Pose = { bones: Partial<Record<BoneKey, Vec3Deg>>; draw: number; scabbardToHip: number; yaw: number }`. `draw` runs from 0 (sheathed) to 1 (blade clear of the scabbard); `scabbardToHip` from 0 (scabbard on the blade line) to 1 (tucked at the left hip); `yaw` is whole-figure degrees.
  - `type PoseId = 'rest' | 'drawn' | 'guard' | 'cutEnd' | 'ready' | 'slashWindup' | 'slashEnd' | 'presheathe' | 'bow'`, plus `POSES: Record<PoseId, Pose>`.
  - `blendPoses(a: Pose, b: Pose, t: number): Pose`.
  - `createPoseRig(s: Samurai, basePoseTime: number): PoseRig` → `{ apply(pose: Pose): void }`.
  - `createProps(s: Samurai): Props` → `{ apply(draw: number, scabbardToHip: number): void; swordSegment(outBase: Vector3, outTip: Vector3): void }`.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/poseMath.test.ts
test('rotates about a character-space axis whatever the parent orientation', () => {
  // root → a (rotated 90° about Z) → b
  rotateInCharacterSpace(b, root, X, Math.PI / 2); root.updateMatrixWorld(true);
  const expected = new Quaternion().setFromAxisAngle(X, Math.PI / 2).multiply(before);
  expect(b.getWorldQuaternion(new Quaternion()).angleTo(expected)).toBeLessThan(1e-6);
});
test('axis follows a rotated character root', () => {
  // root.rotation.y = π/2: character X is world -Z
  const axisWorld = X.clone().applyQuaternion(root.quaternion);
  const expected = new Quaternion().setFromAxisAngle(axisWorld, 0.3).multiply(before);
  /* rotateInCharacterSpace(b, root, X, 0.3) → world quaternion ≈ expected */
});
// tests/poses.test.ts
const a: Pose = { bones: { head: [10, 0, 0] }, draw: 0, scabbardToHip: 0, yaw: 0 };
const b: Pose = { bones: { lHand: [0, 20, 0] }, draw: 1, scabbardToHip: 1, yaw: 40 };
expect(blendPoses(a, b, 0.5)).toEqual({ bones: { head: [5, 0, 0], lHand: [0, 10, 0] }, draw: 0.5, scabbardToHip: 0.5, yaw: 20 });
expect(blendPoses(a, b, -1)).toEqual(blendPoses(a, b, 0));
expect(blendPoses(a, b, 9)).toEqual(blendPoses(a, b, 1));
for (const p of Object.values(POSES)) {
  expect(p.draw).toBeGreaterThanOrEqual(0); expect(p.draw).toBeLessThanOrEqual(1);
  expect(p.scabbardToHip).toBeGreaterThanOrEqual(0); expect(p.scabbardToHip).toBeLessThanOrEqual(1);
  for (const k of Object.keys(p.bones)) expect(BONE_NAMES).toHaveProperty(k);
}
expect([POSES.rest.draw, POSES.rest.scabbardToHip]).toEqual([0, 0]);
expect([POSES.ready.draw, POSES.ready.scabbardToHip]).toEqual([1, 1]);
expect([POSES.presheathe.draw, POSES.presheathe.scabbardToHip]).toEqual([1, 0]);
expect([POSES.bow.draw, POSES.bow.scabbardToHip]).toEqual([0, 0]);
```

- [ ] **Step 2:** Run `npx vitest run tests/poseMath.test.ts tests/poses.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `rotateInCharacterSpace`:
  `qAxis = axisAngle(axis·rootWorldQ, radians)`
  `bone.quaternion = parentWorldQ⁻¹ · qAxis · parentWorldQ · bone.quaternion`
- [ ] **Step 4:** Implement `blendPoses`. Missing bones count as `[0,0,0]`, `t` is clamped, and numbers are lerped component-wise.
- [ ] **Step 5:** Implement `createPoseRig`:
  - Sample the full idle clip once at `basePoseTime` and store each bone's local position and quaternion as the base.
  - `apply(pose)`: restore the base for every non-secondary bone; walk `BONE_NAMES` parent-first, applying X, Y, then Z via `rotateInCharacterSpace`; set `root.rotation.y` from `yaw`; call `props.apply`.
- [ ] **Step 6:** Implement `createProps`:
  - Sword tip and guard: take the blade's lowest-Y and guard-height (y ≈ 995 source units) bind-space points from `swordMesh` geometry. Convert each to sword-bone space with `boneInverse · bindMatrix · v`; per frame, world = `bone.matrixWorld · local`.
  - Scabbard on the blade line: `S0 = swordWorld⁻¹ · scabbardWorld` captured at the base pose, translated along the sword-local blade axis toward the tip by `draw × (bladeLength + 0.05 m)`.
  - Hip anchor `H`: a pelvis-local transform tuned by screenshot.
  - Desired scabbard world: lerp the position and slerp the rotation between `swordWorld · S` and `pelvisWorld · H` by `scabbardToHip`. Then set the scabbard bone's local transform to `rHandWorld⁻¹ · desired`.
- [ ] **Step 7:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 8: Author the poses.** For each `PoseId`, screenshot `/?freeze&pose=<id>` from front and side and adjust angles until it reads clearly:
  - `rest`: the idle's sheathed two-hand hold; choose `basePoseTime` so it matches the Sketchfab thumbnail.
  - `drawn`: hands apart, blade fully out, scabbard in the right hand.
  - `guard`: two-handed, blade forward at chest height, scabbard at the hip.
  - `cutEnd`: follow-through of a wide horizontal cut.
  - `ready`: a relaxed low guard.
  - `slashWindup` and `slashEnd`: a horizontal cut at about 1.1 m height, aimed straight ahead.
  - `presheathe`: scabbard back on the blade line beyond the tip.
  - `bow`: sheathed and bowing about 30°.

  Acceptance: no hand floats more than about 3 cm off the handle or scabbard in a 1280×720 shot, and the blade never visibly passes through the body.
- [ ] **Step 9: Commit** `src/rig/*.ts`, `src/main.ts`, `tests/poseMath.test.ts` and `tests/poses.test.ts` with `git commit -m "feat: pose rig and move library"`.

### Task 4: Scroll timeline, camera, content and panels

**Files:**
- Create: `src/content.ts`, `src/timeline/beats.ts`, `src/timeline/timeline.ts`, `src/timeline/scroller.ts`, `src/ui/panels.ts`
- Modify: `src/main.ts`, `src/styles.css`, `index.html` (tall scroll track `#track` 900vh, `#panels` root)
- Test: `tests/timeline.test.ts`, `tests/scroller.test.ts`, `tests/panels.test.ts` (jsdom), `e2e/scroll.spec.ts`

**Interfaces:**
- Consumes: `POSES`, `blendPoses`, `PoseRig` (Task 3); `SiteHook` (Task 2).
- Produces:
  - `type Profile = { name; title; tagline: string; about: string[]; skills: { group: string; items: string[] }[]; projects: { title; role; year; blurb: string; link?: string }[]; experience: { company; role; years; blurb: string }[]; contact: { email: string; links: { label: string; href: string }[] } }`, plus `profile: Profile` (placeholders).
  - `type BeatId = 'reveal' | 'draw' | 'guard' | 'cut' | 'bamboo' | 'bow'` and `type PanelId = 'name' | 'about' | 'skills' | 'outro'`.
  - `type CameraState = { position: [number, number, number]; target: [number, number, number]; fov: number }` and `EYES_CAMERA: CameraState`.
  - `BEATS: { id: BeatId; start: number; end: number; poses: PoseId[]; camera: CameraState; panel?: PanelId }[]`, using the spec's ranges. Poses per beat: reveal `['rest']`, draw `['drawn']`, guard `['guard']`, cut `['cutEnd']`, bamboo `['ready']`, bow `['presheathe', 'bow']`. Panels: draw→name, guard→about, cut→skills, bow→outro.
  - `sampleTimeline(p: number): TimelineSample` → `{ beat: BeatId; beatT: number; poseFrom: PoseId; poseTo: PoseId; poseT: number; camera: CameraState; ink: number; panels: Record<PanelId, number>; bambooActive: boolean }`. Within a beat, the first 60 % is split evenly across `poses` transitions, starting from the previous beat's last pose, with smoothstep easing; the last 40 % holds. The camera blends over the same 60 % from the previous beat's camera, or from `EYES_CAMERA` for reveal. A panel fades in over beatT 0.35→0.55 and out over 0.92→1.0, except `outro`, which stays at 1 through p = 1. `ink = smoothstep(0.15, 0.95, revealBeatT)`, and 1 after reveal.
  - `createScroller(getTarget: () => number, damping = 6): { current(): number; update(dt: number): number; settled(): boolean }`. Each update moves `current += (target − current)·(1 − e^(−damping·dt))`; `settled` means within 0.0005 of the target; it starts at `getTarget()`.
  - `mountPanels(root: HTMLElement, profile: Profile): { setVisibility(v: Record<PanelId, number>): void }`. Each panel is `[data-panel=<id>]`, with `aria-hidden` true when below 0.5 and a CSS custom property `--v` driving a directional clip-path wipe. The outro panel contains the credit line.
- Initial camera keys (tune by screenshot): EYES `[0, 1.64, 0.55]→[0, 1.64, 0]`, fov 30; reveal `[0, 1.15, 4.6]→[0, 0.95, 0]`, fov 35; draw `[1.6, 1.3, 3.6]→[-0.35, 1.05, 0]`; guard `[-1.8, 1.4, 3.4]→[0.4, 1.0, 0]`; cut `[0, 1.6, 3.9]→[0.45, 1.1, 0]`; bamboo `[0, 2.6, 5.2]→[0, 0.8, 0.3]`, fov 40; bow `[0, 1.2, 4.2]→[0, 1.0, 0]`.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/timeline.test.ts   (at(id, t) samples beat `id` at local fraction t)
expect(BEATS[0].start).toBe(0); expect(BEATS.at(-1)!.end).toBe(1);
BEATS.slice(1).forEach((b, i) => expect(b.start).toBe(BEATS[i].end));
const s0 = sampleTimeline(0);
expect([s0.beat, s0.ink, s0.camera]).toEqual(['reveal', 0, EYES_CAMERA]);
expect(Object.values(s0.panels).every(v => v === 0)).toBe(true);
expect(sampleTimeline(-1)).toEqual(sampleTimeline(0));
expect(sampleTimeline(2)).toEqual(sampleTimeline(1));
const s1 = sampleTimeline(1);
expect([s1.beat, s1.poseFrom, s1.poseTo, s1.poseT, s1.panels.outro]).toEqual(['bow', 'bow', 'bow', 1, 1]);
for (const b of BEATS) expect(sampleTimeline((b.start + b.end) / 2).beat).toBe(b.id);
expect(at('draw', 0.7).panels.name).toBe(1);
expect(at('draw', 0.1).panels.name).toBe(0);
expect(at('guard', 0.7).panels.name).toBe(0);
expect([at('bow', 0.15).poseFrom, at('bow', 0.15).poseTo]).toEqual(['ready', 'presheathe']);
expect([at('bow', 0.45).poseFrom, at('bow', 0.45).poseTo]).toEqual(['presheathe', 'bow']);
expect(at('reveal', 1).ink).toBe(1); expect(at('cut', 0.5).ink).toBe(1);
expect(at('bamboo', 0.5).bambooActive).toBe(true);
expect(at('cut', 0.5).bambooActive).toBe(false); expect(at('bow', 0.5).bambooActive).toBe(false);
// tests/scroller.test.ts
let target = 0; const s = createScroller(() => target);
expect(s.current()).toBe(0); target = 1; s.update(0); expect(s.current()).toBe(0);
s.update(0.1); expect(s.current()).toBeGreaterThan(0); expect(s.current()).toBeLessThan(1);
s.update(5); expect(s.current()).toBeLessThanOrEqual(1); expect(s.settled()).toBe(true);
// tests/panels.test.ts (jsdom)
const p = mountPanels(root, profile);
expect(root.querySelector('[data-panel=name]')!.textContent).toContain(profile.name);
p.setVisibility({ name: 1, about: 0, skills: 0, outro: 0 });
expect(root.querySelector('[data-panel=name]')!.getAttribute('aria-hidden')).toBe('false');
expect(root.querySelector('[data-panel=about]')!.getAttribute('aria-hidden')).toBe('true');
expect(root.querySelector('[data-panel=outro]')!.textContent).toContain('Mikhail_Kozyrev');
```

```ts
// e2e/scroll.spec.ts — helper toProgress(page, p): scrollTo(p·(scrollHeight − innerHeight)) then wait __site.settled()
test('name panel shows during the draw beat', async ({ page }) => { /* toProgress(0.26) → [data-panel=name] visible */ });
test('jumping to the end and back leaves only the right panel', async ({ page }) => {
  await toProgress(page, 1); await toProgress(page, 0.26);
  await expect(page.locator('[data-panel][aria-hidden=false]')).toHaveCount(1);
  await expect(page.locator('[data-panel=name]')).toHaveAttribute('aria-hidden', 'false');
});
test('without WebGL the page is a readable document', async ({ page }) => {
  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (t: string, ...a: unknown[]) {
      return /webgl/.test(t) ? null : g.call(this, t, ...a); } as typeof g; });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/no-webgl/);
  await expect(page.locator('[data-panel][aria-hidden=false]')).toHaveCount(4);
});
```

- [ ] **Step 2:** Run `npx vitest run tests/timeline.test.ts tests/scroller.test.ts tests/panels.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the modules per Interfaces. In `main.ts`, each frame: `scroller.update(dt)`, then `sampleTimeline`, then `rig.apply(blendPoses(POSES[from], POSES[to], poseT))`, then the camera, then `panels.setVisibility`. Wire `__site.progress` and `__site.settled`. `?p=` overrides the scroll target. In `no-webgl` mode, `mountPanels` still runs, every panel gets `setVisibility` 1 (so `aria-hidden=false`), and CSS lays them out as a normal stacked document.
- [ ] **Step 4:** Run `npx vitest run` and `npx playwright test e2e/scroll.spec.ts`. Expected: PASS.
- [ ] **Step 5: Visual check.** Screenshot p ∈ {0.07, 0.22, 0.38, 0.54, 0.74, 0.95}. The figure and panel must not overlap, the camera moves read as one continuous shot, and the poses match the beats. Tune the camera keys.
- [ ] **Step 6: Commit** the files listed above with `git commit -m "feat: scroll timeline, camera and profile panels"`.

### Task 5: Slash intro, glowing eyes, ink reveal and bloom

**Files:**
- Create: `src/intro/intro.ts`, `src/scene/eyes.ts`, `src/scene/inkReveal.ts`
- Modify: `src/scene/stage.ts` (EffectComposer: RenderPass → UnrealBloomPass(threshold 1.0, strength 0.8, radius 0.4) → OutputPass, HalfFloat), `src/main.ts`, `src/styles.css`, `index.html` (`#intro` overlay)
- Test: `tests/blink.test.ts`, `tests/inkReveal.test.ts`, `e2e/intro.spec.ts`

**Interfaces:**
- Consumes: `Samurai.bones.head`, `Samurai.materials`, `TimelineSample.ink` (Tasks 2 and 4).
- Produces:
  - `runIntro(el: HTMLElement, loaded: Promise<void>, opts: { reducedMotion: boolean }): { setProgress(f: number): void; done: Promise<void> }`. A 2 px line across the vertical centre fills left to right with load progress. On load it flashes, a bright streak sweeps left to right (350 ms), and the halves slide apart (600 ms, ease-in). Click, wheel or key during the sweep skips to the end. Reduced motion uses a 300 ms fade. Page scroll is locked (`overflow: hidden` on `<html>`) until `done`, and `#intro` is removed afterwards.
  - `blinkAmount(timeSec: number, seed: number): number`, in [0, 1] where 1 is closed.
  - `createEyes(head: Object3D, centerCharacterSpace: Vector3, spacing: number, root: Object3D): { group: Group; update(timeSec: number): void }`. The eyes are two almond meshes with `MeshBasicMaterial` colour (8, 0.25, 0.25) and `toneMapped: false`, placed in character space at load and then `head.attach`ed. Blinking scales them on Y. Start values: centre `[0, 1.64, 0.06]`, spacing 0.065 (tune by screenshot so they sit on the blindfold).
  - `createInkUniforms(): { uInkOrigin: { value: Vector3 }; uInkRadius: { value: number } }`, `applyInkReveal(materials: Material[], u): void` and `MAX_INK_RADIUS = 2.4`. The vertex shader gets `vInkWorldPos` after `#include <worldpos_vertex>`, computed from skinned `transformed`. The fragment shader, after `#include <clipping_planes_fragment>`, takes the distance to the origin plus 3D value noise (amplitude 0.25) and discards beyond the radius. A 4 cm edge band is mixed toward ink `#141414` with a red `#D7263D` rim at the end of the shader. Shadow-plane opacity is 0.18 × ink.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/blink.test.ts
const ts = Array.from({ length: 6000 }, (_, i) => i / 100);         // 60 s at 10 ms
const v = ts.map(t => blinkAmount(t, 7));
expect(v.every(x => x >= 0 && x <= 1)).toBe(true);
// closed spans (v > 0.5): every span ≤ 0.2 s; gap between span starts ≤ 6 s; first span starts ≤ 6 s
expect(blinkAmount(12.34, 7)).toBe(blinkAmount(12.34, 7));
// tests/inkReveal.test.ts
const mat = new MeshStandardMaterial(); const u = createInkUniforms(); applyInkReveal([mat], u);
const shader = { uniforms: {} as Record<string, unknown>,
  vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
mat.onBeforeCompile(shader as never, undefined as never);
expect(shader.vertexShader).toContain('vInkWorldPos');
expect(shader.fragmentShader).toContain('uInkRadius');
expect(shader.fragmentShader).toContain('discard');
expect(shader.uniforms.uInkRadius).toBe(u.uInkRadius);
```

```ts
// e2e/intro.spec.ts
test('intro plays then gets out of the way', async ({ page }) => {
  await page.goto('/'); await expect(page.locator('#intro')).toHaveCount(0, { timeout: 30_000 }); });
test('reduced motion: intro is a quick fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/');
  await page.waitForFunction(() => window.__site?.ready);
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 3_000 }); });
test('slow model: scrolling during load is held, works after intro', async ({ page }) => {
  await page.route('**/models/samurai.glb', async r => { await new Promise(f => setTimeout(f, 2500)); await r.continue(); });
  await page.goto('/'); await page.mouse.wheel(0, 2000);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator('#intro')).toHaveCount(0, { timeout: 30_000 });
  await page.mouse.wheel(0, 2000); await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0); });
```

- [ ] **Step 2:** Run `npx vitest run tests/blink.test.ts tests/inkReveal.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement per Interfaces. Each frame, `main.ts` sets `uInkOrigin` to the eyes' world centre and `uInkRadius = ink × MAX_INK_RADIUS`. `blinkAmount` uses seeded intervals of 2.5–5.5 s and a 140 ms close/open curve.
- [ ] **Step 4:** Run `npx vitest run` and `npx playwright test e2e/intro.spec.ts`. Expected: PASS.
- [ ] **Step 5: Visual check.** Screenshot the intro mid-split (`page.clock` or a slowed CSS variable), p = 0 (only red eyes on paper), p = 0.05 (ink spreading from the eyes), p = 0.14 (full figure), plus a close-up confirming the eyes glow on the blindfold. Tune the eye placement and ink edge.
- [ ] **Step 6: Commit** the files listed above with `git commit -m "feat: slash intro, glowing eyes and ink reveal"`.

### Task 6: Bamboo, real-time slash, trail and cards

**Files:**
- Create: `src/scene/bamboo.ts`, `src/rig/slashAction.ts`, `src/scene/slashTrail.ts`, `src/ui/cards.ts`, `src/ui/bambooLabels.ts`, `src/interaction.ts`
- Modify: `src/main.ts`, `src/styles.css`
- Test: `tests/slashAction.test.ts`, `tests/bamboo.test.ts`, `tests/slashTrail.test.ts`, `tests/cards.test.ts` (jsdom), `e2e/bamboo.spec.ts`

**Interfaces:**
- Consumes: `POSES`, `blendPoses`, `PoseRig`, `Props.swordSegment` (Task 3); `TimelineSample.bambooActive` (Task 4); `Profile` (Task 4).
- Produces:
  - `createSlashAction(): { start(index: number, nowSec: number, yawDeg: number): boolean; sample(nowSec: number): SlashSample | null; onCut(cb: (index: number) => void): void; busy(nowSec: number): boolean }`, with `SlashSample = { from: PoseId; to: PoseId; t: number; weight: number; yawDeg: number }`. Phases from the start time:
    - windup 0–0.25 s: ready→slashWindup; weight = smoothstep(0, 0.12, elapsed).
    - strike 0.25–0.37 s: slashWindup→slashEnd.
    - hold 0.37–0.62 s: slashEnd.
    - recover 0.62–1.02 s: slashEnd; weight eased 1→0.

    The cut fires once, on the first sample at or after 0.37 s; `sample` returns null after 1.02 s. Final pose = `blendPoses(scrollPose, {...blendPoses(POSES[from], POSES[to], t), yaw: yawDeg}, weight)`.
  - `createBamboo(o: { position: Vector3; height: number; cutHeight: number; cutTiltDeg: number; seed: number }): { group: Group; top: Group; hitProxy: Mesh; state: 'standing' | 'cut'; cut(direction: Vector3): void; update(dt: number): void; setHover(on: boolean): void }`.
    - Construction: a procedural stalk (radius 0.045 m, node rings every 0.35 m, green vertex-colour gradient, two leaf sprigs).
    - Two pieces, split at `cutHeight ± r·tan(tilt)`; each piece has a world-space clipping plane re-derived from its own matrix every frame, plus an elliptical pale cap.
    - After `cut`, the top slides down the cut plane, then falls with gravity and spin, clamped at the ground.
    - `hitProxy` is an invisible cylinder of radius 0.15 m.
    - Placement: radius 1.25 m at −60°, 0° and +60° from the samurai's facing; cut height 1.1 m; tilt 25°.
  - `createSlashTrail(maxPoints = 24, lifetime = 0.18): { mesh: Mesh; push(base: Vector3, tip: Vector3, nowSec: number): void; update(nowSec: number): void; count(): number }`. Ink-black ribbon with a red edge, alpha fading with age, `depthWrite: false`.
  - `type CardId = 'projects' | 'experience' | 'contact'`, bamboo order left to right. `mountCards(root: HTMLElement, profile: Profile): { open(id: CardId): void; close(): void; current(): CardId | null }`. Each card is `[data-card=<id>]`; one open at a time; Escape and a close button close it; focus moves to the card heading.
  - `mountBambooLabels(root, onPick: (i: number) => void)` renders `<button data-bamboo=<CardId>>` labels (作品 Projects, 経歴 Experience, 連絡 Contact), ≥ 44×44 px, positioned each frame at each stalk's projected top and shown only while `bambooActive`.
  - In `interaction.ts`: hovering a pointer over `hitProxy` sets `cursor: pointer` and calls `setHover`. A click or label pick calls `slash.start(i, now, yawToward(i))`; `onCut` triggers `bamboo[i].cut(slashDir)` and then `cards.open(id)` 150 ms later. Leaving the bamboo beat calls `cards.close()`. The trail takes `props.swordSegment` each frame while a slash runs.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/slashAction.test.ts
const a = createSlashAction(); const cuts: number[] = []; a.onCut(i => cuts.push(i));
expect(a.start(0, 10, 30)).toBe(true);
expect(a.start(1, 10.1, -30)).toBe(false);
expect(a.sample(10)!.weight).toBe(0);
expect(a.sample(10.2)).toMatchObject({ from: 'ready', to: 'slashWindup', weight: 1, yawDeg: 30 });
expect(a.sample(10.3)).toMatchObject({ from: 'slashWindup', to: 'slashEnd' });
for (let t = 10.3; t < 10.9; t += 0.01) a.sample(t);
expect(cuts).toEqual([0]);
expect(a.sample(10.82)!.weight).toBeLessThan(1);
expect(a.sample(11.03)).toBeNull();
expect(a.start(1, 11.1, -30)).toBe(true);
// tests/bamboo.test.ts
const b = createBamboo({ position: new Vector3(1, 0, 1), height: 2.2, cutHeight: 1.1, cutTiltDeg: 25, seed: 1 });
expect(b.state).toBe('standing');
const start = b.top.position.clone();
b.cut(new Vector3(1, 0, 0)); b.cut(new Vector3(-1, 0, 0));      // second call is a no-op
expect(b.state).toBe('cut');
for (let i = 0; i < 600; i++) b.update(1 / 60);
expect(new Box3().setFromObject(b.top).min.y).toBeGreaterThanOrEqual(-0.001);
expect(b.top.position.distanceTo(start)).toBeGreaterThan(0.2);
expect(b.top.position.x).toBeGreaterThan(start.x);               // fell along the first cut direction
// tests/slashTrail.test.ts
const tr = createSlashTrail(24, 0.18);
for (let i = 0; i < 30; i++) tr.push(new Vector3(0, i / 100, 0), new Vector3(1, i / 100, 0), i / 100);
expect(tr.count()).toBe(24); tr.update(10); expect(tr.count()).toBe(0);
// tests/cards.test.ts (jsdom)
const c = mountCards(root, profile);
c.open('projects'); expect(c.current()).toBe('projects');
expect(root.querySelector('[data-card=projects]')!.getAttribute('aria-hidden')).toBe('false');
expect(root.textContent).toContain(profile.projects[0].title);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); expect(c.current()).toBeNull();
c.open('contact'); c.open('experience');
expect(root.querySelectorAll('[data-card][aria-hidden=false]')).toHaveLength(1);
```

```ts
// e2e/bamboo.spec.ts   (bamboo beat: toProgress(0.74))
test('slicing a bamboo opens its card; Escape closes it', ...);   // click [data-bamboo=projects] → [data-card=projects] aria-hidden=false within 2 s; Escape → true
test('extra clicks mid-slash are ignored', async ({ page }) => {
  await page.click('[data-bamboo=experience]'); await page.click('[data-bamboo=experience]');
  await page.click('[data-bamboo=contact]');
  await page.waitForTimeout(2000);
  await expect(page.locator('[data-card][aria-hidden=false]')).toHaveCount(1);
  await expect(page.locator('[data-card=experience]')).toHaveAttribute('aria-hidden', 'false'); });
test('scrolling away closes the card', ...);                       // open projects, toProgress(0.95) → no open card; no page errors
```

- [ ] **Step 2:** Run `npx vitest run tests/slashAction.test.ts tests/bamboo.test.ts tests/slashTrail.test.ts tests/cards.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement per Interfaces.
- [ ] **Step 4:** Run `npx vitest run` and `npx playwright test e2e/bamboo.spec.ts`. Expected: PASS.
- [ ] **Step 5: Visual check.** Use `page.clock` stepping to screenshot one slash at windup, strike, cut and fall. The trail must be visible on white, the blade must pass through the stalk at the cut height, the top must slide and fall, and the card must appear. Tune the slash poses, yaw and stalk placement.
- [ ] **Step 6: Commit** the files listed above with `git commit -m "feat: bamboo slicing with real-time slash and cards"`.

### Task 7: Visual polish, mobile, docs and final verification

**Files:**
- Modify: `src/styles.css`, `src/ui/panels.ts`, `src/ui/cards.ts`, `src/timeline/beats.ts` (narrow-screen camera fov), `src/main.ts` (`__site.stats`)
- Create: `README.md`, `CREDITS.md`
- Test: `e2e/mobile.spec.ts`, `e2e/perf.spec.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: the finished site.

- [ ] **Step 1:** Invoke `frontend-design:frontend-design` for the typography, panel, card and label styling within the spec's palette and fonts. Wire the `@fontsource` imports.
- [ ] **Step 2: Write the failing tests.**

```ts
// e2e/mobile.spec.ts — viewport 390×844
// toProgress(0.26): [data-panel=name] bounding box fully inside the viewport
// toProgress(0.74): every [data-bamboo] button box ≥ 44×44 and inside the viewport
// e2e/perf.spec.ts — at p = 0.74, window.__site.stats(): calls < 150 and triangles < 150_000
```

- [ ] **Step 3:** Run `npx playwright test e2e/mobile.spec.ts e2e/perf.spec.ts`. Expected: FAIL. Then implement the mobile layout (bottom-sheet panels and cards under 720 px, fov +8 on narrow screens) and `__site.stats` (from `renderer.info.render`).
- [ ] **Step 4:** Write `README.md` (run, build, test, how to edit `src/content.ts`, how to re-run `npm run model`) and `CREDITS.md` (the model credit verbatim, plus the font licences).
- [ ] **Step 5: Final verification.** Run `npm run licenses`, `npm test`, `npm run e2e` and `npm run build`. Expected: all green. Record the GLB size and total `dist/` size. Take the final screenshot set (intro, every beat, one slash, mobile draw beat) for the user. Real-GPU frame rate can't be measured headless; say so in the report.
- [ ] **Step 6: Commit** the files listed above with `git commit -m "feat: polish, mobile layout and docs"`.
