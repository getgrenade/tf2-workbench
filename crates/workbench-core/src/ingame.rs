//! Preview in game: a character's loadout worn in TF2 itself, on a real map, as a game started by the app (a listen server).
//!
//! TF2's own item tester (`itemtest`) takes one cosmetic and a weapon at most (its other slots are copies of a Heavy-only hat and a taunt),
//! only from its panel. This uses the game's VScript instead: a `mapspawn.nut` in `tf/custom/tf2workbench_preview` (see ingame_preview.nut)
//! that, on a server the app started (its hostname), skips the join menus and dresses the player and a bot in the loadout. The files the
//! game does not have (a workshop item's model, its materials and textures) are copied beside it, where the game finds them.

use serde::Deserialize;
use source_formats::vpk::INGAME_PREVIEW_FOLDER;
use source_formats::VpkSet;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

/// The hostname of a server the app started: the script does nothing on any other.
const HOSTNAME: &str = "tf2workbench_preview";

/// What to wear in game, as the app shows it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InGameLoadout {
    pub map: String,
    /// The game's class number (1 Scout ... 9 Engineer).
    pub class: u32,
    /// 2 RED, 3 BLU.
    pub team: u32,
    pub items: Vec<InGameItem>,
    /// The weapon held, if one is.
    pub weapon: Option<InGameWeapon>,
    /// The character's bodygroups (name, value), as the app shows them.
    pub bodygroups: Vec<(String, i32)>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InGameItem {
    /// The item definition it is made as (one of the game's: a workshop item's stand-in).
    pub def: u32,
    pub model: String,
    /// Paint (0xRRGGBB; 0: none), and its BLU colour.
    pub paint: u32,
    pub paint2: u32,
    /// The unusual effect's number (0: none).
    pub unusual: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InGameWeapon {
    /// Its item definition (a workshop weapon's: the class's stock weapon of its slot).
    pub def: u32,
    /// A model it wears in place of its own ("": its own).
    pub model: String,
    /// The Australium one (its weapon's definition, with the Australium's attribute).
    pub australium: bool,
}

/// What was done.
pub enum Launched {
    /// TF2 started on the map.
    Started,
    /// The open TF2 sent to the map (loaded again).
    Sent,
    /// The open TF2 already on the preview's map: its players dressed again where they stand.
    Updated,
}

/// The scripts beside mapspawn.nut (in scripts/vscripts): the loadout, and the call that dresses the players in it again.
const LOADOUT_SCRIPT: &str = "tf2workbench_loadout";
const REDRESS_SCRIPT: &str = "tf2workbench_redress";
/// What the script writes when it has dressed the players again (StringToFile: under the game's scriptdata folder).
const REDRESS_DONE: &str = "tf2workbench_preview_done.txt";

/// The keys the preview binds (the script's view keys: see ingame_preview.nut), and to what.
const BINDS: [(&str, &str); 5] = [("[", "wb_fov_narrower"), ("]", "wb_fov_wider"), ("o", "wb_maya"), ("MOUSE3", "+wb_pan"), ("h", "toggle cl_drawhud")];
/// The Maya camera's own command: a key of the player's bound to it is bound to the preview's toggle of it too (the camera's state is the
/// client's, which the script keeps by toggling it itself: a key toggling it behind the script's back leaves the script's state wrong).
const MAYA: &str = "thirdperson_mayamode";
/// The game's settings the preview's camera changes (kept in the game's config, as its binds are).
const SETTINGS: [&str; 5] = ["cam_idealyaw", "cam_idealpitch", "cam_idealdist", "cam_idealdistright", "cam_idealdistup"];
/// The player's own binds of those keys and settings, as the preview found them before changing them (lines of the game's config;
/// `unbind` for a key that had none), kept in the preview's folder for the clean-up.
const ORIGINALS: &str = "original_settings.cfg";

/// The words of a line of the game's config (`bind "h" "say hi"`: quoted, or bare).
fn config_words(line: &str) -> Vec<&str> {
    let mut words = Vec::new();
    let mut rest = line.trim();
    while !rest.is_empty() {
        if let Some(quoted) = rest.strip_prefix('"') {
            let end = quoted.find('"').unwrap_or(quoted.len());
            words.push(&quoted[..end]);
            rest = quoted.get(end + 1..).unwrap_or("").trim_start();
        } else {
            let end = rest.find(char::is_whitespace).unwrap_or(rest.len());
            words.push(&rest[..end]);
            rest = rest[end..].trim_start();
        }
    }
    words
}

/// The binds the preview makes (key, command): its own keys, and the player's keys of the Maya camera (as the kept binds name them).
fn preview_binds(originals: &str) -> Vec<(String, String)> {
    let mut binds: Vec<(String, String)> = BINDS.iter().map(|(k, c)| (k.to_string(), c.to_string())).collect();
    for line in originals.lines() {
        if let ["bind", key, command] = config_words(line).as_slice() {
            if command.eq_ignore_ascii_case(MAYA) && !binds.iter().any(|(k, _)| k.eq_ignore_ascii_case(key)) { binds.push((key.to_string(), "wb_maya".into())); }
        }
    }
    binds
}

/// What a line of the config sets, of the preview's: its key (a bind of one of `binds`) or its setting.
fn config_target(line: &str, binds: &[(String, String)]) -> Option<String> {
    match config_words(line).as_slice() {
        ["bind" | "unbind", key, ..] => binds.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)).map(|(k, _)| format!("bind {}", k.to_ascii_lowercase())),
        [name, _] => SETTINGS.iter().find(|s| s.eq_ignore_ascii_case(name)).map(|s| s.to_string()),
        _ => None,
    }
}

