//! Locate the Team Fortress 2 install.

use std::path::{Path, PathBuf};

const TF_MARKER: &str = "tf2_misc_dir.vpk";
const TF_REL: &str = "steamapps/common/Team Fortress 2/tf";

/// Returns true if `dir` looks like TF2's `tf` folder.
pub fn is_tf_dir(dir: &Path) -> bool {
    dir.join(TF_MARKER).is_file()
}

/// Finds TF2's `tf` folder via the Steam registry entry, Steam library folders,
/// and a few default locations.
pub fn find_tf2() -> Option<PathBuf> {
    let mut steam_roots: Vec<PathBuf> = Vec::new();
    if let Some(p) = registry_steam_path() {
        steam_roots.push(p);
    }
    for p in [
        r"C:\Program Files (x86)\Steam",
        r"C:\Program Files\Steam",
        "/usr/share/steam",
    ] {
        steam_roots.push(PathBuf::from(p));
    }
    if let Some(home) = std::env::var_os("HOME") {
        let home = PathBuf::from(home);
        steam_roots.push(home.join(".steam/steam"));
        steam_roots.push(home.join(".local/share/Steam"));
    }

    for root in &steam_roots {
        let mut libs = vec![root.clone()];
        libs.extend(library_folders(root));
        for lib in libs {
            let tf = lib.join(TF_REL);
            if is_tf_dir(&tf) {
                return Some(tf);
            }
        }
    }
    None
}

/// Where Source Filmmaker keeps the workshop items it downloaded, in any Steam library (found from TF2's `tf` folder: the library it is
/// in and the others that library lists): `SourceFilmmaker/game/workshop` (the items SFM itself unpacks, which its gameinfo mounts) and
/// Steam's `workshop/content/1840/<item>` (SFM is app 1840). Only the folders that exist.
pub fn sfm_workshop_dirs(tf: &Path) -> Vec<PathBuf> {
    let Some(library) = tf.parent().and_then(Path::parent).and_then(Path::parent).and_then(Path::parent) else { return Vec::new() };
    let mut libs = vec![library.to_path_buf()];
    libs.extend(library_folders(library));
    if let Some(root) = registry_steam_path() {
        libs.push(root.clone());
        libs.extend(library_folders(&root));
    }
    let mut out: Vec<PathBuf> = Vec::new();
    for lib in libs {
        for dir in [lib.join("steamapps/common/SourceFilmmaker/game/workshop"), lib.join("steamapps/workshop/content/1840")] {
            let canonical = std::fs::canonicalize(&dir).unwrap_or(dir.clone());
            if dir.is_dir() && !out.iter().any(|d| std::fs::canonicalize(d).unwrap_or(d.clone()) == canonical) {
                out.push(dir);
            }
        }
    }
    out
}

/// Garry's Mod's content folders in the Steam libraries (the one TF2 is in, the others it lists, and Steam's own): its addons folder
/// (`garrysmod/addons`: addon folders and `.gma` files) and its workshop downloads (`steamapps/workshop/content/4000`), each once.
pub fn gmod_dirs(tf: &Path) -> Vec<PathBuf> {
    let Some(library) = tf.parent().and_then(Path::parent).and_then(Path::parent).and_then(Path::parent) else { return Vec::new() };
    let mut libs = vec![library.to_path_buf()];
    libs.extend(library_folders(library));
    if let Some(root) = registry_steam_path() {
        libs.push(root.clone());
        libs.extend(library_folders(&root));
    }
    let mut out: Vec<PathBuf> = Vec::new();
    for lib in libs {
        for dir in [lib.join("steamapps/common/GarrysMod/garrysmod/addons"), lib.join("steamapps/workshop/content/4000")] {
            let canonical = std::fs::canonicalize(&dir).unwrap_or(dir.clone());
            if dir.is_dir() && !out.iter().any(|d| std::fs::canonicalize(d).unwrap_or(d.clone()) == canonical) {
                out.push(dir);
            }
        }
    }
    out
}

/// A game's install folder (`steamapps/common/<name>`) in the Steam libraries: the one TF2 is in, the others it lists, and Steam's own.
pub fn common_dir(tf: &Path, name: &str) -> Option<PathBuf> {
    let library = tf.parent().and_then(Path::parent).and_then(Path::parent).and_then(Path::parent)?;
    let mut libs = vec![library.to_path_buf()];
    libs.extend(library_folders(library));
    if let Some(root) = registry_steam_path() {
        libs.push(root.clone());
        libs.extend(library_folders(&root));
    }
    libs.into_iter().map(|l| l.join("steamapps/common").join(name)).find(|d| d.is_dir())
}

