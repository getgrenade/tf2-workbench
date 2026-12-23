/**
 * The Content sources window: everything the program reads besides Team Fortress 2's own files (tf/custom's addons, Source Filmmaker's
 * workshop items, Garry's Mod's addons and downloads, the other Source games installed, the folders you added), each with the folder it
 * reads, how many files and models it brings, a switch to turn it off (kept for the next start) and, for a folder you added, a way to take
 * it away; and the cache of unpacked older Garry's Mod downloads, its size and a button to empty it.
 */
import { open } from "@tauri-apps/plugin-dialog";
import { addCustomContent, clearContentCache, contentCacheInfo, listContentSources, removeCustomContent, revealFile, setContentEnabled, steamAppIcon, type ContentSource } from "./api";

/**
 * The game a source belongs to, its group: Team Fortress 2 (its own folder and its custom folder's addons), Garry's Mod (the game and its
 * addons), Source Filmmaker, each other Source game by its name (the part before "·" when one install holds several), and your folders.
 */
const kindOf = (s: ContentSource) => {
  switch (s.kind) {
    case "tf2": case "custom": return "Team Fortress 2";
    // (Garry's Mod's downloads in two: the maps, and the addons of models and the rest)
    case "gmod": return s.game ? "Garry's Mod" : (s.maps ?? 0) > 0 ? "Garry's Mod maps" : "Garry's Mod addons";
    case "l4d2": return "Left 4 Dead 2";
    case "sfm": return "Source Filmmaker";
    case "game": return s.name.split(" · ")[0];
    case "added": return "Added by you";
    default: return s.auto ? "Team Fortress 2" : "Added by you";
  }
};
/** What a source is within its game, shown beside its name (a TF2 custom folder addon, a Garry's Mod addon, a workshop item). */
const tagOf = (s: ContentSource) => (s.kind === "custom" ? "custom folder" : s.kind === "gmod" && !s.game ? ((s.maps ?? 0) > 0 ? `${s.maps} map${s.maps === 1 ? "" : "s"}` : "") : s.kind === "l4d2" && !s.game ? "addon" : s.kind === "sfm" ? "workshop" : "");

/** The groups folded away (by their label), kept for the next time (a filter shows them all unfolded). */
const COLLAPSED_KEY = "tf2workbench.contentSourcesCollapsed";
const collapsed = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]") as string[]; } catch { return []; } })());

/** The games' icons (Steam's library cache), by app id: an object URL, or null when Steam has none. */
const icons = new Map<number, Promise<string | null>>();
function iconOf(appId: number | null | undefined): Promise<string | null> {
  if (!appId) return Promise.resolve(null);
  let p = icons.get(appId);
  if (!p) icons.set(appId, (p = steamAppIcon(appId).then((b) => URL.createObjectURL(new Blob([b]))).catch(() => null)));
  return p;
}
/** A small icon of a game, filled in when it has loaded (an empty square until then, so the rows line up). */
function iconImg(appId: number | null | undefined): HTMLElement {
  const img = document.createElement("img");
  img.className = "csIcon";
  img.alt = "";
  void iconOf(appId).then((url) => { if (url) img.src = url; else img.style.visibility = "hidden"; });
  return img;
}
const sizeText = (bytes: number) => (bytes >= 1 << 30 ? `${(bytes / (1 << 30)).toFixed(1)} GB` : bytes >= 1 << 20 ? `${(bytes / (1 << 20)).toFixed(0)} MB` : `${Math.round(bytes / 1024)} KB`);

/** Says that the content read changed (a source switched, added or taken away): what lists models reads them again. */
export const CONTENT_CHANGED = "tf2wb-content-changed";
const announce = () => window.dispatchEvent(new Event(CONTENT_CHANGED));

/**
 * The Content sources list as a part of a page (the Settings tab's Game content): the sources by kind with their switches, the folders
 * you added, and the Garry's Mod cache. Only Team Fortress 2's own files are read until a source is switched on.
 */
