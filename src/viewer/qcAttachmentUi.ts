/**
 * The QC attachment finder of the Particles panel: finds where an attachment goes on a model (a cosmetic's `smoke` for the Genteel Smoke
 * of a cigar or a pipe), shows it on the character with a particle at it, and writes the `$attachment` line to paste in the model's QC.
 *
 * Pick the model (the class's, or a worn item's), start from one of its attachments or a new one, choose its bone, and place it: in the
 * Location and Rotation fields (the offset in the bone's space and rotate's pitch, yaw and roll), or with a gizmo in the view.
 */
import * as THREE from "three";
import { createTransformFields } from "./transformFields";
import { attachmentLocal, attachmentPlace, parseQcAttachmentLine, qcAttachmentLine, type Vec3 } from "./qcAttachment";

/** A model the finder can place an attachment on: the class's, or a worn item's (its item id). */
export interface QcModel {
  label: string;
  path: string;
  itemId: number | null;
  bones: string[];
  /** Its bones' bind pose in the model's own space (Source axes): for a pasted line's `absolute` offset. */
  bind?: () => THREE.Matrix4[];
}

/** Where the attachment is, and what to show there (see Viewer.setAttachmentProbe). */
export interface QcProbe {
  model: QcModel;
  bone: number;
  position: Vec3;
  rotation: Vec3;
  gizmo: boolean;
  system: string | null;
}

export interface QcHost {
  /** The character whose models are listed (null: none selected), its name, and its models. */
  target(): { key: string; title: string; models: QcModel[] } | null;
  /** A model's attachments (its bone by index). */
  attachments(path: string): Promise<{ name: string; bone: number; local: THREE.Matrix4 }[]>;
  /** The game's particle systems, by name. */
  particleSystems(): Promise<[string, string][]>;
  /** Shows the attachment on the character (null: nothing), with a gizmo and a particle if asked. */
  probe(probe: QcProbe | null): void;
}

const LINES_KEY = "tf2workbench.qcAttachmentLines";
const OPEN_KEY = "tf2workbench.qcAttachmentOpen";

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {}, ...children: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) if (c !== null) el.append(c);
  return el;
}

