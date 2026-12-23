/**
 * The Props panel: the prop models of the game by folder, with a search, a picture of each, and two ways into the scene: double-click (or
 * the button) puts one in front of the camera, and dragging one onto the view puts it where it is dropped.
 */
import { open } from "@tauri-apps/plugin-dialog";
import { addCustomContent, gameIcon, listContentSources, listCustomContent, listModels, refreshCustomContent, removeCustomContent, type CustomContent } from "../api";
import { icon as svgIcon } from "../icons";
import { openMenu, type MenuItem } from "../viewer/popMenu";
import { FILE_DROP_EVENT, type FileDropDetail } from "../fileDrop";
import { acceptedPath } from "../filePaths";
import { addonName, familyOf, filterProps, gameLabel, gameMatches, GMOD_LABEL, isCustomGame, L4D2_GAME, parsePropPaths, propGames, SFM_LABEL, subfolders, type GameFamily, type PropEntry } from "./propList";
import { propThumbnail } from "./propThumbs";
import { spinWhile } from "../loadingSpinner";
import { CONTENT_CHANGED, openContentSources } from "../contentSources";

/** What a dragged tile carries: the model's path, for the view to read on drop. */
export const PROP_DRAG_TYPE = "application/x-workbench-prop";

export interface PropHost {
  /** Puts a prop in the scene: at a place of the view (client position of a drop), or in front of the camera when there is none. */
  add(path: string, at?: { clientX: number; clientY: number }): void;
  /** The characters of the scene a prop can be put on (right-click a prop: attached to one at once, no placing first). */
  characters?(): { id: number; name: string }[];
  /** Adds the prop and attaches it to that character. */
  attach?(path: string, character: number): void;
}

/** The most tiles drawn at once: the rest is reached by narrowing the search (the list stays quick, and so does the page). */
const MAX_TILES = 360;

