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

/// Left 4 Dead 2's addon folders: `left4dead2/addons` (the addons put there by hand) and `addons/workshop` (the Workshop's
/// downloads), each a folder of `.vpk`s; none when the game is not installed.
pub fn l4d2_addon_dirs(tf: &Path) -> Vec<PathBuf> {
    let Some(game) = common_dir(tf, "Left 4 Dead 2") else { return Vec::new() };
    let addons = game.join("left4dead2").join("addons");
    [addons.clone(), addons.join("workshop")].into_iter().filter(|d| d.is_dir()).collect()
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

/// Another Source game whose content can be mounted: its content folder (that of its gameinfo.txt), its title, the folder it is
/// installed in, and where its files are as its gameinfo's search paths say (its archives, then its folders of loose files).
#[derive(Debug, Clone)]
pub struct SourceGame {
    pub dir: PathBuf,
    pub title: Option<String>,
    /// The name of its install folder (`Left 4 Dead 2`, `Source SDK Base 2013 Singleplayer`).
    pub install: String,
    pub vpks: Vec<PathBuf>,
    pub loose: Vec<PathBuf>,
}

/// The titles of content folders whose gameinfo does not tell them apart (the Source SDK Bases' Half-Life 2 games all say "Half-Life 2").
fn known_title(folder: &str) -> Option<&'static str> {
    Some(match folder.to_ascii_lowercase().as_str() {
        "hl2" => "Half-Life 2",
        "episodic" => "Half-Life 2: Episode One",
        "ep2" => "Half-Life 2: Episode Two",
        "lostcoast" => "Half-Life 2: Lost Coast",
        "hl2mp" => "Half-Life 2: Deathmatch",
        "hl1" => "Half-Life: Source",
        "hl1mp" => "Half-Life Deathmatch: Source",
        "portal" => "Portal",
        "left4dead2" => "Left 4 Dead 2",
        _ => return None,
    })
}

/// Where a game's files are, as its gameinfo.txt's `SearchPaths` give them: each `game` path in its own install (another game's,
/// `|appid_440|`, is left out; a `custom/*` folder of addons too). A `.vpk` is its `_dir.vpk`; a folder is its loose files and the
/// `pak01_dir.vpk` the engine mounts in it (Left 4 Dead 2's DLC folders). None when the file has no search paths.
fn search_paths(gameinfo: &Path, dir: &Path, install: &Path) -> Option<(Vec<PathBuf>, Vec<PathBuf>)> {
    let text = std::fs::read_to_string(gameinfo).ok()?;
    let nodes = crate::kv::parse(&text).ok()?;
    let info = nodes.iter().find_map(|n| n.block())?;
    let fs = crate::kv::find(info, "FileSystem")?.block()?;
    let paths = crate::kv::find(fs, "SearchPaths")?.block()?;
    let (mut vpks, mut loose) = (Vec::new(), Vec::new());
    let canonical_install = std::fs::canonicalize(install).unwrap_or(install.to_path_buf());
    for n in paths {
        let kinds = n.key.to_ascii_lowercase();
        // (what servers sent is no part of the game)
        if !kinds.split('+').any(|k| k == "game" || k == "game_lv") || kinds.split('+').any(|k| k == "download") { continue; }
        let Some(value) = n.as_str() else { continue };
        let value = value.trim().replace('\\', "/");
        let path = if let Some(rest) = value.strip_prefix("|gameinfo_path|") {
            dir.join(rest)
        } else if let Some(rest) = value.strip_prefix("|all_source_engine_paths|") {
            install.join(rest)
        } else if value.starts_with('|') {
            continue;
        } else {
            install.join(&value)
        };
        let text = path.to_string_lossy();
        if text.ends_with('*') { continue; }
        // (inside this game's own install only)
        let resolved = std::fs::canonicalize(&path).unwrap_or(path.clone());
        let lower = text.to_ascii_lowercase();
        if lower.ends_with(".vpk") {
            let dir_vpk = PathBuf::from(format!("{}_dir.vpk", &text[..text.len() - 4]));
            let found = if dir_vpk.is_file() { dir_vpk } else if path.is_file() { path.clone() } else { continue };
            let found_canonical = std::fs::canonicalize(&found).unwrap_or(found.clone());
            if found_canonical.starts_with(&canonical_install) && !vpks.contains(&found) { vpks.push(found); }
        } else if path.is_dir() && resolved.starts_with(&canonical_install) {
            let pak = path.join("pak01_dir.vpk");
            if pak.is_file() && !vpks.contains(&pak) { vpks.push(pak); }
            if !loose.contains(&resolved) { loose.push(resolved); }
        }
    }
    Some((vpks, loose))
}

