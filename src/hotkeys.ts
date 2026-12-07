/**
 * The keys and mouse buttons of the app, in one place: what each action is called, its default binding, and a match test for the
 * handlers. A binding is a string like "Shift+KeyW" (a key, by its physical position, so it stays where it is on other layouts, with the
 * modifiers it needs) or "Mouse1" (a mouse button: 0 left, 1 middle, 2 right). The ones a user changed are kept in the settings
 * (`hotkeys`); everything else is the default. This file has no imports so that it can be tested alone.
 */

export type HotkeyGroup = "Tools" | "Selection and view" | "Play mode" | "Editing" | "Outliner" | "Mouse navigation";

export interface HotkeyDef {
  id: string;
  label: string;
  group: HotkeyGroup;
  /** A line of explanation (shown as the tooltip of the binding). */
  hint: string;
  /** The default binding; "" is none. */
  default: string;
  /**
   * "tool": a key alone (the same key with Shift or Alt does the by-mouse edit and the reset); "key": any key with modifiers; "mouse": a mouse
   * button; "play": a key of Play mode, alone, held or pressed as the game's binds are (Ctrl or Shift themselves can be one: crouch).
   */
  kind: "tool" | "key" | "mouse" | "play";
}

export const HOTKEYS = [
  { id: "tool.move", label: "Move gizmo", group: "Tools", hint: "Shift: move with the mouse. Alt: reset.", default: "KeyW", kind: "tool" },
  { id: "tool.rotate", label: "Rotate gizmo", group: "Tools", hint: "Shift: rotate with the mouse. Alt: reset.", default: "KeyE", kind: "tool" },
  { id: "tool.scale", label: "Scale gizmo", group: "Tools", hint: "Shift: scale with the mouse. Alt: reset.", default: "KeyR", kind: "tool" },
  { id: "select.box", label: "Box select", group: "Selection and view", hint: "Esc to cancel.", default: "KeyQ", kind: "key" },
  { id: "view.focus", label: "Focus under pointer", group: "Selection and view", hint: "With the pointer outside the viewport: the selected character, light or camera; the map: all of it, from above.", default: "KeyF", kind: "key" },
  { id: "view.focusSelected", label: "Frame selected", group: "Selection and view", hint: "Double-click a character to do the same.", default: "Period", kind: "key" },
  { id: "view.followMode", label: "Follow: static / third / first person", group: "Selection and view", hint: "Third person in play mode only.", default: "KeyT", kind: "key" },
  { id: "view.stopFollow", label: "Stop following (play mode)", group: "Selection and view", hint: "", default: "Alt+KeyT", kind: "key" },
  { id: "view.focusAll", label: "Frame everything", group: "Selection and view", hint: "", default: "KeyA", kind: "key" },
  { id: "view.fly", label: "Fly mode", group: "Selection and view", hint: "The same key (or Esc) leaves it.", default: "KeyZ", kind: "key" },
  { id: "view.fullscreen", label: "Hide the panels", group: "Selection and view", hint: "", default: "Tab", kind: "key" },
  { id: "play.toggle", label: "Play / pause", group: "Selection and view", hint: "", default: "Space", kind: "key" },
  { id: "play.toggleAll", label: "Play / pause everyone", group: "Selection and view", hint: "", default: "Ctrl+Space", kind: "key" },
  { id: "play.mode", label: "Play mode on / off", group: "Play mode", hint: "Starts play mode with the selected character, and leaves it.", default: "KeyP", kind: "key" },
  { id: "play.forward", label: "Move forward", group: "Play mode", hint: "The arrow keys move too.", default: "KeyW", kind: "play" },
  { id: "play.back", label: "Move back", group: "Play mode", hint: "", default: "KeyS", kind: "play" },
  { id: "play.left", label: "Move left", group: "Play mode", hint: "", default: "KeyA", kind: "play" },
  { id: "play.right", label: "Move right", group: "Play mode", hint: "", default: "KeyD", kind: "play" },
  { id: "play.jump", label: "Jump", group: "Play mode", hint: "", default: "Space", kind: "play" },
  { id: "play.crouch", label: "Crouch", group: "Play mode", hint: "Either Ctrl (or Shift, or Alt) key, when it is one.", default: "ControlLeft", kind: "play" },
  { id: "play.reload", label: "Reload", group: "Play mode", hint: "", default: "KeyR", kind: "play" },
  { id: "play.nextWeapon", label: "Next weapon", group: "Play mode", hint: "The mouse wheel too.", default: "KeyQ", kind: "play" },
  { id: "play.slot1", label: "Weapon slot 1", group: "Play mode", hint: "", default: "Digit1", kind: "play" },
  { id: "play.slot2", label: "Weapon slot 2", group: "Play mode", hint: "", default: "Digit2", kind: "play" },
  { id: "play.slot3", label: "Weapon slot 3", group: "Play mode", hint: "", default: "Digit3", kind: "play" },
  { id: "play.slot4", label: "Weapon slot 4", group: "Play mode", hint: "", default: "Digit4", kind: "play" },
  { id: "play.taunt", label: "Taunt", group: "Play mode", hint: "Opens the taunt menu; again in it: the weapon's own taunt.", default: "KeyG", kind: "play" },
  { id: "play.inspect", label: "Inspect weapon", group: "Play mode", hint: "", default: "KeyF", kind: "play" },
  { id: "play.action", label: "Use action slot item", group: "Play mode", hint: "The Grappling Hook: held, it is taken out and fired; let go, the weapon before comes back.", default: "KeyH", kind: "play" },
  { id: "play.medic", label: "Call for a medic", group: "Play mode", hint: "", default: "KeyE", kind: "play" },
  { id: "play.voice1", label: "Voice menu 1", group: "Play mode", hint: "A number picks from the menu open; the same key again or Esc closes it.", default: "KeyZ", kind: "play" },
  { id: "play.voice2", label: "Voice menu 2", group: "Play mode", hint: "", default: "KeyX", kind: "play" },
  { id: "play.voice3", label: "Voice menu 3", group: "Play mode", hint: "", default: "KeyC", kind: "play" },
  { id: "play.noclip", label: "Noclip", group: "Play mode", hint: "", default: "KeyV", kind: "play" },
  { id: "play.kill", label: "Kill", group: "Play mode", hint: "", default: "KeyK", kind: "play" },
  { id: "play.explode", label: "Explode", group: "Play mode", hint: "", default: "KeyJ", kind: "play" },
  { id: "play.resetDamage", label: "Reset damage", group: "Play mode", hint: "", default: "KeyL", kind: "play" },
  { id: "play.toggleDamage", label: "Damage on / off", group: "Play mode", hint: "", default: "Digit9", kind: "play" },
  { id: "play.class1", label: "Change class: Scout", group: "Play mode", hint: "", default: "F1", kind: "play" },
  { id: "play.class2", label: "Change class: Soldier", group: "Play mode", hint: "", default: "F2", kind: "play" },
  { id: "play.class3", label: "Change class: Pyro", group: "Play mode", hint: "", default: "F3", kind: "play" },
  { id: "play.class4", label: "Change class: Demoman", group: "Play mode", hint: "", default: "F4", kind: "play" },
  { id: "play.class5", label: "Change class: Heavy", group: "Play mode", hint: "", default: "F5", kind: "play" },
  { id: "play.class6", label: "Change class: Engineer", group: "Play mode", hint: "", default: "F6", kind: "play" },
  { id: "play.class7", label: "Change class: Medic", group: "Play mode", hint: "", default: "F7", kind: "play" },
  { id: "play.class8", label: "Change class: Sniper", group: "Play mode", hint: "", default: "F8", kind: "play" },
  { id: "play.class9", label: "Change class: Spy", group: "Play mode", hint: "", default: "F9", kind: "play" },
  { id: "play.exit", label: "Leave play mode", group: "Play mode", hint: "", default: "Escape", kind: "play" },
  { id: "edit.copy", label: "Copy", group: "Editing", hint: "", default: "Ctrl+KeyC", kind: "key" },
  { id: "edit.paste", label: "Paste", group: "Editing", hint: "", default: "Ctrl+KeyV", kind: "key" },
  { id: "edit.undo", label: "Undo", group: "Editing", hint: "", default: "Ctrl+KeyZ", kind: "key" },
  { id: "edit.redo", label: "Redo", group: "Editing", hint: "Ctrl+Shift+Z too.", default: "Ctrl+KeyY", kind: "key" },
  { id: "outliner.rename", label: "Rename", group: "Outliner", hint: "", default: "F2", kind: "key" },
  { id: "outliner.delete", label: "Delete", group: "Outliner", hint: "", default: "Delete", kind: "key" },
  { id: "outliner.toggle", label: "Show / hide", group: "Outliner", hint: "", default: "Space", kind: "key" },
  { id: "nav.orbit", label: "Orbit", group: "Mouse navigation", hint: "Shift: pan. Ctrl: aim the light.", default: "Mouse0", kind: "mouse" },
  { id: "nav.zoom", label: "Zoom (drag)", group: "Mouse navigation", hint: "The wheel always zooms.", default: "Mouse2", kind: "mouse" },
  { id: "nav.pan", label: "Pan", group: "Mouse navigation", hint: "", default: "Mouse1", kind: "mouse" },
] as const satisfies readonly HotkeyDef[];

