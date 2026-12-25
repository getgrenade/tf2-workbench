//! Valve Pak (VPK) v1/v2 reader. Merges any number of `*_dir.vpk` into one
//! case-insensitive virtual file system.

use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::RwLock,
};

use crate::zipfs::ZipFile;

const SIGNATURE: u32 = 0x55aa1234;
const DIR_ARCHIVE: u16 = 0x7fff;

#[derive(Debug, thiserror::Error)]
pub enum VpkError {
    #[error("io error on {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("{0}: not a VPK (bad signature)")]
    BadSignature(PathBuf),
    #[error("{path}: unsupported VPK version {version}")]
    BadVersion { path: PathBuf, version: u32 },
    #[error("{0}: truncated or corrupt directory tree")]
    Corrupt(PathBuf),
    #[error("file not found in VPK: {0}")]
    NotFound(String),
}

fn io_err(path: &Path) -> impl FnOnce(std::io::Error) -> VpkError + '_ {
    move |source| VpkError::Io { path: path.to_path_buf(), source }
}

struct DirInfo {
    path: PathBuf,
    /// Archive file name prefix, e.g. `tf2_misc` for `tf2_misc_dir.vpk`.
    base: String,
    /// Offset of embedded data (header + tree) inside the dir file.
    data_start: u64,
}

#[derive(Clone, Copy, Debug)]
struct Entry {
    dir: u16,
    archive: u16,
    offset: u32,
    length: u32,
    preload_off: u64,
    preload_len: u16,
}

impl Entry {
    fn size(&self) -> u64 {
        self.length as u64 + self.preload_len as u64
    }
}

#[derive(Clone, Debug)]
pub struct ArchiveStats {
    pub name: String,
    pub files: usize,
    pub bytes: u64,
}

#[derive(Clone, Debug)]
pub struct IndexStats {
    pub total_files: usize,
    pub total_bytes: u64,
    pub archives: Vec<ArchiveStats>,
}

#[derive(Clone, Debug)]
pub struct FileItem {
    pub name: String,
    pub size: u64,
}

#[derive(Clone, Debug, Default)]
pub struct DirListing {
    pub dirs: Vec<String>,
    pub files: Vec<FileItem>,
}

pub struct VpkSet {
    /// Game folder (`tf`) searched for loose files before the VPKs, like the engine's search path.
    loose_root: Option<PathBuf>,
    dirs: Vec<DirInfo>,
    files: HashMap<String, Entry>,
    /// Lowercased full paths, sorted, for prefix browsing and search.
    sorted: Vec<String>,
    /// The workshop importer's zips (`tf/workshop/import_source`), mounted over the game's files: their `game\` folders serve models and
    /// materials of cosmetics that are not in the game yet.
    workshop: RwLock<Mount>,
    /// The importer's folder, rescanned by [`rescan_workshop`](VpkSet::rescan_workshop) without reindexing the game.
    workshop_dir: Option<PathBuf>,
    /// The folder of the custom effect zips (imported by the user), mounted after the importer's zips by the same rescan.
    effects_dir: RwLock<Option<PathBuf>>,
    /// Folders of loose files the user mounted (an addon, a map's content, the output of the prop compiler): what the game's archives do not
    /// have is read from them. The game's own files win over them, so an addon cannot change the game's props.
    custom: RwLock<Vec<CustomMount>>,
    /// The game's custom folder (`tf/custom`) when what is in it is to replace the game's files, as the game's search paths have it
    /// (gameinfo.txt mounts `custom/*` before the VPKs): its addon folders and `.vpk`s win over the archives. None: they only add files.
    overrides: RwLock<Option<PathBuf>>,
    /// Item zips the user dropped onto the view, mounted in place for this session (read-only; nothing is copied into the game folder).
    extra_item_zips: RwLock<Vec<PathBuf>>,
    /// The files packed in maps (`tf/maps/<name>.bsp`), mounted when a model only a map has is wanted (Versus Saxton Hale's bosses): read
    /// after everything else, so a map cannot change the game's own files.
    maps: RwLock<Vec<(String, ZipFile)>>,
    /// Where Garry's Mod's downloads are unpacked to (see `mount_gmod`): the maps of its addons are copied there to be read.
    gmod_cache: RwLock<Option<PathBuf>>,
}

/// A folder of loose files with a `models/` and a `materials/` folder in it, indexed by the paths the game would ask for.
struct CustomMount {
    name: String,
    root: PathBuf,
    /// Found by itself (a folder of `tf/custom`) rather than chosen: it cannot be taken away.
    auto: bool,
    /// Lowercase path below the root (with /) to the file.
    files: HashMap<String, CustomFile>,
    /// Another Source game's archives (its `*_dir.vpk`), read after its loose files.
    set: Option<std::sync::Arc<VpkSet>>,
    /// The content of another Source game (found by its gameinfo.txt), not an addon.
    game: bool,
}

impl CustomMount {
    fn get(&self, key: &str) -> Option<CustomFile> {
        if let Some(f) = self.files.get(key) { return Some(f.clone()); }
        let set = self.set.as_ref()?;
        set.files.contains_key(key).then(|| CustomFile::InSet(set.clone(), key.to_string()))
    }

    /// Every model path it has (its loose ones and its archives').
    fn model_paths(&self) -> Vec<&str> {
        let is_model = |k: &&String| k.starts_with("models/") && k.ends_with(".mdl");
        let mut out: Vec<&str> = self.files.keys().filter(is_model).map(String::as_str).collect();
        if let Some(set) = &self.set {
            out.extend(set.files.keys().filter(is_model).filter(|k| !self.files.contains_key(*k)).map(String::as_str));
        }
        out
    }

    fn info(&self) -> CustomInfo {
        let files = self.files.len() + self.set.as_ref().map_or(0, |v| v.files.len());
        // (the maps it brings: a map download is told from an addon of models by them)
        let is_map = |k: &&String| k.starts_with("maps/") && k.ends_with(".bsp");
        let maps = self.files.keys().filter(is_map).count() + self.set.as_ref().map_or(0, |v| v.files.keys().filter(is_map).filter(|k| !self.files.contains_key(*k)).count());
        CustomInfo { name: self.name.clone(), root: self.root.clone(), auto: self.auto, files, models: self.model_paths().len(), maps, game: self.game }
    }
}

thread_local! {
    /// The mount (by name) whose files come first for the paths read on this thread now (see [`with_scope`]).
    static SCOPE: std::cell::RefCell<Option<String>> = const { std::cell::RefCell::new(None) };
}

/// A path of one mount's own copy of a file: `models/@<mount>/<path>` (or `materials/@<mount>/...`), what an addon has at
/// `models/<path>`, even when the games or other addons have a file there too (two addons replacing the same model are two models).
/// Split into the mount's name and the plain path; None for a plain path.
pub fn split_scope(path: &str) -> Option<(String, String)> {
    let p = path.replace('\\', "/");
    let p = p.trim_start_matches('/');
    let (top, rest) = p.split_once('/')?;
    if !(top.eq_ignore_ascii_case("models") || top.eq_ignore_ascii_case("materials")) { return None; }
    let rest = rest.strip_prefix('@')?;
    let (scope, plain) = rest.split_once('/')?;
    if scope.is_empty() { return None; }
    Some((scope.to_string(), format!("{top}/{plain}")))
}

/// A mount's name as it is written in a path (see [`split_scope`]): its slashes as `_`.
pub fn scope_key(name: &str) -> String {
    name.replace(['/', '\\'], "_")
}

/// `path` as one mount's copy (see [`split_scope`]): `models/x.mdl` of `scope` is `models/@scope/x.mdl`.
pub fn scoped(scope: &str, path: &str) -> String {
    match path.split_once('/') { Some((top, rest)) => format!("{top}/@{scope}/{rest}"), None => path.to_string() }
}

/// The mount whose files come first on this thread now (set by [`with_scope`]).
pub fn current_scope() -> Option<String> {
    SCOPE.with(|s| s.borrow().clone())
}

/// Runs `f` with the files of mount `scope` first for every plain path read on this thread (the materials, textures and included
/// materials of a model or material read as one mount's: an addon's model with the addon's own textures). None: as it was.
pub fn with_scope<R>(scope: Option<&str>, f: impl FnOnce() -> R) -> R {
    let Some(scope) = scope else { return f() };
    let was = SCOPE.with(|s| s.replace(Some(scope.to_string())));
    let out = f();
    SCOPE.with(|s| *s.borrow_mut() = was);
    out
}