/// The player's own binds and camera settings kept, from the game's config, before a preview changes them: the settings and the preview's
/// keys at the first preview, and a key bound to the Maya camera since whenever it is found. The kept lines are given.
fn keep_originals(tf: &Path, folder: &Path) -> Result<String, String> {
    let to = folder.join(ORIGINALS);
    let first = !to.is_file();
    let mut kept = std::fs::read_to_string(&to).unwrap_or_default();
    let config = std::fs::read_to_string(tf.join("cfg").join("config.cfg")).unwrap_or_default();
    let mut binds: Vec<(String, String)> = BINDS.iter().map(|(k, c)| (k.to_string(), c.to_string())).collect();
    for line in config.lines() {
        if let ["bind", key, command] = config_words(line).as_slice() {
            if command.eq_ignore_ascii_case(MAYA) { binds.push((key.to_string(), command.to_string())); }
        }
    }
    let known = preview_binds(&kept);
    let mut lines = Vec::new();
    for (key, command) in &binds {
        let target = format!("bind {}", key.to_ascii_lowercase());
        let had = |l: &str| config_target(l, &known).as_deref() == Some(target.as_str()) || config_target(l, &binds).as_deref() == Some(target.as_str());
        if kept.lines().any(had) || lines.iter().any(|l: &String| had(l)) { continue; }
        let own = config.lines().find(|l| config_target(l, &binds).as_deref() == Some(target.as_str()));
        // (a key bound to the preview's command already: what it had before is not known, and it had none in the game's defaults)
        match own.filter(|l| config_words(l).get(2).is_none_or(|c| c != command || c.eq_ignore_ascii_case(MAYA))) {
            Some(line) => lines.push(line.trim().to_string()),
            None => lines.push(format!("unbind \"{key}\"")),
        }
    }
    if first { lines.extend(SETTINGS.iter().filter_map(|s| config.lines().find(|l| config_target(l, &binds).as_deref() == Some(*s)).map(|l| l.trim().to_string()))); }
    if lines.is_empty() { return Ok(kept); }
    for line in lines { kept += &line; kept += "\n"; }
    std::fs::create_dir_all(folder).map_err(|e| format!("{}: {e}", folder.display()))?;
    std::fs::write(&to, &kept).map_err(|e| format!("{}: {e}", to.display()))?;
    Ok(kept)
}

