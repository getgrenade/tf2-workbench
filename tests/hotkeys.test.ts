// Run with: node --test "tests/*.test.ts"
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HOTKEYS, conflictsOf, displayBinding, formatBinding, hotkeyMatches, mouseButtonOf, parseBinding, redoMatches, setHotkeyOverrides, toolOfCode, validFor, binding, hotkeyOverrides, hotkeyDef,
} from "../src/hotkeys.ts";

const key = (code: string, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean } = {}) =>
  ({ code, ctrlKey: !!mods.ctrl, metaKey: false, altKey: !!mods.alt, shiftKey: !!mods.shift });

test("bindings round-trip and read well", () => {
  assert.deepEqual(parseBinding("Ctrl+Shift+KeyZ"), { code: "KeyZ", ctrl: true, alt: false, shift: true });
  assert.equal(formatBinding(parseBinding("Shift+Ctrl+KeyZ")!), "Ctrl+Shift+KeyZ");
  assert.equal(parseBinding(""), null);
  assert.equal(parseBinding("Ctrl+"), null);
  assert.equal(parseBinding("Ctrl+ControlLeft"), null, "a modifier alone is not a binding");
  assert.equal(parseBinding("Hyper+KeyZ"), null);
  assert.equal(displayBinding("Ctrl+KeyZ"), "Ctrl + Z");
  assert.equal(displayBinding("Mouse1"), "MMB");
  assert.equal(displayBinding("Digit4"), "4");
  assert.equal(displayBinding(""), "—");
});

test("every default is a valid binding for its own action, and ids are unique", () => {
  setHotkeyOverrides({});
  assert.equal(new Set(HOTKEYS.map((h) => h.id)).size, HOTKEYS.length);
  for (const h of HOTKEYS) assert.ok(validFor(h, h.default), h.id);
});

test("a key matches with exactly the modifiers of its binding", () => {
  setHotkeyOverrides({});
  assert.ok(hotkeyMatches("edit.copy", key("KeyC", { ctrl: true })));
  assert.ok(!hotkeyMatches("edit.copy", key("KeyC")));
  assert.ok(!hotkeyMatches("edit.copy", key("KeyC", { ctrl: true, shift: true })));
  assert.ok(hotkeyMatches("select.box", key("KeyQ")));
  assert.ok(!hotkeyMatches("select.box", key("KeyQ", { shift: true })));
  assert.ok(hotkeyMatches("edit.copy", { code: "KeyC", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false }), "Cmd counts as Ctrl");
});

test("redo is its own key or undo with Shift", () => {
  setHotkeyOverrides({});
  assert.ok(redoMatches(key("KeyY", { ctrl: true })));
  assert.ok(redoMatches(key("KeyZ", { ctrl: true, shift: true })));
  assert.ok(!redoMatches(key("KeyZ", { ctrl: true })));
  setHotkeyOverrides({ "edit.undo": "KeyU" });
  assert.ok(redoMatches(key("KeyU", { shift: true })));
  assert.ok(!hotkeyMatches("edit.undo", key("KeyZ", { ctrl: true })), "the old key no longer undoes");
  setHotkeyOverrides({});
});

test("the gizmo tools follow their keys", () => {
  setHotkeyOverrides({});
  assert.equal(toolOfCode("KeyW"), "move");
  assert.equal(toolOfCode("KeyE"), "rotate");
  assert.equal(toolOfCode("KeyR"), "scale");
  assert.equal(toolOfCode("KeyQ"), null);
  setHotkeyOverrides({ "tool.move": "KeyG", "tool.rotate": "", "tool.scale": "KeyS" });
  assert.equal(toolOfCode("KeyG"), "move");
  assert.equal(toolOfCode("KeyW"), null);
  assert.equal(toolOfCode("KeyE"), null, "no key is none");
  assert.equal(toolOfCode("KeyS"), "scale");
  setHotkeyOverrides({});
});

test("a tool takes a key alone and a mouse action takes a button alone", () => {
  assert.ok(!validFor(hotkeyDef("tool.move"), "Shift+KeyW"));
  assert.ok(!validFor(hotkeyDef("tool.move"), "Mouse0"));
  assert.ok(validFor(hotkeyDef("edit.copy"), "Alt+KeyC"));
  assert.ok(!validFor(hotkeyDef("edit.copy"), "Mouse1"));
  assert.ok(validFor(hotkeyDef("nav.pan"), "Mouse2"));
  assert.ok(!validFor(hotkeyDef("nav.pan"), "Shift+Mouse2"));
  assert.ok(!validFor(hotkeyDef("nav.pan"), "Mouse3"));
  assert.ok(!validFor(hotkeyDef("nav.pan"), "KeyP"));
});