export type HotkeyId = (typeof HOTKEYS)[number]["id"];
export const HOTKEY_GROUPS: HotkeyGroup[] = ["Tools", "Selection and view", "Play mode", "Editing", "Outliner", "Mouse navigation"];

export interface Binding { code: string; ctrl: boolean; alt: boolean; shift: boolean }

const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;
export const isModifierCode = (code: string) => MODIFIER_CODES.test(code);

/** "Ctrl+Shift+KeyZ" → its parts (null for "" or what is not a binding). */
export function parseBinding(text: string): Binding | null {
  if (!text) return null;
  // (a modifier key on its own: a key of Play mode, Ctrl to crouch)
  if (isModifierCode(text)) return { code: text, ctrl: false, alt: false, shift: false };
  const parts = text.split("+");
  const code = parts.pop() ?? "";
  if (!code || isModifierCode(code)) return null;
  const mods = new Set(parts);
  for (const m of mods) if (m !== "Ctrl" && m !== "Alt" && m !== "Shift") return null;
  return { code, ctrl: mods.has("Ctrl"), alt: mods.has("Alt"), shift: mods.has("Shift") };
}

export function formatBinding(b: Binding): string {
  return [b.ctrl ? "Ctrl" : "", b.alt ? "Alt" : "", b.shift ? "Shift" : "", b.code].filter(Boolean).join("+");
}

