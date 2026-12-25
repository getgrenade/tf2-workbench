/**
 * The Attachment side of the compiler: weapon attachment replacements of your own. A Festivizer replacement has models of its own at the
 * game's Festivizer model paths; a Stat Clock replacement (a charm) has its own Stat Clock model (stattrack.mdl). Each is offered under
 * Attachment in the held weapon's options, and can be renamed and edited a model at a time.
 */
import { openMenu, type MenuItem } from "../viewer/popMenu";

export type ReplacementKind = "festivizer" | "statclock" | "weapon";

/** A replacement, as the list shows it. */
export interface Replacement {
  kind: ReplacementKind;
  /** Its name (the mounted content source's). */
  name: string;
  /** Where it is read from (a folder of the app's, or a .vpk or folder elsewhere). */
  root: string;
  /** The weapons it has a model for (their names); a Stat Clock replacement goes on any weapon a Strange counter goes on. */
  weapons: string[];
  /** Whether it was imported (it can be taken away here); else found by itself (tf/custom). */
  removable: boolean;
  /** Whether it is one of the app's folders (renamed and edited in place); else it is made one first. */
  editable: boolean;
}

/** One model of a replacement, as Edit lists it: the game's path it is at, what it is for, and whether the replacement has its own. */
export interface ReplacementModel { target: string; label: string; own: boolean }

export interface AttachmentImporterHost {
  list(): Promise<Replacement[]>;
  /** Asks for a .vpk or .zip and imports it; what to say, and the replacement it brought (null: none). */
  importFile(): Promise<{ message: string; name: string | null } | null>;
  /** Deletes an imported one (asking first): its folder, when it is one of the app's; else it is no longer read. Whether it was. */
  remove(root: string, name: string): Promise<boolean>;
  /** Puts it on the selected character's held weapon; what to say when it cannot. */
  tryOn(kind: ReplacementKind, name: string): Promise<string | null>;
  /** Renames it (making it one of the app's folders first); its name now. */
  rename(root: string, name: string): Promise<string>;
  /** Makes it one of the app's folders (an import of before was read where it was), to edit; its root now. */
  makeEditable(root: string): Promise<string>;
  /** Its models, one per weapon (a Festivizer replacement) or the one (a Stat Clock replacement). */
  models(kind: ReplacementKind, name: string): Promise<ReplacementModel[]>;
  /** Sets one model: asks for a .mdl (with its .vvd and .vtx beside it), or (`clear`) takes it out, the game's back in its place. */
  setModel(root: string, target: string, clear: boolean): Promise<string | null>;
  /** Holds the weapon a model is for, with the replacement on. */
  previewModel(kind: ReplacementKind, name: string, target: string): Promise<void>;
  reveal?(path: string): void;
  /** The weapons a Festivizer goes on (one item of each, with the classes that hold it), and the selected character's held one's id. */
  weapons(): Promise<{ id: number; name: string; classes: string[] }[]>;
  heldId(): number | null;
  /** The replacement of a kind on the held weapon, or null. */
  heldType(kind: ReplacementKind): string | null;
  previewOn(id: number, gameClass?: string): Promise<void>;
  classIcon(gameClass: string): string;
  /** Looks through the character's eyes with the held weapon brought up in its inspect (on), or puts the view back (off). */
  inspect(on: boolean): void;
}

type Child = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string; title?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) if (c) el.append(c);
  return el;
}

const KIND_LABEL: Record<ReplacementKind, string> = { festivizer: "Festivizer", statclock: "Stat Clock", weapon: "Weapon" };

