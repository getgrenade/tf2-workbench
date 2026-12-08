/**
 * The wear of a war paint as the game's inspect panel picks it ("Preview Wear"): a slider of five stops, Battle Scarred at the left and
 * Factory New at the right, the stop's name under it. It stands in for a select: `value` is the wear, "1" (Factory New) to "5" (Battle
 * Scarred), `disabled` greys it, and it sends "change" (and "input") as it is moved.
 */
import { WEARS } from "./warPaints";

export type WearSlider = HTMLDivElement & { value: string; disabled: boolean };

export function createWearSlider(wear = 1, title = "How worn it is: the scratches and dirt the paint shows"): WearSlider {
  const box = document.createElement("div") as WearSlider;
  box.className = "wearSlider";
  box.title = title;
  const range = document.createElement("input");
  range.type = "range";
  range.min = "1";
  range.max = "5";
  range.step = "1";
  range.setAttribute("aria-label", "Wear");
  // (the slider's left is the most worn, as the game's)
  const stop = (w: number) => String(6 - w);
  const name = document.createElement("span");
  name.className = "wearName";
  const ends = document.createElement("div");
  ends.className = "wearEnds dim";
  ends.append(Object.assign(document.createElement("span"), { textContent: WEARS[4] }), Object.assign(document.createElement("span"), { textContent: WEARS[0] }));
  box.append(range, name);
  let value = Math.min(5, Math.max(1, Math.round(wear)));
  const show = () => { range.value = stop(value); name.textContent = WEARS[value - 1]; range.setAttribute("aria-valuetext", WEARS[value - 1]); };
  show();
  range.oninput = () => {
    value = 6 - Number(range.value);
    show();
    box.dispatchEvent(new Event("input"));
  };
  range.onchange = () => box.dispatchEvent(new Event("change"));
  Object.defineProperty(box, "value", {
    get: () => String(value),
    set: (v: string | number) => { const n = Math.round(Number(v)); if (n >= 1 && n <= 5) { value = n; show(); } },
  });
  Object.defineProperty(box, "disabled", {
    get: () => range.disabled,
    set: (on: boolean) => { range.disabled = on; box.classList.toggle("off", on); },
  });
  return box;
}