/** The binding a keyboard event is (the modifier keys that are down, and the key). */
export function bindingOfKey(e: { code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): Binding {
  return { code: e.code, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, shift: e.shiftKey };
}

const NAMES: Record<string, string> = {
  Space: "Space", Escape: "Esc", Backspace: "Backspace", Delete: "Delete", Insert: "Insert", Enter: "Enter", NumpadEnter: "Num Enter", Tab: "Tab",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", PageUp: "Page Up", PageDown: "Page Down", Home: "Home", End: "End",
  Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/", Backslash: "\\", Semicolon: ";", Quote: "'", Backquote: "`", BracketLeft: "[", BracketRight: "]",
  NumpadAdd: "Num +", NumpadSubtract: "Num -", NumpadMultiply: "Num *", NumpadDivide: "Num /", NumpadDecimal: "Num .",
  ControlLeft: "Left Ctrl", ControlRight: "Right Ctrl", ShiftLeft: "Left Shift", ShiftRight: "Right Shift", AltLeft: "Left Alt", AltRight: "Right Alt",
  Mouse0: "LMB", Mouse1: "MMB", Mouse2: "RMB", Mouse3: "Mouse 4", Mouse4: "Mouse 5",
};

/** A code as it is written on the key: KeyW → W, Digit1 → 1, Numpad4 → Num 4. */
export function codeName(code: string): string {
  if (NAMES[code]) return NAMES[code];
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1];
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return digit[1];
  const pad = /^Numpad(\d)$/.exec(code);
  if (pad) return `Num ${pad[1]}`;
  return code;
}

/** What is shown for a binding: "Ctrl + Z", "Shift + MMB", or "—" for none. */
export function displayBinding(text: string): string {
  const b = parseBinding(text);
  if (!b) return "—";
  return [b.ctrl ? "Ctrl" : "", b.alt ? "Alt" : "", b.shift ? "Shift" : "", codeName(b.code)].filter(Boolean).join(" + ");
}