export function createAttachmentImporterUi(host: AttachmentImporterHost) {
  const element = h("div", { className: "cmpWarPaint cmpTaunt cmpAttach" });
  let list: Replacement[] = [];
  let status = "";
  let statusError = false;
  let busy = false;
  let active = false;
  let weaponList: { id: number; name: string; classes: string[] }[] = [];
  let inspecting = false;
  /** The one open in Edit, its models, and the one being renamed. */
  let editing: { kind: ReplacementKind; name: string } | null = null;
  let editModels: ReplacementModel[] = [];
  let renaming: string | null = null;

  const say = (text: string, error = false) => { status = text; statusError = error; render(); };
  const key = (r: { kind: ReplacementKind; name: string }) => `${r.kind}:${r.name}`;

  async function reload() {
    [list, weaponList] = await Promise.all([host.list(), weaponList.length ? Promise.resolve(weaponList) : host.weapons()]);
    if (editing && !list.some((r) => key(r) === key(editing!))) editing = null;
    if (editing) editModels = await host.models(editing.kind, editing.name);
    render();
  }

  async function run(what: () => Promise<void>) {
    if (busy) return;
    busy = true;
    render();
    try { await what(); } catch (err) { busy = false; say(String(err), true); return; }
    busy = false;
    render();
  }

  /** Holds another weapon; what was on the one held before goes on it too, when it has a model for it. */
  async function switchTo(id: number, gameClass: string) {
    const festive = host.heldType("festivizer"), clock = host.heldType("statclock"), weapon = host.heldType("weapon");
    await host.previewOn(id, gameClass);
    if (weapon) await host.tryOn("weapon", weapon);
    if (festive) await host.tryOn("festivizer", festive);
    if (clock) await host.tryOn("statclock", clock);
    render();
  }

  /** "Preview on", as the War Paint side has it, and Inspect. */
  function previewOnRow(): HTMLElement {
    const held = host.heldId();
    const covered = (name: string) => list.filter((f) => f.kind !== "statclock" && f.weapons.includes(name)).length;
    const CLASS_ORDER = ["scout", "soldier", "pyro", "demoman", "heavy", "engineer", "medic", "sniper", "spy"];
    const title = (c: string) => c[0].toUpperCase() + c.slice(1);
    const groups: MenuItem[] = [];
    for (const c of CLASS_ORDER) {
      const own = weaponList.filter((w) => w.classes.includes(c));
      if (!own.length) continue;
      groups.push({ label: title(c), image: host.classIcon(c) || undefined, icon: host.classIcon(c) ? undefined : "userRound", hint: String(own.length),
        children: own.map((w) => { const n = covered(w.name); return { label: w.name, hint: n ? `${n} replacement${n === 1 ? "" : "s"}` : undefined, checked: held === w.id, run: () => void switchTo(w.id, c) }; }) });
    }
    const weapon = weaponList.find((w) => w.id === held);
    const heldClass = weapon?.classes.length === 1 ? weapon.classes[0] : null;
    const button = h("button", { className: "wpWeaponPick", type: "button", title: "The weapon to preview on" });
    if (heldClass && host.classIcon(heldClass)) button.append(h("img", { src: host.classIcon(heldClass), alt: "", draggable: false }));
    button.append(h("span", { textContent: weapon?.name ?? "Choose a weapon…" }), h("span", { className: "wpCaret", textContent: "▾" }));
    button.onclick = () => openMenu(button, groups);
    const inspectBtn = h("button", { textContent: inspecting ? "Stop inspecting" : "Inspect", className: inspecting ? "on" : "", title: "Inspect the weapon, as in the game", disabled: held === null });
    inspectBtn.onclick = () => { inspecting = !inspecting; host.inspect(inspecting); render(); };
    return h("div", { className: "cmpRow" }, h("label", { textContent: "Preview on" }), button, inspectBtn);
  }

  /** Edit: its models, each set from a .mdl or put back to the game's. */
  function editView(r: Replacement): HTMLElement {
    const rows = editModels.map((m) => {
      const preview = h("button", { textContent: "Preview", title: "Hold the weapon it is for, with this on", disabled: busy });
      preview.onclick = () => void run(async () => { await host.previewModel(r.kind, r.name, m.target); });
      const set = h("button", { textContent: m.own ? "Replace…" : "Set model…", title: "A .mdl (with its .vvd and .vtx beside it) for this", disabled: busy });
      set.onclick = () => void run(async () => { const done = await host.setModel(r.root, m.target, false); if (done) { await reload(); say(done); } });
      const clear = h("button", { textContent: "Use game's", title: "Take its own out: the game's in its place", disabled: busy || !m.own });
      clear.onclick = () => void run(async () => { const done = await host.setModel(r.root, m.target, true); await reload(); if (done) say(done); });
      return h("div", { className: "wpRow tiRow" },
        h("div", { className: "wpRowText", title: m.target }, h("span", { className: "wpRowName", textContent: m.label }), h("span", { className: "dim tiRowSub", textContent: m.own ? "its own" : "the game's" })),
        preview, set, clear);
    });
    return h("div", { className: "cmpSection" },
      h("div", { className: "cmpHead", textContent: `Editing ${r.name}` }),
      rows.length ? h("div", { className: "wpList" }, ...rows) : h("div", { className: "dim hint", textContent: "No models." }));
  }

  function render() {
    const importBtn = h("button", { className: "primary", textContent: "Import…", title: "Import a Festivizer, Stat Clock or weapon replacement (.vpk or .zip)", disabled: busy });
    importBtn.onclick = () => void run(async () => {
      const r = await host.importFile();
      if (!r) return;
      await reload();
      say(r.message, !r.name);
    });
    const rows = list.map((f) => {
      const worn = host.heldType(f.kind) === f.name;
      const on = h("button", { textContent: worn ? "On" : "Put on", className: worn ? "on" : "", title: "Put it on the held weapon (and each weapon picked in Preview on)", disabled: busy || worn });
      on.onclick = () => void run(async () => { const why = await host.tryOn(f.kind, f.name); say(why ?? `${f.name} is on the held weapon.`, !!why); });
      const open = !!editing && key(editing) === key(f);
      const edit = h("button", { textContent: open ? "Done" : "Edit", className: open ? "on" : "", title: "Set its models one at a time", disabled: busy });
      edit.onclick = () => void run(async () => {
        if (open) { editing = null; return; }
        let name = f.name;
        if (!f.editable) {
          const root = await host.makeEditable(f.root);
          await reload();
          name = list.find((x) => x.root === root && x.kind === f.kind)?.name ?? name;
        }
        editing = { kind: f.kind, name };
        editModels = await host.models(f.kind, name);
        say("");
      });
      const rename = h("button", { textContent: "Rename", title: "Give it another name", disabled: busy });
      rename.onclick = () => { renaming = key(f); render(); };
      const more: Child[] = [on, edit, rename];
      if (host.reveal && f.root) { const b = h("button", { textContent: "Show", title: "Show where it is read from" }); b.onclick = () => host.reveal!(f.root); more.push(b); }
      if (f.removable) {
        const remove = h("button", { className: "danger", textContent: "Delete", title: f.editable ? "Delete it (its folder in the app's folder)" : "Stop reading it", disabled: busy });
        remove.onclick = () => void run(async () => { if (!(await host.remove(f.root, f.name))) return; if (open) editing = null; await reload(); say(`Deleted ${f.name}.`); });
        more.push(remove);
      }
      const shown = f.kind === "statclock" ? "any weapon a Strange counter goes on" : `${f.weapons.length} weapon${f.weapons.length === 1 ? "" : "s"}: ${f.weapons.slice(0, 6).join(", ")}${f.weapons.length > 6 ? `, and ${f.weapons.length - 6} more` : ""}`;
      let nameEl: HTMLElement = h("span", { className: "wpRowName", textContent: f.name });
      if (renaming === key(f)) {
        const input = h("input", { className: "text", type: "text", value: f.name, spellcheck: false });
        let done = false;
        const commit = () => {
          if (done) return;
          done = true;
          renaming = null;
          const name = input.value.trim();
          if (!name || name === f.name) { render(); return; }
          void run(async () => {
            const now = await host.rename(f.root, name);
            if (open) editing = { kind: f.kind, name: now };
            await reload();
            say(`Renamed to ${now}.`);
          });
        };
        input.onkeydown = (ev) => { if (ev.key === "Enter") commit(); else if (ev.key === "Escape") { done = true; renaming = null; render(); } };
        input.onblur = commit;
        nameEl = input;
        queueMicrotask(() => { input.focus(); input.select(); });
      }
      const text = h("div", { className: "wpRowText", title: f.weapons.join("\n") }, nameEl,
        h("span", { className: "dim tiRowSub", textContent: `${KIND_LABEL[f.kind]} · ${shown}${f.removable ? "" : " · tf/custom"}` }));
      return h("div", { className: "wpRow tiRow" }, text, ...more);
    });
    const box = h("details", { className: "wpBox", open: true },
      h("summary", { className: "wpBoxHead" }, h("span", { className: "wpBoxTitle", textContent: "Your attachments" }), h("span", { className: "wpBoxCount", textContent: String(list.length) }), h("span", { className: "wpButtons" }, importBtn)),
      h("div", { className: "wpBoxBody" },
        h("div", { className: "dim hint", textContent: "Festivizer, Stat Clock and weapon replacements. Each shows under Attachment in the held weapon's options." }),
        rows.length ? h("div", { className: "wpList" }, ...rows) : h("div", { className: "dim hint", textContent: "None yet." })));
    const shownEdit = editing ? list.find((r) => key(r) === key(editing!)) : undefined;
    element.replaceChildren(previewOnRow(), box);
    if (shownEdit) element.append(editView(shownEdit));
    if (status) element.append(h("div", { className: statusError ? "cmpError" : "dim hint", textContent: status }));
  }

  return {
    element,
    async show() { active = true; render(); await reload().catch((e) => say(String(e), true)); },
    hide() { active = false; if (inspecting) { inspecting = false; host.inspect(false); } },
    render,
    refresh() { if (active) void reload().catch(() => {}); },
  };
}
