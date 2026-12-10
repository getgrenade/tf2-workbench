import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { ImpactDebris } from "../src/viewer/particles/impactDebris";

test("a bullet on concrete knocks out flecks and dust that fly off the wall and die out; metal sparks; plastic nothing", () => {
  const debris = new ImpactDebris();
  const camera = new THREE.PerspectiveCamera();
  const wall = new THREE.Vector3(-1, 0, 0);
  debris.impact(new THREE.Vector3(100, 0, 50), wall, new THREE.Vector3(1, 0, 0), "C", [0.5, 0.5, 0.5]);
  assert.ok(debris.alive);
  debris.step(0.05, camera);
  assert.ok(debris.alive);
  for (let i = 0; i < 100; i++) debris.step(0.05, camera);
  assert.ok(!debris.alive, "all gone within 5 s (the flecks last 3)");
  debris.impact(new THREE.Vector3(100, 0, 50), wall, new THREE.Vector3(1, 0, 0), "M", [0.5, 0.5, 0.5]);
  assert.ok(debris.alive);
  debris.clear();
  debris.impact(new THREE.Vector3(100, 0, 50), wall, new THREE.Vector3(1, 0, 0), "L", [0.5, 0.5, 0.5]);
  assert.ok(!debris.alive);
});
