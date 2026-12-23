import type { Settings } from "./api";
import { attachNumberDrag } from "./viewer/numberDrag";
import { clearTauntCache, openReleasePage, tauntCachePath } from "./api";
import { appVersion, checkForUpdates, RELEASES_PAGE } from "./updates";
import { loadSettings, onSettingsChange, settings as currentSettings, updateSetting, updateSettings } from "./settingsStore";
import { DEFAULT_ACCENT, DEFAULT_BASE, normaliseAccent, normaliseBase } from "./theme";
import { SYSTEM_FONT, UI_FONTS } from "./uiFont";
import { addSystemFonts } from "./systemFonts";
import { templateSettings, UI_TEMPLATES } from "./uiTemplate";
import { createHotkeysSection } from "./hotkeysUi";
import { HIT_SOUND_NAMES, hitSoundEntry, startSoundEntry } from "./viewer/surfaces";
import { createRigSettings } from "./rig/rigSettings";
import { buildContentSources } from "./contentSources";

/** Colours to start from in the interface colour rows (any colour can still be picked). */
const ACCENT_PRESETS = ["#e08a3c", "#e0b03c", "#58b368", "#38b6c4", "#4f8fe8", "#9b6be0", "#e06a9c", "#e0584c"];
const BASE_PRESETS = ["#222226", "#20252c", "#1c2a2a", "#262224", "#161618", "#2e2e34"];

type BoolKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