export function buildContentSources(changed: () => void = () => {}): HTMLElement {
  const overlay = document.createElement("div");
  overlay.className = "contentSources contentSourcesEmbedded";
  overlay.innerHTML = `<div class="csHead"><span class="dim">What the program reads besides Team Fortress 2's own files. TF2's own is on; everything else is off until you switch it on: tf/custom's addons, Source Filmmaker's and Garry's Mod's downloads, the other Source games installed. A folder you add is on.</span></div>
  <div class="csBar"><input class="text csSearch" placeholder="Filter…" spellcheck="false" /><button class="csAdd" title="Add a folder of loose files with models and materials in it">+ Folder</button></div>
  <div class="csList"></div>
  <div class="csCache"></div>`;
  const inner = changed;
  changed = () => { inner(); announce(); };
  const list = overlay.querySelector<HTMLElement>(".csList")!;
  const cache = overlay.querySelector<HTMLElement>(".csCache")!;
  const search = overlay.querySelector<HTMLInputElement>(".csSearch")!;
  let sources: ContentSource[] = [];

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = sources.filter((s) => !q || s.name.toLowerCase().includes(q) || s.root.toLowerCase().includes(q));
    list.replaceChildren();
    const groups = new Map<string, ContentSource[]>();
    for (const s of shown) groups.set(kindOf(s), [...(groups.get(kindOf(s)) ?? []), s]);
    // (Team Fortress 2 first, then Garry's Mod and Source Filmmaker, the other games by name, your folders last)
    const rank = (k: string) => (k === "Team Fortress 2" ? 0 : k === "Garry's Mod" ? 1 : k === "Garry's Mod addons" ? 1.1 : k === "Garry's Mod maps" ? 1.2 : k === "Source Filmmaker" ? 2 : k === "Added by you" ? 4 : 3);
    const ordered = [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
    for (const [kind, items] of ordered) {
      const head = document.createElement("button");
      head.type = "button";
      const folded = collapsed.has(kind) && !q;
      head.className = `csGroup${folded ? " folded" : ""}`;
      head.title = folded ? "Show this group's sources" : "Hide this group's sources";
      head.setAttribute("aria-expanded", String(!folded));
      head.onclick = () => {
        if (collapsed.has(kind)) collapsed.delete(kind); else collapsed.add(kind);
        try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed])); } catch { /* not kept */ }
        draw();
      };
      const arrow = document.createElement("span");
      arrow.className = "csArrow";
      arrow.textContent = folded ? "▸" : "▾";
      head.append(arrow);
      // (a group from one app has its icon: TF2's custom folder, Garry's Mod, Source Filmmaker)
      const apps = new Set(items.map((s) => s.appId ?? 0));
      // (each game's group with its icon)
      const app = [...apps].find((a) => a);
      if (app) head.append(iconImg(app));
      head.append(`${kind} (${items.length})`);
      // (a folded group says how many of its sources are on)
      const on = items.filter((s) => s.enabled).length;
      if (folded) { const n = document.createElement("span"); n.className = "csCount dim"; n.textContent = `${on} on`; head.append(n); }
      list.append(head);
      if (folded) continue;
      for (const s of items.sort((a, b) => a.name.localeCompare(b.name))) {
        const row = document.createElement("div");
        row.className = `csRow${s.enabled ? "" : " off"}`;
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.checked = s.enabled;
        toggle.title = s.enabled ? "Read it (untick to stop reading it, now and at the next start)" : "Switched off: tick to read it again";
        toggle.onchange = async () => {
          toggle.disabled = true;
          try { await setContentEnabled(s.root, toggle.checked); await reload(); changed(); }
          catch (err) { toggle.checked = !toggle.checked; window.alert(String(err)); }
          finally { toggle.disabled = false; }
        };
        const text = document.createElement("div");
        text.className = "csText";
        const name = document.createElement("div");
        name.className = "csName";
        // (its name without the game's, which the group already says)
        const parts = s.name.split(" · ");
        name.textContent = parts.length > 1 && parts[0] === kind ? parts.slice(1).join(" · ") : s.name;
        const tag = tagOf(s);
        if (tag) { const t = document.createElement("span"); t.className = "csTag dim"; t.textContent = tag; name.append(" ", t); }
        const path = document.createElement("div");
        path.className = "csPath dim";
        path.textContent = s.root;
        path.title = s.root;
        text.append(name, path);
        const count = document.createElement("span");
        count.className = "csCount dim";
        count.textContent = s.enabled ? `${s.models} model${s.models === 1 ? "" : "s"} · ${s.files} file${s.files === 1 ? "" : "s"}` : "off";
        const reveal = document.createElement("button");
        reveal.textContent = "Open";
        reveal.title = "Show the folder (or file) in the file explorer";
        reveal.onclick = () => void revealFile(s.root).catch((err) => window.alert(String(err)));
        // (each game with its own icon)
        row.append(toggle, text, count, reveal);
        if (!s.auto) {
          const remove = document.createElement("button");
          remove.textContent = "Remove";
          remove.title = "Take this folder away from the list (the files stay where they are)";
          remove.onclick = async () => {
            if (!window.confirm(`Take ${s.name} away?\n(The files stay where they are.)`)) return;
            await removeCustomContent(s.root).catch((err) => window.alert(String(err)));
            await reload();
            changed();
          };
          row.append(remove);
        }
        list.append(row);
      }
    }
    if (!shown.length) list.textContent = sources.length ? "Nothing matches." : "Nothing besides the game's own files.";
  };

  const drawCache = async () => {
    cache.replaceChildren();
    const info = await contentCacheInfo().catch(() => null);
    if (!info) return;
    const label = document.createElement("div");
    label.className = "csCacheText";
    label.innerHTML = `<b>Garry's Mod cache</b> <span class="dim">— older workshop downloads unpacked to be read: ${info.files} file${info.files === 1 ? "" : "s"}, ${sizeText(info.bytes)}</span>`;
    const path = document.createElement("div");
    path.className = "csPath dim";
    path.textContent = info.path;
    const open1 = document.createElement("button");
    open1.textContent = "Open";
    open1.onclick = () => void revealFile(info.path).catch((err) => window.alert(String(err)));
    const clear = document.createElement("button");
    clear.textContent = "Clear";
    clear.title = "Delete the unpacked copies (the ones still needed are unpacked again when the content is next read)";
    clear.disabled = info.files === 0;
    clear.onclick = async () => {
      if (!window.confirm(`Delete ${sizeText(info.bytes)} of unpacked Garry's Mod downloads?\n(Your downloads themselves stay; what is still needed is unpacked again.)`)) return;
      clear.disabled = true;
      await clearContentCache().catch((err) => window.alert(String(err)));
      await drawCache();
    };
    const text = document.createElement("div");
    text.className = "csText";
    text.append(label, path);
    cache.append(text, open1, clear);
  };

  const reload = async () => {
    list.textContent = "Reading…";
    sources = await listContentSources().catch((err) => { list.textContent = String(err); return []; });
    draw();
  };
  search.oninput = draw;
  overlay.querySelector<HTMLButtonElement>(".csAdd")!.onclick = async () => {
    const picked = await open({ multiple: false, directory: true });
    if (typeof picked !== "string") return;
    const added = await addCustomContent(picked).catch((err) => { window.alert(String(err)); return []; });
    if (!added.length) window.alert("Nothing new to read there (no models, or it is read already).");
    await reload();
    changed();
  };
  void reload();
  void drawCache();
  return overlay;
}

/** Opens the Settings tab at its Game content section (where the content sources are switched). */
export function openContentSources() {
  window.dispatchEvent(new CustomEvent("tf2wb-open-settings", { detail: "content" }));
}
