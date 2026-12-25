/**
 * The Attachment side of the compiler: Festivizer replacements (a mod with models of its own at the game's Festivizer model paths: barbed
 * wire in place of the string of lights). Imported here, each is offered under Attachment in the held weapon's options, beside the
 * Festivizer, for the weapons it has a model for.
 */

/** A Festivizer replacement, as the list shows it. */
export interface FestiveReplacement {
  /** Its name (the mounted content source's). */
  name: string;
  /** Where it is read from (a .vpk or a folder). */
  root: string;
  /** The weapons it has a model for (their names). */
  weapons: string[];
  /** Whether it was imported (it can be taken away here); else found by itself (tf/custom). */
  removable: boolean;
}

export interface AttachmentImporterHost {
  list(): Promise<FestiveReplacement[]>;
  /** Asks for a .vpk and imports it; what to say, and the replacement it brought (null: none). */
  importFile(): Promise<{ message: string; name: string | null } | null>;
  /** Takes an imported one away (it is no longer read; the file stays where it is). */
  remove(root: string): Promise<void>;
  /** Festivizes the selected character's held weapon with it; what to say when it cannot. */
  tryOn(name: string): Promise<string | null>;
  reveal?(path: string): void;
  /** The weapons a Festivizer goes on (one item of each, with the classes that hold it), and the selected character's held one's id. */
  weapons(): Promise<{ id: number; name: string; classes: string[] }[]>;
  heldId(): number | null;
  /** The Festivizer replacement on the held weapon, or null. */
  heldType(): string | null;
  /** Gives the selected character that weapon to hold (switching to a class that holds it when its own can't). */
  previewOn(id: number, gameClass?: string): Promise<void>;
  /** A class's icon (its scoreboard icon's URL), or "". */
  classIcon(gameClass: string): string;
  /** Looks through the character's eyes with the held weapon brought up in its inspect (on), or puts the view back (off). */
  inspect(on: boolean): void;
}

import { openMenu, type MenuItem } from "../viewer/popMenu";

type Child = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string; title?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) if (c) el.append(c);
  return el;
}

export function createAttachmentImporterUi(host: AttachmentImporterHost) {
  const element = h("div", { className: "cmpWarPaint cmpTaunt cmpAttach" });
  let list: FestiveReplacement[] = [];
  let status = "";
  let statusError = false;
  let busy = false;
  let active = false;
  let weaponList: { id: number; name: string; classes: string[] }[] = [];
  let inspecting = false;

  const say = (text: string, error = false) => { status = text; statusError = error; render(); };

  async function reload() {
    [list, weaponList] = await Promise.all([host.list(), weaponList.length ? Promise.resolve(weaponList) : host.weapons()]);
    render();
  }

  /** Runs one thing at a time, the panel showing it is busy. */
  async function run(what: () => Promise<void>) {
    if (busy) return;
    busy = true;
    render();
    try { await what(); } catch (err) { busy = false; say(String(err), true); return; }
    busy = false;
    render();
  }

  /** Holds another weapon; the replacement on the one held before goes on it too, when it has a model for it. */
  async function switchTo(id: number, gameClass: string) {
    const wearing = host.heldType();
    await host.previewOn(id, gameClass);
    if (wearing) await host.tryOn(wearing);
    render();
  }

  /** "Preview on", as the War Paint side has it: the weapon the character holds, by class; the ones a replacement has a model for marked. */
  function previewOnRow(): HTMLElement {
    const held = host.heldId();
    const covered = (name: string) => list.filter((f) => f.weapons.includes(name)).length;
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
    // (inspecting: the weapon brought up to the eyes and held there, as the War Paint side has it, to see the attachment close)
    const inspectBtn = h("button", { textContent: inspecting ? "Stop inspecting" : "Inspect", className: inspecting ? "on" : "", title: "Inspect the weapon, as in the game", disabled: held === null });
    inspectBtn.onclick = () => { inspecting = !inspecting; host.inspect(inspecting); render(); };
    return h("div", { className: "cmpRow" }, h("label", { textContent: "Preview on" }), button, inspectBtn);
  }

  function render() {
    const importBtn = h("button", { className: "primary", textContent: "Import…", title: "Import a Festivizer replacement mod (.vpk or .zip)", disabled: busy });
    importBtn.onclick = () => void run(async () => {
      const r = await host.importFile();
      if (!r) return;
      await reload();
      say(r.message, !r.name);
    });
    const rows = list.map((f) => {
      const worn = host.heldType() === f.name;
      const on = h("button", { textContent: worn ? "On" : "Put on", className: worn ? "on" : "", title: "Festivize the held weapon with it (and each weapon picked in Preview on)", disabled: busy || worn });
      on.onclick = () => void run(async () => { const why = await host.tryOn(f.name); say(why ?? `${f.name} is on the held weapon.`, !!why); });
      const more: Child[] = [on];
      if (host.reveal) { const b = h("button", { textContent: "Show", title: "Show where it is read from" }); b.onclick = () => host.reveal!(f.root); more.push(b); }
      if (f.removable) {
        const remove = h("button", { textContent: "Remove", title: "Stop reading it (the file stays where it is)", disabled: busy });
        remove.onclick = () => void run(async () => { await host.remove(f.root); await reload(); say(`Removed ${f.name}.`); });
        more.push(remove);
      }
      const shown = f.weapons.slice(0, 6).join(", ") + (f.weapons.length > 6 ? `, and ${f.weapons.length - 6} more` : "");
      const text = h("div", { className: "wpRowText", title: f.weapons.join("\n") },
        h("span", { className: "wpRowName", textContent: f.name }),
        h("span", { className: "dim tiRowSub", textContent: `${f.weapons.length} weapon${f.weapons.length === 1 ? "" : "s"}: ${shown}${f.removable ? "" : " · tf/custom"}` }));
      return h("div", { className: "wpRow tiRow" }, text, ...more);
    });
    const box = h("details", { className: "wpBox", open: true },
      h("summary", { className: "wpBoxHead" }, h("span", { className: "wpBoxTitle", textContent: "Festivizer replacements" }), h("span", { className: "wpBoxCount", textContent: String(list.length) }), h("span", { className: "wpButtons" }, importBtn)),
      h("div", { className: "wpBoxBody" },
        h("div", { className: "dim hint", textContent: "A mod whose models replace the Festivizer's (barbed wire in place of the lights). Each one shows under Attachment in the held weapon's options, beside the Festivizer, for the weapons it has a model for." }),
        rows.length ? h("div", { className: "wpList" }, ...rows) : h("div", { className: "dim hint", textContent: "None yet." })));
    element.replaceChildren(previewOnRow(), box);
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
