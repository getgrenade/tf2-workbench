/**
 * The loading indicator: the TF logo turning, in the interface's highlight colour (as The Mann-ual shows it), over what is still loading:
 * an item's icon until its picture is in, the view while models are read. Shown only when the wait is long enough to notice.
 */

/** How long a load may take before the logo shows (no flicker for what is already at hand). */
const DELAY = 150;

function spinner(): HTMLElement {
  const el = document.createElement("i");
  el.className = "tfSpin";
  el.setAttribute("aria-label", "Loading");
  return el;
}

/** Over `host` (positioned if it is not) while `work` is pending; `work` passes through. */
export function spinWhile<T>(host: HTMLElement, work: Promise<T>, delay = DELAY): Promise<T> {
  let el: HTMLElement | null = null;
  let done = false;
  const timer = setTimeout(() => {
    if (done || !host.isConnected) return;
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    el = spinner();
    host.appendChild(el);
  }, delay);
  const end = () => { done = true; clearTimeout(timer); el?.remove(); };
  work.then(end, end);
  return work;
}

/**
 * Loads counted as one indicator over a place (the view): it shows while any is pending, after the delay, and goes when the last ends.
 */
export function loadCounter(host: () => HTMLElement | null) {
  let pending = 0;
  let el: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const update = () => {
    if (pending > 0) {
      if (el || timer) return;
      timer = setTimeout(() => {
        timer = null;
        const h = host();
        if (pending <= 0 || !h) return;
        el = spinner();
        el.classList.add("tfSpinView");
        h.appendChild(el);
      }, DELAY);
    } else {
      if (timer) { clearTimeout(timer); timer = null; }
      el?.remove();
      el = null;
    }
  };
  return {
    /** Counts `work` while it is pending; it passes through. */
    track<T>(work: Promise<T>): Promise<T> {
      pending++;
      update();
      const end = () => { pending--; update(); };
      work.then(end, end);
      return work;
    },
  };
}
