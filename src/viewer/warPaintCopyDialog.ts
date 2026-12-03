import { modal } from "../dock/layoutDialogs";
import type { TextureRole } from "./customWarPaints";

/** A texture of the paint being copied, and what it is swapped for (a file picked now, or the copy's own one kept). */
export interface CopyTexture {
  path: string;
  role: TextureRole;
  /** The copy's own texture for it so far (its file's name), or null: the paint's own. */
  current: string | null;
}

/** What the dialog gives back: the copy's name, and per texture path a file picked (an absolute path), null to go back to the paint's own. */
export interface CopyResult {
  name: string;
  swaps: Map<string, string | null>;
}

const ROLE: Record<TextureRole, string> = { pattern: "Pattern", sticker: "Sticker", "sticker spec": "Sticker shine", mask: "Weapon mask" };

/**
 * Asks how to make (or change) a copy of a war paint: its name, and which of the textures the paint paints the weapon with are swapped
 * for pictures of your own (a .png, .jpg, .tga or .vtf). Resolves with the answer, or null when it was dismissed.
 */
export function askWarPaintCopy(options: {
  title: string;
  base: string;
  name: string;
  textures: CopyTexture[];
  ok: string;
  pick: () => Promise<string | null>;
}): Promise<CopyResult | null> {
  return modal((card, done) => {
    card.classList.add("wpCopy");
    const title = document.createElement("h3");
    title.textContent = options.title;
    const from = document.createElement("p");
    from.className = "dim";
    from.textContent = `A war paint of your own that paints as ${options.base} does, with the textures you pick in place of its own. Equip it from the Custom group of the paint list.`;
    const label = document.createElement("label");
    label.textContent = "Name";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "text";
    input.value = options.name;
    input.maxLength = 60;
    input.spellcheck = false;
    label.append(input);
    const swaps = new Map<string, string | null>();
    const list = document.createElement("div");
    list.className = "wpCopyList";
    if (!options.textures.length) {
      const none = document.createElement("p");
      none.className = "dim";
      none.textContent = "This paint uses no textures on the held weapon.";
      list.append(none);
    }
    for (const t of options.textures) {
      const row = document.createElement("div");
      row.className = "wpCopyRow";
      const what = document.createElement("div");
      what.className = "wpCopyWhat";
      const role = document.createElement("span");
      role.className = "wpCopyRole";
      role.textContent = ROLE[t.role];
      const path = document.createElement("span");
      path.className = "wpCopyPath";
      path.textContent = t.path;
      path.title = t.path;
      what.append(role, path);
      const now = document.createElement("span");
      now.className = "wpCopyNow";
      const replace = document.createElement("button");
      replace.type = "button";
      replace.textContent = "Swap…";
      const revert = document.createElement("button");
      revert.type = "button";
      revert.textContent = "Revert";
      revert.title = "Back to the paint's own texture";
      const sync = () => {
        const picked = swaps.get(t.path);
        const shown = picked === undefined ? t.current : picked === null ? null : picked.split(/[\\/]/).pop()!;
        now.textContent = shown ?? "the paint's own";
        now.classList.toggle("dim", !shown);
        row.classList.toggle("swapped", !!shown);
        revert.disabled = !shown;
      };
      replace.onclick = async () => { const f = await options.pick(); if (f) { swaps.set(t.path, f); sync(); } };
      revert.onclick = () => { swaps.set(t.path, null); sync(); };
      sync();
      row.append(what, now, replace, revert);
      list.append(row);
    }
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "primary";
    ok.textContent = options.ok;
    ok.onclick = () => { if (input.value.trim()) done({ name: input.value.trim(), swaps }); };
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.onclick = () => done(null);
    input.oninput = () => { ok.disabled = !input.value.trim(); };
    input.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); ok.click(); } };
    const row = document.createElement("div");
    row.className = "uiModalButtons";
    row.append(cancel, ok);
    card.append(title, from, label, list, row);
    queueMicrotask(() => input.select());
    return input;
  }).then((v) => (v && typeof v === "object" ? (v as CopyResult) : null));
}
