/**
 * The board's pictures laid out as a Steam Workshop item page shows them (sharedfiles/filedetails, as it is drawn at 1400 pixels
 * wide): the pages as its preview images (the large one and the strip under it), the square thumbnail in the box on the right, each
 * item of the board on a page of its own (a switcher over it). Its sizes, colours and fonts are the page's own; the pictures, the class
 * and the item's name are the board's; the rest (counts, dates, the description) are what a new item has.
 */
import type { PromoPicture } from "./promo";
import { uiZoom } from "../uiScale";

/** Steam's own pictures of the page (its header, the glow under the previews, the frame round the picked one, the buttons' icons). */
const CDN = "https://community.akamai.steamstatic.com/public";

export interface WorkshopPreviewHost {
  /** The board's name (the item of pictures that have none). */
  title: string;
  /** The class the board is of, by its name ("Soldier"), when it has one. */
  className: string | null;
  /** A picture drawn as it is on the board, at least this wide (in pixels). */
  render(p: PromoPicture, width: number): HTMLCanvasElement;
}

/** Opens the preview over `root` (closed by its button or Escape); `item`: the item shown first. */
export function showWorkshopPreview(root: HTMLElement, pictures: PromoPicture[], host: WorkshopPreviewHost, item?: string) {
  ensureFonts();
  // the items, in the board's order (the pictures of none are under the board's name)
  const items = new Map<string, PromoPicture[]>();
  for (const p of pictures) items.set(p.item ?? "", [...(items.get(p.item ?? "") ?? []), p]);
  const names = [...items.keys()];
  let current = item !== undefined && items.has(item) ? item : names[0] ?? "";

  const overlay = document.createElement("div");
  overlay.className = "wsPreview";
  overlay.tabIndex = -1;
  const bar = document.createElement("div");
  bar.className = "wsPreviewBar";
  const label = document.createElement("span");
  label.textContent = "Workshop page preview";
  const pick = document.createElement("select");
  pick.title = "The item shown";
  for (const n of names) pick.add(new Option(`${n || host.title} (${items.get(n)!.length} picture${items.get(n)!.length === 1 ? "" : "s"})`, n));
  pick.value = current;
  pick.hidden = names.length < 2;
  pick.onchange = () => { current = pick.value; draw(); };
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Back to the board";
  close.title = "Back to the board (Esc)";
  const scroller = document.createElement("div");
  scroller.className = "wsScroll";
  bar.append(label, pick, close);
  overlay.append(bar, scroller);
  root.append(overlay);

  // the pictures as images (made once, let go when it closes)
  const urls: string[] = [];
  const cache = new Map<PromoPicture, Map<number, string>>();
  const image = (p: PromoPicture, width: number) => {
    const sizes = cache.get(p) ?? new Map<number, string>();
    cache.set(p, sizes);
    let url = sizes.get(width);
    if (!url) {
      url = host.render(p, width).toDataURL("image/jpeg", 0.92);
      sizes.set(width, url);
      urls.push(url);
    }
    return url;
  };
  // (the page is drawn at a browser's size whatever the interface's scale: its pixels are the screen's, without that scale)
  const dpr = Math.min(2, (window.devicePixelRatio || 1) / uiZoom());

  let timer = 0;
  function draw() {
    clearTimeout(timer);
    const pics = items.get(current) ?? [];
    const thumb = pics.find((p) => p.kind === "Thumbnail") ?? null;
    const previews = pics.filter((p) => p !== thumb);
    const name = current || host.title;
    let shown = 0;
    scroller.replaceChildren();
    const page = el("div", "wsPage");
    scroller.append(page);

    // the app hub's header: the game's name, its sections (Workshop picked), the way to the item
    const header = el("div", "wsHubHeader", page);
    const content = el("div", "wsHubContent", header);
    const top = el("div", "wsHubTop", content);
    const other = el("div", "wsHubOther", top);
    el("div", "wsPiston", other);
    el("span", "wsStoreBtn", other, "Store Page");
    el("div", "wsAppName", top, "Team Fortress 2");
    const sections = el("div", "wsHubTabs", top);
    for (const s of ["All", "Discussions", "Screenshots", "Artwork", "Broadcasts", "Videos", "Workshop", "News", "Guides", "Reviews"]) el("span", `wsHubTab${s === "Workshop" ? " active" : ""}`, sections, s);
    el("div", "wsHeaderBottomBG", header);
    const crumbs = el("div", "wsCrumbs", page);
    crumbs.append(text("Team Fortress 2"), el("span", "wsCrumbSep", undefined, " > "), text("Workshop"), el("span", "wsCrumbSep", undefined, " > "), text("Your Workshop"));

    const main = el("div", "wsMain", page);
    el("div", "wsTitle", main, name);
    const tabs = el("div", "wsTabs", main);
    el("span", "wsTab active", tabs, "Description");
    const disc = el("span", "wsTab", tabs, "Discussions");
    el("span", "wsTabCount", disc, "0");
    const com = el("span", "wsTab", tabs, "Comments");
    el("span", "wsTabCount", com, "0");
    el("span", "wsTab", tabs, "Change Notes");

    // the previews and the thumbnail
    const area = el("div", "wsPreviewArea", main);
    const box = el("div", "wsItemHeader", area);
    const left = el("div", "wsHighlight", box);
    // (as Steam's preview player does it, workshop_previewplayer.js: every picture stacked in the player, the one shown faded in over
    // 0.4 s as the one before fades out (script.aculo.us Appear and Fade: a sine ease); the frame on the strip jumps to it; the strip
    // slides (a Tween of 1 s) when it is out of sight; the next one comes after 5 s, not while the pointer is over them)
    const player = el("div", "wsPlayer", left);
    const bigs = previews.map((p) => {
      const img = document.createElement("img");
      img.alt = p.kind;
      img.src = image(p, Math.round(636 * dpr));
      img.style.display = "none";
      player.append(img);
      return img;
    });
    const stripBg = el("div", "wsStripBg", left);
    const strip = el("div", "wsStrip", stripBg);
    const scroll = el("div", "wsStripScroll", strip);
    const selector = el("div", "wsSelector", scroll);
    const items$: HTMLElement[] = [];
    const SINE = "cubic-bezier(0.37, 0, 0.63, 1)";
    let offset = 0, slide: Animation | null = null;
    const scrollTo = (x: number) => {
      offset = x;
      scroll.style.left = `${-x}px`;
      slider.value = String(x);
    };
    const show = (i: number, first = false) => {
      if (!previews.length) return;
      const next = (i + previews.length) % previews.length;
      if (!first && next !== shown) {
        const old = bigs[shown];
        old.getAnimations().forEach((a) => a.cancel());
        old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: SINE }).onfinish = () => { if (shown !== bigs.indexOf(old)) old.style.display = "none"; };
      }
      const cur = bigs[next];
      cur.getAnimations().forEach((a) => a.cancel());
      cur.style.display = "block";
      if (!first) cur.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: SINE });
      shown = next;
      selector.style.left = `${shown * 119}px`;
      items$.forEach((x, k) => x.classList.toggle("focus", k === shown));
      // (out of sight on the right: its left edge to the strip's; on the left: back to the start when that shows it, else its left edge)
      const w = strip.clientWidth || 593, left = shown * 119, right = left + 116 + 2;
      let target: number | null = null;
      if (right - offset > w) target = left;
      else if (left < offset) target = right < w ? 0 : Math.max(0, left);
      if (target !== null && !slider.hidden) {
        target = Math.min(target, Number(slider.max));
        slide?.cancel();
        const from = offset, to = target;
        slide = new Animation(new KeyframeEffect(null, null, { duration: 1000, easing: SINE }));
        const step = () => {
          if (!slide || slide.playState !== "running") return;
          const t = Number(slide.effect?.getComputedTiming().progress ?? 1);
          scrollTo(from + (to - from) * t);
          requestAnimationFrame(step);
        };
        slide.onfinish = () => scrollTo(to);
        slide.play();
        requestAnimationFrame(step);
      }
      startTimer();
    };
    // the next picture after 5 s; none while the pointer is over the player or its strip
    let paused = false;
    const startTimer = () => {
      clearTimeout(timer);
      if (previews.length > 1 && !paused) timer = window.setTimeout(() => show(shown + 1), 5000);
    };
    left.addEventListener("mouseover", () => { paused = true; clearTimeout(timer); });
    left.addEventListener("mouseout", (e) => {
      if (e.relatedTarget instanceof Node && left.contains(e.relatedTarget)) return;
      paused = false;
      startTimer();
    });
    previews.forEach((p, i) => {
      const t = el("div", "wsStripItem", scroll);
      const img = document.createElement("img");
      img.alt = p.kind;
      img.title = p.kind;
      img.src = image(p, Math.round(116 * dpr));
      t.append(img);
      t.onclick = () => show(i);
      items$.push(t);
    });
    scroll.style.width = `${previews.length * 119}px`;
    // (wider than the strip: Steam's slider under it; one picture alone: no strip)
    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "wsSlider";
    slider.min = "0";
    slider.step = "1";
    slider.oninput = () => { slide?.cancel(); scrollTo(Number(slider.value)); };
    stripBg.append(slider);
    const over = previews.length * 119 - 3 - 593;
    slider.max = String(Math.max(0, over));
    slider.hidden = over <= 0;
    strip.hidden = previews.length < 2;
    if (!previews.length) el("div", "wsEmpty", player, "No pictures but the thumbnail");
    const controls = el("div", "wsControls", left);
    const awards = el("div", "wsAwards", controls);
    awards.hidden = true;
    const btns = el("div", "wsBtnRow", controls);
    el("span", "wsGeneralBtn wsAward", btns, "Award");
    el("span", "wsGeneralBtn wsFavorite", btns, "Favorite");
    el("span", "wsGeneralBtn", btns, "Share");
    el("span", "wsGeneralBtn", btns, "Add to Collection");
    el("div", "wsDivider", btns);
    el("span", "wsGeneralBtn wsReport", btns);
    // (shown while a vote is sent, as Steam's #action_wait)
    const wait = el("div", "wsActionWait", btns);
    const throbber = document.createElement("img");
    throbber.src = `${CDN}/images/login/throbber.gif`;
    throbber.alt = "";
    wait.append(throbber);
    wait.hidden = true;

    const right = el("div", "wsColRight", box);
    const square = el("div", "wsThumb", right);
    if (thumb) {
      const img = document.createElement("img");
      img.alt = "Thumbnail";
      img.src = image(thumb, Math.round(268 * dpr));
      square.append(img);
    } else el("div", "wsEmpty", square, "No thumbnail: add a square Thumbnail page to this item");
    const tags = el("div", "wsDetails", right);
    if (host.className) tag(tags, "Class:", host.className);
    tag(tags, "Other:", "Certified Compatible");
    el("div", "wsDottedHr", right);
    const stats = el("div", "wsDetails wsStats", right);
    const now = new Date();
    const when = `${now.getDate()} ${now.toLocaleString("en-GB", { month: "short" })} @ ${((now.getHours() + 11) % 12) + 1}:${String(now.getMinutes()).padStart(2, "0")}${now.getHours() < 12 ? "am" : "pm"}`;
    const lefts = el("div", "wsStatsLeft", stats), rights = el("div", "wsStatsRight", stats);
    for (const [k, v] of [["File Size", "—"], ["Posted", when]]) { el("div", "wsStat", lefts, k); el("div", "wsStat", rights, v); }

    // the vote under it
    const vote = el("div", "wsVote", area);
    el("p", "", vote, "Would you like to see this item officially accepted and supported in Team Fortress 2?");
    const yes = el("span", "wsVoteBtn wsYes", vote);
    const yesIn = el("span", "", yes);
    el("span", "wsVoteIco", yesIn);
    yesIn.append(text("Yes"));
    const twoLines = (cls: string, a: string, b: string) => {
      const v = el("span", cls, vote);
      const inner = el("span", "", v);
      const m = el("span", "wsMultiline", inner);
      if (cls.includes("wsNext")) el("span", "wsNextIco", m);
      m.append(text(a), document.createElement("br"), text(b));
      return v;
    };
    const no = twoLines("wsVoteBtn", "No thanks /", "Not interested");
    const later = twoLines("wsVoteBtn", "Ask me", "again later");
    const next = twoLines("wsVoteBtn wsNext", "Next item", "in queue");
    next.hidden = true;
    // (as Steam's sharedfiles_functions_logged_in.js votes: the wait shown while it is sent, then the button pressed (toggled), the
    // other one let go, "Ask me again later" gone after a yes or a no, and the button to the next item in the queue shown; a pressed
    // one does nothing again)
    let sending = 0;
    const send = (done: () => void) => {
      wait.hidden = false;
      clearTimeout(sending);
      sending = window.setTimeout(() => { wait.hidden = true; done(); next.hidden = false; }, 350);
    };
    yes.onclick = () => { if (!yes.classList.contains("toggled")) send(() => { yes.classList.add("toggled"); no.classList.remove("toggled"); later.hidden = true; }); };
    no.onclick = () => { if (!no.classList.contains("toggled")) send(() => { yes.classList.remove("toggled"); no.classList.add("toggled"); later.hidden = true; }); };
    later.onclick = () => { if (!later.classList.contains("toggled")) send(() => later.classList.add("toggled")); };

    // the description and the side panels
    const lower = el("div", "wsLower", main);
    const side = el("div", "wsSidebar", lower);
    const by = el("div", "wsPanel", side);
    el("div", "wsPanelTitle", by, "Created by");
    const friend = el("div", "wsFriend", by);
    el("div", "wsAvatar", friend);
    const fc = el("div", "wsFriendText", friend, "You");
    el("span", "wsFriendSmall", fc, "Offline");
    const cert = el("div", "wsPanel", side);
    el("div", "wsPanelTitle wsCertTitle", cert, "Certified Compatible");
    const ct = el("div", "wsCertText", cert);
    const star = document.createElement("img");
    star.src = `${CDN}/images//sharedfiles/certified_compatible.png`;
    star.alt = "";
    ct.append(star, text("This item has been certified as fully compatible with Team Fortress 2. Click "), el("b", "", undefined, "here"), text(" for details."));
    const st = el("div", "wsPanel", side);
    const table = el("table", "wsStatsTable", st);
    for (const [n, k] of [["0", "Unique Visitors"], ["0", "Current Favorites"]]) {
      const tr = el("tr", "", table);
      el("td", "wsNum", tr, n);
      el("td", "", tr, k);
    }
    const desc = el("div", "wsDescBox", lower);
    el("div", "wsDescTitle", desc, "Description");
    el("div", "wsDesc", desc, "Your item's description.");

    show(0, true);
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); dispose(); }
  };
  function dispose() {
    clearTimeout(timer);
    window.removeEventListener("keydown", onKey, true);
    overlay.remove();
    urls.length = 0;
    cache.clear();
  }
  close.onclick = dispose;
  window.addEventListener("keydown", onKey, true);
  draw();
  overlay.focus();
  return { dispose };
}

/** Steam's font (Motiva Sans, from its own CDN, as the page loads it); Arial where it cannot be had. */
function ensureFonts() {
  if (document.getElementById("wsFonts")) return;
  const s = document.createElement("style");
  s.id = "wsFonts";
  const face = (family: string, file: string, weight: number) =>
    `@font-face { font-family: "${family}"; src: url("${CDN}/shared/fonts/${file}.ttf?v=4.015") format("truetype"); font-weight: ${weight}; font-style: normal; }`;
  s.textContent = [face("WS Motiva Sans", "MotivaSans-Regular", 400), face("WS Motiva Sans", "MotivaSans-Medium", 500), face("WS Motiva Sans", "MotivaSans-Bold", 700), face("WS Motiva Sans Light", "MotivaSans-Light", 400)].join("\n");
  document.head.append(s);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, content?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (content !== undefined) e.textContent = content;
  parent?.append(e);
  return e;
}
const text = (s: string) => document.createTextNode(s);
function tag(parent: HTMLElement, title: string, value: string) {
  const row = el("div", "wsTags", parent);
  el("span", "wsTagsTitle", row, title);
  row.append(text(" "));
  el("span", "wsTagValue", row, value);
}