test("stored bindings that make no sense are dropped, the rest are kept", () => {
  setHotkeyOverrides({ "tool.move": "Ctrl+KeyG", "nope.nothing": "KeyG", "view.focus": "KeyG", "select.box": "", "nav.pan": "Mouse0" });
  assert.deepEqual(hotkeyOverrides(), { "view.focus": "KeyG", "select.box": "", "nav.pan": "Mouse0" });
  assert.equal(binding("tool.move"), "KeyW");
  assert.equal(binding("select.box"), "");
  assert.equal(mouseButtonOf("nav.pan"), 0);
  assert.equal(mouseButtonOf("nav.orbit"), 0);
  setHotkeyOverrides({ "nav.orbit": "" });
  assert.equal(mouseButtonOf("nav.orbit"), -1);
  setHotkeyOverrides({});
});

test("clashes are between actions that can be pressed together", () => {
  setHotkeyOverrides({});
  assert.deepEqual(conflictsOf("view.focus", "KeyA"), ["view.focusAll"]);
  assert.deepEqual(conflictsOf("view.focus", "KeyF"), []);
  assert.deepEqual(conflictsOf("play.toggle", "Space"), [], "the outliner's Space is only read in the outliner");
  assert.deepEqual(conflictsOf("outliner.rename", "Space"), ["outliner.toggle"]);
  assert.deepEqual(conflictsOf("nav.pan", "Mouse0"), ["nav.orbit"]);
});

test("layouts: each sets valid bindings for the tool keys and the mouse, without clashes", async () => {
  const { HOTKEY_LAYOUTS, LAYOUT_ACTIONS } = await import("../src/hotkeys.ts");
  assert.deepEqual(HOTKEY_LAYOUTS.map((l) => l.id), ["hlmv", "blender", "industry"]);
  for (const layout of HOTKEY_LAYOUTS) {
    for (const id of LAYOUT_ACTIONS) assert.ok(validFor(hotkeyDef(id), layout.bindings[id]), `${layout.id} ${id}`);
    const keys = LAYOUT_ACTIONS.map((id) => layout.bindings[id]);
    assert.equal(new Set(keys.slice(0, 3)).size, 3, `${layout.id}: three different tool keys`);
    assert.equal(new Set(keys.slice(3)).size, 3, `${layout.id}: three different mouse buttons`);
  }
});

test("layouts: HLMV is the default, Blender and Industry share a mouse, and Blender has G, R, S", async () => {
  const { HOTKEY_LAYOUTS, LAYOUT_ACTIONS, currentLayout, layoutOverrides } = await import("../src/hotkeys.ts");
  const by = Object.fromEntries(HOTKEY_LAYOUTS.map((l) => [l.id, l]));
  setHotkeyOverrides({});
  assert.equal(currentLayout()?.id, "hlmv", "nothing changed: HLMV");
  assert.deepEqual(layoutOverrides(by.hlmv, {}), {});
  assert.deepEqual(by.blender.bindings["tool.move"] + by.blender.bindings["tool.rotate"] + by.blender.bindings["tool.scale"], "KeyGKeyRKeyS");
  for (const id of ["nav.orbit", "nav.zoom", "nav.pan"] as const) assert.equal(by.blender.bindings[id], by.industry.bindings[id]);
  assert.notEqual(by.hlmv.bindings["nav.zoom"], by.industry.bindings["nav.zoom"], "HLMV zooms with the right button, Industry with the middle one");
  for (const layout of HOTKEY_LAYOUTS) {
    setHotkeyOverrides(layoutOverrides(layout, { "edit.undo": "Ctrl+KeyU" }));
    assert.equal(currentLayout()?.id, layout.id);
    for (const id of LAYOUT_ACTIONS) assert.equal(binding(id), layout.bindings[id]);
    assert.equal(binding("edit.undo"), "Ctrl+KeyU", "what a layout does not set stays");
  }
  // a mix is no layout
  setHotkeyOverrides({ "tool.move": "KeyG" });
  assert.equal(currentLayout(), null);
  assert.equal(toolOfCode("KeyG"), "move");
  setHotkeyOverrides({});
});

test("Play mode's keys: each default its own key, either Ctrl crouches, P toggles play mode, a rebound key moves", async () => {
  const h = await import("../src/hotkeys");
  h.setHotkeyOverrides({});
  for (const def of h.HOTKEYS) if (def.kind === "play" || def.id === "play.mode") assert.deepEqual(h.conflictsOf(def.id, def.default), [], def.id);
  assert.equal(h.playKeyOf("ControlRight"), "play.crouch");
  assert.equal(h.playKeyOf("KeyW"), "play.forward");
  assert.equal(h.binding("play.mode"), "KeyP");
  h.setHotkeyOverrides({ "play.forward": "KeyI" });
  assert.equal(h.playKeyOf("KeyI"), "play.forward");
  assert.equal(h.playKeyOf("KeyW"), null);
  h.setHotkeyOverrides({});
});