/// The other Source games in the Steam libraries and the source mods (`steamapps/sourcemods`): each content folder that has a
/// `gameinfo.txt` (`Team Fortress 2 Classified/tf2classified`). A folder another one's search paths take in (Left 4 Dead 2's DLC and
/// update folders) is part of that game, not one of its own. Team Fortress 2 itself and Source Filmmaker (whose game folders are copies of
/// TF2's and HL2's) are left out; Source 2 games have no gameinfo.txt.
pub fn source_games(tf: &Path) -> Vec<SourceGame> {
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
    let mut out: Vec<SourceGame> = Vec::new();
    let mut seen_installs = Vec::new();
    let mut add_install = |install: &Path, out: &mut Vec<SourceGame>| {
        let canonical = std::fs::canonicalize(install).unwrap_or(install.to_path_buf());
        if seen_installs.contains(&canonical) { return; }
        seen_installs.push(canonical);
        let install_name = install.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let mut games: Vec<SourceGame> = Vec::new();
        for dir in subdirs(install) {
            let gameinfo = dir.join("gameinfo.txt");
            if !gameinfo.is_file() { continue; }
            let folder = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let title = known_title(&folder).map(str::to_string).or_else(|| gameinfo_title(&gameinfo));
            let (vpks, loose) = search_paths(&gameinfo, &dir, install).filter(|(v, l)| !v.is_empty() || !l.is_empty()).unwrap_or_else(|| {
                // (no search paths: its own archives and loose files)
                let mut v: Vec<PathBuf> = std::fs::read_dir(&dir).map(|r| r.flatten().map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.to_ascii_lowercase().ends_with("_dir.vpk"))).collect()).unwrap_or_default();
                v.sort();
                (v, vec![dir.clone()])
            });
            games.push(SourceGame { dir, title, install: install_name.clone(), vpks, loose });
        }
        // a folder another game of the install takes in is part of it: the game that takes in the most comes first, and keeps what it
        // takes in (Left 4 Dead 2's DLC folders have gameinfo files of their own that name the main folder back)
        games.sort_by_key(|g| std::cmp::Reverse(g.loose.len() + g.vpks.len()));
        let mut taken: Vec<PathBuf> = Vec::new();
        let mut kept: Vec<SourceGame> = Vec::new();
        for g in games {
            let own = std::fs::canonicalize(&g.dir).unwrap_or(g.dir.clone());
            if taken.contains(&own) { continue; }
            taken.push(own);
            taken.extend(g.loose.iter().cloned());
            kept.push(g);
        }
        kept.sort_by(|a, b| a.dir.cmp(&b.dir));
        out.extend(kept);
    };
    for lib in libs {
        for game in subdirs(&lib.join("steamapps/common")) {
            let canonical = std::fs::canonicalize(&game).ok();
            if canonical.is_some() && canonical == tf2 { continue; }
            if game.file_name().is_some_and(|n| n.eq_ignore_ascii_case("SourceFilmmaker")) { continue; }
            add_install(&game, &mut out);
        }
        let mods = lib.join("steamapps/sourcemods");
        if mods.is_dir() {
            // (each source mod is a content folder of its own: its install is the sourcemods folder)
            for m in subdirs(&mods) {
                let gameinfo = m.join("gameinfo.txt");
                if !gameinfo.is_file() { continue; }
                let (vpks, loose) = search_paths(&gameinfo, &m, &m).filter(|(v, l)| !v.is_empty() || !l.is_empty()).unwrap_or_else(|| (Vec::new(), vec![m.clone()]));
                let folder = m.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                out.push(SourceGame { title: gameinfo_title(&gameinfo), install: folder, dir: m, vpks, loose });
            }
        }
    }
    out
}

