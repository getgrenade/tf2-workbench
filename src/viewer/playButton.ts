/**
 * The play / pause buttons of the program (the animation's, a voice line's, a placed effect's): an icon only, the play triangle while
 * stopped and the pause bars while playing; what it does is in its label for a screen reader and in its tooltip.
 */
import { icon } from "../icons";

export function setPlayButton(button: HTMLElement, playing: boolean) {
  const want = playing ? "pause" : "play";
  if (button.dataset.icon === want) return;
  button.dataset.icon = want;
  button.innerHTML = icon(want);
  button.classList.add("playIconBtn");
  button.setAttribute("aria-label", playing ? "Pause" : "Play");
  // (a button with no tooltip of its own says what it does)
  if (!button.title || button.dataset.autoTitle) { button.title = playing ? "Pause" : "Play"; button.dataset.autoTitle = "1"; }
}

/**
 * The other buttons of a timeline, the same everywhere (the animation's, a voice line's, a placed effect's), in this order: to the start,
 * a frame back, play / pause, a frame on.
 */
export function setTransportButton(button: HTMLElement, kind: "start" | "back" | "forward") {
  button.innerHTML = icon(kind === "start" ? "skipBack" : kind === "back" ? "frameBack" : "frameForward");
  button.classList.add("playIconBtn");
}