/// The preview taken out of the game: the player's own binds and camera settings put back in its config, and the preview's folder (its
/// script, the copied models) deleted. Only with the game closed: an open game writes its config again as it closes, and holds the files.
pub fn clean_up(tf: &Path) -> Result<(), String> {
    if running_game().is_some() { return Err("Close TF2 first: it rewrites its settings as it closes, and holds the preview's files.".into()); }
    let folder = tf.join("custom").join(INGAME_PREVIEW_FOLDER);
    let originals = std::fs::read_to_string(folder.join(ORIGINALS)).unwrap_or_default();
    let binds = preview_binds(&originals);
    let path = tf.join("cfg").join("config.cfg");
    if let Ok(config) = std::fs::read_to_string(&path) {
        let kept: Vec<&str> = originals.lines().filter(|l| config_target(l, &binds).is_some()).collect();
        let put_back = |target: &str| kept.iter().any(|l| config_target(l, &binds).as_deref() == Some(target));
        let mut lines: Vec<String> = Vec::new();
        for line in config.lines() {
            match config_target(line, &binds) {
                // (the preview's own bind goes even with nothing kept: a key bound before the clean-up kept the player's binds)
                Some(target) if put_back(&target) || binds.iter().any(|(_, c)| config_words(line).get(2) == Some(&c.as_str())) => {}
                _ => lines.push(line.to_string()),
            }
        }
        // (the binds after the config's last, as the game writes them, and the settings at its end; a key that had none stays unbound)
        let at = lines.iter().rposition(|l| config_words(l).first() == Some(&"bind")).map_or(lines.len(), |i| i + 1);
        let put = kept.iter().filter(|l| config_words(l).first() == Some(&"bind")).map(|l| l.to_string());
        lines.splice(at..at, put);
        lines.extend(kept.iter().filter(|l| !matches!(config_words(l).first(), Some(&"bind" | &"unbind"))).map(|l| l.to_string()));
        std::fs::write(&path, lines.join("\n") + "\n").map_err(|e| format!("{}: {e}", path.display()))?;
    }
    if folder.exists() { std::fs::remove_dir_all(&folder).map_err(|e| format!("{}: {e}", folder.display()))?; }
    let _ = std::fs::remove_file(tf.join("scriptdata").join(REDRESS_DONE));
    Ok(())
}

/// TF2's executable that runs (`tf_win64.exe`, or the 32-bit `tf.exe`), if one does.
fn running_game() -> Option<&'static str> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("tasklist").args(["/FO", "CSV", "/NH"]).creation_flags(0x08000000).output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout).to_ascii_lowercase();
    ["tf_win64.exe", "tf.exe"].into_iter().find(|exe| text.contains(&format!("\"{exe}\"")))
}

/// Steam's executable, from the registry (where Steam keeps it).
fn steam_exe() -> Option<PathBuf> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("reg").args(["query", r"HKCU\Software\Valve\Steam", "/v", "SteamExe"]).creation_flags(0x08000000).output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().find(|l| l.trim_start().starts_with("SteamExe"))?;
    let path = line.split("REG_SZ").nth(1)?.trim();
    let p = PathBuf::from(path);
    p.is_file().then_some(p)
}

/// The files of a model the game reads with it (besides the `.mdl`), and the materials its textures are looked up as.
fn model_files(vpk: &VpkSet, mdl_path: &str, out: &mut BTreeSet<String>) {
    let stem = mdl_path.strip_suffix(".mdl").unwrap_or(mdl_path);
    for ext in ["mdl", "vvd", "dx90.vtx", "dx80.vtx", "sw.vtx", "phy", "ani"] {
        let p = format!("{stem}.{ext}");
        if vpk.contains(&p) { out.insert(p); }
    }
    let Ok(bytes) = vpk.read(mdl_path) else { return };
    let Ok(mdl) = source_formats::mdl::parse(&bytes) else { return };
    for texture in &mdl.textures {
        for cd in &mdl.cd_textures {
            let dir = cd.replace('\\', "/").trim_start_matches('/').trim_end_matches('/').to_ascii_lowercase();
            let name = texture.replace('\\', "/").to_ascii_lowercase();
            let vmt = if dir.is_empty() { format!("materials/{name}.vmt") } else { format!("materials/{dir}/{name}.vmt") };
            if vpk.contains(&vmt) { material_files(vpk, &vmt, out, 0); }
        }
    }
}

/// A material's file, what it includes (a `patch`), and the textures its parameters name.
fn material_files(vpk: &VpkSet, vmt_path: &str, out: &mut BTreeSet<String>, depth: u32) {
    if depth > 4 || !out.insert(vmt_path.to_string()) { return; }
    let Ok(bytes) = vpk.read(vmt_path) else { return };
    let text = String::from_utf8_lossy(&bytes);
    let Ok((_, nodes)) = source_formats::vmt::parse(&text) else { return };
    let mut values = Vec::new();
    collect_values(&nodes, &mut values);
    for value in values {
        let v = value.replace('\\', "/").to_ascii_lowercase();
        let v = v.trim_start_matches('/');
        if v.ends_with(".vmt") {
            let inc = if v.starts_with("materials/") { v.to_string() } else { format!("materials/{v}") };
            if vpk.contains(&inc) { material_files(vpk, &inc, out, depth + 1); }
            continue;
        }
        let vtf = format!("materials/{}.vtf", v.strip_suffix(".vtf").unwrap_or(v));
        if vpk.contains(&vtf) { out.insert(vtf); }
    }
}

