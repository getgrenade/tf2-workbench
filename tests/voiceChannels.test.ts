// Run with: node --test "tests/*.test.ts"
import assert from "node:assert/strict";
import { test } from "node:test";
import { cutOff } from "../src/viewer/voicePlayer.ts";

test("a later line on CHAN_VOICE cuts the earlier one off; CHAN_STATIC sounds play on top", () => {
  const sounds = [
    { start: 0, channel: "CHAN_VOICE" },
    { start: 1.4, channel: "CHAN_VOICE" },
    { start: 0.5, channel: "CHAN_STATIC" },
    { start: 1, channel: "CHAN_STATIC" },
  ];
  assert.deepEqual(cutOff(sounds, 1), [false, false, false, false]);
  assert.deepEqual(cutOff(sounds, 1.5), [true, false, false, false]);
});