/// A file of a mounted folder: loose on disk, or packed in a Garry's Mod addon (`.gma`).
#[derive(Clone)]
enum CustomFile {
    Loose(PathBuf),
    Packed(std::sync::Arc<PathBuf>, crate::gma::GmaEntry),
    /// In another Source game's archives (by its path there).
    InSet(std::sync::Arc<VpkSet>, String),
}

impl CustomFile {
    fn size(&self) -> Option<u64> {
        match self {
            Self::Loose(p) => std::fs::metadata(p).ok().map(|m| m.len()),
            Self::Packed(_, e) => Some(e.size),
            Self::InSet(set, key) => set.files.get(key).map(Entry::size),
        }
    }

    fn read(&self, max: usize) -> Result<Vec<u8>, VpkError> {
        match self {
            Self::Loose(p) => {
                let mut out = Vec::new();
                File::open(p).map_err(io_err(p))?.take(max as u64).read_to_end(&mut out).map_err(io_err(p))?;
                Ok(out)
            }
            Self::Packed(archive, e) => crate::gma::read_entry(archive, *e, max).map_err(io_err(archive.as_path())),
            Self::InSet(set, key) => {
                let mut bytes = set.read_archived(key)?;
                bytes.truncate(max);
                Ok(bytes)
            }
        }
    }
}

/// What is known of a mounted folder.
#[derive(Debug, Clone)]
pub struct CustomInfo {
    pub name: String,
    pub root: PathBuf,
    pub auto: bool,
    pub files: usize,
    pub models: usize,
    /// How many maps (maps/*.bsp) it has.
    pub maps: usize,
    /// Another Source game's content (see [`VpkSet::mount_game`]).
    pub game: bool,
}

/// An addon archive's title: its `addoninfo.txt`'s `addontitle` (Left 4 Dead 2's addons), when it has one.
fn addon_title(set: &VpkSet) -> Option<String> {
    let bytes = set.read("addoninfo.txt").ok()?;
    let text = String::from_utf8_lossy(&bytes);
    for line in text.lines() {
        let mut parts = line.split('"').map(str::trim).filter(|p| !p.is_empty());
        if parts.next().is_some_and(|k| k.eq_ignore_ascii_case("addontitle")) {
            if let Some(v) = parts.next() { if !v.is_empty() { return Some(v.to_string()); } }
        }
        // (unquoted: `addontitle Some Title`)
        let t = line.trim();
        if let Some(rest) = t.get(..10).filter(|k| k.eq_ignore_ascii_case("addontitle")).map(|_| t[10..].trim().trim_matches('"')) {
            if !rest.is_empty() { return Some(rest.to_string()); }
        }
    }
    None
}

/// The most files one folder may bring (a folder of a whole game is not an addon).
const CUSTOM_FILE_LIMIT: usize = 300_000;

fn walk_custom(dir: &Path, base: &Path, depth: u32, out: &mut HashMap<String, CustomFile>) {
    if depth > 16 || out.len() >= CUSTOM_FILE_LIMIT { return; }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() { walk_custom(&path, base, depth + 1, out); }
        else if kind.is_file() {
            if let Ok(rel) = path.strip_prefix(base) {
                out.insert(rel.to_string_lossy().replace('\\', "/").to_ascii_lowercase(), CustomFile::Loose(path));
            }
        }
    }
}

/// The Garry's Mod archives in a folder and the folders in it (a workshop item's folder): `.gma`, and the older downloads' `.bin`.
fn gmod_archives(dir: &Path, depth: u32, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() {
            if depth < 1 && !has_content(&path) { gmod_archives(&path, depth + 1, out); }
        } else if path.extension().is_some_and(|e| e.eq_ignore_ascii_case("gma") || e.eq_ignore_ascii_case("bin")) {
            out.push(path);
        }
    }
}

fn has_content(dir: &Path) -> bool { ["models", "materials"].iter().any(|d| dir.join(d).is_dir()) }

/// The folder of `tf/custom` the in-game preview writes (its script, and copies of files the game does not have): not one of the user's
/// addons, so never mounted (its copies come from where they were found).
pub const INGAME_PREVIEW_FOLDER: &str = "tf2workbench_preview";

/// The mounted workshop zips and the game-relative paths they serve.
#[derive(Default)]
struct Mount {
    zips: Vec<ZipFile>,
    compiled: HashMap<String, PathBuf>,
    /// Game-relative path -> index into `zips`.
    files: HashMap<String, usize>,
    /// The indexes of `zips` that are custom effect zips.
    effect_zips: Vec<usize>,
}

/// The zips under `dir` (a folder's own first, then its subfolders, a few levels deep).
fn workshop_zips(dir: &Path, out: &mut Vec<PathBuf>, depth: u32) {
    let Ok(read) = std::fs::read_dir(dir) else { return };
    let mut entries: Vec<PathBuf> = read.filter_map(|e| e.ok().map(|e| e.path())).collect();
    entries.sort();
    for p in entries.iter().filter(|p| p.is_file() && p.extension().and_then(|x| x.to_str()).is_some_and(|x| x.eq_ignore_ascii_case("zip"))) {
        out.push(p.clone());
    }
    if depth < 3 {
        for p in entries.iter().filter(|p| p.is_dir()) {
            workshop_zips(p, out, depth + 1);
        }
    }
}

struct Cursor<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> Cursor<'a> {
    fn cstr(&mut self) -> Option<String> {
        let rest = self.buf.get(self.pos..)?;
        let end = rest.iter().position(|&b| b == 0)?;
        self.pos += end + 1;
        Some(String::from_utf8_lossy(&rest[..end]).into_owned())
    }
    fn u16(&mut self) -> Option<u16> {
        let b = self.buf.get(self.pos..self.pos + 2)?;
        self.pos += 2;
        Some(u16::from_le_bytes(b.try_into().unwrap()))
    }
    fn u32(&mut self) -> Option<u32> {
        let b = self.buf.get(self.pos..self.pos + 4)?;
        self.pos += 4;
        Some(u32::from_le_bytes(b.try_into().unwrap()))
    }
}

impl VpkSet {
    pub fn game_root(&self) -> Option<&Path> { self.loose_root.as_deref() }

    pub fn workshop_archives(&self) -> Vec<ZipFile> { self.workshop.read().unwrap().zips.clone() }

    /// Mount only explicitly compiled outputs; never write into the user's TF2 install.
    pub fn mount_compiled(&self, files: Vec<(String, PathBuf)>) {
        self.workshop.write().unwrap().compiled.extend(files);
    }

    fn compiled_path(&self, path: &str) -> Option<PathBuf> {
        self.workshop.read().unwrap().compiled.get(&Self::norm(path)).cloned()
    }
    /// Indexes every `*_dir.vpk` in `folder`.
    pub fn open_folder(folder: &Path) -> Result<Self, VpkError> {
        Self::open_folder_with(folder, true)
    }

