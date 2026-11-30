import test from "node:test";
import assert from "node:assert/strict";
test("pd_galleria's ice placeholder is see-through by its proxy", async () => {
  const { evaluateMaterialVars } = await import("../src/viewer/proxies.ts");
  const vars = evaluateMaterialVars({ "$basetexture": "tools/toolsnodraw", "$ato": "0" }, [{ name: "equals", params: { srcvar1: "$aTo", resultvar: "$alpha" } }] as never, { paint: null, time: 0 });
  assert.equal(vars["$alpha"]?.[0], 0);
});
