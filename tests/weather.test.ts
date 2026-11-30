import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_WEATHER, parseWeather } from "../src/viewer/weather.ts";

test("a scene's weather is read back as it was saved, within its bounds", () => {
  assert.equal(parseWeather(undefined), undefined);
  assert.deepEqual(parseWeather({ kind: "snow", density: 2, wind: 50, windAngle: 90, scale: 3 }), { kind: "snow", density: 2, wind: 50, windAngle: 90, scale: 3 });
  assert.deepEqual(parseWeather({ kind: "hail", density: 99, wind: -3 }), { ...DEFAULT_WEATHER, density: 4 });
});