fn collect_values(nodes: &[source_formats::kv::Node], out: &mut Vec<String>) {
    for node in nodes {
        if let Some(s) = node.as_str() { out.push(s.to_string()); }
        if let Some(block) = node.block() { collect_values(block, out); }
    }
}

/// A Squirrel string literal.
fn squirrel_string(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "/").replace('"', ""))
}

/// The weapon's entity class for the class (the schema's `item_class`, as the game translates it for the class: TranslateWeaponEntForClass).
fn weapon_entity(schema: &[source_formats::kv::Node], def: u32, class: u32) -> Option<String> {
    use source_formats::{items, kv, weapon};
    let item = items::definition_in(schema, items::schema_id(def)).ok()?;
    let item_class = kv::find(&item, "item_class").and_then(kv::Node::as_str)?.to_owned();
    let class = ["", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer"][class as usize];
    Some(weapon::translated_class(&item_class, class).to_owned())
}

/// The loadout as the script reads it (`::WB_LOADOUT`).
fn loadout_script(loadout: &InGameLoadout, weapon: Option<(&InGameWeapon, String)>) -> String {
    let items: Vec<String> = loadout
        .items
        .iter()
        .map(|i| format!("\t\t{{ def = {}, model = {}, paint = {}, paint2 = {}, unusual = {} }},", i.def, squirrel_string(&i.model), i.paint, i.paint2, i.unusual))
        .collect();
    let weapon = match weapon {
        Some((w, entity)) => format!("{{ cls = {}, def = {}, model = {}, australium = {} }}", squirrel_string(&entity), w.def, squirrel_string(&w.model), w.australium),
        None => "null".into(),
    };
    let groups: Vec<String> = loadout.bodygroups.iter().map(|(n, v)| format!("[{}, {}]", squirrel_string(n), v)).collect();
    let table = format!(
        "{{\n\tcls = {},\n\tteam = {},\n\titems = [\n{}\n\t],\n\tweapon = {},\n\tbodygroups = [{}]\n}}",
        loadout.class,
        loadout.team,
        items.join("\n"),
        weapon,
        groups.join(", ")
    );
    format!("::WB_LOADOUT <- {table}\n")
}

/// Writes the preview (its script, and the files of the loadout the game does not have) and starts TF2 on the map, or sends the TF2 that
/// is open to it.
pub fn launch(vpk: &VpkSet, schema: &[source_formats::kv::Node], loadout: &InGameLoadout) -> Result<Launched, String> {
    if !(1..=9).contains(&loadout.class) { return Err("not a class of the game".into()); }
    if !loadout.map.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') || loadout.map.is_empty() { return Err(format!("{}: not a map name", loadout.map)); }
    let tf = vpk.game_root().ok_or("TF2's game folder is unavailable")?.to_path_buf();
    let folder = tf.join("custom").join(INGAME_PREVIEW_FOLDER);
    let weapon = match &loadout.weapon {
        Some(w) => Some((w, weapon_entity(schema, w.def, loadout.class).ok_or_else(|| format!("item {}: not a weapon of the game", w.def))?)),
        None => None,
    };
    let running = running_game();
    let binds = preview_binds(&keep_originals(&tf, &folder)?);
    // (the game finds the folders of tf/custom when it starts: a game started before the first preview does not see this one)
    if running.is_some() && !folder.is_dir() {
        write_preview(vpk, &folder, loadout, weapon.clone(), &binds)?;
        return Err("TF2 was already open before the first preview, so it can't see the preview's files yet. Close TF2, then preview again.".into());
    }
    write_preview(vpk, &folder, loadout, weapon, &binds)?;
    let game = tf.parent().ok_or("TF2's folder is unavailable")?;
    // (-hijack: the open game takes the commands, as a second start of it would)
    let send = |exe: &str, args: &[&str]| std::process::Command::new(game.join(exe)).current_dir(game).arg("-hijack").args(args).spawn().map(drop).map_err(|e| format!("TF2: {e}"));
    if let Some(exe) = running {
        if redress(&tf, &folder, &loadout.map, |args| send(exe, args))? { return Ok(Launched::Updated); }
    }
    let game_args = ["+hostname", HOSTNAME, "+sv_cheats", "1", "+mp_autoteambalance", "0", "+map", &loadout.map];
    if let Some(exe) = running {
        send(exe, &game_args)?;
        return Ok(Launched::Sent);
    }
    let steam = steam_exe().ok_or("Steam was not found (it starts TF2)")?;
    std::process::Command::new(steam).args(["-applaunch", "440", "-novid"]).args(game_args).spawn().map_err(|e| format!("Steam: {e}"))?;
    Ok(Launched::Started)
}

/// The open game dressing its players in the new loadout where they stand, when it is on the preview's map (no map load). The script
/// says it did (a file it writes); a game that does not (on another map or server, the preview's script not running) is sent to the map.
fn redress(tf: &Path, folder: &Path, map: &str, send: impl Fn(&[&str]) -> Result<(), String>) -> Result<bool, String> {
    let request = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0).to_string();
    let call = format!("if (\"WB\" in getroottable() && GetMapName() == {}) ::WB.Redress({})\n", squirrel_string(map), squirrel_string(&request));
    let to = folder.join("scripts").join("vscripts").join(format!("{REDRESS_SCRIPT}.nut"));
    std::fs::write(&to, call).map_err(|e| format!("{}: {e}", to.display()))?;
    let done = tf.join("scriptdata").join(REDRESS_DONE);
    let _ = std::fs::remove_file(&done);
    send(&["+script_execute", REDRESS_SCRIPT])?;
    // (a game in the background runs slower: a few seconds for it)
    let until = std::time::Instant::now() + std::time::Duration::from_secs(4);
    while std::time::Instant::now() < until {
        std::thread::sleep(std::time::Duration::from_millis(100));
        if std::fs::read(&done).is_ok_and(|b| String::from_utf8_lossy(&b).trim_end_matches('\0').trim() == request) { return Ok(true); }
    }
    Ok(false)
}

