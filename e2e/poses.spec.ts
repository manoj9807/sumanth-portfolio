import { expect, test } from '@playwright/test';

const POSE_IDS = ['rest', 'drawn', 'tuck', 'guard', 'cutEnd', 'ready', 'slashWindup', 'slashMid', 'slashEnd', 'presheathe', 'bow'];

/** Where the cutting edge must face (character space: +X his left, +Z forward), as [axis, sign]. */
const EDGE: Record<string, [0 | 1 | 2, 1 | -1]> = {
  guard: [1, -1], // edge down in the middle guard
  slashWindup: [2, 1], // cocked on his right, edge facing forward: it leads the sweep
  slashMid: [0, 1], // straight ahead mid-sweep, edge leading to his left
  slashEnd: [2, -1], // swept round to his left, edge still leading (now backward)
  cutEnd: [2, -1],
};

for (const id of POSE_IDS) {
  test(`pose ${id}: hands on the props and blade clear of the body`, async ({ page }) => {
    await page.goto(`/?freeze&pose=${id}`);
    await page.waitForFunction(() => window.__site?.ready, null, { timeout: 30_000 });
    const r = await page.evaluate(() => window.__site!.poseReport!());
    // Right hand within 3 cm of the scabbard mouth / handle it is meant to hold.
    expect(r.rightHandError).toBeLessThan(0.03);
    // Left arm puts the sword's guard where the pose says.
    expect(r.swordError).toBeLessThan(0.03);
    // The blade keeps at least 1 cm from every vertex of the skinned figure (so it never cuts through it).
    expect(r.bladeClearance).toBeGreaterThan(0.01);
    // Eyes on the opponent: his face points where his body faces (the idle clip turns his head 40° away).
    expect(Math.abs(r.faceYaw)).toBeLessThan(3);
    const edge = EDGE[id];
    if (edge) expect(r.edge[edge[0]] * edge[1]).toBeGreaterThan(0.7);
  });
}
