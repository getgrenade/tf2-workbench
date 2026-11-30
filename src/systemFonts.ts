import { listSystemFonts } from "./api";

/** The family names of the fonts installed on the computer: read once, the first time a font menu asks (not at start). */
let families: Promise<string[]> | null = null;
let loaded: string[] | null = null;
export function systemFonts(): Promise<string[]> {
  families ??= listSystemFonts().then((list) => (loaded = list)).catch((error) => { families = null; throw error; });
  return families;
}

/**
 * Gives a font menu the installed fonts, in a group of its own (each shown in itself), the first time it is about to be used: the pointer
 * over it starts reading them, and a click before they are in waits for them (a moment, the first time only) and then opens the menu.
 * `value` is what a family is in the menu (one it already lists is left out); `then` runs once they are in.
 */
export function addSystemFonts(select: HTMLSelectElement, value: (family: string) => string, then?: () => void) {
  const group = document.createElement("optgroup");
  group.label = "Installed fonts";
  select.append(group);
  let filled = false;
  const fill = (list: string[]) => {
    if (filled) return;
    filled = true;
    const have = new Set([...select.options].map((o) => o.value));
    for (const family of list) {
      const v = value(family);
      if (have.has(v)) continue;
      const o = new Option(family, v);
      o.style.fontFamily = `"${family.replace(/["\\]/g, "")}"`;
      group.append(o);
    }
    then?.();
  };
  const load = () => { if (!filled) void systemFonts().then(fill).catch(() => {}); };
  select.addEventListener("pointerenter", load);
  select.addEventListener("focus", load);
  select.addEventListener("mousedown", (ev) => {
    if (filled) return;
    if (loaded) { fill(loaded); return; }
    // (the menu would open without them: it opens once they are in)
    ev.preventDefault();
    void systemFonts().then((list) => {
      fill(list);
      select.focus();
      try { select.showPicker(); } catch { /* opened by the next click */ }
    }).catch(() => {});
  });
  return group;
}