/// The other Source games in the Steam libraries and the source mods (`steamapps/sourcemods`): each content folder that has a
/// `gameinfo.txt` (`Team Fortress 2 Classified/tf2classified`), with the game's title from it. Team Fortress 2 itself and Source
/// Filmmaker (whose game folders are copies of TF2's and HL2's) are left out; Source 2 games have no gameinfo.txt.
pub fn source_games(tf: &Path) -> Vec<(PathBuf, Option<String>)> {
    let Some(library) = tf.parent().and_then(Path::parent).and_then(Path::parent).and_then(Path::parent) else { return Vec::new() };
    let tf2 = tf.parent().and_then(|p| std::fs::canonicalize(p).ok());
    let mut libs = vec![library.to_path_buf()];
    libs.extend(library_folders(library));
    if let Some(root) = registry_steam_path() {
        libs.push(root.clone());
        libs.extend(library_folders(&root));
    }
    let subdirs = |d: &Path| -> Vec<PathBuf> {
        let mut v: Vec<PathBuf> = std::fs::read_dir(d).map(|r| r.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect()).unwrap_or_default();
        v.sort();
        v
    };
    let mut out: Vec<(PathBuf, Option<String>)> = Vec::new();
    let mut seen = Vec::new();
    let mut add = |dir: PathBuf| {
        if !dir.join("gameinfo.txt").is_file() { return; }
        let canonical = std::fs::canonicalize(&dir).unwrap_or(dir.clone());
        if seen.contains(&canonical) { return; }
        seen.push(canonical);
        let title = gameinfo_title(&dir.join("gameinfo.txt"));
        out.push((dir, title));
    };
    for lib in libs {
        for game in subdirs(&lib.join("steamapps/common")) {
            let canonical = std::fs::canonicalize(&game).ok();
            if canonical.is_some() && canonical == tf2 { continue; }
            if game.file_name().is_some_and(|n| n.eq_ignore_ascii_case("SourceFilmmaker")) { continue; }
            for content in subdirs(&game) { add(content); }
        }
        for m in subdirs(&lib.join("steamapps/sourcemods")) { add(m); }
    }
    out
}

/// A game's title as its gameinfo.txt gives it (`game "Team Fortress 2 Classified"`).
fn gameinfo_title(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    if let Ok(nodes) = crate::kv::parse(&text) {
        let info = nodes.iter().find_map(|n| n.block());
        if let Some(title) = info.and_then(|b| crate::kv::find(b, "game")).and_then(|n| n.as_str()).map(str::trim).filter(|t| !t.is_empty()) {
            return Some(title.to_string());
        }
    }
    for line in text.lines() {
        let line = line.trim();
        let mut parts = line.splitn(2, char::is_whitespace);
        if parts.next()?.trim_matches('"').eq_ignore_ascii_case("game") {
            let title = parts.next()?.trim().trim_matches('"').trim();
            if !title.is_empty() { return Some(title.to_string()); }
        }
    }
    None
}

/// The app icon of another Source game whose content is mounted (`dir`: its content folder): its `resource/game.ico`, else the icon of
/// its program beside it (`<folder>.exe`, `<folder>_win64.exe`, `hl2.exe`, or the only one there).
pub fn content_icon(dir: &Path) -> Option<Vec<u8>> {
    if let Ok(bytes) = std::fs::read(dir.join("resource/game.ico")) {
        if bytes.starts_with(&[0, 0, 1, 0]) { return Some(bytes); }
    }
    let install = dir.parent()?;
    let name = dir.file_name()?.to_string_lossy().into_owned();
    let mut exes = vec![install.join(format!("{name}.exe")), install.join(format!("{name}_win64.exe")), install.join("hl2.exe")];
    let mut others: Vec<PathBuf> = std::fs::read_dir(install).map(|r| r.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"))).collect()).unwrap_or_default();
    others.sort();
    exes.extend(others);
    exes.iter().find_map(|exe| std::fs::read(exe).ok().and_then(|b| crate::peicon::exe_icon(&b)))
}

/// The app icon of a game the props can come from (`tf2`, `hl2`, `sfm`, `gmod`), as the bytes of an `.ico`: the game's own
/// `resource/game.ico`, else the icon of its program. None for a game that is not installed (or has no icon).
pub fn game_icon(tf: &Path, game: &str) -> Option<Vec<u8>> {
    let tf2 = tf.parent()?;
    let (icos, exes): (Vec<PathBuf>, Vec<PathBuf>) = match game {
        "tf2" => (vec![tf.join("resource/game.ico")], vec![tf2.join("tf_win64.exe"), tf2.join("tf.exe"), tf2.join("hl2.exe")]),
        "hl2" => (vec![tf2.join("hl2/resource/game.ico")], vec![]),
        "sfm" => {
            let dir = common_dir(tf, "SourceFilmmaker")?;
            (vec![dir.join("game/usermod/resource/game.ico")], vec![dir.join("game/sfm.exe")])
        }
        "gmod" => {
            let dir = common_dir(tf, "GarrysMod")?;
            (vec![dir.join("garrysmod/resource/game.ico")], vec![dir.join("gmod.exe"), dir.join("bin/win64/gmod.exe"), dir.join("hl2.exe")])
        }
        _ => return None,
    };
    for ico in icos {
        if let Ok(bytes) = std::fs::read(&ico) {
            if bytes.starts_with(&[0, 0, 1, 0]) { return Some(bytes); }
        }
    }
    exes.iter().find_map(|exe| std::fs::read(exe).ok().and_then(|b| crate::peicon::exe_icon(&b)))
}

/// Extracts `"path"` values from `steamapps/libraryfolders.vdf`.
fn library_folders(steam_root: &Path) -> Vec<PathBuf> {
    let vdf = steam_root.join("steamapps/libraryfolders.vdf");
    let Ok(text) = std::fs::read_to_string(vdf) else {
        return Vec::new();
    };
    text.lines()
        .filter_map(|line| {
            let mut parts = line.split('"').skip(1).step_by(2);
            let key = parts.next()?;
            let val = parts.next()?;
            key.eq_ignore_ascii_case("path")
                .then(|| PathBuf::from(val.replace("\\\\", "\\")))
        })
        .collect()
}

#[cfg(windows)]
fn registry_steam_path() -> Option<PathBuf> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Valve\Steam")
        .ok()?;
    let p: String = key.get_value("SteamPath").ok()?;
    Some(PathBuf::from(p))
}

#[cfg(not(windows))]
fn registry_steam_path() -> Option<PathBuf> {
    None
}