export function createPropPanel(root: HTMLElement, host: PropHost) {
  root.innerHTML = `<div class="propBar">
  <input class="text propSearch" placeholder="Search props…" spellcheck="false" />
  <select class="propScope" title="Only the game's prop folders, every model there is (characters, weapons, cosmetics, effects…), or every model of the game's custom folder (its addon folders and .vpk files)"><option value="props">Props</option><option value="all">All models</option><option value="custom">Custom folder</option></select>
  <button class="propGame" title="Which game's props to list, or which folder of loose files (an addon, a map's content)"></button>
  <button class="propRefresh" title="Look for newly downloaded or built props (Source Filmmaker's workshop, Garry's Mod's addons, tf/custom, your folders). This is also done when you come back to the window">↻</button>
  <button class="propFolderAdd" title="Add a folder of loose files with models and materials in it (an addon, a folder of props you made); its models are listed under its name. You can also drop the folder here">+ Folder</button>
  <button class="propFolderRemove" title="Take this folder away (the files stay where they are)" hidden>Remove</button>
  <button class="propSources" title="Content sources (Settings › Game content): every folder, addon and game that can be read besides TF2's own files, a switch for each, and the Garry's Mod cache">Sources…</button>
  <button class="propAdd" title="Put the selected prop in front of the camera (or double-click it)" disabled>Add</button>
</div>
<div class="propBody">
  <div class="propFolders" role="tree"></div>
  <div class="propGrid"></div>
</div>
<div class="itemFoot"><span class="propCount dim hint"></span><span class="pickedPath"></span></div>`;
  const search = root.querySelector<HTMLInputElement>(".propSearch")!;
  const add = root.querySelector<HTMLButtonElement>(".propAdd")!;
  const gameBox = root.querySelector<HTMLButtonElement>(".propGame")!;
  const addFolder = root.querySelector<HTMLButtonElement>(".propFolderAdd")!;
  const refreshButton = root.querySelector<HTMLButtonElement>(".propRefresh")!;
  refreshButton.onclick = () => {
    refreshButton.disabled = true;
    void refreshCustomContent()
      .then((changed) => { if (changed) document.dispatchEvent(new CustomEvent("workbench:custom-content-changed", { detail: {} })); else reload(); })
      .catch(() => reload())
      .finally(() => { refreshButton.disabled = false; });
  };
  const removeFolder = root.querySelector<HTMLButtonElement>(".propFolderRemove")!;
  root.querySelector<HTMLButtonElement>(".propSources")!.onclick = () => openContentSources();
  window.addEventListener(CONTENT_CHANGED, () => reload());
  /** Every model listed, or only the prop folders'. */
  const scope = root.querySelector<HTMLSelectElement>(".propScope")!;
  let everything = false;
  /** Only the custom folder's (tf/custom: its addon folders and .vpk files), every model of them. */
  let customOnly = false;
  try { const saved = localStorage.getItem("tf2workbench.propScope"); everything = saved === "all" || saved === "custom"; customOnly = saved === "custom"; } catch { /* the default */ }
  scope.value = customOnly ? "custom" : everything ? "all" : "props";
  /** The names of the custom folder's sources (mounted under `custom:<name>`), and how many of them are switched off. */
  let customNames = new Set<string>();
  let customOff = 0;
  /** The catalogue for the scope: the custom folder's models alone, or the game's and the mounted ones'. */
  const catalogue = (list: Awaited<ReturnType<typeof listModels>>) => {
    const found = parsePropPaths(list, everything);
    return customOnly ? found.filter((e) => e.game.startsWith("custom:") && customNames.has(e.game.slice(7))) : found;
  };
  const syncScope = () => { search.placeholder = everything ? "Search models…" : "Search props…"; };
  syncScope();
  /** The game's file list as it was read, for the catalogue to be made again when the scope changes. */
  let files: Awaited<ReturnType<typeof listModels>> = [];
  /** The folders of loose files that are mounted, by their name. */
  let mounts = new Map<string, CustomContent>();
  let status = "";
  const folderBox = root.querySelector<HTMLElement>(".propFolders")!;
  const grid = root.querySelector<HTMLElement>(".propGrid")!;
  const count = root.querySelector<HTMLElement>(".propCount")!;

  let all: PropEntry[] = [];
  /** The props of the game that is chosen (what the folders and the search work on). */
  let entries: PropEntry[] = [];
  let folder = "";
  /** The game to list: Team Fortress 2's own props unless another is chosen ("*": every game). */
  let game = "tf2";
  try { game = localStorage.getItem("tf2workbench.propGame") || game; } catch { /* the default */ }
  let picked: PropEntry | null = null;
  let tries = 0;
  let loaded = false;
  let observer: IntersectionObserver | null = null;

  const pickedPath = root.querySelector<HTMLElement>(".pickedPath")!;
  const pick = (entry: PropEntry | null) => {
    picked = entry;
    // the picked model's file exactly as the game has it, and where it comes from (a mounted game, an addon)
    pickedPath.textContent = entry ? `${entry.path}${entry.game ? ` (${gameLabel(entry.game).replace(/^Custom: /, "")})` : ""}` : "";
    pickedPath.title = pickedPath.textContent;
    add.disabled = !entry;
    for (const tile of grid.querySelectorAll<HTMLElement>(".propTile")) tile.classList.toggle("on", tile.dataset.path === entry?.path);
  };

  /** The folder pane, as a file explorer: back up a level, where it is, and the folders in it. */
  function drawFolders() {
    const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
    const rows: HTMLElement[] = [];
    if (folder) {
      const back = document.createElement("button");
      back.className = "propFolder propBack";
      back.textContent = "◀ Back";
      back.title = `Up to ${parentOf(folder) || "models"}`;
      back.onclick = () => { folder = parentOf(folder); refresh(); };
      const here = document.createElement("div");
      here.className = "propHere";
      here.textContent = `models/${folder}`;
      here.title = here.textContent;
      rows.push(back, here);
    } else {
      const top = document.createElement("div");
      top.className = "propHere";
      top.textContent = `models  (${entries.length})`;
      rows.push(top);
    }
    for (const f of subfolders(entries, folder)) {
      const b = document.createElement("button");
      b.className = "propFolder";
      b.textContent = `📁 ${f.name}  (${f.count})`;
      b.title = f.path;
      b.onclick = () => { folder = f.path; refresh(); };
      rows.push(b);
    }
    folderBox.replaceChildren(...rows);
    folderBox.scrollTop = 0;
  }

  function tile(entry: PropEntry): HTMLElement {
    const t = document.createElement("div");
    t.className = `propTile${picked?.path === entry.path ? " on" : ""}`;
    t.dataset.path = entry.path;
    t.draggable = true;
    t.title = entry.cls;
    const img = document.createElement("img");
    img.className = "propThumb";
    img.draggable = false;
    img.alt = "";
    const label = document.createElement("span");
    label.textContent = entry.name;
    t.append(img, label);
    t.onclick = () => pick(entry);
    t.ondblclick = () => host.add(entry.path);
    t.oncontextmenu = (e) => {
      e.preventDefault();
      pick(entry);
      const characters = host.characters?.() ?? [];
      const items: MenuItem[] = [
        { label: "Add to the scene", run: () => host.add(entry.path) },
        ...(characters.length
          ? characters.map((c, i): MenuItem => ({ label: c.name, run: () => host.attach?.(entry.path, c.id), ...(i ? {} : { separator: true, section: "Attach to" }) }))
          : [{ label: "Attach to a character (none in the scene)", disabled: true, separator: true }]),
      ];
      openMenu({ x: e.clientX, y: e.clientY }, items);
    };
    t.ondragstart = (e) => {
      pick(entry);
      e.dataTransfer?.setData(PROP_DRAG_TYPE, entry.path);
      e.dataTransfer?.setData("text/plain", entry.path);
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = "copy"; if (img.complete && img.naturalWidth) e.dataTransfer.setDragImage(img, img.width / 2, img.height / 2); }
    };
    (t as HTMLElement & { entry?: PropEntry }).entry = entry;
    return t;
  }

  function refresh() {
    drawFolders();
    const found = filterProps(entries, search.value, folder);
    const shown = found.slice(0, MAX_TILES);
    observer?.disconnect();
    // a picture is drawn when its tile comes into view (and skipped if it has left it by the time it is its turn)
    observer = new IntersectionObserver((seen) => {
      for (const s of seen) {
        const el = s.target as HTMLElement & { entry?: PropEntry; drawn?: boolean };
        if (!s.isIntersecting || el.drawn || !el.entry) continue;
        el.drawn = true;
        const img = el.querySelector("img")!;
        void spinWhile(el, propThumbnail(el.entry.path, () => el.isConnected && el.dataset.visible === "1")).then((url) => {
          if (url) img.src = url; else if (el.isConnected) el.classList.add("noThumb");
          if (!url) el.drawn = false;
        });
        observer?.unobserve(el);
      }
      for (const s of seen) (s.target as HTMLElement).dataset.visible = s.isIntersecting ? "1" : "0";
    }, { root: grid, rootMargin: "120px" });
    const tiles = shown.map(tile);
    grid.replaceChildren(...tiles);
    grid.scrollTop = 0;
    for (const t of tiles) observer.observe(t);
    const said = status ? `${status}: ` : "";
    status = "";
    const noun = everything ? "model" : "prop";
    count.textContent = said + (found.length > shown.length ? `Showing ${shown.length} of ${found.length}: narrow the search or open a folder for the rest` : `${found.length} ${noun}${found.length === 1 ? "" : "s"}`);
    // (the custom folder's addons start off: say where they are switched on)
    if (customOnly && customOff && !found.length) count.textContent = `The custom folder's ${customOff} addon${customOff === 1 ? " is" : "s are"} switched off: turn ${customOff === 1 ? "it" : "them"} on in Settings → Content sources`;
    if (picked && !found.includes(picked)) pick(null);
  }

  search.oninput = refresh;
  const chooseGame = () => {
    entries = game === "*" ? all : all.filter((e) => gameMatches(e.game, game));
    folder = "";
    refresh();
  };
  const syncRemove = () => {
    const mount = isCustomGame(game) ? mounts.get(game.slice(7)) : undefined;
    removeFolder.hidden = !mount || mount.auto;
  };
  /** Lists the props of a source (a game, an addon, a whole program's addons, or "*" for all). */
  const chooseSource = (id: string) => {
    game = id;
    try { localStorage.setItem("tf2workbench.propGame", game); } catch { /* not remembered */ }
    drawGameButton();
    syncRemove();
    chooseGame();
  };

  // the app icons of the games (Team Fortress 2's, Half-Life 2's, Source Filmmaker's, Garry's Mod's), read from their installs once
  // (and each other Source game's whose content is mounted, by `mount:<its name>`)
  const icons = new Map<string, string | null>();
  const iconOf = (key: string) => icons.get(key) ?? undefined;
  /** Whether a source of props is another Source game's content (Team Fortress 2 Classified's, Left 4 Dead 2's). */
  const isGameMount = (id: string) => isCustomGame(id) && familyOf(id) === "folder" && !!mounts.get(id.slice(7))?.game;
  /** The key of a source's icon. */
  const iconKey = (id: string) => (isGameMount(id) ? `mount:${id.slice(7)}` : familyOf(id));
  const loadIcons = () => {
    const keys = ["tf2", "hl2", "sfm", "gmod", "l4d2", ...[...mounts.values()].filter((m) => m.game).map((m) => `mount:${m.name}`)];
    for (const key of keys) {
      if (icons.has(key)) continue;
      icons.set(key, null);
      void gameIcon(key).then((buf) => {
        icons.set(key, URL.createObjectURL(new Blob([buf], { type: "image/x-icon" })));
        drawGameButton();
      }).catch(() => undefined);
    }
  };

  /** The list of sources: the games, then each program's addons in a list of their own (a few hundred of Garry's Mod's), then the folders. */
  function gameMenu(): MenuItem[] {
    const games = propGames(all);
    const pick = (id: string) => () => chooseSource(id);
    // the game's own and the games of its archives, then the other Source games installed
    const items: MenuItem[] = [
      ...games.filter((g) => !isCustomGame(g.id)).map((g) => ({ label: g.label, hint: String(g.count), image: iconOf(familyOf(g.id)), run: pick(g.id) })),
    ];
    // the other Source games: one each, the games of one install (the Source SDK Base's Half-Life 2 games) in a list of their own
    const installs = new Map<string, typeof games>();
    // (Left 4 Dead 2 is listed with its addons, below, as Garry's Mod is)
    for (const g of games.filter((x) => isGameMount(x.id) && familyOf(x.id) !== "l4d2").sort((a, b) => a.id.localeCompare(b.id))) {
      const name = g.id.slice(7);
      const key = name.includes(" · ") ? name.slice(0, name.indexOf(" · ")) : name;
      installs.set(key, [...(installs.get(key) ?? []), g]);
    }
    [...installs].forEach(([install, members], i) => {
      const separator = i === 0;
      if (members.length === 1 && !members[0].id.includes(" · ")) {
        const g = members[0];
        items.push({ label: install, hint: String(g.count), image: iconOf(iconKey(g.id)), icon: "folder", separator, run: pick(g.id) });
        return;
      }
      const total = members.reduce((n, g) => n + g.count, 0);
      items.push({
        label: install, hint: `${members.length} games`, image: iconOf(iconKey(members[0].id)), icon: "folder", separator,
        children: [
          { label: `All of ${install}`, hint: String(total), image: iconOf(iconKey(members[0].id)), run: pick(`install:${install}`) },
          ...members.map((g, k) => ({ label: addonName(g.id), hint: String(g.count), image: iconOf(iconKey(g.id)), separator: k === 0, run: pick(g.id) })),
        ],
      });
    });
    const group = (family: GameFamily, label: string) => {
      const members = games.filter((g) => familyOf(g.id) === family);
      if (!members.length) return;
      const total = members.reduce((n, g) => n + g.count, 0);
      if (members.length === 1) {
        items.push({ label, hint: String(total), image: iconOf(family), separator: items.length > 0, run: pick(members[0].id) });
        return;
      }
      items.push({
        label, hint: `${members.length} addons`, image: iconOf(family), separator: items.length > 0,
        children: [
          { label: `All of ${label}`, hint: String(total), image: iconOf(family), run: pick(`group:${family}`) },
          // (the game itself first, as Base game; then its addons by name)
          ...members.sort((a, b) => Number(isGameMount(b.id)) - Number(isGameMount(a.id)) || addonName(a.id).localeCompare(addonName(b.id)))
            .map((g, i) => ({ label: family === "l4d2" && isGameMount(g.id) && !g.id.includes(" · ") ? "Base game" : addonName(g.id), hint: String(g.count), separator: i === 0, run: pick(g.id) })),
        ],
      });
    };
    group("sfm", SFM_LABEL);
    group("gmod", GMOD_LABEL);
    group("l4d2", L4D2_GAME);
    const folders = games.filter((g) => familyOf(g.id) === "folder" && !isGameMount(g.id));
    folders.forEach((g, i) => items.push({ label: g.id.slice(7), hint: String(g.count), icon: "folder", separator: i === 0, run: pick(g.id) }));
    items.push({ label: "All", hint: String(all.length), separator: true, run: pick("*") });
    return items;
  }

  /** The button shows the source that is listed: its icon and its name. */
  function drawGameButton() {
    const family = game === "*" ? null : game.startsWith("group:") ? (game.slice(6) as GameFamily) : game.startsWith("install:") ? "folder" : familyOf(game);
    const label = game === "*" ? "All" : game.startsWith("install:") ? `All of ${game.slice(8)}` : game === "group:gmod" ? `All of ${GMOD_LABEL}` : game === "group:sfm" ? `All of ${SFM_LABEL}` : game === "group:l4d2" ? `All of ${L4D2_GAME}` : familyOf(game) === "gmod" || familyOf(game) === "sfm" || familyOf(game) === "l4d2" ? addonName(game) : gameLabel(game).replace(/^Custom: /, "");
    const count = game === "*" ? all.length : all.filter((e) => gameMatches(e.game, game)).length;
    const firstOfInstall = game.startsWith("install:") ? all.find((e) => gameMatches(e.game, game))?.game : undefined;
    const image = family ? iconOf(firstOfInstall ? iconKey(firstOfInstall) : game === "*" || game.startsWith("group:") ? family : iconKey(game)) : undefined;
    const mark = document.createElement("span");
    mark.className = "propGameIcon";
    if (image) {
      const img = document.createElement("img");
      img.src = image;
      img.alt = "";
      gameBox.replaceChildren(img);
    } else if (family === "folder") {
      mark.innerHTML = svgIcon("folder");
      gameBox.replaceChildren(...mark.childNodes);
    } else gameBox.replaceChildren();
    const text = document.createElement("span");
    text.textContent = `${label} (${count}) ▾`;
    gameBox.append(text);
  }
  gameBox.onclick = () => openMenu(gameBox, gameMenu());
  /** Mounts a folder of loose files and shows its models. */
  async function mountFolder(path: string) {
    try {
      const added = await addCustomContent(path);
      if (!added.length) { count.textContent = "That folder is mounted already."; return; }
      status = `Added ${added.map((a) => `${a.name} (${a.models} model${a.models === 1 ? "" : "s"})`).join(", ")}`;
      game = `custom:${added[0].name}`;
      try { localStorage.setItem("tf2workbench.propGame", game); } catch { /* not remembered */ }
      reload();
    } catch (error) {
      count.textContent = String(error);
    }
  }
  addFolder.onclick = async () => {
    const picked = await open({ multiple: false, directory: true });
    if (typeof picked === "string") await mountFolder(picked);
  };
  removeFolder.onclick = async () => {
    const mount = mounts.get(game.slice(7));
    if (!mount || !window.confirm(`Take ${mount.name} away from the list?\n(The files stay where they are.)`)) return;
    await removeCustomContent(mount.root);
    game = "tf2";
    try { localStorage.setItem("tf2workbench.propGame", game); } catch { /* not remembered */ }
    reload();
  };
  // a folder or an addon .vpk dragged from the file explorer onto the panel: mounted, its models listed here
  root.dataset.fileDrop = "folder";
  root.addEventListener(FILE_DROP_EVENT, (e) => {
    const paths = (e as CustomEvent<FileDropDetail>).detail.paths;
    const dropped = acceptedPath("folder", paths) ?? paths.find((p) => p.toLowerCase().endsWith(".vpk"));
    if (dropped) void mountFolder(dropped);
  });
  function fillGames() {
    const games = propGames(all);
    // a saved choice of a game the install lacks (or a program none of whose addons are there) falls back to the first
    if (game !== "*" && !all.some((e) => gameMatches(e.game, game))) game = games[0]?.id ?? "*";
    loadIcons();
    drawGameButton();
    gameBox.hidden = games.length < 2;
    syncRemove();
  }
  add.onclick = () => { if (picked) host.add(picked.path); };
  scope.onchange = () => {
    everything = scope.value !== "props";
    customOnly = scope.value === "custom";
    try { localStorage.setItem("tf2workbench.propScope", scope.value); } catch { /* not remembered */ }
    syncScope();
    if (!loaded) return;
    const keep = folder;
    all = catalogue(files);
    fillGames();
    entries = game === "*" ? all : all.filter((e) => gameMatches(e.game, game));
    // (the folder looked at stays, when it is still there)
    folder = entries.some((e) => e.folder === keep || e.folder.startsWith(`${keep}/`)) ? keep : "";
    refresh();
  };

  // the file list comes from the game files, which may not be indexed yet when the panel is made: it is asked for again until it is there
  function load() {
    if (loaded) return;
    count.textContent = tries ? "Waiting for the game to be indexed…" : "Loading…";
    void Promise.all([listModels(), listCustomContent().catch(() => [] as CustomContent[]), listContentSources().catch(() => [])]).then(([list, custom, sources]) => {
      mounts = new Map(custom.map((c) => [c.name, c]));
      const ofCustom = sources.filter((s) => s.kind === "custom");
      customNames = new Set(ofCustom.map((s) => s.name));
      customOff = ofCustom.filter((s) => !s.enabled).length;
      if (!parsePropPaths(list, everything).length) throw new Error("no props yet");
      loaded = true;
      files = list;
      all = catalogue(list);
      fillGames();
      chooseGame();
    }).catch(() => {
      count.textContent = "Waiting for the game to be indexed to list its props…";
      if (++tries < 120) setTimeout(load, 2000);
    });
  }
  function reload() { loaded = false; tries = 0; load(); }
  // a prop was built into a folder: it is in the list
  document.addEventListener("workbench:custom-content-changed", (e) => {
    const folder = (e as CustomEvent<{ name?: string }>).detail?.name;
    if (folder) { game = `custom:${folder}`; try { localStorage.setItem("tf2workbench.propGame", game); } catch { /* not remembered */ } }
    reload();
  });
  load();
  return { refresh, reload };
}
