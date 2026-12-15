# Samurai Scroll Portfolio — Design

**Date:** 2026-12-14 · **Status:** for approval

## Intent

A portfolio site for a game developer that plays like a short film as you scroll, built as a
real-time 3D scene so the site itself demonstrates game-dev craft. A blindfolded samurai figurine
on a paper-white stage performs sword moves; each move reveals part of the profile. Three bamboo
stalks, sliced on click, reveal the rest.

## Decisions made in conversation

| Topic | Decision |
|---|---|
| Medium | Real-time Three.js (not pre-rendered video): the bamboo must be truly interactive and the page must stay light and sharp on any screen. |
| Model | "Samurai" by Mikhail_Kozyrev, Sketchfab, **CC BY-NC 4.0** (credit required, no commercial use). Source in `assets/raw/samurai/`. |
| Opening | Black screen → katana slash splits it horizontally → white background with red eyes blinking. |
| Eyes | Keep the blindfold; red eyes glow *through* it. |
| Moves | Claude makes them, as strong held key poses defined in code; scroll blends pose to pose. |
| Content | Placeholders in one file (`src/content.ts`) until the real profile text arrives. |

## Approaches considered

1. **Pre-rendered frame sequence (scroll-scrubbed "video")**: film-quality look, but 20–50 MB,
   fixed framing, and the bamboo becomes canned clips with no real interaction. Rejected.
2. **Real-time Three.js** — interactive, ~5 MB, responsive, and itself a game-dev showcase;
   "game-engine good" rather than film-quality. **Chosen.**
3. **Hybrid (video intro, 3D after)**: a visible seam where video hands over to 3D, and the cost of both approaches. Rejected.

## The film (scroll beats)

Page is a tall scroll track with a fixed full-screen canvas. Scroll progress `p` ∈ [0, 1].

| Beat | `p` range | What happens | Reveals |
|---|---|---|---|
| intro | on load (time-based) | Loading line fills across the black screen; when the model is ready it flashes and *becomes* the slash; the black halves slide apart. | — |
| reveal | 0.00–0.14 | Two red eyes blinking on paper-white. Camera pulls back from the eyes; ink spreads outward from the eyes until the full samurai is drawn. | — |
| draw | 0.14–0.30 | Hands pull apart; blade drawn from the scabbard; scabbard tucked at the hip. | Name + title |
| guard | 0.30–0.46 | Two-handed guard, blade forward. | About |
| cut | 0.46–0.62 | Wide horizontal cut, follow-through. | Skills |
| bamboo | 0.62–0.86 | Ready stance; three bamboo stalks stand around him. Click one → he turns and slices it in real time; its top slides off and falls; a card opens. | Projects / Experience / Contact |
| bow | 0.86–1.00 | Sheathe and bow. | Contact links + credits footer |

Within a beat, the first 60 % blends from the previous pose and the last 40 % holds the pose so the
text can be read.

## Look

*Revised 2026-12-14 after the first build: the user asked for a dark purple, ancient ("10 BC") feel, a black
opening, a realistic slice and real-looking bamboo. The paper-white look below it is retired.*

- A moonlit ancient bamboo grove at night: deep-violet sky with a moon, violet mist, a dark earth floor, a
  dense grove fading into the fog. Moonlight rims the figure from behind; a low violet fill keeps him readable.
- The film opens on black. A glowing katana slash (white-hot core, violet glow, sparks, a shockwave) tears
  across and the black splits along the cut onto one red eye; the figure then emerges from the dark.
- One glowing red eye on his left; a lacquered, bronze-rimmed patch over his right, on the blindfold.
- Palette: night `#0B0714`, deep violet `#1A0F2E`, mist lavender `#B9A6D9`, bronze-gold `#C9A45C`, ivory
  text `#EDE6D6`, eye red. Headings *Shippori Mincho B1*, body *Zen Kaku Gothic New*, self-hosted (OFL-1.1).
- Text panels are real HTML beside the figure, alternating sides (bottom sheets on phones).
- On the dark stage, slash trails glow (lavender-white core, red edge) and bloom.
- He is left-handed: the katana is in his left hand and the scabbard is worn in his belt at the right hip.

## Model facts (from inspecting `scene.gltf`)

- 96-bone 3ds Max CAT skeleton (`CATRig*`), A-pose bind; fingers, 6 `Hair_*`, 12 `Cloth_*`,
  7 `Ropes_*` bones. Pelvis `CATRigHub001_01`, chest `CATRigHub002_013`, head `CATRigHub003_015`.
- Sword `Katana01_LP` (full modelled blade ≈ 92 cm + guard + handle) is 100 % bound to bone
  `Katana_02_041`, a child of the **left** palm. Scabbard `Katana02_LP` is 100 % bound to
  `Katana_01_061`, child of the **right** palm.
- One clip, `Take 001` (8.33 s idle: weight shift, left arm ≈ 48°, hair sway); it animates the katana
  bones so the sheathed sword sits in both hands, the starting pose.
- 45k triangles; 3 materials; body atlas 3 × 4096² PNG (57 MB). Extras: a display `Floor` (18 MB of
  textures) and a duplicate `Pants_LP001`.

## Goals

- The six beats above, smooth at 50+ fps on a laptop GPU, scrubbing cleanly forwards and backwards.
- Bamboo slicing that feels like a game hit: anticipation, fast strike, trail, falling top.
- All profile text in real HTML (readable, selectable, indexable), editable in one file.
- Works on phones (layout adapts; bamboo tappable).

## Non-goals

- Backend, CMS, contact form, analytics, sound, deployment/hosting setup.
- Motion-capture-quality animation; locomotion.

## Anti-goals (failure even if it "works")

- A page that is heavy (> 6 MB model) or janky while scrolling.
- Text that is only readable inside the 3D scene.
- Using the model without the visible credit line, or in a commercial context.

## Constraints

- Dependencies: MIT / Apache-2.0 / BSD / ISC only (org policy). **No `sharp`**: its libvips binary is
  LGPL-3.0; textures are processed with jSquash (Apache-2.0) instead.
- Optimised GLB ≤ 6 MB; textures ≤ 2048² WebP.
- No runtime requests to third-party hosts.
- `prefers-reduced-motion`: intro becomes a fade; scroll-driven motion stays (user-controlled).
- No WebGL → the page still shows all content as a normal document.
- Credit, verbatim from `license.txt`, in the footer and `CREDITS.md`.

## Left to the builder

Exact bone angles per pose, camera keys, eye placement on the blindfold, bamboo spacing, ink-edge
styling, and texture quality settings, all tuned by rendering screenshots with Playwright.
