import { test } from "node:test";
import assert from "node:assert/strict";
import { newSniper, sniperFire, sniperStep, SNIPER } from "../src/viewer/playLogic";

const DT = 1 / 66;
function run(s: ReturnType<typeof newSniper>, from: number, to: number, held = false, jumping = false) {
  let t = from;
  while (t < to - 1e-9) { t += DT; sniperStep(s, t, DT, held, jumping); }
  return t;
}

test("zooming in charges 50 a second after the zoom's 0.3 s, up to 150", () => {
  const s = newSniper();
  sniperStep(s, 1, DT, true, false);
  assert.ok(s.zoomed);
  let t = run(s, 1, 1.3);
  assert.ok(s.charge < 1, `${s.charge}`);
  t = run(s, t, 2.3);
  assert.ok(Math.abs(s.charge - 50) < 2, `${s.charge}`);
  t = run(s, t, 5);
  assert.equal(s.charge, SNIPER.damageMax);
  assert.deepEqual(sniperFire(s, t, 1.5), { damage: 150, headshots: true });
});

test("a zoomed shot unzooms after half a second and zooms back in 0.9 s later, the charge starting over", () => {
  const s = newSniper();
  sniperStep(s, 0, DT, true, false);
  let t = run(s, 0, 2);
  const shot = sniperFire(s, t, 1.5);
  assert.ok(shot.damage > 50 && shot.headshots);
  t = run(s, t, t + 0.4);
  assert.ok(s.zoomed);
  const charge = s.charge;
  t = run(s, t, t + 0.05);
  assert.ok(s.charge < charge); // (between the shot and its unzoom it drains, as when not zoomed)
  t = run(s, t, t + 0.2);
  assert.ok(!s.zoomed);
  assert.equal(s.charge, 0);
  t = run(s, t, t + 0.95);
  assert.ok(s.zoomed);
});

test("unzoomed shots do the least; a headshot needs 0.2 s zoomed; jumping unzooms; the zoom key held toggles each 0.3 s", () => {
  const s = newSniper();
  assert.deepEqual(sniperFire(s, 0, 1.5), { damage: 50, headshots: false });
  sniperStep(s, 2, DT, true, false);
  assert.equal(sniperFire(s, 2.1, 1.5).headshots, false);
  const t = run(s, 2, 2.5, false, true);
  assert.ok(!s.zoomed && s.charge === 0);
  // can't zoom in the air
  sniperStep(s, t + 1, DT, true, true);
  assert.ok(!s.zoomed);
  const h = newSniper();
  run(h, 0, 0.65, true);
  // held: in at the first step, out at 0.3, in at 0.6
  assert.ok(h.zoomed);
});