export const isMouseBinding = (text: string) => /(^|\+)Mouse\d$/.test(text);

const defs = new Map<string, HotkeyDef>(HOTKEYS.map((h) => [h.id, h]));
export const hotkeyDef = (id: HotkeyId): HotkeyDef => defs.get(id)!;

let overrides: Record<string, string> = {};
let parsed = new Map<string, Binding | null>();

function rebuild() {
  parsed = new Map();
  for (const h of HOTKEYS) parsed.set(h.id, parseBinding(binding(h.id)));
}

/** Sets the bindings the user changed (an id missing from `changed` has its default; an empty string is none). */
export function setHotkeyOverrides(changed: Record<string, string> | undefined) {
  overrides = {};
  for (const [id, value] of Object.entries(changed ?? {})) {
    const def = defs.get(id);
    if (!def || typeof value !== "string") continue;
    if (value === "" || validFor(def, value)) overrides[id] = value;
  }
  rebuild();
}

/** Whether a string is a binding that this action can have. */
export function validFor(def: HotkeyDef, text: string): boolean {
  const b = parseBinding(text);
  if (!b) return false;
  if (def.kind === "mouse") return /^Mouse[0-2]$/.test(b.code) && !b.ctrl && !b.alt && !b.shift && text === b.code;
  if (/^Mouse\d$/.test(b.code)) return false;
  if (def.kind === "tool" || def.kind === "play") return !b.ctrl && !b.alt && !b.shift;
  return !isModifierCode(b.code);
}

/** The binding of an action now ("" for none). */
export function binding(id: HotkeyId | string): string {
  return id in overrides ? overrides[id] : (defs.get(id)?.default ?? "");
}

/** The changed bindings, as they are stored. */
export const hotkeyOverrides = (): Record<string, string> => ({ ...overrides });

/** The same set of modifiers, and the key. */
const same = (b: Binding | null | undefined, e: Binding) => !!b && b.code === e.code && b.ctrl === e.ctrl && b.alt === e.alt && b.shift === e.shift;

