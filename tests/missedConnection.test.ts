import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateMaterialVars, textureTransform } from "../src/viewer/proxies";

// The Missed Connection's screen (a Workshop item): its TextureTransform steps through the four quarters of its texture, a second each
const params = { "$detailblendfactor": "0", "$transformer": "[0 0]", "$xtransform": "[0.5 0.5]", "$sinetime": "[0 0]", "$yellow": "0", "$color2": "{ 255 255 255 }" };
const p = (name: string, params: Record<string, string>) => ({ name, params });
const proxies = [
  p("sine", { sinemin: "0", sinemax: "2", sineperiod: "1", timeoffset: "0.5", resultvar: "$detailblendfactor" }),
  p("clamp", { minval: "0", maxval: "1", srcvar1: "$detailblendfactor", resultvar: "$detailblendfactor" }),
  p("linearramp", { rate: "0.5", initialvalue: "0", resultvar: "$sinetime[1]" }),
  p("linearramp", { rate: "1", initialvalue: "0", resultvar: "$sinetime[0]" }),
  p("int", { srcvar1: "$sinetime", resultvar: "$sinetime" }),
  p("multiply", { srcvar1: "$sinetime", srcvar2: "$xtransform", resultvar: "$transformer" }),
  p("texturetransform", { translatevar: "$transformer", resultvar: "$basetexturetransform" }),
];
test("the Missed Connection's screen steps through its four pictures", () => {
  const at = (t: number) => { const xf = textureTransform(evaluateMaterialVars(params, proxies, { paint: null, time: t })); return xf ? [xf[2], xf[5]] : null; };
  assert.deepEqual(at(0.5), [0, 0]);
  assert.deepEqual(at(1.5), [0.5, 0]);
  assert.deepEqual(at(2.5), [1, 0.5]);
  assert.deepEqual(at(3.5), [1.5, 0.5]);
});