export function createQcAttachmentFinder(host: QcHost) {
  const load = (key: string, fallback: string) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
  const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not kept */ } };

  let targetKey = "";
  let models: QcModel[] = [];
  let model: QcModel | null = null;
  let attachments: { name: string; bone: number; local: THREE.Matrix4 }[] = [];
  let position: Vec3 = [0, 0, 0];
  let rotation: Vec3 = [0, 0, 0];
  let gizmo = false;
  let showParticle = true;
  let token = 0;

  const box = h("details", { className: "particleSection qcFinder", open: load(OPEN_KEY, "0") === "1" });
  const summary = h("summary", { className: "qcHead" }, h("span", { className: "qcTitle", textContent: "QC attachment finder" }), h("span", { className: "dim", textContent: "Place an $attachment" }));
  const who = h("div", { className: "dim hint" });
  const modelSel = h("select", { title: "The model the attachment is for: the class's, or a worn item's" });
  const existing = h("select", { title: "Start from one of the model's own attachments, or a new one" });
  const name = h("input", { className: "text", placeholder: "smoke", spellcheck: false, value: "smoke", title: "The attachment's name (an item's attached particle names it: the Genteel Smoke's is smoke)" });
  const boneSel = h("select", { title: "The bone it rides" });
  const fields = createTransformFields({
    position: (v) => { position = v; changed(); },
    rotation: (v) => { rotation = v; changed(); },
  }, { positionLabel: "Offset", positionTitle: "From the bone (Source units, the bone's axes)", rotationLabel: "Rotate (°)", rotationAxes: ["P", "Y", "R"], rotationTitle: "rotate's pitch, yaw and roll (degrees)", columns: ["position", "rotation"], speed: { position: 0.1 } });
  const move = h("button", { type: "button", textContent: "Move in view", title: "Drag it with a gizmo in the view (the animation holds still while you drag)" });
  const reset = h("button", { type: "button", textContent: "Reset", title: "Back to the bone itself" });
  const system = h("input", { className: "text", value: "drg_pipe_smoke", spellcheck: false, placeholder: "Particle system", title: "The particle shown at it (drg_pipe_smoke: the Genteel Smoke)" });
  system.setAttribute("list", "qcParticleNames");
  const show = h("input", { type: "checkbox", checked: showParticle });
  const line = h("textarea", { className: "text qcLine", spellcheck: false, rows: 3, title: "The line to put in the model's QC. Paste a $attachment line here (yours, or another tool's) to load it" });
  const copyLine = h("button", { type: "button", textContent: "Copy" });
  const add = h("button", { type: "button", textContent: "Add to list" });
  const list = h("textarea", { className: "text qcList", rows: 4, spellcheck: false, placeholder: "Lines added here, to copy together", value: load(LINES_KEY, ""), title: "Lines added here, to copy together. Double-click a line to load it into the finder (and see it on the character)" });
  const copyAll = h("button", { type: "button", textContent: "Copy list" });
  const clear = h("button", { type: "button", textContent: "Clear" });
  const status = h("div", { className: "dim hint", role: "status" });

  const row = (label: string, control: HTMLElement) => h("label", { className: "qcRow" }, h("span", { textContent: label }), control);
  box.append(summary, h("div", { className: "qcBody" },
    who,
    row("Model", modelSel),
    row("Start from", existing),
    row("Name", name),
    row("Bone", boneSel),
    fields.el,
    h("div", { className: "row2" }, move, reset),
    h("div", { className: "qcRow qcParticle" }, h("span", { textContent: "Particle" }), system, h("label", { className: "check", title: "Show the particle at the attachment" }, show, " Show")),
    h("div", { className: "qcRow qcOut" }, h("span", { textContent: "QC" }), line, copyLine),
    h("div", { className: "row2" }, add, h("span")),
    list,
    h("div", { className: "row2" }, copyAll, clear),
    status));

  const say = (text: string) => { status.textContent = text; };
  const boneName = () => (model && boneSel.value !== "" ? model.bones[Number(boneSel.value)] ?? "" : "");
  function writeLine() {
    const bone = boneName();
    line.value = name.value.trim() && bone ? qcAttachmentLine(name.value, bone, position, rotation) : "";
    copyLine.disabled = add.disabled = !line.value;
  }
  /** The attachment on the character now: shown, with its gizmo and particle (only while the box is open). */
  function probe() {
    const bone = boneSel.value === "" ? -1 : Number(boneSel.value);
    if (!box.open || !model || bone < 0) { host.probe(null); return; }
    host.probe({ model, bone, position, rotation, gizmo, system: showParticle && system.value.trim() ? system.value.trim() : null });
  }
  function changed() { writeLine(); probe(); }
  function showFields() { fields.set({ position, rotation, scale: null }); }
  function showMove() { move.classList.toggle("on", gizmo); move.textContent = gizmo ? "Done" : "Move in view"; }

  async function pickModel() {
    model = models[Number(modelSel.value)] ?? null;
    const mine = ++token;
    boneSel.replaceChildren(...(model?.bones ?? []).map((b, i) => new Option(b, String(i))).sort((a, b) => a.text.localeCompare(b.text)));
    // (the head's bone first: where a cigar or a pipe goes)
    const head = model?.bones.findIndex((b) => /head/i.test(b)) ?? -1;
    if (head >= 0) boneSel.value = String(head);
    existing.replaceChildren(new Option("A new attachment", ""));
    attachments = [];
    if (model) {
      const found = await host.attachments(model.path).catch(() => []);
      if (mine !== token) return;
      attachments = found.slice().sort((a, b) => a.name.localeCompare(b.name));
      existing.append(...attachments.map((a, i) => new Option(`${a.name} (${model!.bones[a.bone] ?? `bone ${a.bone}`})`, String(i))));
    }
    changed();
  }
  function pickExisting() {
    const a = attachments[Number(existing.value)];
    if (!a || existing.value === "") return;
    name.value = a.name;
    boneSel.value = String(a.bone);
    const place = attachmentPlace(a.local);
    position = place.position.map((n) => +n.toFixed(3)) as Vec3;
    rotation = place.rotation.map((n) => +n.toFixed(2)) as Vec3;
    showFields();
    changed();
  }

  /** A `$attachment` line pasted or typed in the QC box: its name, bone, offset and rotation loaded (the box keeps the text as typed). */
  function readLine(text = line.value) {
    const parsed = parseQcAttachmentLine(text);
    if (!parsed) { if (text.trim()) say("Not a $attachment line: $attachment \"name\" \"bone\" x y z [rotate pitch yaw roll]"); return; }
    if (!model) return;
    const bone = model.bones.findIndex((b) => b.toLowerCase() === parsed.bone.toLowerCase());
    if (bone < 0) { say(`This model has no bone "${parsed.bone}".`); return; }
    name.value = parsed.name;
    boneSel.value = String(bone);
    let p = parsed.position, r = parsed.rotation;
    // (absolute: the offset and turn are in the model's space; studiomdl puts them in the bone's, from its bind pose)
    const bind = parsed.absolute ? model.bind?.()[bone] : undefined;
    if (bind) {
      const place = attachmentPlace(bind.clone().invert().multiply(attachmentLocal(p, r)));
      p = place.position.map((n) => +n.toFixed(2)) as Vec3;
      r = place.rotation.map((n) => +n.toFixed(2)) as Vec3;
    }
    position = p;
    rotation = r;
    showFields();
    probe();
    copyLine.disabled = add.disabled = false;
    say(parsed.absolute ? (bind ? "Loaded (absolute: its offset is now the bone's)." : "Loaded, but its absolute offset could not be put in the bone's space.")
      : parsed.worldAlign ? "Loaded (world_align is not shown: it is placed as a plain attachment)." : "Loaded.");
  }
  line.oninput = () => readLine();
  // (once left, the box shows the line as the finder writes it)
  line.onblur = () => { if (parseQcAttachmentLine(line.value)) writeLine(); };

  modelSel.onchange = () => void pickModel();
  existing.onchange = pickExisting;
  name.oninput = writeLine;
  boneSel.onchange = changed;
  move.onclick = () => { gizmo = !gizmo; showMove(); probe(); };
  reset.onclick = () => { position = [0, 0, 0]; rotation = [0, 0, 0]; showFields(); changed(); };
  system.onchange = () => { system.value = system.value.trim(); probe(); };
  show.onchange = () => { showParticle = show.checked; probe(); };
  const copy = async (text: string) => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); say("Copied."); } catch { say("Could not copy: select the text and copy it."); }
  };
  copyLine.onclick = () => void copy(line.value);
  add.onclick = () => {
    if (!line.value) return;
    list.value = list.value.trim() ? `${list.value.trimEnd()}\n${line.value}` : line.value;
    keep(LINES_KEY, list.value);
  };
  list.oninput = () => keep(LINES_KEY, list.value);
  // (a line of the list double-clicked is loaded: the finder shows what it says)
  list.ondblclick = () => {
    const at = list.selectionStart, text = list.value;
    const start = text.lastIndexOf("\n", at - 1) + 1, end = text.indexOf("\n", at);
    const picked = text.slice(start, end < 0 ? text.length : end);
    if (!parseQcAttachmentLine(picked)) return;
    line.value = picked;
    readLine(picked);
  };
  copyAll.onclick = () => void copy(list.value.trim());
  clear.onclick = () => { list.value = ""; keep(LINES_KEY, ""); };
  box.ontoggle = () => {
    keep(OPEN_KEY, box.open ? "1" : "0");
    if (box.open) { loadNames(); sync(); }
    else { gizmo = false; showMove(); }
    probe();
  };

  let namesAsked = false;
  function loadNames() {
    if (namesAsked) return;
    namesAsked = true;
    void host.particleSystems().then((names) => {
      let dl = document.getElementById("qcParticleNames") as HTMLDataListElement | null;
      if (!dl) { dl = h("datalist", { id: "qcParticleNames" }); document.body.append(dl); }
      dl.replaceChildren(...names.map(([n]) => h("option", { value: n })));
    }).catch(() => { namesAsked = false; });
  }

  /** Follows the selection: its models listed again when it is another character, or its items changed. */
  function sync() {
    const target = host.target();
    who.textContent = target ? `On ${target.title}` : "Select a character to place an attachment on.";
    const key = target ? `${target.key}|${target.models.map((m) => m.path).join(",")}` : "";
    if (key === targetKey) return;
    targetKey = key;
    const was = model?.path;
    models = target?.models ?? [];
    modelSel.replaceChildren(...models.map((m, i) => new Option(m.label, String(i))));
    const again = models.findIndex((m) => m.path === was);
    if (again >= 0) modelSel.value = String(again);
    modelSel.disabled = !models.length;
    if (!target) { gizmo = false; showMove(); }
    void pickModel();
  }

  /** The gizmo moved it: its fields follow. */
  function moved(p: Vec3, r: Vec3) {
    position = p.map((n) => +n.toFixed(2)) as Vec3;
    rotation = r.map((n) => +n.toFixed(2)) as Vec3;
    showFields();
    writeLine();
  }

  showFields();
  showMove();
  writeLine();
  if (box.open) loadNames();
  return { element: box, sync, moved };
}
