/**
 * Scaling that keeps proportions: the link of the Scale fields (kept), or Shift held while a scale gizmo is dragged. Either way the three
 * axes change together, by how much the one moved changed.
 */
const KEY = "tf2workbench.scaleLinked";
let linked = (() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } })();
const listeners = new Set<() => void>();
let shift = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => { if (e.key === "Shift") shift = true; }, true);
  window.addEventListener("keyup", (e) => { if (e.key === "Shift") shift = false; }, true);
  window.addEventListener("blur", () => { shift = false; });
}
export const scaleLinked = () => linked;
export function setScaleLinked(on: boolean) {
  linked = on;
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* not kept */ }
  for (const l of listeners) l();
}
export function onScaleLinked(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); }
/** Whether a scale being dragged keeps its proportions now. */
export const proportionalScale = () => linked || shift;

/** A scale made proportional: every axis by the ratio of the one that changed most from `start`. */
export function proportional(start: [number, number, number], now: [number, number, number]): [number, number, number] {
  let ratio = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(start[i]) < 1e-9) continue;
    const r = now[i] / start[i];
    if (Math.abs(r - 1) > Math.abs(ratio - 1)) ratio = r;
  }
  return [start[0] * ratio, start[1] * ratio, start[2] * ratio];
}