fn write_preview(vpk: &VpkSet, folder: &Path, loadout: &InGameLoadout, weapon: Option<(&InGameWeapon, String)>, binds: &[(String, String)]) -> Result<(), String> {
    let mut files = BTreeSet::new();
    let models = loadout.items.iter().map(|i| &i.model).chain(weapon.iter().map(|(w, _)| &w.model)).filter(|m| !m.is_empty());
    for model in models { model_files(vpk, &model.to_ascii_lowercase(), &mut files); }
    let err = |p: &Path, e: std::io::Error| format!("{}: {e}", p.display());
    // (the last preview's copies go: what this one wears is copied again; one the open game still holds stays)
    for dir in ["models", "materials"] { let _ = std::fs::remove_dir_all(folder.join(dir)); }
    for path in files.iter().filter(|p| !vpk.in_game(p)) {
        let bytes = vpk.read(path).map_err(|e| e.to_string())?;
        let to = folder.join(path);
        if let Some(dir) = to.parent() { std::fs::create_dir_all(dir).map_err(|e| err(dir, e))?; }
        std::fs::write(&to, bytes).map_err(|e| err(&to, e))?;
    }
    let scripts = folder.join("scripts").join("vscripts");
    std::fs::create_dir_all(&scripts).map_err(|e| err(&scripts, e))?;
    let to = scripts.join("mapspawn.nut");
    // (each bind quoted, in the script's string: bind \"h\" \"toggle cl_drawhud\")
    let binds = binds.iter().map(|(key, command)| format!(r#"bind \"{key}\" \"{command}\""#)).collect::<Vec<_>>().join("; ");
    let mapspawn = include_str!("ingame_preview.nut").replace("__HOSTNAME__", HOSTNAME).replace("__LOADOUT_SCRIPT__", LOADOUT_SCRIPT).replace("__DONE__", REDRESS_DONE).replace("__BINDS__", &binds);
    std::fs::write(&to, mapspawn).map_err(|e| err(&to, e))?;
    let to = scripts.join(format!("{LOADOUT_SCRIPT}.nut"));
    std::fs::write(&to, loadout_script(loadout, weapon)).map_err(|e| err(&to, e))
}
