import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { attachmentLocal, attachmentPlace, parseQcAttachmentLine, qangleQuaternion, qcAttachmentLine, qcNumber } from "../src/viewer/qcAttachment.ts";

test("an attachment's QC line, as studiomdl reads it", () => {
  assert.equal(qcAttachmentLine("smoke", "bip_head", [3.5, -1.25, 0], [0, 0, 0]), `$attachment "smoke" "bip_head" 3.5 -1.25 0`);
  assert.equal(qcAttachmentLine(" smoke ", "bip_head", [1, 2, 3], [0, -90, 10.005]), `$attachment "smoke" "bip_head" 1 2 3 rotate 0 -90 10.01`);
  assert.equal(qcNumber(-0.001), "0");
  assert.equal(qcNumber(2.1), "2.1");
});

test("rotate's QAngle turns as AngleMatrix: yaw about Z, pitch about Y, roll about X", () => {
  const forward = (q: THREE.Quaternion) => new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  // yaw 90: forward goes to +Y (left)
  const yaw = forward(qangleQuaternion([0, 90, 0]));
  assert.ok(yaw.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6);
  // pitch 90: forward goes down (-Z), as Source's positive pitch looks down
  const pitch = forward(qangleQuaternion([90, 0, 0]));
  assert.ok(pitch.distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-6);
  // roll 90 turns the left axis up
  const left = new THREE.Vector3(0, 1, 0).applyQuaternion(qangleQuaternion([0, 0, 90]));
  assert.ok(left.distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-6);
});

test("an attachment's frame read back gives its offset and angles", () => {
  const place = attachmentPlace(attachmentLocal([1, 2, 3], [20, -45, 30]));
  assert.deepEqual(place.position.map((n) => +n.toFixed(4)), [1, 2, 3]);
  assert.deepEqual(place.rotation.map((n) => +n.toFixed(3)), [20, -45, 30]);
});

test("a pasted $attachment line is read back: quoted or not, with rotate and its flags", () => {
  assert.deepEqual(parseQcAttachmentLine(`$attachment "head" "bip_head" 2.80 0.40 -7.60 rotate 0 3 1`), { name: "head", bone: "bip_head", position: [2.8, 0.4, -7.6], rotation: [0, 3, 1], absolute: false, worldAlign: false });
  assert.deepEqual(parseQcAttachmentLine(`  $attachment smoke bip_head 1 2 3 absolute rotate 10 0 0 // a comment`), { name: "smoke", bone: "bip_head", position: [1, 2, 3], rotation: [10, 0, 0], absolute: true, worldAlign: false });
  assert.equal(parseQcAttachmentLine(`$attachment "smoke" "bip_head" 1 2`), null);
  assert.equal(parseQcAttachmentLine(`$bodygroup x { }`), null);
});