/** The sections of the tab, in the order of its list. */
const SECTIONS = [
  { id: "general", label: "General" },
  { id: "play", label: "Play mode" },
  { id: "content", label: "Game content" },
  { id: "interface", label: "Interface" },
  { id: "viewport", label: "Viewport" },
  { id: "hotkeys", label: "Hotkeys" },
  { id: "rigs", label: "Rigs" },
  { id: "storage", label: "Storage" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
const SECTION_KEY = "tf2workbench.settingsSection";

/** One boolean setting shown in the Settings tab. Add an entry here (and a field in settings.rs) for a new toggle. */
interface ToggleDef {
  key: BoolKey;
  section: SectionId;
  label: string;
  description: string;
  /** The setting is only read when the app starts, so changing it asks for a restart. */
  needsRestart: boolean;
}

const TOGGLES: ToggleDef[] = [
  { key: "restoreLastScene", section: "general", label: "Restore the last scene at start", description: "Opens the viewer with the characters, loadouts, camera and lights you left it with. Off: always start with a single Soldier.", needsRestart: false },
  { key: "confirmCloseScene", section: "general", label: "Ask before closing a scene", description: "The x on a scene tab asks first, so a scene is not closed by mistake. The prompt can turn this off too.", needsRestart: false },
  { key: "customOverrides", section: "general", label: "Custom folder overrides game files", description: "Lets what is in tf/custom (addon folders such as my_custom_stuff, and .vpk files) replace the game's own models, animations, textures and materials, as the game loads them. Off: the game's files are used, and tf/custom only adds what the game lacks. What is already loaded changes once it is loaded again (a class or weapon picked again).", needsRestart: false },
  { key: "allowOverlappingCosmetics", section: "general", label: "Allow overlapping cosmetics", description: "Equipping a cosmetic replaces the ones in the same equip region, as in the game. On: keep them all and wear several hats at once.", needsRestart: false },
  { key: "pasteInPlace", section: "general", label: "Paste characters in place", description: "A pasted character lands on the one it was copied from, with the same position, rotation and scale, as pasted lights do. Off: it gets a free spot in the row instead.", needsRestart: false },
  { key: "pauseInCompiler", section: "general", label: "Pause animations in the compiler", description: "Entering the compiler pauses every character, so the item holds still while you work on it. Going back to the viewer plays again what was playing.", needsRestart: false },
  { key: "autoWeaponAnimation", section: "general", label: "Switch animation when picking a weapon", description: "Picking a weapon plays its idle pose (stand_primary, stand_secondary, ...) so the character holds it properly. Off: keep the animation that is selected.", needsRestart: false },
  { key: "autoStockWeapon", section: "general", label: "Hold a weapon for weapon animations", description: "Picking a weapon animation (stand_PRIMARY, run_MELEE_ALLCLASS, a competitive pose) with empty hands holds a weapon that plays it: the class's stock one, or one of its animation set. The next animation picked swaps it or puts it away; a weapon you pick yourself is never touched.", needsRestart: false },
  { key: "hideRobotItems", section: "general", label: "Hide robot-only items", description: "Leaves out of the Cosmetics and Weapons lists the items made for the Mann vs. Machine robots that players can't get (Scoutbot Armor, Scoutbot Hat, the gate bots' lights, the Deflector, the MvM copy of the Gloves of Running Urgently). Worn or held ones stay on.", needsRestart: false },
  { key: "playWeaponReports", section: "play", label: "Weapon reports", description: "Shows, over the view and in the status line, why a weapon does not fire and what happened to its rockets, grenades and other projectiles. For finding out what is wrong; off hides them.", needsRestart: false },
  { key: "playHitReactions", section: "play", label: "Hit reactions", description: "Explosions gib other characters; bullet hits turn them into ragdolls. Off restores affected characters. Characters reset when a new Play session starts.", needsRestart: false },
  { key: "playFacingArrow", section: "play", label: "Facing arrow", description: "Draws an arrow on the floor in front of the player in Play mode, showing which way he faces, while the view is a still one (not behind him or in his eyes).", needsRestart: false },
  { key: "playHideGameUi", section: "play", label: "Hide game UI", description: "Hides the game's own HUD over the view in Play mode: the crosshair, and the sniper scope and its charge meter (as cl_drawhud 0).", needsRestart: false },
  { key: "playSniperBell", section: "play", label: "Sniper full-charge bell", description: "Rings when a sniper rifle is fully charged, as the game's tf_sniper_fullcharge_bell 1 (off by default in the game).", needsRestart: false },
  { key: "playViewPunch", section: "play", label: "Weapon view kick", description: "Firing a weapon kicks the view up and it springs back, as in the game (the shotguns, Scattergun, grenade and sticky launchers, flare guns...: each weapon script's PunchAngle; rocket launchers and the like don't kick).", needsRestart: false },
  { key: "playClickRespawn", section: "play", label: "Click to respawn", description: "Dead in Play mode, a left click brings you back at once (on a map at one of your team's spawn points), as in Garry's Mod; the respawn time still brings you back by itself unless Keep player dead is on.", needsRestart: false },
  { key: "playKeepPlayerDead", section: "play", label: "Keep player dead", description: "You stay dead when killed in Play mode, watching your body from the death camera, until you click to respawn (with Click to respawn on) or leave Play mode.", needsRestart: false },
  { key: "playKeepBotsDead", section: "play", label: "Keep bots dead", description: "Bots (every character but the one you play) killed in Play mode stay dead: they do not come back, and are still dead when you enter Play mode again. Reset damage brings them back.", needsRestart: false },
  { key: "playFriendlyFire", section: "play", label: "Friendly fire", description: "Lets your attacks hurt and kill teammates, as the game's mp_friendlyfire 1. Off: they pass through teammates and only hurt the other team.", needsRestart: false },
  { key: "playHitSounds", section: "play", label: "Hit sounds", description: "Plays the game's hit sound (tf_dingalingaling) each time the player hurts another character, as loud and as high as the game's defaults.", needsRestart: false },
  { key: "playKillSounds", section: "play", label: "Kill sounds", description: "Plays the game's kill sound (tf_dingalingaling_lasthit) when the player's hit kills a character, in place of the hit sound.", needsRestart: false },
  { key: "spellPaints", section: "general", label: "Halloween spells", description: "Offers the Halloween spells: the spell paints in the paint picker (Die Job, Chromatic Corruption, Putrescent Pigmentation, Spectral Spectrum, Sinister Staining), whose colour moves as in the game; on weapons, Pumpkin Bombs (rockets, grenades and stickybombs), Halloween Fire (flamethrowers) and Exorcism; on cosmetics, the footprints and Voices From Below. Scenes that already use one still show it.", needsRestart: false },
  { key: "itemTooltips", section: "interface", label: "Item tooltips", description: "Pointing at an item in the browsers shows its name in its quality's colour, level and type, paint and description, as the game's backpack does. Off: the plain hover text. With the Team Fortress 2 style, it is drawn in the game's panel.", needsRestart: false },
  { key: "matchHlmvColors", section: "interface", label: "Match hlmv.exe colours", description: "Turns off the web view's colour management so saturated colours reach the screen unconverted, as hlmv.exe draws them. Removes the orange cast on pure reds on wide-gamut displays; the interface gets a little more saturated.", needsRestart: true },
  { key: "cameraSmoothing", section: "viewport", label: "Camera smoothing", description: "Eases the view to where it is sent (focusing, the navigation axes). Off: it jumps there at once.", needsRestart: false },
  { key: "orbitInertia", section: "viewport", label: "Spin with inertia", description: "The view carries on turning for a moment after you let go of a drag, like an elastic band. Off: it turns exactly with the mouse and stops at once.", needsRestart: false },
  { key: "restoreViewportOnCameraExit", section: "viewport", label: "Return to the viewport when leaving a camera", description: "Leaving a camera's view puts the viewport back where it was before you entered it (position, rotation, field of view).", needsRestart: false },
  { key: "studioLightsOnMap", section: "viewport", label: "Studio lights on maps", description: "With a map loaded, the scene's studio lights (the key, fill and rim of the light rig) light the characters and props too, over the map's own light. Off: everything is lit by the map alone, where it stands, as the game lights its models, so what you add matches the map's own props.", needsRestart: false },
  { key: "screenshotTransparent", section: "viewport", label: "Transparent screenshots", description: "Leaves the background and the ground plane out of screenshots of the free view (the ground shadow keeps its soft edge). A shot through a camera follows that camera's Capture background setting.", needsRestart: false },
];

/** Builds the Settings tab into `root`: a list of sections on the left and the rows of the chosen one beside it. Settings are stored as they change. */
export async function createSettingsUi(root: HTMLElement) {
  let settings = await loadSettings();
  /** Values the running app was started with, to know when a restart is pending. */
  const started = { ...settings };

  root.innerHTML = `<div class="settingsPage"><div class="settingsNav" role="navigation" aria-label="Settings sections"></div><div class="settingsPane"></div></div>`;
  const nav = root.querySelector<HTMLElement>(".settingsNav")!;
  const pane = root.querySelector<HTMLElement>(".settingsPane")!;
  const note = document.createElement("div");
  note.className = "settingsNote dim";
  note.setAttribute("role", "status");
  nav.after(note);

  const restartPending = () => TOGGLES.some((t) => t.needsRestart && settings[t.key] !== started[t.key]);
  const refreshNote = () => { note.textContent = restartPending() ? "Close the app and open it again to apply the changed settings." : ""; };
  const failed = (error: unknown) => { note.textContent = `Could not save the settings: ${String(error)}`; };

  /** A row: the name and a line of explanation on the left, the control on the right. */
  function row(label: string, description: string, control: HTMLElement, restart = false): HTMLElement {
    const el = document.createElement("label");
    el.className = "setRow";
    const text = document.createElement("span");
    text.className = "setText";
    const title = document.createElement("b");
    title.textContent = label + (restart ? " (needs restart)" : "");
    const desc = document.createElement("span");
    desc.className = "dim";
    desc.textContent = description;
    text.append(title, desc);
    el.append(text, control);
    return el;
  }
  const group = (title: string, ...rows: HTMLElement[]) => {
    const box = document.createElement("div");
    box.className = "setGroup";
    if (title) {
      const h = document.createElement("h3");
      h.textContent = title;
      box.append(h);
    }
    const card = document.createElement("div");
    card.className = "setCard";
    card.append(...rows);
    box.append(card);
    return box;
  };

  function toggleRow(t: ToggleDef): HTMLElement {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = settings[t.key];
    box.onchange = async () => {
      settings = { ...settings, [t.key]: box.checked };
      try { await updateSetting(t.key, box.checked); } catch (e) { failed(e); return; }
      refreshNote();
    };
    return row(t.label, t.description, box, t.needsRestart);
  }
  const toggles = (section: SectionId) => TOGGLES.filter((t) => t.section === section).map(toggleRow);

  function scrollRow(): HTMLElement {
    const input = document.createElement("input");
    input.type = "number"; input.className = "settingNumber";
    input.min = "0.1"; input.max = "10"; input.step = "0.1";
    input.value = String(settings.scrollStrength);
    input.setAttribute("aria-label", "Scroll strength");
    input.onchange = async () => {
      if (!Number.isFinite(input.valueAsNumber)) { input.value = String(settings.scrollStrength); return; }
      const value = Math.max(.1, Math.min(10, input.valueAsNumber)); input.value = String(value);
      try { await updateSetting("scrollStrength", value); settings = { ...settings, scrollStrength: value }; } catch (error) { failed(error); }
    };
    const el = row("Scroll strength", "Mouse-wheel zoom speed (0.1–10); 1 is the original speed. Applies to free view and camera navigation.", input);
    el.classList.add("scrubRow");
    attachNumberDrag(input, .02, { start() {}, change: value => { input.value = String(+Math.max(.1, Math.min(10, value)).toFixed(1)); }, end() { input.dispatchEvent(new Event("change")); } });
    return el;
  }

  /** A number setting with a scrubbable field. */
  function numberRow(key: "behindDistance" | "behindHeight" | "behindFov" | "firstPersonFov" | "playBotRespawn" | "playRespawn", label: string, description: string, min: number, max: number, step: number, drag: number): HTMLElement {
    const input = document.createElement("input");
    input.type = "number"; input.className = "settingNumber";
    input.min = String(min); input.max = String(max); input.step = String(step);
    const decimals = step < 1 ? String(step).split(".")[1].length : 0;
    const sync = () => { if (document.activeElement !== input) input.value = String(currentSettings()[key]); };
    input.setAttribute("aria-label", label);
    input.onchange = async () => {
      if (!Number.isFinite(input.valueAsNumber)) { input.value = String(settings[key]); return; }
      const value = +Math.max(min, Math.min(max, input.valueAsNumber)).toFixed(decimals); input.value = String(value);
      try { await updateSetting(key, value); settings = { ...settings, [key]: value }; } catch (error) { failed(error); }
    };
    onSettingsChange(sync); sync();
    const el = row(label, description, input);
    el.classList.add("scrubRow");
    attachNumberDrag(input, drag, { start() {}, change: value => { input.value = String(+Math.max(min, Math.min(max, value)).toFixed(decimals)); input.dispatchEvent(new Event("change")); }, end() { input.dispatchEvent(new Event("change")); } });
    return el;
  }
  /** A pick of the game's hit or kill sounds (tf_hud_account.cpp's g_HitSounds, g_LastHitSounds), played when picked. */
  function soundRow(key: "playHitSoundEffect" | "playKillSoundEffect", label: string, description: string): HTMLElement {
    const select = document.createElement("select");
    HIT_SOUND_NAMES.forEach((n, i) => select.add(new Option(n, String(i))));
    const sync = () => { select.value = String(currentSettings()[key] ?? 0); };
    select.onchange = async () => {
      const value = Number(select.value);
      try { await updateSetting(key, value); settings = { ...settings, [key]: value }; } catch (error) { failed(error); }
      void startSoundEntry(hitSoundEntry(key === "playKillSoundEffect", value), () => 0.75).catch(() => {});
    };
    onSettingsChange(sync); sync();
    return row(label, description, select);
  }
  const behindRows = () => [
    numberRow("behindDistance", "Distance", "How far back the third-person camera of a followed character is, in the character's heights (1.8: about as far as TF2's own third person).", .3, 8, .1, .01),
    numberRow("behindHeight", "Vertical offset", "How much higher (or lower, below 0) than the character's spine the third-person camera looks, in units.", -100, 100, 1, .5),
    numberRow("behindFov", "Field of view", "The horizontal field of view of the third-person camera of a followed character, in degrees (TF2's own third person: 90). While you follow in third person, the World field of view slider changes it too.", 10, 120, 1, .2),
    numberRow("firstPersonFov", "First-person field of view", "As the game's fov_desired (90 by default).", 10, 120, 1, .2),
  ];

  function scaleRow(): HTMLElement {
    const select = document.createElement("select");
    select.add(new Option("Auto (fits the screen)", "0"));
    for (const n of [70, 80, 90, 100, 110, 125, 150]) select.add(new Option(`${n}%`, String(n / 100)));
    select.value = String(settings.uiScale);
    select.onchange = async () => {
      settings = { ...settings, uiScale: Number(select.value) };
      try { await updateSetting("uiScale", Number(select.value)); } catch (e) { failed(e); }
    };
    return row("Interface size", "The size of the whole interface. The layout is made for a 1440p screen: Auto draws it at 80% on a 1080p one.", select);
  }

  function fontRow(): HTMLElement {
    const select = document.createElement("select");
    for (const f of UI_FONTS) select.add(new Option(f.label, f.id));
    // then every font installed on the computer, each shown in itself (read the first time the menu is about to open)
    const installed = addSystemFonts(select, (family) => SYSTEM_FONT + family, () => sync());
    const sync = () => {
      const id = currentSettings().uiFont;
      if (id.startsWith(SYSTEM_FONT) && ![...select.options].some((o) => o.value === id)) {
        // (one picked before the list is in, or no longer installed: it stays listed)
        const o = new Option(id.slice(SYSTEM_FONT.length), id);
        installed.prepend(o);
      }
      select.value = [...select.options].some((o) => o.value === id) ? id : "";
    };
    select.onchange = async () => {
      settings = { ...settings, uiFont: select.value };
      try { await updateSetting("uiFont", select.value); } catch (e) { failed(e); }
    };
    onSettingsChange(sync); sync();
    return row("Font", "The fonts the interface is drawn in: its own, Team Fortress 2's as the game uses them (TF2 Build for titles and buttons, TF2 Secondary for the rest, read from your game files), or any font installed on your computer.", select);
  }

  function templateRow(): HTMLElement {
    const select = document.createElement("select");
    for (const t of UI_TEMPLATES) select.add(new Option(t.label, t.id));
    const sync = () => { select.value = UI_TEMPLATES.some((t) => t.id === currentSettings().uiTemplate) ? currentSettings().uiTemplate : ""; };
    select.onchange = async () => {
      const patch = templateSettings(select.value);
      settings = { ...settings, ...patch };
      try { await updateSettings(patch); } catch (e) { failed(e); }
    };
    onSettingsChange(sync); sync();
    return row("Template", "A whole look at once. Team Fortress 2 dresses the interface as the game's menus: tan text on dark brown, the game's orange, its fonts. Picking one also sets the font and the colours below, which can still be changed.", select);
  }

  function screenshotRow(): HTMLElement {
    const select = document.createElement("select");
    for (const n of [1, 2, 4]) select.add(new Option(`${n}×`, String(n)));
    select.value = String(settings.screenshotScale);
    select.onchange = async () => {
      settings = { ...settings, screenshotScale: Number(select.value) };
      try { await updateSetting("screenshotScale", Number(select.value)); } catch (e) { failed(e); }
    };
    return row("Screenshot size", "Relative to the size of the 3D view (very large sizes are capped by the graphics card).", select);
  }

  /** The version this is, and the check for a newer release on GitHub (with a link to it when there is one). */
  function aboutGroup(): HTMLElement {
    const check = document.createElement("button");
    check.type = "button";
    check.textContent = "Check for updates";
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "Open releases page";
    let url = RELEASES_PAGE;
    open.onclick = () => { void openReleasePage(url).catch((error) => { status.textContent = `Could not open the page: ${String(error)}`; }); };
    const status = document.createElement("span");
    status.className = "dim";
    status.setAttribute("role", "status");
    const buttons = document.createElement("div");
    buttons.className = "row2";
    buttons.append(check, open);
    const el = row("Version", "The version of TF2 Workbench you are running. Check for updates asks GitHub for the latest release.", buttons);
    const plain = document.createElement("div"); // (a label would turn a click on the row into a click on the first button)
    plain.className = el.className;
    plain.append(...el.childNodes);
    const version = document.createElement("span");
    version.className = "dim";
    version.textContent = "…";
    plain.querySelector(".setText")!.append(version, status);
    void appVersion().then((v) => { version.textContent = v ? ` TF2 Workbench ${v}. ` : ""; });
    check.onclick = async () => {
      check.disabled = true;
      status.textContent = "Checking…";
      try {
        const result = await checkForUpdates();
        url = result.url;
        status.textContent = result.newer ? `A newer version is out: ${result.latest}. Open the releases page to download it.` : `You have the latest version (${result.latest || result.current}).`;
      } catch (error) { status.textContent = `Could not check for updates: ${error instanceof Error ? error.message : String(error)}`; }
      finally { check.disabled = false; }
    };
    return group("About", plain);
  }

  function cacheGroup(): HTMLElement {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear taunt cache";
    const status = document.createElement("span");
    status.className = "dim";
    status.setAttribute("role", "status");
    const el = row("Taunt disk cache", "Compiled Workshop taunts unused for 30 days are removed when the app starts. Clearing the cache keeps your source ZIPs and scenes; taunts are recompiled when needed.", clear);
    // a label would turn a click anywhere on the row into a click on the button
    const plain = document.createElement("div");
    plain.className = el.className;
    plain.append(...el.childNodes);
    const pathLabel = document.createElement("span");
    pathLabel.className = "dim tauntCachePath";
    pathLabel.textContent = "Loading cache path…";
    plain.querySelector(".setText")!.append(pathLabel, status);
    void tauntCachePath().then((path) => { pathLabel.textContent = path; pathLabel.title = path; }).catch((error) => { pathLabel.textContent = "Cache path unavailable"; pathLabel.title = String(error); });
    clear.onclick = async () => {
      clear.disabled = true;
      status.textContent = "Clearing taunt cache…";
      try {
        const result = await clearTauntCache();
        status.textContent = `Removed ${result.removed} cached entries (${(result.bytes / 1048576).toFixed(1)} MiB).` +
          (result.deferred ? ` ${result.deferred} entries used this session will be removed on the next app start.` : "");
      } catch (error) { status.textContent = `Could not clear taunt cache: ${String(error)}`; }
      finally { clear.disabled = false; }
    };
    return group("", plain);
  }

  const builders: Record<SectionId, () => HTMLElement[]> = {
    general: () => [aboutGroup(), group("", ...toggles("general"))],
    play: () => [group("", ...toggles("play").filter((r) => !/sounds/i.test(r.textContent ?? "")), numberRow("playRespawn", "Player respawn time", "How many seconds you stay dead in Play mode (watching your body from the death camera, as in the game) before you come back: on a map at one of your team's spawn points, else where you fell. Not with Keep player dead. (The game's own times are longer: the death and freeze cam, then a respawn wave.)", 0, 120, 0.5, .05), numberRow("playBotRespawn", "Bot respawn time", "How many seconds a bot (every character but the one you play) killed in Play mode stays dead before it comes back where it was placed. Not with Keep bots dead.", 0, 120, 0.5, .05)), group("Hit and kill sounds", ...toggles("play").filter((r) => /sounds/i.test(r.textContent ?? "")), soundRow("playHitSoundEffect", "Hit sound", "Which of the game's hit sounds (tf_dingalingaling_effect)."), soundRow("playKillSoundEffect", "Kill sound", "Which of the game's kill sounds (tf_dingalingaling_last_effect)."))],
    interface: () => [group("Size", scaleRow()), group("Style", templateRow(), fontRow()), createThemeSection(), group("Display", ...toggles("interface"))],
    viewport: () => [group("Navigation", ...toggles("viewport").slice(0, 3), scrollRow()), group("Third-person camera", ...behindRows()), group("Maps", ...toggles("viewport").slice(3, 4)), group("Screenshots", screenshotRow(), ...toggles("viewport").slice(4))],
    hotkeys: () => [createHotkeysSection()],
    content: () => [group("Content sources", buildContentSources())],
    rigs: () => [createRigSettings()],
    storage: () => [cacheGroup()],
  };

  let active: SectionId = "general";
  try { const saved = localStorage.getItem(SECTION_KEY) as SectionId | null; if (SECTIONS.some((s) => s.id === saved)) active = saved!; } catch { /* no storage: the first section */ }
  const buttons = new Map<SectionId, HTMLButtonElement>();
  /** A section is built the first time it is shown and kept (the ones with colours or keys follow the settings on their own). */
  const built = new Map<SectionId, HTMLElement[]>();
  function show(id: SectionId) {
    active = id;
    try { localStorage.setItem(SECTION_KEY, id); } catch { /* not kept */ }
    for (const [key, b] of buttons) { b.classList.toggle("on", key === id); b.setAttribute("aria-current", key === id ? "page" : "false"); }
    // (the content sources are read again each time they are shown: mounts change outside the page)
    if (id === "content") built.delete(id);
    if (!built.has(id)) built.set(id, builders[id]());
    pane.replaceChildren(...built.get(id)!);
  }
  for (const s of SECTIONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = s.label;
    b.onclick = () => show(s.id);
    buttons.set(s.id, b);
    nav.append(b);
  }
  show(active);
  refreshNote();
  // (another part of the app asks for a section: the props panel's Sources… button opens Game content)
  window.addEventListener("tf2wb-open-settings", (ev) => { const id = (ev as CustomEvent<SectionId>).detail; if (SECTIONS.some((x) => x.id === id)) show(id); });
}

/** The interface colours: the highlight and the base tone, each a row of presets and a colour picker. They apply as they change. */
function createThemeSection(): HTMLElement {
  const section = document.createElement("div");
  section.className = "setGroup";
  section.innerHTML = `<h3>Colours <button data-action="reset" title="Back to the default colours">Reset</button></h3>
<div class="themeBox setCard"></div>`;
  const box = section.querySelector<HTMLElement>(".themeBox")!;
  const syncers: (() => void)[] = [];
  const addRow = (key: "uiAccent" | "uiBase", label: string, hint: string, presets: string[], fix: (hex: string) => string) => {
    const row = document.createElement("div");
    row.className = "themeRow";
    row.title = hint;
    const name = document.createElement("span");
    name.textContent = label;
    const swatches = document.createElement("div");
    swatches.className = "themeSwatches";
    const picker = document.createElement("input");
    picker.type = "color";
    picker.setAttribute("aria-label", `${label} colour`);
    const set = (hex: string) => { void updateSetting(key, fix(hex)); };
    const dots = presets.map((p) => {
      const b = document.createElement("button");
      b.className = "themeSwatch";
      b.style.background = p;
      b.title = p;
      b.setAttribute("aria-label", `${label}: ${p}`);
      b.onclick = () => set(p);
      swatches.append(b);
      return { b, hex: fix(p) };
    });
    picker.oninput = () => set(picker.value);
    const sync = () => {
      const value = currentSettings()[key];
      picker.value = value;
      for (const d of dots) d.b.classList.toggle("on", d.hex.toLowerCase() === value.toLowerCase());
    };
    row.append(name, swatches, picker);
    box.append(row);
    syncers.push(sync);
  };
  addRow("uiAccent", "Highlight", "The colour of what is active or selected: tabs, lit buttons, checkmarks, the outline round the selection", ACCENT_PRESETS, normaliseAccent);
  addRow("uiBase", "Base", "The tone of the panels and everything on them; the other surfaces and the text are mixed from it", BASE_PRESETS, normaliseBase);
  const syncAll = () => syncers.forEach((f) => f());
  section.querySelector<HTMLButtonElement>('[data-action="reset"]')!.onclick = () => { void updateSettings({ uiBase: DEFAULT_BASE, uiAccent: DEFAULT_ACCENT }); };
  onSettingsChange(syncAll);
  syncAll();
  return section;
}