/** Whether the key event is the key of this action (with just the modifiers the binding has). */
export function hotkeyMatches(id: HotkeyId, e: { code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
  return same(parsed.get(id), bindingOfKey(e));
}

/** The same key on either side (ControlRight is ControlLeft): what a Play mode key is matched by. */
const sideless = (code: string) => (isModifierCode(code) ? code.replace(/(Left|Right)$/, "") : code);

/** The Play mode action a key is (by the key alone, the modifiers held with it or not), or null. */
export function playKeyOf(code: string): HotkeyId | null {
  const key = sideless(code);
  for (const h of HOTKEYS) if (h.kind === "play" && parsed.get(h.id) && sideless(parsed.get(h.id)!.code) === key) return h.id;
  return null;
}

/** Whether a key is the one of a Play mode action. */
export const isPlayKey = (id: HotkeyId, code: string) => { const b = parsed.get(id); return !!b && sideless(b.code) === sideless(code); };

/** Redo is its own key, or the undo key with Shift. */
export function redoMatches(e: { code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
  if (hotkeyMatches("edit.redo", e)) return true;
  const undo = parsed.get("edit.undo");
  return !!undo && !undo.shift && same({ ...undo, shift: true }, bindingOfKey(e));
}

/** The gizmo tool whose key this is (the key alone; the callers look at the modifiers). */
export function toolOfCode(code: string): "move" | "rotate" | "scale" | null {
  for (const t of ["move", "rotate", "scale"] as const) if (parsed.get(`tool.${t}`)?.code === code) return t;
  return null;
}

/** The mouse button (0, 1 or 2) an action is on, or -1 when it has none. */
export function mouseButtonOf(id: HotkeyId): number {
  const b = parsed.get(id);
  const m = b && /^Mouse([0-2])$/.exec(b.code);
  return m ? Number(m[1]) : -1;
}

/**
 * The actions that would clash with this binding on `id`: the ones that are on the same key (or button) and can be pressed at the same
 * time. The outliner keys are only read while the outliner has focus, so they clash with each other but not with the viewport's keys;
 * the viewport's keys (and the mouse buttons, among themselves) clash with each other.
 */
export function conflictsOf(id: HotkeyId, text: string): HotkeyId[] {
  const def = hotkeyDef(id);
  const mine = parseBinding(text);
  if (!mine) return [];
  // (Play mode's keys are read only while playing, with the follow camera's and the one that leaves it: they clash among themselves)
  const PLAYING = new Set(["play.mode", "view.followMode", "view.stopFollow"]);
  const scopes = (d: HotkeyDef) => d.kind === "play" ? ["play"] : PLAYING.has(d.id) ? ["viewport", "play"] : [d.group === "Outliner" ? "outliner" : d.kind === "mouse" ? "mouse" : "viewport"];
  const mineScopes = scopes(def);
  const clash = (h: HotkeyDef) => {
    const b = parsed.get(h.id);
    if (!b) return false;
    // (a key of Play mode is the key whatever is held with it)
    if (h.kind === "play" || def.kind === "play") return sideless(b.code) === sideless(mine.code);
    return same(b, mine);
  };
  return HOTKEYS.filter((h) => h.id !== id && scopes(h).some((s) => mineScopes.includes(s)) && clash(h)).map((h) => h.id);
}

rebuild();

// ---- Layouts: a few ways to set the keys of the tools and the buttons of the mouse at once -----------------------------------------------

/** The actions a layout sets: the keys of the three gizmo tools, and what the three mouse buttons do in the view. */
export const LAYOUT_ACTIONS = ["tool.move", "tool.rotate", "tool.scale", "nav.orbit", "nav.zoom", "nav.pan"] as const;
export type LayoutAction = (typeof LAYOUT_ACTIONS)[number];

export interface HotkeyLayout {
  id: "hlmv" | "blender" | "industry";
  label: string;
  hint: string;
  bindings: Record<LayoutAction, string>;
}

/**
 * The layouts. HLMV is the default (see HOTKEYS): W, E and R for the tools, the left button orbits, the right zooms and the middle one pans, as
 * in hlmv. Industry keeps the tool keys and puts the middle button on the zoom and the right one on the pan (the way the app had it before). Blender
 * has the same mouse as Industry and the tool keys of Blender: G (move), R (rotate), S (scale).
 * What the layouts do not set stays as it is: Ctrl with the left button turns the directional light in all of them.
 */
export const HOTKEY_LAYOUTS: readonly HotkeyLayout[] = [
  {
    id: "hlmv", label: "HLMV", hint: "W E R · LMB orbit · RMB zoom · MMB pan",
    bindings: { "tool.move": "KeyW", "tool.rotate": "KeyE", "tool.scale": "KeyR", "nav.orbit": "Mouse0", "nav.zoom": "Mouse2", "nav.pan": "Mouse1" },
  },
  {
    id: "blender", label: "Blender", hint: "G R S · LMB orbit · MMB zoom · RMB pan",
    bindings: { "tool.move": "KeyG", "tool.rotate": "KeyR", "tool.scale": "KeyS", "nav.orbit": "Mouse0", "nav.zoom": "Mouse1", "nav.pan": "Mouse2" },
  },
  {
    id: "industry", label: "Industry", hint: "W E R · LMB orbit · MMB zoom · RMB pan",
    bindings: { "tool.move": "KeyW", "tool.rotate": "KeyE", "tool.scale": "KeyR", "nav.orbit": "Mouse0", "nav.zoom": "Mouse1", "nav.pan": "Mouse2" },
  },
];

/** The bindings to store so that a layout is the one in use: those of its actions that are not the default (the other actions are not touched). */
export function layoutOverrides(layout: HotkeyLayout, current: Record<string, string>): Record<string, string> {
  const next = { ...current };
  for (const id of LAYOUT_ACTIONS) {
    if (layout.bindings[id] === defs.get(id)!.default) delete next[id];
    else next[id] = layout.bindings[id];
  }
  return next;
}

/** The layout the keys and buttons are set to now, or null when they are a mix (changed by hand). */
export function currentLayout(): HotkeyLayout | null {
  return HOTKEY_LAYOUTS.find((l) => LAYOUT_ACTIONS.every((id) => binding(id) === l.bindings[id])) ?? null;
}