/// A game's title as its gameinfo.txt gives it (`game "Team Fortress 2 Classified"`).
fn gameinfo_title(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    if let Ok(nodes) = crate::kv::parse(&text) {
        let info = nodes.iter().find_map(|n| n.block());
        // (read: its own "game" key or none; a search path's "Game" inside FileSystem is not its title, as in the Source SDK's launcher)
        return info.and_then(|b| crate::kv::find(b, "game")).and_then(|n| n.as_str()).map(str::trim).filter(|t| !t.is_empty()).map(str::to_string);
    }
    for line in text.lines() {
        let line = line.trim();
        if line.trim_matches('"').eq_ignore_ascii_case("FileSystem") { break; }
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

/// The app icon of a game the props can come from (`tf2`, `hl2`, `sfm`, `gmod`, `l4d2`), as the bytes of an `.ico`: the game's own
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
        "l4d2" => {
            let dir = common_dir(tf, "Left 4 Dead 2")?;
            (vec![dir.join("left4dead2/resource/game.ico")], vec![dir.join("left4dead2.exe")])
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

/// Steam's own folder (where its `appcache` is): the registry's SteamPath, else the library TF2 is installed in.
pub fn steam_root(tf: &Path) -> Option<PathBuf> {
    registry_steam_path().or_else(|| tf.parent().and_then(Path::parent).and_then(Path::parent).and_then(Path::parent).map(Path::to_path_buf))
}

/// The app id of an installed game by its install folder's name (`Left 4 Dead 2`): from the libraries' `appmanifest_<id>.acf`, whose
/// `installdir` names it.
pub fn app_id_of_install(tf: &Path, install: &str) -> Option<u32> {
    let library = tf.parent().and_then(Path::parent).and_then(Path::parent).and_then(Path::parent)?;
    let mut libs = vec![library.to_path_buf()];
    libs.extend(library_folders(library));
    if let Some(root) = registry_steam_path() {
        libs.extend(library_folders(&root));
        libs.push(root);
    }
    for lib in libs {
        let Ok(entries) = std::fs::read_dir(lib.join("steamapps")) else { continue };
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_ascii_lowercase();
            let Some(id) = name.strip_prefix("appmanifest_").and_then(|n| n.strip_suffix(".acf")).and_then(|n| n.parse::<u32>().ok()) else { continue };
            let Ok(text) = std::fs::read_to_string(e.path()) else { continue };
            let dir = text.lines().find_map(|l| {
                let parts: Vec<&str> = l.split('"').collect();
                (parts.len() >= 4 && parts[1].eq_ignore_ascii_case("installdir")).then(|| parts[3].to_string())
            });
            if dir.is_some_and(|d| d.eq_ignore_ascii_case(install)) {
                return Some(id);
            }
        }
    }
    None
}

/// A game's icon as Steam keeps it for its library (`appcache/librarycache`): the older `<id>_icon.jpg`, else in the folder of the id the
/// icon named by its hash (a 40-letter hex name; the library's header and art have names of their own).
pub fn app_icon(steam_root: &Path, app_id: u32) -> Option<Vec<u8>> {
    let cache = steam_root.join("appcache/librarycache");
    if let Ok(b) = std::fs::read(cache.join(format!("{app_id}_icon.jpg"))) {
        return Some(b);
    }
    let mut icons: Vec<(u64, PathBuf)> = std::fs::read_dir(cache.join(app_id.to_string()))
        .ok()?
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            let stem = p.file_stem()?.to_string_lossy().to_string();
            let ext = p.extension()?.to_string_lossy().to_ascii_lowercase();
            (stem.len() == 40 && stem.chars().all(|c| c.is_ascii_hexdigit()) && (ext == "jpg" || ext == "png" || ext == "ico"))
                .then(|| (e.metadata().map(|m| m.len()).unwrap_or(u64::MAX), p))
        })
        .collect();
    icons.sort();
    std::fs::read(&icons.first()?.1).ok()
}