    fn open_folder_with(folder: &Path, user_files: bool) -> Result<Self, VpkError> {
        let mut dirs: Vec<PathBuf> = std::fs::read_dir(folder)
            .map_err(io_err(folder))?
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.to_ascii_lowercase().ends_with("_dir.vpk"))
            })
            .collect();
        dirs.sort();
        let mut set = Self::open_dirs(&dirs)?;
        // (the game's own loose files, such as the item schema, are part of the game: only the user's workshop zips are left out)
        set.loose_root = Some(folder.to_path_buf());
        if user_files {
            set.workshop_dir = Some(folder.join("workshop").join("import_source"));
            set.rescan_workshop();
        }
        // TF2's gameinfo.txt also mounts the Half-Life 2 content (`hl2/hl2_*.vpk`) after its own VPKs. Files of the
        // game folder win; the HL2 ones fill the gaps (e.g. hlmv's own `hlmv/cubemap` texture lives there).
        if let Some(hl2) = folder.parent().map(|p| p.join("hl2")).filter(|p| p.is_dir()) {
            let mut extra: Vec<PathBuf> = std::fs::read_dir(&hl2)
                .map_err(io_err(&hl2))?
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.to_ascii_lowercase().ends_with("_dir.vpk")))
                .collect();
            extra.sort();
            for p in &extra {
                set.add_dir(p, true)?;
            }
            set.sorted = set.files.keys().cloned().collect();
            set.sorted.sort_unstable();
        }
        Ok(set)
    }

    /// Mounts every `*.zip` of the importer's folder (archive folders included) as an extra source of files, replacing what was mounted
    /// before: call it again to pick up zips that were added, rebuilt or removed. Zips that cannot be read are skipped, and a path served
    /// by an earlier zip is not replaced by a later one.
    pub fn rescan_workshop(&self) {
        let mut found = Vec::new();
        if let Some(dir) = &self.workshop_dir {
            workshop_zips(dir, &mut found, 0);
        }
        // then the item zips dropped onto the view: mounted in place like the importer's own, so their cosmetics show up under Workshop
        found.extend(self.extra_item_zips.read().unwrap().iter().cloned());
        let mut mount = Mount::default();
        for path in found {
            let Ok(zip) = ZipFile::open(&path) else { continue };
            let index = mount.zips.len();
            for p in zip.paths() {
                if p != "manifest.txt" {
                    mount.files.entry(p.to_string()).or_insert(index);
                }
            }
            mount.zips.push(zip);
        }
        // the custom effect zips: one folder, no subfolders; the game's own files are not replaced by them, the workshop's are not either
        if let Some(dir) = self.effects_dir.read().unwrap().clone() {
            let mut zips: Vec<PathBuf> = std::fs::read_dir(&dir).into_iter().flatten().filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.is_file() && p.extension().and_then(|x| x.to_str()).is_some_and(|x| x.eq_ignore_ascii_case("zip"))).collect();
            zips.sort();
            for path in zips {
                let Ok(zip) = ZipFile::open_effect(&path) else { continue };
                let index = mount.zips.len();
                for p in zip.paths() {
                    mount.files.entry(p.to_string()).or_insert(index);
                }
                mount.effect_zips.push(index);
                mount.zips.push(zip);
            }
        }
        *self.workshop.write().unwrap() = mount;
    }

    /// Adds item zips to be mounted in place (read-only) by their paths on disk: the next `rescan_workshop` mounts them, and their
    /// cosmetics show under Workshop. Session-only: nothing is copied into the game folder, and the mounts are gone on the next launch.
    pub fn add_item_zips(&self, paths: impl IntoIterator<Item = PathBuf>) {
        let mut extra = self.extra_item_zips.write().unwrap();
        for path in paths {
            if !extra.contains(&path) { extra.push(path); }
        }
    }

    /// Sets the folder of the custom effect zips and mounts them.
    pub fn set_effects_dir(&self, dir: PathBuf) {
        *self.effects_dir.write().unwrap() = Some(dir);
        self.rescan_workshop();
    }

    /// The mounted custom effect zips.
    pub fn effect_archives(&self) -> Vec<ZipFile> {
        let mount = self.workshop.read().unwrap();
        mount.effect_zips.iter().map(|&i| mount.zips[i].clone()).collect()
    }

    /// A value that changes when the importer's zips do (their number, sizes and modification times), to tell whether a rescan is needed.
    pub fn workshop_stamp(&self) -> u64 {
        let mut found = Vec::new();
        if let Some(dir) = &self.workshop_dir {
            workshop_zips(dir, &mut found, 0);
        }
        let mut h: u64 = 0xcbf29ce484222325;
        let mut mix = |n: u64| {
            for b in n.to_le_bytes() {
                h = (h ^ b as u64).wrapping_mul(0x100000001b3);
            }
        };
        mix(found.len() as u64);
        for p in &found {
            if let Ok(m) = std::fs::metadata(p) {
                mix(m.len());
                mix(m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64));
            }
        }
        h
    }

    /// The workshop schema file beside the zips (`items_game.txt`, or `workbench_items.txt`, in `tf/workshop/import_source`): what the
    /// zips cannot say about their items, in items_game's own words. None without one.
    pub fn workshop_schema(&self) -> Option<String> {
        let dir = self.workshop_dir.as_ref()?;
        ["items_game.txt", "workbench_items.txt"].iter().find_map(|name| std::fs::read(dir.join(name)).ok()).map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
    }

    /// The manifests (`manifest.txt`) of the mounted workshop zips, with the zip's file name and the time it was last written (seconds since
    /// 1970; what the file list of Windows shows as Date modified).
    pub fn workshop_manifests(&self) -> Vec<(String, String, u64)> {
        self.workshop
            .read()
            .unwrap()
            .zips
            .iter()
            .filter_map(|z| {
                let modified = std::fs::metadata(&z.path).and_then(|m| m.modified()).ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
                Some((z.path.file_stem()?.to_string_lossy().into_owned(), z.manifest()?, modified))
            })
            .collect()
    }

    /// Path of a loose file on disk (`<game folder>/<path>`), if one exists. Loose files override
    /// the VPK contents, so most readers should go through [`read`](Self::read) instead.
    pub fn loose_path(&self, path: &str) -> Option<PathBuf> {
        let root = self.loose_root.as_ref()?;
        let p = root.join(Self::norm(path));
        p.is_file().then_some(p)
    }

    pub fn open_dirs(paths: &[PathBuf]) -> Result<Self, VpkError> {
        let mut set = VpkSet { loose_root: None, dirs: Vec::new(), files: HashMap::new(), sorted: Vec::new(), workshop: RwLock::new(Mount::default()), workshop_dir: None, effects_dir: RwLock::new(None), custom: RwLock::new(Vec::new()), overrides: RwLock::new(None), extra_item_zips: RwLock::new(Vec::new()), maps: RwLock::new(Vec::new()), gmod_cache: RwLock::new(None) };
        for p in paths {
            set.add_dir(p, false)?;
        }
        set.sorted = set.files.keys().cloned().collect();
        set.sorted.sort_unstable();
        Ok(set)
    }

    /// Indexes one directory file. With `keep_existing`, paths that are already present keep their entry
    /// (the earlier mount has priority).
    fn add_dir(&mut self, path: &Path, keep_existing: bool) -> Result<(), VpkError> {
        let mut f = File::open(path).map_err(io_err(path))?;
        let mut head = [0u8; 12];
        f.read_exact(&mut head).map_err(io_err(path))?;
        let sig = u32::from_le_bytes(head[0..4].try_into().unwrap());
        let version = u32::from_le_bytes(head[4..8].try_into().unwrap());
        let tree_size = u32::from_le_bytes(head[8..12].try_into().unwrap()) as usize;
        if sig != SIGNATURE {
            return Err(VpkError::BadSignature(path.to_path_buf()));
        }
        let header_size = match version {
            1 => 12u64,
            2 => 28,
            _ => return Err(VpkError::BadVersion { path: path.to_path_buf(), version }),
        };
        f.seek(SeekFrom::Start(header_size)).map_err(io_err(path))?;
        let mut tree = vec![0u8; tree_size];
        f.read_exact(&mut tree).map_err(io_err(path))?;

        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default();
        let base = name
            .strip_suffix("_dir.vpk")
            .or_else(|| name.strip_suffix("_DIR.vpk"))
            .unwrap_or(name)
            .to_string();
        let dir_idx = self.dirs.len() as u16;
        self.dirs.push(DirInfo {
            path: path.to_path_buf(),
            base,
            data_start: header_size + tree_size as u64,
        });

        let corrupt = || VpkError::Corrupt(path.to_path_buf());
        let mut c = Cursor { buf: &tree, pos: 0 };
        loop {
            let ext = c.cstr().ok_or_else(corrupt)?;
            if ext.is_empty() {
                break;
            }
            loop {
                let dir = c.cstr().ok_or_else(corrupt)?;
                if dir.is_empty() {
                    break;
                }
                loop {
                    let file = c.cstr().ok_or_else(corrupt)?;
                    if file.is_empty() {
                        break;
                    }
                    let _crc = c.u32().ok_or_else(corrupt)?;
                    let preload_len = c.u16().ok_or_else(corrupt)?;
                    let archive = c.u16().ok_or_else(corrupt)?;
                    let offset = c.u32().ok_or_else(corrupt)?;
                    let length = c.u32().ok_or_else(corrupt)?;
                    if c.u16().ok_or_else(corrupt)? != 0xffff {
                        return Err(corrupt());
                    }
                    let preload_off = header_size + c.pos as u64;
                    c.pos += preload_len as usize;
                    if c.pos > tree.len() {
                        return Err(corrupt());
                    }
                    // A single space means "no directory" / "no extension".
                    let mut full = String::new();
                    if dir != " " {
                        full.push_str(&dir);
                        full.push('/');
                    }
                    full.push_str(&file);
                    if ext != " " {
                        full.push('.');
                        full.push_str(&ext);
                    }
                    let entry = Entry { dir: dir_idx, archive, offset, length, preload_off, preload_len };
                    if keep_existing {
                        self.files.entry(full.to_ascii_lowercase()).or_insert(entry);
                    } else {
                        self.files.insert(full.to_ascii_lowercase(), entry);
                    }
                }
            }
        }
        Ok(())
    }

    pub fn len(&self) -> usize {
        self.files.len()
    }

    pub fn is_empty(&self) -> bool {
        self.files.is_empty()
    }

    pub fn stats(&self) -> IndexStats {
        let mut per: Vec<ArchiveStats> = self
            .dirs
            .iter()
            .map(|d| ArchiveStats { name: format!("{}_dir.vpk", d.base), files: 0, bytes: 0 })
            .collect();
        let mut total_bytes = 0;
        for e in self.files.values() {
            let s = &mut per[e.dir as usize];
            s.files += 1;
            s.bytes += e.size();
            total_bytes += e.size();
        }
        IndexStats { total_files: self.files.len(), total_bytes, archives: per }
    }

    fn norm(path: &str) -> String {
        path.replace('\\', "/").trim_matches('/').to_ascii_lowercase()
    }

    /// A number that changes when the game's archives do (their paths, sizes and dates): what a picture kept on disk is valid for.
    /// Mounts a folder of loose files (or, when it has none of its own, each folder in it that has: `tf/custom`). A folder that is the `models` or
    /// `materials` folder of an addon mounts the addon. Returns what was mounted; a folder that is mounted already is read again (it has new files).
    pub fn mount_custom(&self, root: &Path, auto: bool) -> Result<Vec<CustomInfo>, String> {
        self.mount_custom_as(root, auto, None)
    }

    /// As [`Self::mount_custom`], under a name of its own (`label`; each addon in it: `label · <its folder>`), such as Source Filmmaker's
    /// workshop, whose folders are named only by a number.
    pub fn mount_custom_as(&self, root: &Path, auto: bool, label: Option<&str>) -> Result<Vec<CustomInfo>, String> {
        let mut root = root.to_path_buf();
        // one addon archive (a .vpk dropped on the program)
        if root.is_file() && root.extension().is_some_and(|e| e.eq_ignore_ascii_case("vpk")) { return self.mount_vpk_file(&root, auto).map(|m| vec![m]); }
        if !root.is_dir() { return Err(format!("{} is not a folder", root.display())); }
        if !has_content(&root) {
            let name = root.file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
            if matches!(name.as_str(), "models" | "materials") { if let Some(parent) = root.parent().filter(|p| has_content(p)) { root = parent.to_path_buf(); } }
        }
        let roots: Vec<PathBuf> = if has_content(&root) {
            vec![root.clone()]
        } else {
            let mut found: Vec<PathBuf> = std::fs::read_dir(&root).map_err(|e| format!("{}: {e}", root.display()))?.flatten().map(|e| e.path()).filter(|p| p.is_dir() && has_content(p) && !p.file_name().is_some_and(|n| n.eq_ignore_ascii_case(INGAME_PREVIEW_FOLDER))).collect();
            found.sort();
            found
        };
        if roots.is_empty() { return Err(format!("{} has no models or materials folder (an addon folder has them)", root.display())); }
        let mut added = Vec::new();
        for dir in roots {
            let canonical = std::fs::canonicalize(&dir).unwrap_or(dir.clone());
            let mut files = HashMap::new();
            walk_custom(&dir, &dir, 0, &mut files);
            {
                let mut mounts = self.custom.write().unwrap();
                if let Some(m) = mounts.iter_mut().find(|m| m.root == canonical) {
                    m.files = files;
                    added.push(m.info());
                    continue;
                }
            }
            let folder = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "custom".into());
            // (one addon in the folder: the label alone; one of several: the label and its folder)
            let base = match label {
                Some(l) if dir == root => l.to_string(),
                Some(l) => format!("{l} · {folder}"),
                None => folder,
            };
            let mut mounts = self.custom.write().unwrap();
            let mut name = base.clone();
            let mut n = 2;
            while mounts.iter().any(|m| m.name == name) { name = format!("{base} {n}"); n += 1; }
            let mount = CustomMount { name, root: canonical, auto, files, set: None, game: false };
            added.push(mount.info());
            mounts.push(mount);
        }
        Ok(added)
    }

    /// Mounts Garry's Mod content found in `dir`, named `label · <addon>`: the addon folders in it (`garrysmod/addons/<name>/models`), its
    /// `.gma` archives, and its workshop downloads (a folder per item, holding a `.gma`, or an older `.bin` that is unpacked once into
    /// `cache`). Returns what was mounted; an archive that cannot be read is skipped.
    pub fn mount_gmod(&self, dir: &Path, label: &str, cache: &Path) -> Vec<CustomInfo> {
        *self.gmod_cache.write().unwrap() = Some(cache.to_path_buf());
        let mut added = self.mount_custom_as(dir, true, Some(label)).unwrap_or_default();
        let mut archives = Vec::new();
        gmod_archives(dir, 0, &mut archives);
        archives.sort();
        for path in archives {
            let is_bin = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("bin"));
            // (an older download with no models or materials is not unpacked: there is nothing in it to mount)
            let gma_path = if is_bin { match crate::gma::unpack_legacy(&path, cache) { Ok(Some(p)) => p, _ => continue } } else { path.clone() };
            let Ok(gma) = crate::gma::Gma::open(&gma_path) else { continue };
            if !gma.files.keys().any(|k| k.starts_with("models/") || k.starts_with("materials/") || (k.starts_with("maps/") && k.ends_with(".bsp"))) { continue; }
            // (mounted by the download's own path, so a refresh finds it again)
            let root = std::fs::canonicalize(&path).unwrap_or(path.clone());
            let archive = std::sync::Arc::new(gma_path);
            let files: HashMap<String, CustomFile> = gma.files.into_iter().map(|(k, e)| (k, CustomFile::Packed(archive.clone(), e))).collect();
            let mut mounts = self.custom.write().unwrap();
            if let Some(m) = mounts.iter_mut().find(|m| m.root == root) {
                m.files = files;
                added.push(m.info());
                continue;
            }
            let title = gma.title.trim();
            let fallback = path.parent().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let base = format!("{label} · {}", if title.is_empty() { fallback.as_str() } else { title });
            let mut name = base.clone();
            let mut n = 2;
            while mounts.iter().any(|m| m.name == name) { name = format!("{base} {n}"); n += 1; }
            let mount = CustomMount { name, root, auto: true, files, set: None, game: false };
            added.push(mount.info());
            mounts.push(mount);
        }
        added
    }

    /// After every Garry's Mod folder (`dirs`) has been mounted: the unpacked copies in `cache` that no download there uses now are deleted
    /// (unsubscribed or updated addons, leftovers of an unpack that failed).
    pub fn prune_gmod_cache(dirs: &[PathBuf], cache: &Path) {
        let mut used = std::collections::HashSet::new();
        for dir in dirs {
            let mut archives = Vec::new();
            gmod_archives(dir, 0, &mut archives);
            for a in archives.iter().filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("bin"))) {
                used.extend(crate::gma::cache_entry(a, cache));
            }
        }
        crate::gma::prune_cache(cache, &used);
    }

    /// Mounts another Source game's content under `name`: its archives (`vpks`, in the order its gameinfo searches them) and the models and
    /// materials of its folders of loose files (`loose`; `root` is the folder it is known by: its gameinfo's). Its files never replace this
    /// game's: they fill what it lacks. Mounting it again reads it again. None when it has no models.
    pub fn mount_game(&self, root: &Path, name: &str, vpks: &[PathBuf], loose: &[PathBuf]) -> Option<CustomInfo> {
        // (an archive that cannot be read, such as a newer engine's, is left out)
        let readable: Vec<PathBuf> = vpks.iter().filter(|p| Self::open_dirs(std::slice::from_ref(*p)).is_ok()).cloned().collect();
        let set = if readable.is_empty() { None } else { Self::open_dirs(&readable).ok().map(std::sync::Arc::new) };
        let mut files = HashMap::new();
        for dir in loose {
            let mut own = HashMap::new();
            // (and its particles: its effects are listed with the game's, see game_particle_files)
            for sub in ["models", "materials", "particles"] {
                let d = dir.join(sub);
                if d.is_dir() { walk_custom(&d, dir, 0, &mut own); }
            }
            // (the first folder searched has a file: a later one's of the same path is not read)
            for (k, v) in own { files.entry(k).or_insert(v); }
        }
        let has_models = files.keys().any(|k| k.ends_with(".mdl")) || set.as_ref().is_some_and(|v| v.files.keys().any(|k| k.starts_with("models/") && k.ends_with(".mdl")));
        if !has_models { return None; }
        let root = std::fs::canonicalize(root).unwrap_or(root.to_path_buf());
        let mut mounts = self.custom.write().unwrap();
        if let Some(m) = mounts.iter_mut().find(|m| m.root == root) {
            m.files = files;
            m.set = set;
            return Some(m.info());
        }
        let base = if name.trim().is_empty() { "Source game".to_string() } else { name.trim().to_string() };
        let mut unique = base.clone();
        let mut n = 2;
        while mounts.iter().any(|m| m.name == unique) { unique = format!("{base} {n}"); n += 1; }
        let mount = CustomMount { name: unique, root, auto: true, files, set, game: true };
        let info = mount.info();
        mounts.push(mount);
        Some(info)
    }

    /// Mounts the addon archives of a folder (`tf/custom`'s `<name>.vpk`, or a split one's `<name>_dir.vpk`, as the game reads them),
    /// each under its name, found by itself: what they hold is listed and read like a loose addon's. An archive with no models or
    /// materials, or one that cannot be read, is left out; the numbered parts of a split one are read through its `_dir`.
    pub fn mount_custom_vpks(&self, dir: &Path) -> Vec<CustomInfo> {
        self.mount_custom_vpks_as(dir, None)
    }

    /// As [`Self::mount_custom_vpks`], each archive named `label · <its title>` (its `addoninfo.txt`'s `addontitle`, else its file's
    /// name): Left 4 Dead 2's addons (`left4dead2/addons`, its workshop downloads in `addons/workshop`, each a `<id>.vpk`).
    pub fn mount_custom_vpks_as(&self, dir: &Path, label: Option<&str>) -> Vec<CustomInfo> {
        let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
        let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.is_file() && p.extension().is_some_and(|e| e.eq_ignore_ascii_case("vpk"))).collect();
        paths.sort();
        let mut added = Vec::new();
        for path in paths {
            let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let lower = stem.to_ascii_lowercase();
            // (a split archive's parts: `_000`, `_001`... are read through its `_dir`)
            if lower.rsplit_once('_').is_some_and(|(_, n)| n.len() == 3 && n.chars().all(|c| c.is_ascii_digit())) { continue; }
            let name = lower.strip_suffix("_dir").map(|_| stem[..stem.len() - 4].to_string()).unwrap_or(stem.clone());
            let Ok(set) = Self::open_dirs(std::slice::from_ref(&path)) else { continue };
            if !set.files.keys().any(|k| k.starts_with("models/") || k.starts_with("materials/")) { continue; }
            let name = match label {
                Some(label) => format!("{label} · {}", addon_title(&set).unwrap_or(name)),
                None => name,
            };
            let set = Some(std::sync::Arc::new(set));
            let root = std::fs::canonicalize(&path).unwrap_or(path.clone());
            let mut mounts = self.custom.write().unwrap();
            if let Some(m) = mounts.iter_mut().find(|m| m.root == root) { m.set = set; added.push(m.info()); continue; }
            let mut unique = name.clone();
            let mut n = 2;
            while mounts.iter().any(|m| m.name == unique) { unique = format!("{name} {n}"); n += 1; }
            let mount = CustomMount { name: unique, root, auto: true, files: HashMap::new(), set, game: false };
            added.push(mount.info());
            mounts.push(mount);
        }
        added
    }

    /// Mounts one addon archive (`<name>.vpk`: a Left 4 Dead 2 addon, a TF2 custom .vpk), named by its addoninfo's title or its file's name.
    /// It replaces nothing: a file the games or other addons have too is still theirs by its plain path, and the addon's own copy is read
    /// by its mount's path (`models/@<name>/...`, see [`split_scope`]). Mounted again: its archive is read again.
    /// Unpacks a mod into a folder of loose files (`dest`, made if need be): a `.vpk` (its `_dir`), or a `.zip` of loose files (its
    /// `models/` and `materials/`, wherever they are in it) or of `.vpk`s. How many files were written.
    pub fn unpack_mod(path: &Path, dest: &Path) -> Result<usize, String> {
        let ext = path.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
        let write = |rel: &str, bytes: &[u8]| -> Result<(), String> {
            let out = dest.join(rel);
            if let Some(dir) = out.parent() { std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?; }
            std::fs::write(&out, bytes).map_err(|e| format!("{}: {e}", out.display()))
        };
        let mut count = 0;
        match ext.as_str() {
            "vpk" => {
                let set = Self::open_dirs(std::slice::from_ref(&path.to_path_buf())).map_err(|e| format!("{}: {e}", path.display()))?;
                for key in set.files.keys().filter(|k| k.starts_with("models/") || k.starts_with("materials/")) {
                    let bytes = set.read(key).map_err(|e| e.to_string())?;
                    write(key, &bytes)?;
                    count += 1;
                }
            }
            "zip" => {
                let all = crate::zipfs::ZipFile::open_all(path).map_err(|e| format!("{}: {e}", path.display()))?;
                let names: Vec<String> = all.paths().map(str::to_string).collect();
                for name in &names {
                    let Some(bytes) = all.read(name) else { continue };
                    if name.ends_with("_dir.vpk") || (name.ends_with(".vpk") && !names.iter().any(|n| n.ends_with("_dir.vpk"))) {
                        // (a mod zipped as its .vpk: that unpacked; split archives are not read)
                        let tmp = std::env::temp_dir().join(format!("tf2wb_unpack_{}_{}", std::process::id(), name.rsplit('/').next().unwrap_or("mod.vpk")));
                        std::fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
                        let n = Self::unpack_mod(&tmp, dest);
                        let _ = std::fs::remove_file(&tmp);
                        count += n?;
                        continue;
                    }
                    let parts: Vec<&str> = name.split('/').collect();
                    let Some(at) = parts.iter().position(|p| *p == "models" || *p == "materials") else { continue };
                    if at + 1 >= parts.len() { continue }
                    write(&parts[at..].join("/"), &bytes)?;
                    count += 1;
                }
            }
            _ => return Err("Pick a .vpk or a .zip".into()),
        }
        if count == 0 { return Err(format!("{} has no models or materials in it", path.display())); }
        Ok(count)
    }

    pub fn mount_vpk_file(&self, path: &Path, auto: bool) -> Result<CustomInfo, String> {
        let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        let name = stem.strip_suffix("_dir").map(str::to_string).unwrap_or(stem.clone());
        let set = Self::open_dirs(std::slice::from_ref(&path.to_path_buf())).map_err(|e| format!("{}: {e}", path.display()))?;
        if !set.files.keys().any(|k| k.starts_with("models/") || k.starts_with("materials/")) {
            return Err(format!("{} has no models or materials in it", path.display()));
        }
        let name = addon_title(&set).unwrap_or(name);
        let set = Some(std::sync::Arc::new(set));
        let root = std::fs::canonicalize(path).unwrap_or(path.to_path_buf());
        let mut mounts = self.custom.write().unwrap();
        if let Some(m) = mounts.iter_mut().find(|m| m.root == root) {
            m.set = set;
            return Ok(m.info());
        }
        let mut unique = name.clone();
        let mut n = 2;
        while mounts.iter().any(|m| m.name == unique) { unique = format!("{name} {n}"); n += 1; }
        let mount = CustomMount { name: unique, root, auto, files: HashMap::new(), set, game: false };
        let info = mount.info();
        mounts.push(mount);
        Ok(info)
    }

    /// The models (`models/....mdl`) of one mount, by its name: all of them, the ones the game or another mount has too included (by its
    /// own path, `models/@<mount>/...`).
    pub fn mount_models(&self, name: &str) -> Vec<String> {
        // (its copies of what others have too by its own path, as the props list has them: see custom_models_each)
        self.custom_models_each().into_iter().filter(|(_, n)| n == name).map(|(p, _)| p).collect()
    }

    /// Takes a mounted folder away (one that was found by itself stays).
    pub fn unmount_custom(&self, root: &Path) {
        let canonical = std::fs::canonicalize(root).unwrap_or(root.to_path_buf());
        self.custom.write().unwrap().retain(|m| m.auto || (m.root != canonical && m.root != root));
    }

    /// Takes a mounted folder or game away, whether the user added it or it was found by itself (the Content sources window's switch).
    pub fn forget_custom(&self, root: &Path) {
        let canonical = std::fs::canonicalize(root).unwrap_or(root.to_path_buf());
        self.custom.write().unwrap().retain(|m| m.root != canonical && m.root != root);
    }

    pub fn custom_mounts(&self) -> Vec<CustomInfo> {
        self.custom.read().unwrap().iter().map(CustomMount::info).collect()
    }

    /// The models of the mounted folders (the path, and the name of the folder), by path; one the game has itself is not listed again.
    pub fn custom_models(&self) -> Vec<(String, String)> {
        let mut out: Vec<(String, String)> = self.custom.read().unwrap().iter()
            .flat_map(|m| m.model_paths().into_iter().filter(|k| !self.files.contains_key(*k)).map(|k| (k.to_string(), m.name.clone())).collect::<Vec<_>>())
            .collect();
        out.sort();
        out
    }

    /// The models of every mount with its name, each copy of a path that several mounts (or the game) have by that mount's own path
    /// (`models/@<mount>/...`, see [`split_scope`]): two addons replacing the same model are listed, and put in a scene, as two. A path
    /// only one has stays plain.
    pub fn custom_models_each(&self) -> Vec<(String, String)> {
        // (another game's copies of what the game has, Half-Life 2's models in Garry's Mod's content, are the game's: left out, as before)
        let all: Vec<(String, String)> = self.custom.read().unwrap().iter()
            .flat_map(|m| m.model_paths().into_iter().filter(|k| !(m.game && self.files.contains_key(*k))).map(|k| (k.to_string(), m.name.clone())).collect::<Vec<_>>())
            .collect();
        let mut count: HashMap<&str, usize> = HashMap::new();
        for (p, _) in &all { *count.entry(p.as_str()).or_default() += 1; }
        let mut out: Vec<(String, String)> = all.iter().map(|(p, name)| {
            let shared = count[p.as_str()] > 1 || self.files.contains_key(p);
            (if shared { scoped(&scope_key(name), p) } else { p.clone() }, name.clone())
        }).collect();
        out.sort();
        out.dedup();
        out
    }

    /// Mounts the files a map packs (`tf/maps/<name>.bsp`), once. Errors when the game folder has no such map.
    pub fn mount_map(&self, name: &str) -> std::io::Result<()> {
        let name = name.trim_end_matches(".bsp").to_ascii_lowercase();
        let bad = || std::io::Error::new(std::io::ErrorKind::InvalidInput, "not a map name");
        if self.maps.read().unwrap().iter().any(|(n, _)| *n == name) { return Ok(()); }
        let path = self.map_path(&name).ok_or_else(bad)?;
        if !path.is_file() { return Err(std::io::Error::new(std::io::ErrorKind::NotFound, format!("{name}.bsp is not in the game folder"))); }
        let zip = ZipFile::open_bsp(&path)?;
        let mut maps = self.maps.write().unwrap();
        if !maps.iter().any(|(n, _)| *n == name) { maps.push((name, zip)); }
        Ok(())
    }

    /// The paths of the files packed in the mounted maps that start with `prefix` (lower case: `particles/`).
    pub fn map_packed_paths(&self, prefix: &str) -> Vec<String> {
        let p = prefix.to_ascii_lowercase();
        self.maps.read().unwrap().iter().flat_map(|(_, zip)| zip.paths().filter(|q| q.starts_with(&p)).map(str::to_owned).collect::<Vec<_>>()).collect()
    }

    /// A file packed in a mounted map (its pakfile), not one of the game's: what a map brings of its own (its particles).
    pub fn map_packed(&self, path: &str) -> Option<Vec<u8>> {
        let key = Self::norm(path);
        self.maps.read().unwrap().iter().find_map(|(_, zip)| zip.read(&key))
    }

    /// The paths (lower case) of the game's files and of the mounted maps' packed files that start with `prefix`, sorted.
    pub fn files_with_prefix(&self, prefix: &str) -> Vec<String> {
        let prefix = Self::norm(prefix);
        let start = self.sorted.partition_point(|p| p.as_str() < prefix.as_str());
        let mut out: Vec<String> = self.sorted[start..].iter().take_while(|p| p.starts_with(&prefix)).cloned().collect();
        for (_, zip) in self.maps.read().unwrap().iter() {
            out.extend(zip.paths().filter(|p| p.starts_with(&prefix)).map(str::to_string));
        }
        out.sort();
        out.dedup();
        out
    }

    /// A file of a mounted map's pakfile.
    /// Where a map is, by its name: the game's own (`cp_dustbowl`: tf/maps), or one of the others by its path from tf/ without `.bsp`
    /// (`download/maps/x`, a server's; `custom/<pack>/maps/x`; `maps/workshop/<id>/x`), or a Steam Workshop download
    /// (`steam-workshop/<id>/x`: steamapps/workshop/content/440). None for a name that is none of these (or climbs out with `..`).
    pub fn map_path(&self, name: &str) -> Option<PathBuf> {
        let root = self.loose_root.as_ref()?;
        let name = name.trim_end_matches(".bsp");
        let parts: Vec<&str> = name.split('/').collect();
        let fine = |p: &str| !p.is_empty() && p != "." && p != ".." && !p.contains('\\') && !p.contains(':');
        if parts.iter().any(|p| !fine(p)) {
            return None;
        }
        match parts.as_slice() {
            [map] if map.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-' || b == b'.') => Some(root.join("maps").join(format!("{map}.bsp"))),
            ["download", "maps", map] => Some(root.join("download").join("maps").join(format!("{map}.bsp"))),
            ["custom", pack, "maps", map] => Some(root.join("custom").join(pack).join("maps").join(format!("{map}.bsp"))),
            ["maps", "workshop", rest @ ..] if !rest.is_empty() => {
                let mut p = root.join("maps").join("workshop");
                for r in &rest[..rest.len() - 1] { p = p.join(r); }
                Some(p.join(format!("{}.bsp", rest[rest.len() - 1])))
            }
            ["steam-workshop", id, map] => Some(steam_workshop(root)?.join(id).join(format!("{map}.bsp"))),
            // Source Filmmaker's workshop: the maps of the items it unpacked, and of those Steam keeps (in their maps folder or not)
            ["sfm", map] => crate::steam::sfm_workshop_dirs(root).into_iter().map(|d| d.join("maps").join(format!("{map}.bsp"))).find(|p| p.is_file()),
            // another Source game's maps, by its install folder and content folder (`game/Half-Life 2/hl2/d1_trainstation_01`)
            ["game", install, dir, map] => Some(self.game_maps_dir(install, dir)?.join(format!("{map}.bsp"))),
            // a Garry's Mod addon's map (a workshop download's .gma), by its addon's key (see `gmod_maps`): copied out to be read
            ["gmod", key, map] => self.gmod_map_file(key, map),
            ["sfm-workshop", id, map] => crate::steam::sfm_workshop_dirs(root).into_iter().flat_map(|d| [d.join(id).join("maps").join(format!("{map}.bsp")), d.join(id).join(format!("{map}.bsp"))]).find(|p| p.is_file()),
            _ => None,
        }
    }

    /// The key of a Garry's Mod addon in map names (`gmod/<key>/<map>`): its workshop item's number (the folder it is in), or its file's name.
    fn gmod_key(root: &Path) -> String {
        let stem = root.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let parent = root.parent().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let raw = if !parent.is_empty() && parent.bytes().all(|b| b.is_ascii_digit()) { parent } else { stem };
        raw.chars().map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.' { c } else { '_' }).collect()
    }

    /// The maps of the mounted Garry's Mod addons (the `maps/*.bsp` in their archives), as map names `gmod/<addon's key>/<map>`.
    pub fn gmod_maps(&self) -> Vec<String> {
        let mut out = Vec::new();
        for m in self.custom.read().unwrap().iter().filter(|m| !m.game) {
            let key = Self::gmod_key(&m.root);
            for (k, f) in &m.files {
                if !matches!(f, CustomFile::Packed(..)) { continue; }
                let Some(map) = k.strip_prefix("maps/").and_then(|r| r.strip_suffix(".bsp")) else { continue };
                if map.is_empty() || map.contains('/') { continue; }
                out.push(format!("gmod/{key}/{map}"));
            }
        }
        out
    }

    /// A Garry's Mod addon's map as a file to read: copied out of its archive into the unpack cache once (again when its size changed).
    fn gmod_map_file(&self, key: &str, map: &str) -> Option<PathBuf> {
        let cache = self.gmod_cache.read().unwrap().clone()?;
        let mounts = self.custom.read().unwrap();
        let m = mounts.iter().filter(|m| !m.game).find(|m| Self::gmod_key(&m.root).eq_ignore_ascii_case(key))?;
        let wanted = format!("maps/{}.bsp", map.to_ascii_lowercase());
        let (_, file) = m.files.iter().find(|(k, _)| k.as_str() == wanted)?;
        let CustomFile::Packed(archive, entry) = file else { return None };
        let out = cache.join("maps").join(key).join(format!("{map}.bsp"));
        if std::fs::metadata(&out).map(|md| md.len()).ok() != Some(entry.size) {
            let bytes = crate::gma::read_entry(archive, *entry, usize::MAX).ok()?;
            std::fs::create_dir_all(out.parent()?).ok()?;
            let tmp = out.with_extension("part");
            std::fs::write(&tmp, &bytes).ok()?;
            std::fs::rename(&tmp, &out).ok()?;
        }
        Some(out)
    }

    /// The `maps` folder of another Source game whose content is mounted (see [`Self::mount_game`]), by the folder it is installed in and
    /// its content folder.
    pub fn game_maps_dir(&self, install: &str, dir: &str) -> Option<PathBuf> {
        self.custom.read().unwrap().iter()
            .filter(|m| m.game)
            .find(|m| m.root.file_name().is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(dir))
                && m.root.parent().and_then(|p| p.file_name()).is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case(install)))
            .map(|m| m.root.join("maps"))
    }

    /// A file of one mounted map's own files (see [`Self::mount_map`]), not of the others.
    pub fn map_file(&self, map: &str, key: &str) -> Option<Vec<u8>> {
        let map = map.trim_end_matches(".bsp").to_ascii_lowercase();
        self.maps.read().unwrap().iter().find(|(n, _)| *n == map).and_then(|(_, z)| z.read(key))
    }

    fn map_read(&self, key: &str) -> Option<Vec<u8>> {
        self.maps.read().unwrap().iter().find(|(_, z)| z.contains(key)).and_then(|(_, z)| z.read(key))
    }

    fn map_size(&self, key: &str) -> Option<u64> {
        self.maps.read().unwrap().iter().find_map(|(_, z)| z.size_of(key))
    }

    /// The particle files (`particles/*.pcf`) of the mounted Source games (Half-Life 2, Garry's Mod...): their game's name and each
    /// file's path in it, read from its archives (the low-end `_dx80` ones left out, as the game's own are).
    pub fn game_particle_files(&self) -> Vec<(String, String)> {
        let mut out = Vec::new();
        for m in self.custom.read().unwrap().iter().filter(|m| m.game) {
            let keys = m.files.keys().chain(m.set.iter().flat_map(|s| s.files.keys()));
            let mut paths: Vec<String> = keys.filter(|k| k.starts_with("particles/") && k.ends_with(".pcf") && !k.contains("_dx80")).cloned().collect();
            paths.sort();
            paths.dedup();
            out.extend(paths.into_iter().map(|p| (m.name.clone(), p)));
        }
        out
    }

    /// A file of one mounted Source game, by its name (as [`Self::game_particle_files`] gives it; case ignored): its own, not the
    /// game's or another mount's of the same path.
    pub fn read_from_game(&self, game: &str, path: &str) -> Result<Vec<u8>, VpkError> {
        let key = Self::norm(path);
        let file = self.custom.read().unwrap().iter().filter(|m| m.game && m.name.eq_ignore_ascii_case(game)).find_map(|m| m.get(&key));
        match file { Some(f) => f.read(usize::MAX), None => Err(VpkError::NotFound(path.to_string())) }
    }

    /// The mount the path names (`models/@<mount>/...`), else the one this thread reads first (see [`with_scope`]), and the plain path.
    fn scope_of(path: &str) -> (Option<String>, String) {
        match split_scope(path) { Some((s, plain)) => (Some(s), plain), None => (current_scope(), path.to_string()) }
    }

    /// A file of one mount by its name (any case): what it has at the plain path.
    fn mount_file(&self, scope: &str, key: &str) -> Option<CustomFile> {
        self.custom.read().unwrap().iter().find(|m| scope_key(&m.name).eq_ignore_ascii_case(scope)).and_then(|m| m.get(key))
    }

    /// The scoped mount's file for a path (see scope_of), and the plain path to look up otherwise: the mount's own copy first, then the
    /// file as anything else has it (a path of a mount that lacks it, or no longer is, reads as the plain path does).
    fn scoped_lookup(&self, path: &str) -> (Option<CustomFile>, String) {
        let (scope, plain) = Self::scope_of(path);
        let file = scope.and_then(|s| self.mount_file(&s, &Self::norm(&plain)));
        (file, plain)
    }

    /// A mounted file by its plain path: a mounted game's own first (Left 4 Dead 2's first aid kit is Left 4 Dead 2's, whatever its addons
    /// have there: an addon's copy is read by its own path, models/@<addon>/...), then the folders and addons in the order they were mounted.
    fn custom_path(&self, key: &str) -> Option<CustomFile> {
        let mounts = self.custom.read().unwrap();
        mounts.iter().filter(|m| m.game).find_map(|m| m.get(key)).or_else(|| mounts.iter().filter(|m| !m.game).find_map(|m| m.get(key)))
    }

    /// What `tf/custom` puts in place of a file, when it is to override the game's: its folders and `.vpk`s in the order the game's
    /// `custom/*` search path takes them, by name (the first has it: why an addon named `!!...` wins and one named `zz...` loses).
    fn override_path(&self, key: &str) -> Option<CustomFile> {
        let over = self.overrides.read().unwrap();
        let dir = over.as_ref()?;
        let mounts = self.custom.read().unwrap();
        let mut ours: Vec<&CustomMount> = mounts.iter().filter(|m| !m.game && m.root.starts_with(dir)).collect();
        ours.sort_by_key(|m| m.root.file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()).unwrap_or_default());
        ours.into_iter().find_map(|m| m.get(key))
    }

    /// Whether tf/custom is over the game's files (see [`Self::set_custom_overrides`]).
    pub fn custom_overrides_on(&self) -> bool { self.overrides.read().unwrap().is_some() }

    /// Lets the addons of the game's custom folder (`dir`: `tf/custom`, its folders and `.vpk`s) replace the game's own files, as in the
    /// game (None: the game's files win, and the addons only add what the game lacks).
    pub fn set_custom_overrides(&self, dir: Option<&Path>) {
        *self.overrides.write().unwrap() = dir.map(|d| std::fs::canonicalize(d).unwrap_or(d.to_path_buf()));
    }

    pub fn archive_stamp(&self) -> u64 {
        let mut h: u64 = 0xcbf29ce484222325;
        let mut mix = |bytes: &[u8]| for b in bytes { h = (h ^ *b as u64).wrapping_mul(0x100000001b3); };
        for d in &self.dirs {
            mix(d.path.to_string_lossy().as_bytes());
            if let Ok(m) = std::fs::metadata(&d.path) {
                mix(&m.len().to_le_bytes());
                if let Some(t) = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()) { mix(&t.as_secs().to_le_bytes()); }
            }
        }
        // (with tf/custom over the game's files, what it has is part of what a picture shows: its addons and their dates)
        if let Some(dir) = self.overrides.read().unwrap().as_ref() {
            mix(b"overrides");
            for m in self.custom.read().unwrap().iter().filter(|m| !m.game && m.root.starts_with(dir)) {
                mix(m.root.to_string_lossy().as_bytes());
                mix(&(m.files.len() as u64).to_le_bytes());
                if let Some(t) = std::fs::metadata(&m.root).ok().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()) { mix(&t.as_secs().to_le_bytes()); }
            }
        }
        h
    }

    /// The game a file of the archives belongs to, by the start of the archive's name (`tf2_misc` is `tf2`, `hl2_textures` is `hl2`): the game
    /// folder's own archives win over the Half-Life 2 ones for a path both have. Empty for a file that is in no archive (a loose file, a zip).
    pub fn source_game(&self, path: &str) -> &str {
        self.files.get(&Self::norm(path)).and_then(|e| self.dirs.get(e.dir as usize)).map(|d| d.base.split('_').next().unwrap_or("")).unwrap_or("")
    }

    /// Whether the game itself has the file: in its archives, or loose in its folder (not only in a zip, a mount or a compile of the app).
    pub fn in_game(&self, path: &str) -> bool {
        self.files.contains_key(&Self::norm(path)) || self.loose_path(path).is_some()
    }

    pub fn contains(&self, path: &str) -> bool {
        let (file, plain) = self.scoped_lookup(path);
        if file.is_some() { return true; }
        let path = plain.as_str();
        self.compiled_path(path).is_some() || self.files.contains_key(&Self::norm(path)) || self.loose_path(path).is_some() || self.workshop.read().unwrap().files.contains_key(&Self::norm(path)) || self.custom_path(&Self::norm(path)).is_some() || self.map_size(&Self::norm(path)).is_some()
    }

    pub fn size_of(&self, path: &str) -> Option<u64> {
        let (file, plain) = self.scoped_lookup(path);
        if let Some(f) = file { return f.size(); }
        let path = plain.as_str();
        if let Some(p) = self.loose_path(path) {
            return std::fs::metadata(p).ok().map(|m| m.len());
        }
        let key = Self::norm(path);
        {
            let mount = self.workshop.read().unwrap();
            if let Some(&z) = mount.files.get(&key) {
                return mount.zips[z].size_of(&key);
            }
        }
        self.override_path(&key).and_then(|f| f.size()).or_else(|| self.files.get(&key).map(Entry::size)).or_else(|| self.custom_path(&key).and_then(|f| f.size())).or_else(|| self.map_size(&key))
    }

    /// Lists the immediate children of `dir` ("" for the root).
    pub fn list_dir(&self, dir: &str) -> DirListing {
        let dir = Self::norm(dir);
        let prefix = if dir.is_empty() { String::new() } else { format!("{dir}/") };
        let mut out = DirListing::default();
        let mut i = self.sorted.partition_point(|p| p.as_str() < prefix.as_str());
        while i < self.sorted.len() && self.sorted[i].starts_with(&prefix) {
            let rest = &self.sorted[i][prefix.len()..];
            if let Some(slash) = rest.find('/') {
                let seg = &rest[..slash];
                out.dirs.push(seg.to_string());
                // Skip the whole subtree: '/' + 1 == '0'.
                let next = format!("{prefix}{seg}0");
                i += self.sorted[i..].partition_point(|p| p.as_str() < next.as_str());
            } else {
                let size = self.files.get(&self.sorted[i]).map_or(0, Entry::size);
                out.files.push(FileItem { name: rest.to_string(), size });
                i += 1;
            }
        }
        out
    }

    /// Case-insensitive substring search over full paths.
    pub fn search(&self, query: &str, limit: usize) -> Vec<&str> {
        let q = query.to_ascii_lowercase();
        self.sorted
            .iter()
            .filter(|p| p.contains(&q))
            .take(limit)
            .map(String::as_str)
            .collect()
    }

    pub fn read(&self, path: &str) -> Result<Vec<u8>, VpkError> {
        self.read_prefix(path, usize::MAX)
    }

    /// Reads at most `max` bytes from the start of the file.
    pub fn read_prefix(&self, path: &str, max: usize) -> Result<Vec<u8>, VpkError> {
        let (file, plain) = self.scoped_lookup(path);
        if let Some(f) = file { return f.read(max); }
        self.read_prefix_inner(&plain, max)
    }

    fn read_prefix_inner(&self, path: &str, max: usize) -> Result<Vec<u8>, VpkError> {
        if let Some(p) = self.compiled_path(path) {
            let mut out = Vec::new();
            File::open(&p).map_err(io_err(&p))?.take(max as u64).read_to_end(&mut out).map_err(io_err(&p))?;
            return Ok(out);
        }
        if let Some(f) = self.override_path(&Self::norm(path)) {
            return f.read(max);
        }
        if let Some(p) = self.loose_path(path) {
            let mut f = File::open(&p).map_err(io_err(&p))?;
            let mut out = Vec::new();
            f.by_ref().take(max as u64).read_to_end(&mut out).map_err(io_err(&p))?;
            return Ok(out);
        }
        let key = Self::norm(path);
        {
            let mount = self.workshop.read().unwrap();
            if let Some(&z) = mount.files.get(&key) {
                if let Some(mut bytes) = mount.zips[z].read(&key) {
                    bytes.truncate(max);
                    return Ok(bytes);
                }
            }
        }
        self.read_archived_inner(path, max, true)
    }

    /// The file as the game's archives have it: a loose file of the game folder (a texture the user extracted over one of the game's, say)
    /// does not replace it. For what must look the same on every machine.
    pub fn read_archived(&self, path: &str) -> Result<Vec<u8>, VpkError> {
        self.read_archived_inner(path, usize::MAX, false)
    }

    fn read_archived_inner(&self, path: &str, max: usize, custom: bool) -> Result<Vec<u8>, VpkError> {
        let key = Self::norm(path);
        let Some(e) = self.files.get(&key).copied() else {
            // not in the game: a folder the user mounted may have it
            if !custom { return Err(VpkError::NotFound(path.to_string())); }
            if let Some(f) = self.custom_path(&key) {
                return f.read(max);
            }
            if let Some(mut bytes) = self.map_read(&key) {
                bytes.truncate(max);
                return Ok(bytes);
            }
            return Err(VpkError::NotFound(path.to_string()));
        };
        let d = &self.dirs[e.dir as usize];
        let total = (e.size() as usize).min(max);
        let mut out = Vec::with_capacity(total);

        if e.preload_len > 0 {
            let mut f = File::open(&d.path).map_err(io_err(&d.path))?;
            f.seek(SeekFrom::Start(e.preload_off)).map_err(io_err(&d.path))?;
            let n = (e.preload_len as usize).min(total);
            out.resize(n, 0);
            f.read_exact(&mut out).map_err(io_err(&d.path))?;
        }
        let remaining = total - out.len();
        if remaining > 0 {
            let (apath, start) = if e.archive == DIR_ARCHIVE {
                (d.path.clone(), d.data_start + e.offset as u64)
            } else {
                let name = format!("{}_{:03}.vpk", d.base, e.archive);
                (d.path.with_file_name(name), e.offset as u64)
            };
            let mut f = File::open(&apath).map_err(io_err(&apath))?;
            f.seek(SeekFrom::Start(start)).map_err(io_err(&apath))?;
            let at = out.len();
            out.resize(at + remaining, 0);
            f.read_exact(&mut out[at..]).map_err(io_err(&apath))?;
        }
        Ok(out)
    }
}

/// The Steam Workshop downloads of TF2 (steamapps/workshop/content/440), from its tf folder (steamapps/common/Team Fortress 2/tf).
pub fn steam_workshop(tf: &Path) -> Option<PathBuf> {
    let steamapps = tf.parent()?.parent()?.parent()?;
    Some(steamapps.join("workshop").join("content").join("440"))
}
