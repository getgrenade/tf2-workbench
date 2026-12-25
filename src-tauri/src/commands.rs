use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use source_formats::{steam, VpkSet};
use tauri::State;

use crate::state::AppState;
use workbench_core::game::{gib_definitions, pcf_system_names, unusual_effects, UnusualEffectDto};

#[derive(Serialize)]
pub struct ArchiveDto {
    name: String,
    files: usize,
    bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexDto {
    tf_dir: String,
    total_files: usize,
    total_bytes: u64,
    millis: u128,
    archives: Vec<ArchiveDto>,
}

#[derive(Serialize)]
pub struct FileDto {
    name: String,
    size: u64,
}

#[derive(Serialize)]
pub struct DirDto {
    dirs: Vec<String>,
    files: Vec<FileDto>,
}

#[derive(Serialize)]
pub struct PreviewDto {
    size: u64,
    /// First bytes of the file.
    head: Vec<u8>,
}

/// What the compiler tab sends to build an item (see `source_formats::itemcompile`).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemBuildRequest {
    name: String,
    display_name: String,
    prefab: String,
    equip_region: String,
    bodygroups: Vec<String>,
    paintable: bool,
    classes: Vec<ClassRequest>,
    materials: Vec<MaterialRequest>,
    icon: String,
    /** "none": exact textures; anything else: DXT, as the importer makes them. */
    #[serde(default)] compression: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClassRequest { folder: String, #[serde(default)] qc_extra: String, #[serde(default)] lod_commands: Vec<Vec<String>>, lods: Vec<LodRequest> }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LodRequest { source_path: String, smd: String, #[serde(default)] dmx: Option<Vec<u8>>, triangles: u32, vertices: u32 }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueRequest { vmt: String, color: Option<String> }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialRequest { blue: Option<BlueRequest>, source_name: String, vmt: String, color: Option<String>, normal: Option<String>, phongexponent: Option<String>, illum: Option<String>, #[serde(default)] paintable: bool }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemBuildResult { zip: String, session: String, log: Vec<String>, millis: u64 }

/// What the compiler tab sends to build a prop (see `source_formats::propcompile`).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropBuildRequest {
    name: String,
    folder: String,
    surfaceprop: String,
    mass: f32,
    static_prop: bool,
    #[serde(default)] collision: Option<String>,
    #[serde(default)] concave: bool,
    lods: Vec<LodRequest>,
    materials: Vec<PropMaterialRequest>,
    max_texture: u32,
    #[serde(default)] qc_extra: String,
    /** The text of the file that opens the prop again in the compiler. */
    #[serde(default)] session: String,
    /** The folder the files go to (the game's custom folder, or beside a map). */
    out_dir: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropMaterialRequest { name: String, vmt: String, color: Option<String>, normal: Option<String>, phongexponent: Option<String>, illum: Option<String>, #[serde(default)] compression: String }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PropBuildResult { folder: String, files: Vec<String>, log: Vec<String>, millis: u64 }

/// Builds a prop into the folder the artist chose: the compiled model, the materials and the sources.
#[tauri::command]
pub async fn build_prop(app: tauri::AppHandle, state: State<'_, AppState>, request: PropBuildRequest) -> Result<PropBuildResult, String> {
    use source_formats::{itemcompile::LodSpec, propcompile::{build, PropMaterialSpec, PropSpec}};
    let vpk = state.vpk()?;
    let path = |p: Option<String>| p.filter(|p| !p.trim().is_empty()).map(PathBuf::from);
    if request.out_dir.trim().is_empty() { return Err("Choose the folder the prop is written to".into()); }
    let out = PathBuf::from(&request.out_dir);
    let spec = PropSpec {
        name: request.name, folder: request.folder, surfaceprop: request.surfaceprop, mass: request.mass, static_prop: request.static_prop,
        collision: request.collision.filter(|c| !c.trim().is_empty()), concave: request.concave,
        lods: request.lods.into_iter().map(|l| LodSpec { source_path: l.source_path, smd: l.smd, dmx: l.dmx, triangles: l.triangles, vertices: l.vertices }).collect(),
        materials: request.materials.into_iter().map(|m| PropMaterialSpec { name: m.name, vmt: m.vmt, color: path(m.color), normal: path(m.normal), phongexponent: path(m.phongexponent), illum: path(m.illum), compression: if m.compression == "none" { source_formats::vtf_write::Compression::None } else { source_formats::vtf_write::Compression::Dxt } }).collect(),
        max_texture: request.max_texture, qc_extra: request.qc_extra, session: request.session,
    };
    let work = std::env::temp_dir().join("tf2-workbench-prop-build");
    let mounted = out.clone();
    let built = tauri::async_runtime::spawn_blocking({ let vpk = vpk.clone(); move || build(&vpk, &spec, &out, &work) }).await.map_err(|e| e.to_string())??;
    // the folder it went to is mounted (or read again), so that the prop shows in the prop browser and in the scene
    if let Ok(added) = vpk.mount_custom(&mounted, false) { let _ = keep_custom_content(&app, &state, &added); }
    Ok(PropBuildResult { folder: built.folder.to_string_lossy().into_owned(), files: built.files, log: built.log, millis: built.millis as u64 })
}

/// Builds an item into the zip the game's importer would write, in the importer's own folder (tf/workshop/import_source), and mounts it.
#[tauri::command]
pub async fn build_item(state: State<'_, AppState>, request: ItemBuildRequest) -> Result<ItemBuildResult, String> {
    use source_formats::itemcompile::{build, BlueSpec, ClassSpec, ItemSpec, LodSpec, MaterialSpec};
    let vpk = state.vpk()?;
    let tf = vpk.game_root().ok_or("TF2's game folder is unavailable")?.to_path_buf();
    let path = |p: Option<String>| p.filter(|p| !p.trim().is_empty()).map(PathBuf::from);
    let spec = ItemSpec {
        name: request.name, display_name: request.display_name, prefab: request.prefab, equip_region: request.equip_region,
        bodygroups: request.bodygroups, paintable: request.paintable, icon: PathBuf::from(request.icon),
        compression: if request.compression == "none" { source_formats::vtf_write::Compression::None } else { source_formats::vtf_write::Compression::Dxt },
        classes: request.classes.into_iter().map(|c| ClassSpec { folder: c.folder, qc_extra: c.qc_extra, lod_commands: c.lod_commands, lods: c.lods.into_iter().map(|l| LodSpec { source_path: l.source_path, smd: l.smd, dmx: l.dmx, triangles: l.triangles, vertices: l.vertices }).collect() }).collect(),
        materials: request.materials.into_iter().map(|m| MaterialSpec { source_name: m.source_name, vmt: m.vmt, color: path(m.color), normal: path(m.normal), phongexponent: path(m.phongexponent), illum: path(m.illum), paintable: m.paintable, blue: m.blue.map(|b| BlueSpec { vmt: b.vmt, color: path(b.color) }) }).collect(),
    };
    let out = tf.join("workshop").join("import_source");
    let work = std::env::temp_dir().join("tf2-workbench-item-build");
    let built = tauri::async_runtime::spawn_blocking(move || build(&vpk, &spec, &out, &work)).await.map_err(|e| e.to_string())??;
    state.refresh_workshop()?;
    Ok(ItemBuildResult { zip: built.zip.to_string_lossy().into_owned(), session: built.session.to_string_lossy().into_owned(), log: built.log, millis: built.millis as u64 })
}

/// Starts TF2 on a map wearing a character's loadout (see workbench_core::ingame), sends the TF2 that is open there, or dresses its
/// players again when it is on the map already: which of them it did.
#[tauri::command]
pub async fn preview_in_game(state: State<'_, AppState>, loadout: workbench_core::ingame::InGameLoadout) -> Result<&'static str, String> {
    let vpk = state.vpk()?;
    let schema = state.item_schema()?;
    let launched = tauri::async_runtime::spawn_blocking(move || workbench_core::ingame::launch(&vpk, &schema, &loadout)).await.map_err(|e| e.to_string())??;
    use workbench_core::ingame::Launched;
    Ok(match launched { Launched::Started => "started", Launched::Sent => "sent", Launched::Updated => "updated" })
}

/// Takes the in-game preview out of TF2: the player's own binds and camera settings back, its folder deleted (see
/// workbench_core::ingame::clean_up).
#[tauri::command]
pub async fn clean_up_in_game(state: State<'_, AppState>) -> Result<(), String> {
    let vpk = state.vpk()?;
    tauri::async_runtime::spawn_blocking(move || {
        let tf = vpk.game_root().ok_or("TF2's game folder is unavailable")?;
        workbench_core::ingame::clean_up(tf)
    }).await.map_err(|e| e.to_string())?
}

/// Shows a file in the file explorer (an item's archive), or opens a folder (where a prop was built).
#[tauri::command]
pub fn reveal_file(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if p.is_dir() {
        use std::os::windows::process::CommandExt;
        // (the \\?\ prefix of a canonical path is one explorer does not take: it opens Documents instead)
        let plain = p.canonicalize().unwrap_or(p).to_string_lossy().replace(r"\\?\", "").replace('/', "\\");
        std::process::Command::new("explorer").raw_arg(format!("\"{plain}\"")).spawn().map_err(|e| e.to_string())?;
        return Ok(());
    }
    if !p.exists() || p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() != Some("zip") { return Err("Not an item archive".into()); }
    // explorer wants one backslashed path, quoted, with no \\? prefix; anything else and it opens Documents instead
    use std::os::windows::process::CommandExt;
    let plain = p.canonicalize().unwrap_or(p).to_string_lossy().replace(r"\\?\", "").replace('/', "\\");
    std::process::Command::new("explorer").raw_arg(format!("/select,\"{plain}\"")).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

/// The text of a prop's session file (the `.prop.txt` the prop compiler writes beside the models folder).
#[tauri::command]
pub fn read_prop_session(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if !p.to_string_lossy().to_ascii_lowercase().ends_with(".txt") { return Err("not a prop session file (.txt)".into()); }
    let len = std::fs::metadata(&p).map_err(|e| format!("{path}: {e}"))?.len();
    if len > 4 << 20 { return Err(format!("{path} is larger than 4 MB")); }
    std::fs::read_to_string(&p).map_err(|e| format!("{path}: {e}"))
}

/// Rescans the workshop importer's zips (new, rebuilt or removed ones) without reindexing the game.
#[tauri::command]
pub fn refresh_workshop(state: State<'_, AppState>) -> Result<(), String> {
    state.refresh_workshop()
}

/// Copies an item zip (a taunt the game's importer built) into the importer's own folder, `tf/workshop/import_source`, beside the cosmetics:
/// it stays, as the importer's own zips do (the next workshop refresh mounts it). Returns where it went and whether one of that name was
/// replaced; a zip already there is left as it is.
#[tauri::command]
pub fn install_workshop_zip(state: State<'_, AppState>, path: String) -> Result<serde_json::Value, String> {
    let src = PathBuf::from(&path);
    if src.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() != Some("zip") { return Err("an item zip is a .zip".into()); }
    let name = src.file_name().ok_or("no file name")?.to_owned();
    let dir = state.vpk()?.game_root().ok_or("TF2's game folder is unavailable")?.join("workshop").join("import_source");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let dest = dir.join(&name);
    let same = std::fs::canonicalize(&src).ok().zip(std::fs::canonicalize(&dest).ok()).is_some_and(|(a, b)| a == b);
    let replaced = !same && dest.exists();
    if !same { std::fs::copy(&src, &dest).map_err(|e| format!("{}: {e}", dest.display()))?; }
    Ok(serde_json::json!({ "path": dest.to_string_lossy(), "replaced": replaced, "already": same }))
}

/// Deletes a workshop item's zip (by its file name, no `.zip`) from the importer's folder, `tf/workshop/import_source`, and nothing outside
/// it; the next workshop refresh forgets its item.
#[tauri::command]
pub fn delete_workshop_zip(state: State<'_, AppState>, name: String) -> Result<(), String> {
    if name.is_empty() || name.contains(['/', '\\', ':']) || name.contains("..") { return Err("not a zip's name".into()); }
    let dir = state.vpk()?.game_root().ok_or("TF2's game folder is unavailable")?.join("workshop").join("import_source");
    let path = dir.join(format!("{name}.zip"));
    if !path.is_file() { return Err(format!("{} is not in the importer's folder", path.display())); }
    std::fs::remove_file(&path).map_err(|e| format!("{}: {e}", path.display()))
}

/// Takes dropped item zips to mount in place (read-only, this session only): the next workshop refresh mounts them, and their cosmetics
/// show under Workshop without copying into the game folder.
#[tauri::command]
pub fn mount_item_zips(state: State<'_, AppState>, paths: Vec<String>) -> Result<(), String> {
    state.mount_item_zips(paths.into_iter().map(PathBuf::from).collect())
}

/// The maps in the game's `maps` folder.
#[tauri::command]
pub async fn list_maps(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    workbench_core::map::list_maps(&state)
}

/// A map's picture beyond the game's own menu thumbnails (those the front end reads from the archives): another game's (Garry's Mod's
/// `maps/thumb/<map>.png`), or a workshop map's preview picture, as the Steam Workshop shows it (asked of Steam once and kept on disk).
/// The picture file's bytes (PNG or JPEG), or nothing (an empty body).
#[tauri::command]
pub async fn map_thumbnail(app: tauri::AppHandle, state: State<'_, AppState>, name: String) -> Result<tauri::ipc::Response, String> {
    let vpk = state.vpk()?;
    let cache = thumb_root(&app).ok().map(|d| d.join("workshop"));
    let bytes = tauri::async_runtime::spawn_blocking(move || map_thumbnail_bytes(&vpk, cache.as_deref(), &name)).await.map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes.unwrap_or_default()))
}

fn map_thumbnail_bytes(vpk: &VpkSet, cache: Option<&std::path::Path>, name: &str) -> Option<Vec<u8>> {
    let parts: Vec<&str> = name.trim_end_matches(".bsp").split('/').collect();
    let is_image = |b: &[u8]| b.starts_with(b"\x89PNG") || b.starts_with(&[0xff, 0xd8]);
    // another game's: Garry's Mod keeps a picture of each map in maps/thumb (older ones beside the map)
    if let ["game", install, dir, map] = parts.as_slice() {
        if let Some(maps) = vpk.game_maps_dir(install, dir) {
            for p in [maps.join("thumb").join(format!("{map}.png")), maps.join(format!("{map}.png")), maps.join("thumb").join(format!("{map}.jpg"))] {
                if let Ok(b) = std::fs::read(&p) { if is_image(&b) { return Some(b); } }
            }
        }
        for p in [format!("maps/thumb/{map}.png"), format!("maps/{map}.png")] {
            if let Ok(b) = vpk.read(&p) { if is_image(&b) { return Some(b); } }
        }
        return None;
    }
    let id = workshop_id(&parts)?;
    workshop_preview(&id, cache).filter(|b| is_image(b))
}

/// The Steam Workshop item a map is of: its folder (`steam-workshop/<id>/…`, `sfm-workshop/<id>/…`, `maps/workshop/<id>/…`) or
/// the `.ugc<id>` TF2 gives the file of a workshop map it downloaded.
fn workshop_id(parts: &[&str]) -> Option<String> {
    let numeric = |s: &str| s.len() >= 4 && s.bytes().all(|b| b.is_ascii_digit());
    match parts {
        ["steam-workshop" | "sfm-workshop", id, ..] if numeric(id) => Some(id.to_string()),
        ["maps", "workshop", rest @ ..] => {
            let last = rest.last()?.to_ascii_lowercase();
            if let Some(i) = last.rfind(".ugc") {
                let id = &last[i + 4..];
                if numeric(id) { return Some(id.to_string()); }
            }
            rest.iter().rev().skip(1).find(|s| numeric(s)).map(|s| s.to_string())
        }
        _ => None,
    }
}

/// A Workshop item's preview picture: kept in `cache` once read; otherwise its address asked of Steam's Web API
/// (ISteamRemoteStorage/GetPublishedFileDetails, which needs no key) and the picture downloaded, with Windows' own curl.
/// An item asked of Steam without an answer is not asked again in this run.
fn workshop_preview(id: &str, cache: Option<&std::path::Path>) -> Option<Vec<u8>> {
    static MISSED: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
    let file = cache.map(|c| c.join(format!("{id}.img")));
    if let Some(b) = file.as_ref().and_then(|f| std::fs::read(f).ok()) { return Some(b); }
    if MISSED.lock().ok()?.iter().any(|m| m == id) { return None; }
    let got = (|| {
        let body = curl(&["-s", "-g", "-m", "10", "-d", "itemcount=1", "-d", &format!("publishedfileids[0]={id}"), "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/"])?;
        let json: serde_json::Value = serde_json::from_slice(&body).ok()?;
        let url = json.pointer("/response/publishedfiledetails/0/preview_url")?.as_str()?.to_string();
        // (only a picture of Steam's own)
        let host = url.strip_prefix("https://")?.split('/').next()?.to_ascii_lowercase();
        if !["steamusercontent.com", "akamaihd.net", "steamstatic.com", "steampowered.com"].iter().any(|h| host == *h || host.ends_with(&format!(".{h}"))) { return None; }
        curl(&["-s", "-L", "-m", "20", &url])
    })();
    match got {
        Some(b) if !b.is_empty() => {
            if let Some(f) = &file {
                if let Some(d) = f.parent() { let _ = std::fs::create_dir_all(d); }
                let _ = std::fs::write(f, &b);
            }
            Some(b)
        }
        _ => {
            if let Ok(mut m) = MISSED.lock() { m.push(id.to_string()); }
            None
        }
    }
}

/// What curl prints for these arguments (Windows 10 and later have it in System32), or None when it fails.
fn curl(args: &[&str]) -> Option<Vec<u8>> {
    let mut cmd = std::process::Command::new("curl");
    cmd.args(args).stdin(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd.output().ok()?;
    out.status.success().then_some(out.stdout)
}

/// A map's geometry, lightmap, props and spawn points (see `workbench_core::map::load_map`).
#[tauri::command]
pub async fn load_map(state: State<'_, AppState>, name: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::map::load_map(&state, &name)?))
}

/// What a player moves against in the loaded map (brushes and triangles, see `MapLight::player_collision`).
#[tauri::command]
pub async fn map_collision(name: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::map::player_collision(&name)))
}

/// The light of the loaded map at points: per point an ambient cube and a key light, as the game would light a character there.
#[tauri::command]
pub async fn map_light_at(name: String, points: Vec<[f32; 3]>) -> Result<serde_json::Value, String> {
    workbench_core::map::light_at(&name, &points)
}

/// A map's sounds (see `workbench_core::map::map_sounds`).
#[tauri::command]
pub async fn map_sounds(state: State<'_, AppState>, name: String) -> Result<serde_json::Value, String> {
    workbench_core::map::map_sounds(&state, &name)
}

/// The lighting a map baked into its static props (see `workbench_core::map::load_map_prop_light`).
#[tauri::command]
pub async fn load_map_prop_light(state: State<'_, AppState>, map: String, path: String, indices: Vec<u32>, skins: Option<Vec<i32>>) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::map::load_map_prop_light(&state, &map, &path, &indices, &skins.unwrap_or_default())?))
}

/// A model as a map places it: posed by its first sequence (see `workbench_core::map::load_map_model`).
#[tauri::command]
pub async fn load_map_model(state: State<'_, AppState>, path: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::map::load_map_model(&state, &path)?))
}

/// A map material: its shader, parameters and base textures no bigger than `max_size`.
#[tauri::command]
/// `level_cubemap`: the cubemap its `$envmap env_cubemap` reflects (a prop's nearest).
pub async fn load_map_material(state: State<'_, AppState>, name: String, max_size: u32, level_cubemap: Option<String>, compressed: Option<bool>, pyroland: Option<bool>) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::map::map_material(&state, &name, max_size, level_cubemap.as_deref(), compressed.unwrap_or(false), pyroland.unwrap_or(false))?))
}

/// A material as Pyroland shows it (its replacement, see `vmt::pyroland`; itself when it has none): the sky's faces.
#[tauri::command]
pub async fn load_pyroland_material(state: State<'_, AppState>, path: String) -> Result<tauri::ipc::Response, String> {
    let vpk = state.vpk()?;
    let mat = source_formats::material::load_pyroland(&vpk, &path.to_ascii_lowercase()).map_err(|e| format!("{path}: {e}"))?;
    Ok(tauri::ipc::Response::new(workbench_core::payload::encode_material(&mat)))
}

/// The maps whose surfaces Pyrovision changes (the game's cfg/mtp.cfg, VisionFilterShadersMapWhitelist: "ctf_2fort.bsp" 1), lower case
/// without the extension.
#[tauri::command]
pub fn pyroland_maps(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let vpk = state.vpk()?;
    // (a loose file of the game's own folder, tf/cfg: the archives' search does not index cfg/)
    let on_disk = vpk.game_root().and_then(|root| std::fs::read(root.join("cfg").join("mtp.cfg")).ok());
    let Some(bytes) = on_disk.or_else(|| vpk.read("cfg/mtp.cfg").ok()) else { return Err("cfg/mtp.cfg not found in the game folder".into()) };
    let nodes = source_formats::kv::parse(&String::from_utf8_lossy(&bytes)).map_err(|e| e.to_string())?;
    let list = nodes.first().and_then(source_formats::kv::Node::block).unwrap_or(&[]);
    Ok(list.iter().filter(|n| n.as_str().is_some_and(|v| v.trim() != "0")).map(|n| n.key.to_ascii_lowercase().trim_end_matches(".bsp").to_string()).collect())
}

/// Which of these map materials reflect the cubemap of the level (env_cubemap).
#[tauri::command]
pub async fn map_materials_reflect(state: State<'_, AppState>, names: Vec<String>) -> Result<Vec<bool>, String> {
    workbench_core::map::map_materials_reflect(&state, &names)
}

/// Mounts the files a map packs (`tf/maps/<map>.bsp`): the models only a map has, like Versus Saxton Hale's bosses, which its VScript
/// game mode gives the players. Mounting a map again does nothing.
#[tauri::command]
pub fn mount_map(state: State<'_, AppState>, map: String) -> Result<(), String> {
    state.vpk()?.mount_map(&map).map_err(|e| e.to_string())?;
    // (its particle systems are found from now on)
    state.forget_particle_files();
    Ok(())
}

/// A value that changes when the importer's zips do, so the interface can tell when a refresh is due.
#[tauri::command]
pub fn workshop_stamp(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.vpk()?.workshop_stamp().to_string())
}

#[tauri::command]
pub fn find_tf2() -> Option<String> {
    steam::find_tf2().map(|p| p.to_string_lossy().into_owned())
}

/// Indexes every `*_dir.vpk` in the given `tf` folder (runs off the UI thread).
#[tauri::command]
pub async fn index_tf2(app: tauri::AppHandle, state: State<'_, AppState>, tf_dir: String) -> Result<IndexDto, String> {
    let dir = PathBuf::from(&tf_dir);
    if !steam::is_tf_dir(&dir) {
        return Err(format!("{tf_dir} does not contain tf2_misc_dir.vpk; pick the TF2 'tf' folder"));
    }
    let started = std::time::Instant::now();
    let vpk = tauri::async_runtime::spawn_blocking(move || VpkSet::open_folder(&dir))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    let s = vpk.stats();
    // the custom effects the user imported are mounted over the game's files, like the workshop's zips
    if let Ok(dir) = effects_dir(&app) { vpk.set_effects_dir(dir); }
    let _ = cubemaps_folder(&app); // the user's cubemaps (a scene can name one before the list is asked for)
    // the addons of the game's own custom folder, and the folders the user mounted earlier
    let _ = vpk.mount_custom(&PathBuf::from(&tf_dir).join("custom"), true);
    // (and its addon archives, <name>.vpk)
    vpk.mount_custom_vpks(&PathBuf::from(&tf_dir).join("custom"));
    // and the workshop items Source Filmmaker downloaded (each item a folder of models and materials, like an addon)
    for dir in source_formats::steam::sfm_workshop_dirs(&PathBuf::from(&tf_dir)) { let _ = vpk.mount_custom_as(&dir, true, Some("Source Filmmaker workshop")); }
    // and Garry's Mod's addons and workshop downloads (.gma archives, read in place)
    let gmod_cache = gmod_cache_dir(&app);
    let gmod_dirs = source_formats::steam::gmod_dirs(&PathBuf::from(&tf_dir));
    for dir in &gmod_dirs { vpk.mount_gmod(dir, GMOD_LABEL, &gmod_cache); }
    // (the cache keeps only the copies this run uses)
    source_formats::VpkSet::prune_gmod_cache(&gmod_dirs, &gmod_cache);
    // and Left 4 Dead 2's addons and workshop downloads (.vpk archives, each named by its addoninfo's title)
    for dir in source_formats::steam::l4d2_addon_dirs(&PathBuf::from(&tf_dir)) { vpk.mount_custom_vpks_as(&dir, Some(L4D2_ADDON_LABEL)); }
    // and the other Source games installed (Team Fortress 2 Classified, Left 4 Dead 2, Garry's Mod's own content, source mods)
    mount_source_games(&vpk, &PathBuf::from(&tf_dir));
    for saved in saved_custom_content(&app) { let _ = vpk.mount_custom(&saved, false); }
    apply_disabled_content(&app, &vpk);
    // (the custom folder's addons over the game's own files, as in the game, when the setting asks: models, animations, textures)
    if crate::settings::load(&app).custom_overrides { vpk.set_custom_overrides(Some(&PathBuf::from(&tf_dir).join("custom"))); }
    state.set_vpk(vpk);
    Ok(IndexDto {
        tf_dir,
        total_files: s.total_files,
        total_bytes: s.total_bytes,
        millis: started.elapsed().as_millis(),
        archives: s
            .archives
            .into_iter()
            .map(|a| ArchiveDto { name: a.name, files: a.files, bytes: a.bytes })
            .collect(),
    })
}

#[tauri::command]
pub fn list_dir(state: State<'_, AppState>, dir: String) -> Result<DirDto, String> {
    let l = state.vpk()?.list_dir(&dir);
    Ok(DirDto {
        dirs: l.dirs,
        files: l.files.into_iter().map(|f| FileDto { name: f.name, size: f.size }).collect(),
    })
}

#[tauri::command]
pub fn search_paths(state: State<'_, AppState>, query: String, limit: usize) -> Result<Vec<String>, String> {
    Ok(state.vpk()?.search(&query, limit).into_iter().map(String::from).collect())
}

/// The folder the pictures kept on disk are in: `cache` beside the program (it goes where the program goes, and goes with it), or, when that
/// folder cannot be written to (the program is in Program Files), the cache folder of the user's profile. The test profile has its own.
fn thumb_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    if let Some(dir) = std::env::var_os("TF2_WORKBENCH_CONFIG_DIR") { return Ok(PathBuf::from(dir).join("cache")); }
    static BESIDE: std::sync::OnceLock<Option<PathBuf>> = std::sync::OnceLock::new();
    let beside = BESIDE.get_or_init(|| {
        let dir = std::env::current_exe().ok()?.parent()?.join("cache");
        std::fs::create_dir_all(&dir).ok()?;
        let probe = dir.join(".write-test");
        std::fs::write(&probe, b"x").ok()?;
        let _ = std::fs::remove_file(&probe);
        Some(dir)
    });
    match beside {
        Some(dir) => Ok(dir.clone()),
        None => app.path().app_cache_dir().map_err(|e| e.to_string()),
    }
}

/// The state of the game's archives, worked out once for each game folder.
fn archive_stamp(vpk: &VpkSet) -> u64 {
    // (and once with tf/custom over them: what they show is not the same then)
    static STAMPS: std::sync::Mutex<Vec<(PathBuf, bool, u64)>> = std::sync::Mutex::new(Vec::new());
    let root = vpk.game_root().map(PathBuf::from).unwrap_or_default();
    let on = vpk.custom_overrides_on();
    let mut stamps = STAMPS.lock().unwrap();
    if let Some((_, _, s)) = stamps.iter().find(|(r, o, _)| *r == root && *o == on) { return *s; }
    let s = vpk.archive_stamp();
    stamps.push((root, on, s));
    s
}

/// A picture kept on disk (an item's icon, a prop's thumbnail), or nothing (an empty body) when there is none.
#[tauri::command]
pub fn thumb_cache_get(app: tauri::AppHandle, state: State<'_, AppState>, kind: String, key: String) -> Result<tauri::ipc::Response, String> {
    let vpk = state.vpk()?;
    let bytes = crate::thumbcache::get(&thumb_root(&app)?, archive_stamp(&vpk), &kind, &key).unwrap_or_default();
    Ok(tauri::ipc::Response::new(bytes))
}

/// Keeps a picture (the raw body) of a file of the game's archives: `kind` and `key` are in the headers (percent-encoded). A file that is not in
/// the archives (a workshop item) is not kept: it can change under the same name.
#[tauri::command]
pub fn thumb_cache_put(app: tauri::AppHandle, state: State<'_, AppState>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok()).map(percent_decode).ok_or_else(|| format!("missing {name} header"));
    let (kind, key) = (header("kind")?, header("key")?);
    let vpk = state.vpk()?;
    if vpk.source_game(&key).is_empty() { return Ok(()); }
    crate::thumbcache::put(&thumb_root(&app)?, archive_stamp(&vpk), &kind, &key, bytes)
}

/// The folders of loose files (addons, the output of the prop compiler) the user mounted: kept between launches.
fn custom_content_file(app: &tauri::AppHandle) -> Option<PathBuf> {
    config_dir(app).ok().map(|d| d.join("custom_content.json"))
}

/// A path without the `\?` prefix canonicalizing puts on Windows (what is shown and kept).
fn plain_path(p: &std::path::Path) -> PathBuf {
    let text = p.to_string_lossy();
    PathBuf::from(text.strip_prefix(r"\\?\").unwrap_or(&text).to_string())
}

/// The content sources the user switched off in the Content sources window (found by themselves or not): not mounted while listed.
fn disabled_content_file(app: &tauri::AppHandle) -> Option<PathBuf> {
    config_dir(app).ok().map(|d| d.join("disabled_content.json"))
}
fn disabled_content(app: &tauri::AppHandle) -> Vec<PathBuf> {
    disabled_content_file(app).and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice::<Vec<String>>(&b).ok()).unwrap_or_default().into_iter().map(PathBuf::from).collect()
}
/// The sources found by themselves (tf/custom's addons, Source Filmmaker's and Garry's Mod's downloads, the other Source games) that the
/// user switched on: only Team Fortress 2's own files are read until one is.
fn enabled_content_file(app: &tauri::AppHandle) -> Option<PathBuf> {
    config_dir(app).ok().map(|d| d.join("enabled_content.json"))
}
fn enabled_content(app: &tauri::AppHandle) -> Vec<PathBuf> {
    enabled_content_file(app).and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice::<Vec<String>>(&b).ok()).unwrap_or_default().into_iter().map(PathBuf::from).collect()
}
fn write_paths(file: Option<PathBuf>, list: &[PathBuf]) -> Result<(), String> {
    let file = file.ok_or("no config folder")?;
    if let Some(dir) = file.parent() { std::fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
    let text: Vec<String> = list.iter().map(|p| p.to_string_lossy().into_owned()).collect();
    std::fs::write(file, serde_json::to_vec_pretty(&text).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}
fn same_path(a: &std::path::Path, b: &std::path::Path) -> bool {
    let canon = |p: &std::path::Path| plain_path(&std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())).to_string_lossy().to_ascii_lowercase();
    canon(a) == canon(b)
}

/// What a content source is (see ContentSourceDto::kind): `custom`, `sfm`, `gmod`, `game`, `added`, or `tf2` (anything else the game's
/// folder brings by itself: read like the game's own files).
fn source_kind(m: &source_formats::vpk::CustomInfo, tf: Option<&std::path::Path>) -> &'static str {
    if m.name.starts_with(GMOD_LABEL) { return "gmod"; }
    if m.name.starts_with(L4D2_ADDON_LABEL) { return "l4d2"; }
    if m.game { return "game"; }
    if m.name.starts_with("Source Filmmaker") { return "sfm"; }
    let lower = |p: &std::path::Path| plain_path(p).to_string_lossy().replace('/', "\\").to_ascii_lowercase();
    if let Some(custom) = tf.map(|t| lower(&t.join("custom"))) {
        let root = lower(&std::fs::canonicalize(&m.root).unwrap_or_else(|_| m.root.clone()));
        let custom_canon = tf.and_then(|t| std::fs::canonicalize(t.join("custom")).ok()).map(|p| lower(&p)).unwrap_or_else(|| custom.clone());
        if root.starts_with(&custom) || root.starts_with(&custom_canon) { return "custom"; }
    }
    if !m.auto { return "added"; }
    "tf2"
}
/// Whether a source starts off: everything found besides Team Fortress 2's own (the custom folder's addons, the other games' content).
fn off_by_default(kind: &str) -> bool { matches!(kind, "custom" | "sfm" | "gmod" | "l4d2" | "game") }

/// Every content source found the last time the content was mounted, on or off (the list shows the ones switched off too).
static FOUND_CONTENT: std::sync::Mutex<Vec<source_formats::vpk::CustomInfo>> = std::sync::Mutex::new(Vec::new());

/// After the content is mounted (at the start, and when it is read again): what was found is kept for the list, then what is off is taken
/// away: a source found by itself unless switched on, a folder the user added when switched off.
fn apply_disabled_content(app: &tauri::AppHandle, vpk: &source_formats::VpkSet) {
    let found = vpk.custom_mounts();
    let (on, off) = (enabled_content(app), disabled_content(app));
    let tf = vpk.game_root().map(|p| p.to_path_buf());
    for m in &found {
        let enabled = if off_by_default(source_kind(m, tf.as_deref())) { on.iter().any(|p| same_path(p, &m.root)) } else { !off.iter().any(|p| same_path(p, &m.root)) };
        if !enabled { vpk.forget_custom(&m.root); }
    }
    if let Ok(mut list) = FOUND_CONTENT.lock() {
        for m in found {
            if !list.iter().any(|x| same_path(&x.root, &m.root)) { list.push(m); }
        }
    }
}

fn saved_custom_content(app: &tauri::AppHandle) -> Vec<PathBuf> {
    custom_content_file(app).and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice::<Vec<String>>(&b).ok()).unwrap_or_default().into_iter().map(PathBuf::from).collect()
}

fn save_custom_content(app: &tauri::AppHandle, roots: &[PathBuf]) -> Result<(), String> {
    let file = custom_content_file(app).ok_or("no config folder")?;
    if let Some(dir) = file.parent() { std::fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
    let text: Vec<String> = roots.iter().map(|p| p.to_string_lossy().into_owned()).collect();
    std::fs::write(file, serde_json::to_vec_pretty(&text).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct CustomDto { name: String, root: String, auto: bool, files: usize, models: usize, maps: usize, game: bool }

fn custom_dto(i: source_formats::vpk::CustomInfo) -> CustomDto {
    CustomDto { name: i.name, root: plain_path(&i.root).to_string_lossy().into_owned(), auto: i.auto, files: i.files, models: i.models, maps: i.maps, game: i.game }
}

/// Remembers the folders that were mounted for the next launch, and forgets what was read from files that may have changed under them.
fn keep_custom_content(app: &tauri::AppHandle, state: &State<'_, AppState>, added: &[source_formats::vpk::CustomInfo]) -> Result<(), String> {
    let mut saved = saved_custom_content(app);
    for a in added { let root = plain_path(&a.root); if !a.auto && !saved.contains(&root) { saved.push(root); } }
    save_custom_content(app, &saved)?;
    state.forget_read_files();
    Ok(())
}

/// Where the Festivizer replacements are kept, a folder each (`festivizers/<name>`): unpacked there, they can be edited a model at a time.
fn festivizers_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = config_dir(app)?.join("festivizers");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    Ok(dir)
}

/// Imports a Festivizer replacement (a .vpk, or a .zip of its files or of its .vpk): unpacked into a folder of its own in the app's
/// folder, under the file's name, and mounted as content of its own (kept between runs). The mounts it made.
#[tauri::command]
pub async fn import_festivizer(app: tauri::AppHandle, state: State<'_, AppState>, path: String) -> Result<Vec<CustomDto>, String> {
    let vpk = state.vpk()?;
    let source = PathBuf::from(&path);
    let stem: String = source.file_stem().ok_or("Not a file")?.to_string_lossy().trim_end_matches("_dir").trim().chars()
        .map(|c| if c.is_alphanumeric() || matches!(c, '-' | '_' | '.' | ' ') { c } else { '_' }).collect();
    let stem = stem.trim().trim_matches('.').to_owned();
    if stem.is_empty() { return Err("Not a usable file name".into()); }
    let root = festivizers_dir(&app)?;
    let mut dest = root.join(&stem);
    let mut n = 2;
    while dest.exists() { dest = root.join(format!("{stem} {n}")); n += 1; }
    let added = tauri::async_runtime::spawn_blocking({
        let vpk = vpk.clone();
        let dest = dest.clone();
        move || -> Result<Vec<source_formats::vpk::CustomInfo>, String> {
            if let Err(e) = VpkSet::unpack_mod(&source, &dest) { let _ = std::fs::remove_dir_all(&dest); return Err(e); }
            vpk.mount_custom(&dest, false)
        }
    }).await.map_err(|e| e.to_string())??;
    keep_custom_content(&app, &state, &added)?;
    Ok(added.into_iter().map(custom_dto).collect())
}

/// A name a folder can take (nothing a path would not take, no spaces or dots at the ends).
fn folder_name(name: &str) -> Result<String, String> {
    let plain: String = name.trim().chars().map(|c| if c.is_alphanumeric() || matches!(c, '-' | '_' | '.' | ' ') { c } else { '_' }).collect();
    let plain = plain.trim().trim_matches('.').to_owned();
    if plain.is_empty() { Err("Not a usable name".into()) } else { Ok(plain) }
}

/// Puts a mounted content source in place of another: the old one forgotten (and in the list kept between runs), the new one mounted.
fn swap_mount(app: &tauri::AppHandle, state: &State<'_, AppState>, old: &std::path::Path, new: &std::path::Path) -> Result<source_formats::vpk::CustomInfo, String> {
    let vpk = state.vpk()?;
    vpk.unmount_custom(old);
    let mut saved = saved_custom_content(app);
    saved.retain(|p| p != old && plain_path(p) != plain_path(old));
    save_custom_content(app, &saved)?;
    let added = vpk.mount_custom(new, false)?;
    keep_custom_content(app, state, &added)?;
    added.into_iter().next().ok_or_else(|| "Nothing was mounted".to_string())
}

/// Makes a Festivizer replacement one of the app's folders, under a name (`name`, else the one it has): one imported before as a .vpk
/// (mounted where it was) is unpacked into `festivizers/<name>`; one there already is renamed. What it is mounted as now.
#[tauri::command]
pub async fn edit_festivizer(app: tauri::AppHandle, state: State<'_, AppState>, root: String, name: Option<String>) -> Result<CustomDto, String> {
    let old = PathBuf::from(&root);
    let dir = festivizers_dir(&app)?;
    let current = old.file_stem().map(|s| s.to_string_lossy().trim_end_matches("_dir").to_string()).unwrap_or_default();
    let wanted = folder_name(name.as_deref().unwrap_or(&current))?;
    let ours = old.is_dir() && std::fs::canonicalize(&old).ok().zip(std::fs::canonicalize(&dir).ok()).is_some_and(|(o, d)| o.starts_with(d));
    let dest = dir.join(&wanted);
    if ours && plain_path(&std::fs::canonicalize(&old).unwrap_or(old.clone())) == plain_path(&std::fs::canonicalize(&dest).unwrap_or(dest.clone())) {
        return state.vpk()?.custom_mounts().into_iter().find(|m| plain_path(&m.root) == plain_path(&std::fs::canonicalize(&old).unwrap_or(old.clone()))).map(custom_dto).ok_or_else(|| "Not mounted".to_string());
    }
    if dest.exists() { return Err(format!("There is one named {wanted} already")); }
    if ours {
        state.vpk()?.unmount_custom(&old);
        std::fs::rename(&old, &dest).map_err(|e| format!("Cannot rename it: {e}"))?;
    } else {
        let (source, to) = (old.clone(), dest.clone());
        tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            if source.is_dir() { copy_tree(&source, &to) } else if let Err(e) = VpkSet::unpack_mod(&source, &to) { let _ = std::fs::remove_dir_all(&to); Err(e) } else { Ok(()) }
        }).await.map_err(|e| e.to_string())??;
    }
    Ok(custom_dto(swap_mount(&app, &state, &old, &dest)?))
}

/// Deletes a replacement that is one of the app's folders (see edit_festivizer): it is no longer read, and its folder is deleted.
#[tauri::command]
pub fn delete_festivizer(app: tauri::AppHandle, state: State<'_, AppState>, root: String) -> Result<(), String> {
    let root = PathBuf::from(root);
    let dir = festivizers_dir(&app)?;
    let canonical = std::fs::canonicalize(&root).map_err(|e| e.to_string())?;
    if !std::fs::canonicalize(&dir).is_ok_and(|d| canonical.starts_with(&d) && canonical != d) { return Err("Not one of the app's folders".into()); }
    state.vpk()?.unmount_custom(&root);
    let mut saved = saved_custom_content(&app);
    saved.retain(|p| *p != root && plain_path(p) != plain_path(&canonical));
    save_custom_content(&app, &saved)?;
    std::fs::remove_dir_all(&canonical).map_err(|e| format!("Cannot delete it: {e}"))?;
    state.forget_read_files();
    Ok(())
}

/// Copies a folder's models and materials into another.
fn copy_tree(from: &std::path::Path, to: &std::path::Path) -> Result<(), String> {
    for entry in std::fs::read_dir(from).map_err(|e| e.to_string())?.flatten() {
        let path = entry.path();
        let target = to.join(entry.file_name());
        if path.is_dir() { copy_tree(&path, &target)?; } else {
            std::fs::create_dir_all(to).map_err(|e| e.to_string())?;
            std::fs::copy(&path, &target).map_err(|e| format!("{}: {e}", path.display()))?;
        }
    }
    Ok(())
}

/// Sets one model of a Festivizer replacement (one of the app's folders, see edit_festivizer): `target` (models/....mdl, the game's path
/// of a weapon's Festivizer model) becomes a copy of the model at `source` (its .mdl and the files beside it: .vvd, .vtx, .phy), or with
/// no `source` is taken out (the weapon shows the game's lights again). Read again at once.
#[tauri::command]
pub async fn set_festivizer_model(app: tauri::AppHandle, state: State<'_, AppState>, root: String, target: String, source: Option<String>) -> Result<CustomDto, String> {
    let root = PathBuf::from(root);
    let dir = festivizers_dir(&app)?;
    if !std::fs::canonicalize(&root).ok().zip(std::fs::canonicalize(&dir).ok()).is_some_and(|(r, d)| r.starts_with(d)) { return Err("Edit it first (it is not one of the app's folders)".into()); }
    let target = target.replace('\\', "/").to_ascii_lowercase();
    if !target.starts_with("models/") || !target.ends_with(".mdl") || target.split('/').any(|p| p == "..") { return Err("Not a model path".into()); }
    let stem = target.trim_end_matches(".mdl").to_string();
    const SIBLINGS: [&str; 7] = [".mdl", ".vvd", ".dx90.vtx", ".dx80.vtx", ".sw.vtx", ".vtx", ".phy"];
    for ext in SIBLINGS { let _ = std::fs::remove_file(root.join(format!("{stem}{ext}"))); }
    if let Some(source) = source {
        let source = PathBuf::from(source);
        let from = source.to_string_lossy();
        let from_stem = from.strip_suffix(".mdl").or_else(|| from.strip_suffix(".MDL")).ok_or("Pick a .mdl")?.to_string();
        if let Some(parent) = root.join(&target).parent() { std::fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
        let mut copied = 0;
        for ext in SIBLINGS {
            let file = PathBuf::from(format!("{from_stem}{ext}"));
            if file.is_file() { std::fs::copy(&file, root.join(format!("{stem}{ext}"))).map_err(|e| format!("{}: {e}", file.display()))?; copied += 1; }
        }
        if copied < 2 || !root.join(format!("{stem}.vvd")).is_file() { return Err("A model needs its .vvd and .vtx beside its .mdl".into()); }
    }
    let info = swap_mount(&app, &state, &root, &root)?;
    Ok(custom_dto(info))
}

/// The mounted folders of loose files.
#[tauri::command]
pub fn list_custom_content(state: State<'_, AppState>) -> Result<Vec<CustomDto>, String> {
    Ok(state.vpk()?.custom_mounts().into_iter().map(custom_dto).collect())
}

/// The app icon of a game the props browser lists (`tf2`, `hl2`, `sfm`, `gmod`), as an `.ico` file's bytes.
#[tauri::command]
pub async fn game_icon(state: State<'_, AppState>, game: String) -> Result<tauri::ipc::Response, String> {
    let vpk = state.vpk()?;
    let tf = vpk.game_root().map(|p| p.to_path_buf()).ok_or("no game folder")?;
    // another Source game's, by the name its content is mounted under
    let mounted = game.strip_prefix("mount:").and_then(|name| vpk.custom_mounts().into_iter().find(|m| m.game && m.name == name)).map(|m| m.root)
        // (or by the folders its maps are listed under, `maps:<install>/<content folder>`: the map menu's games)
        .or_else(|| game.strip_prefix("maps:").and_then(|g| g.split_once('/')).and_then(|(install, dir)| vpk.game_maps_dir(install, dir)).and_then(|m| m.parent().map(|p| p.to_path_buf())));
    let bytes = tauri::async_runtime::spawn_blocking(move || match mounted { Some(root) => source_formats::steam::content_icon(&root), None => source_formats::steam::game_icon(&tf, &game) }).await.map_err(|e| e.to_string())?;
    bytes.map(tauri::ipc::Response::new).ok_or_else(|| "no icon".to_string())
}

/// Mounts the other Source games' content (see `steam::source_games`), each under its title; the games of one install that has
/// several (the Source SDK Base's Half-Life 2 games) as `<install> · <title>`, listed together. Garry's Mod's own is listed with its addons.
fn mount_source_games(vpk: &source_formats::VpkSet, tf: &std::path::Path) {
    let games = source_formats::steam::source_games(tf);
    for g in &games {
        let title = g.title.clone().unwrap_or_else(|| g.dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
        let name = if title.eq_ignore_ascii_case(GMOD_LABEL) {
            format!("{GMOD_LABEL} · Base game")
        } else if games.iter().filter(|o| o.install == g.install).count() > 1 {
            format!("{} · {title}", g.install)
        } else {
            title
        };
        let _ = vpk.mount_game(&g.dir, &name, &g.vpks, &g.loose);
    }
}

/// How Left 4 Dead 2's addons are named in the props browser (each `Left 4 Dead 2 addon · <its title>`).
const L4D2_ADDON_LABEL: &str = "Left 4 Dead 2 addon";

/// How Garry's Mod content is named in the props browser (each addon `Garry's Mod · <its title>`).
const GMOD_LABEL: &str = "Garry's Mod";

/// Where Garry's Mod's older workshop downloads (LZMA `.bin`) are unpacked to, once.
fn gmod_cache_dir(app: &tauri::AppHandle) -> PathBuf {
    use tauri::Manager;
    app.path().app_cache_dir().map(|d| d.join("gmod")).unwrap_or_else(|_| std::env::temp_dir().join("tf2-workbench-gmod"))
}

/// Forgets the models, materials and animations read so far (Reload models: files edited on disk are read again, as they are now).
#[tauri::command]
pub fn forget_read_files(state: State<'_, AppState>) {
    state.forget_read_files();
}

/// Reads the folders of loose files again (the game's custom folder, Source Filmmaker's workshop items, the folders the user mounted): what
/// was downloaded or built since is found. Returns whether anything changed (an item more or less, files more or less).
#[tauri::command]
pub async fn refresh_custom_content(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let vpk = state.vpk()?;
    let saved = saved_custom_content(&app);
    let app2 = app.clone();
    let gmod_cache = gmod_cache_dir(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let sum = |v: &source_formats::VpkSet| v.custom_mounts().iter().map(|m| (m.name.clone(), m.files)).collect::<Vec<_>>();
        let before = sum(&vpk);
        if let Some(tf) = vpk.game_root().map(|p| p.to_path_buf()) {
            let _ = vpk.mount_custom(&tf.join("custom"), true);
            vpk.mount_custom_vpks(&tf.join("custom"));
            for dir in source_formats::steam::sfm_workshop_dirs(&tf) { let _ = vpk.mount_custom_as(&dir, true, Some("Source Filmmaker workshop")); }
            let gmod_dirs = source_formats::steam::gmod_dirs(&tf);
            for dir in &gmod_dirs { vpk.mount_gmod(dir, GMOD_LABEL, &gmod_cache); }
            source_formats::VpkSet::prune_gmod_cache(&gmod_dirs, &gmod_cache);
            for dir in source_formats::steam::l4d2_addon_dirs(&tf) { vpk.mount_custom_vpks_as(&dir, Some(L4D2_ADDON_LABEL)); }
            mount_source_games(&vpk, &tf);
        }
        for dir in saved { let _ = vpk.mount_custom(&dir, false); }
        apply_disabled_content(&app2, &vpk);
        sum(&vpk) != before
    })
    .await
    .map_err(|e| e.to_string())
}

/// Mounts a folder of loose files (an addon, or a folder of them) and keeps it for the next launch; returns what was mounted.
#[tauri::command]
pub async fn add_custom_content(app: tauri::AppHandle, state: State<'_, AppState>, path: String) -> Result<Vec<CustomDto>, String> {
    let vpk = state.vpk()?;
    let target = PathBuf::from(&path);
    let added = tauri::async_runtime::spawn_blocking({ let vpk = vpk.clone(); move || vpk.mount_custom(&target, false) }).await.map_err(|e| e.to_string())??;
    keep_custom_content(&app, &state, &added)?;
    Ok(added.into_iter().map(custom_dto).collect())
}

/// The models of one mounted folder or addon (by its name), to put in the scene (a .vpk dropped on the program: its models).
#[tauri::command]
pub fn custom_content_models(state: State<'_, AppState>, name: String) -> Result<Vec<String>, String> {
    Ok(state.vpk()?.mount_models(&name))
}

/// A content source as the Content sources window lists it: what is mounted (as list_custom_content gives it) and what was switched off.
#[derive(Serialize)]
pub struct ContentSourceDto {
    name: String, root: String, auto: bool, files: usize, models: usize, maps: usize, game: bool, enabled: bool,
    /// What it is: `custom` (TF2's tf/custom folder), `sfm` (Source Filmmaker's workshop), `gmod` (Garry's Mod), `game` (another Source
    /// game), `added` (a folder you added), `tf2` (anything else of Team Fortress 2's own folder: on like the game's files).
    kind: String,
    /// The Steam app it comes from, for its icon (TF2 for tf/custom, Garry's Mod, Source Filmmaker, the game).
    #[serde(rename = "appId")]
    app_id: Option<u32>,
}

/// Everything the program reads besides the game's own files: each mounted folder, addon and Source game, and the ones switched off.
#[tauri::command]
pub fn list_content_sources(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<Vec<ContentSourceDto>, String> {
    let vpk = state.vpk()?;
    let tf = vpk.game_root().map(|p| p.to_path_buf());
    let games = tf.as_deref().map(source_formats::steam::source_games).unwrap_or_default();
    // (what a source is and the app it comes from)
    let kind_of = |c: &CustomDto| -> (String, Option<u32>) {
        let root = PathBuf::from(&c.root);
        let info = source_formats::vpk::CustomInfo { name: c.name.clone(), root: root.clone(), auto: c.auto, files: c.files, models: c.models, maps: c.maps, game: c.game };
        let kind = source_kind(&info, tf.as_deref());
        let app = match kind {
            "game" | "gmod" => games.iter().find(|g| same_path(&g.dir, &root)).and_then(|g| tf.as_deref().and_then(|t| source_formats::steam::app_id_of_install(t, &g.install))).or(if kind == "gmod" { Some(4000) } else { None }),
            "sfm" => Some(1840),
            "l4d2" => Some(550),
            "custom" | "tf2" => Some(440),
            _ => None,
        };
        (kind.to_string(), app)
    };
    let dto = |c: CustomDto, enabled: bool| { let (kind, app_id) = kind_of(&c); ContentSourceDto { name: c.name, root: c.root, auto: c.auto, files: c.files, models: c.models, maps: c.maps, game: c.game, enabled, kind, app_id } };
    let mut out: Vec<ContentSourceDto> = vpk.custom_mounts().into_iter().map(custom_dto).map(|c| dto(c, true)).collect();
    // (the ones found but switched off: as they were found, with what they would bring)
    for m in FOUND_CONTENT.lock().map(|l| l.clone()).unwrap_or_default() {
        let c = custom_dto(m);
        if out.iter().any(|o| o.root.eq_ignore_ascii_case(&c.root)) { continue; }
        out.push(dto(c, false));
    }
    for root in disabled_content(&app) {
        let text = plain_path(&root).to_string_lossy().into_owned();
        if out.iter().any(|c| c.root == text) { continue; }
        let name = root.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| text.clone());
        out.push(ContentSourceDto { name, root: text, auto: true, files: 0, models: 0, maps: 0, game: false, enabled: false, kind: "tf2".into(), app_id: Some(440) });
    }
    Ok(out)
}

/// Switches a content source off (taken away now and at the next start) or on again (read again).
#[tauri::command]
pub async fn set_content_enabled(app: tauri::AppHandle, state: State<'_, AppState>, root: String, enabled: bool) -> Result<(), String> {
    let path = PathBuf::from(&root);
    // (one found by itself is on while listed as switched on; a folder the user added is on unless listed as switched off)
    let tf = state.vpk().ok().and_then(|v| v.game_root().map(|p| p.to_path_buf()));
    let auto = FOUND_CONTENT.lock().map(|l| l.iter().find(|m| same_path(&m.root, &path)).map(|m| off_by_default(source_kind(m, tf.as_deref())))).ok().flatten()
        .or_else(|| state.vpk().ok().and_then(|v| v.custom_mounts().into_iter().find(|m| same_path(&m.root, &path)).map(|m| off_by_default(source_kind(&m, tf.as_deref())))))
        .unwrap_or(true);
    if auto {
        let mut list = enabled_content(&app);
        list.retain(|p| !same_path(p, &path));
        if enabled { list.push(path.clone()); }
        write_paths(enabled_content_file(&app), &list)?;
    } else {
        let mut list = disabled_content(&app);
        list.retain(|p| !same_path(p, &path));
        if !enabled { list.push(path.clone()); }
        write_paths(disabled_content_file(&app), &list)?;
    }
    if !enabled {
        state.vpk()?.forget_custom(&path);
        state.forget_read_files();
    } else {
        refresh_custom_content(app, state).await?;
    }
    Ok(())
}

/// The caches the program keeps of other games' content (the unpacked older Garry's Mod downloads): where and how big (bytes).
#[derive(Serialize)]
pub struct ContentCacheDto { path: String, bytes: u64, files: usize }

fn folder_size(dir: &std::path::Path) -> (u64, usize) {
    let mut total = (0u64, 0usize);
    if let Ok(entries) = std::fs::read_dir(dir) {
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() { let (b, n) = folder_size(&p); total.0 += b; total.1 += n; }
            else if let Ok(m) = e.metadata() { total.0 += m.len(); total.1 += 1; }
        }
    }
    total
}

#[tauri::command]
pub async fn content_cache_info(app: tauri::AppHandle) -> Result<ContentCacheDto, String> {
    let dir = gmod_cache_dir(&app);
    tauri::async_runtime::spawn_blocking(move || { let (bytes, files) = folder_size(&dir); ContentCacheDto { path: plain_path(&dir).to_string_lossy().into_owned(), bytes, files } })
        .await.map_err(|e| e.to_string())
}

/// Empties that cache (what is still needed is unpacked again when the content is read again).
#[tauri::command]
pub async fn clear_content_cache(app: tauri::AppHandle) -> Result<(), String> {
    let dir = gmod_cache_dir(&app);
    tauri::async_runtime::spawn_blocking(move || {
        if let Ok(entries) = std::fs::read_dir(&dir) { for e in entries.flatten() { let p = e.path(); let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) }; } }
    }).await.map_err(|e| e.to_string())
}

/// Takes a mounted folder away (and from the next launch).
#[tauri::command]
pub fn remove_custom_content(app: tauri::AppHandle, state: State<'_, AppState>, root: String) -> Result<(), String> {
    let root = PathBuf::from(root);
    state.vpk()?.unmount_custom(&root);
    let mut saved = saved_custom_content(&app);
    let canonical = std::fs::canonicalize(&root).map(|c| plain_path(&c)).unwrap_or_else(|_| root.clone());
    saved.retain(|p| *p != root && *p != canonical);
    save_custom_content(&app, &saved)
}

/// The models of the archives with the game each comes from (`tf2`, `hl2`...): what the prop browser lists.
#[derive(Serialize)]
pub struct ModelEntry { path: String, game: String }

#[tauri::command]
pub fn list_models(state: State<'_, AppState>) -> Result<Vec<ModelEntry>, String> {
    let vpk = state.vpk()?;
    let mut out: Vec<ModelEntry> = vpk.search(".mdl", 400_000).into_iter().filter(|p| p.ends_with(".mdl")).map(|p| ModelEntry { path: p.to_string(), game: vpk.source_game(p).to_string() }).collect();
    // and the models of the folders, addons and games mounted, each under the name of its folder; a model several of them (or the game)
    // have is listed once for each, by that one's own path (models/@<mount>/...): two addons replacing one model are both there
    out.extend(vpk.custom_models_each().into_iter().map(|(path, folder)| ModelEntry { path, game: format!("custom:{folder}") }));
    Ok(out)
}

/// Parses (or fetches from cache) a model and returns it in the binary payload format.
#[tauri::command]
pub async fn load_model(
    state: State<'_, AppState>,
    path: String,
    lod: Option<usize>,
) -> Result<tauri::ipc::Response, String> {
    let model = state.model_lod(&path, lod.unwrap_or(0))?;
    Ok(tauri::ipc::Response::new(crate::payload::encode(&model)))
}

#[tauri::command]
pub fn file_preview(state: State<'_, AppState>, path: String, max: usize) -> Result<PreviewDto, String> {
    let vpk = state.vpk()?;
    let size = vpk.size_of(&path).ok_or_else(|| format!("not found: {path}"))?;
    let head = vpk.read_prefix(&path, max).map_err(|e| e.to_string())?;
    Ok(PreviewDto { size, head })
}

/// Reads particle definitions, texture sheets, or model attachment metadata from the mounted game.
#[tauri::command]
pub async fn load_particle_asset(state: State<'_, AppState>, path: String) -> Result<tauri::ipc::Response, String> {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    let allowed = (path.starts_with("particles/") && path.ends_with(".pcf"))
        || (path.starts_with("materials/") && (path.ends_with(".vtf") || path.ends_with(".vmt")))
        || (path.starts_with("models/") && path.ends_with(".mdl"));
    if !allowed || path.split('/').any(|part| part == "..") {
        return Err("Not a particle preview asset".into());
    }
    // (a mounted Source game's particle file, `particles/@<game>/<path>`: read from that game)
    if path.starts_with("particles/@") {
        let bytes = state.read_particle_file(&path)?;
        return Ok(tauri::ipc::Response::new(bytes));
    }
    let vpk = state.vpk()?;
    let bytes = tauri::async_runtime::spawn_blocking(move || vpk.read(&path).map_err(|e| e.to_string()))
        .await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Every particle system the game's particles/*.pcf define, with its file, sorted by name: what a taunt's own particles can name.
#[tauri::command]
pub async fn particle_system_names(app: tauri::AppHandle) -> Result<Vec<(String,String)>,String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let files=app.state::<AppState>().particle_files()?;
        let mut out: Vec<(String,String)> = files.iter().map(|(n,f)|(n.clone(),f.clone())).collect();
        out.sort_by(|a,b|a.0.to_ascii_lowercase().cmp(&b.0.to_ascii_lowercase()));
        Ok(out)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn particle_system_file(state: State<'_,AppState>, system: String) -> Result<String,String> {
    let files=state.particle_files()?;
    if let Some(f) = files.get(&system).cloned().or_else(||files.iter().find(|(name,_)|name.eq_ignore_ascii_case(&system)).map(|(_,file)|file.clone())) {
        return Ok(f);
    }
    // a system of a map's own particles (a PCF its pakfile brings): the mounted maps' PCFs, read once each
    static MAP_SYSTEMS: std::sync::Mutex<Option<(std::collections::HashSet<String>, std::collections::HashMap<String, String>)>> = std::sync::Mutex::new(None);
    let vpk = state.vpk()?;
    let mut guard = MAP_SYSTEMS.lock().map_err(|e| e.to_string())?;
    let (seen, map_files) = guard.get_or_insert_with(Default::default);
    let known: std::collections::HashSet<&String> = files.values().collect();
    for path in vpk.files_with_prefix("particles/").into_iter().filter(|p| p.ends_with(".pcf") && !p.contains("_dx80") && !known.contains(p)) {
        if !seen.insert(path.clone()) { continue; }
        let Some(bytes) = vpk.map_packed(&path) else { continue };
        if let Some(names) = workbench_core::game::pcf_system_names(&bytes) { for n in names { map_files.entry(n.to_ascii_lowercase()).or_insert(path.clone()); } }
    }
    map_files.get(&system.to_ascii_lowercase()).cloned().ok_or_else(|| format!("Particle system not installed: {system}"))
}

#[tauri::command]
pub async fn get_weapon_profile(app: tauri::AppHandle, item_id: u32, class: String, team: u32) -> Result<serde_json::Value,String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || app.state::<AppState>().weapon_profile(item_id,&class,team)).await.map_err(|e| e.to_string())?
}

/// A character's most health in the game: its class's and what its items add or take away.
#[tauri::command]
pub async fn max_health(app: tauri::AppHandle, class: String, items: Vec<u32>) -> Result<i32,String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || app.state::<AppState>().max_health(&class,&items)).await.map_err(|e| e.to_string())?
}

/// Read the game's own unusual categories and localized names, rather than maintaining a list.
#[tauri::command]
pub async fn list_unusual_effects(state: State<'_, AppState>) -> Result<Vec<UnusualEffectDto>, String> {
    let vpk = state.vpk()?;
    tauri::async_runtime::spawn_blocking(move || unusual_effects(&vpk)).await.map_err(|e| e.to_string())?
}

/// The folder of the user's cubemaps (`<config>/cubemaps`): each `.vtf` in it is a cubemap of the list. The one that comes with the program is
/// put there when it is missing.
pub fn cubemaps_folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = config_dir(app)?.join("cubemaps");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    let own = dir.join("2fort.vtf");
    if !own.exists() {
        if let Some(bytes) = source_formats::map_cubemaps::get("2fort") { let _ = std::fs::write(&own, bytes); }
    }
    source_formats::material::set_user_cubemaps_dir(dir.clone());
    Ok(dir)
}

/// The names of the cubemaps in the cubemaps folder (read again at every call: a file that was added shows up).
#[tauri::command]
pub fn list_cubemaps(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    cubemaps_folder(&app)?;
    Ok(source_formats::material::user_cubemaps())
}

/// The path of the cubemaps folder (to open it).
#[tauri::command]
pub fn cubemaps_dir(app: tauri::AppHandle) -> Result<String, String> {
    Ok(cubemaps_folder(&app)?.to_string_lossy().into_owned())
}

/// Where the custom effect zips live (the user's imports).
pub fn effects_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = config_dir(app)?.join("effects");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    Ok(dir)
}

/// Where the files of a custom effect zip are unpacked for the native helper (which reads files, not zips).
pub fn effects_cache_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> { Ok(config_dir(app)?.join("effects_cache")) }

#[derive(Serialize)]
pub struct CustomPcfDto { file: String, systems: Vec<String> }

#[derive(Serialize)]
pub struct CustomEffectDto {
    /// The zip's name without `.zip`.
    name: String,
    /// When it was imported (milliseconds since 1970).
    added: u64,
    bytes: u64,
    pcfs: Vec<CustomPcfDto>,
}

fn custom_effects(vpk: &VpkSet) -> Vec<CustomEffectDto> {
    let mut out = Vec::new();
    for zip in vpk.effect_archives() {
        let Some(name) = zip.path.file_stem().map(|s| s.to_string_lossy().into_owned()) else { continue };
        let meta = std::fs::metadata(&zip.path).ok();
        let added = meta.as_ref().and_then(|m| m.created().or_else(|_| m.modified()).ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
        let mut files: Vec<&str> = zip.paths().filter(|p| p.starts_with("particles/") && p.ends_with(".pcf")).collect();
        files.sort_unstable();
        let pcfs = files.into_iter().filter_map(|file| {
            let systems = pcf_system_names(&zip.read(file)?)?;
            Some(CustomPcfDto { file: file.to_owned(), systems })
        }).collect();
        out.push(CustomEffectDto { name, added, bytes: meta.map_or(0, |m| m.len()), pcfs });
    }
    out
}

/// The custom effect zips that are mounted, with the particle systems of their PCF files.
#[tauri::command]
pub async fn list_custom_effects(state: State<'_, AppState>) -> Result<Vec<CustomEffectDto>, String> {
    let vpk = state.vpk()?;
    tauri::async_runtime::spawn_blocking(move || Ok(custom_effects(&vpk))).await.map_err(|e| e.to_string())?
}

/// Adds a custom effect zip (a game-like folder tree with `particles/*.pcf` and the `materials` they use) to the app's own folder of them
/// and mounts it. A zip of the same name is replaced.
#[tauri::command]
pub async fn import_effect_zip(app: tauri::AppHandle, state: State<'_, AppState>, path: String) -> Result<Vec<CustomEffectDto>, String> {
    let source = PathBuf::from(&path);
    if source.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() != Some("zip") { return Err("Pick a .zip file".into()); }
    // the zip is kept under a plain name (no spaces at the ends, nothing a path would not take)
    let stem: String = source.file_stem().ok_or("Not a file")?.to_string_lossy().trim().chars()
        .map(|c| if c.is_alphanumeric() || matches!(c, '-' | '_' | '.' | ' ') { c } else { '_' }).collect();
    let stem = stem.trim().trim_matches('.').to_owned();
    if stem.is_empty() { return Err("Not a usable file name".into()); }
    let dest = effects_dir(&app)?.join(format!("{stem}.zip"));
    let cache = effects_cache_dir(&app)?;
    let vpk = state.vpk()?;
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let zip = source_formats::zipfs::ZipFile::open_effect(&source).map_err(|e| format!("Cannot read the zip: {e}"))?;
        let has_systems = zip.paths().filter(|p| p.starts_with("particles/") && p.ends_with(".pcf"))
            .any(|p| zip.read(p).and_then(|b| pcf_system_names(&b)).is_some_and(|s| !s.is_empty()));
        if !has_systems { return Err("This zip has no particles/*.pcf with particle systems in it".into()); }
        if source != dest { std::fs::copy(&source, &dest).map_err(|e| format!("Cannot copy the zip: {e}"))?; }
        // what was unpacked from an earlier zip of that name is stale
        let stem = dest.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        if let Ok(read) = std::fs::read_dir(&cache) {
            for e in read.flatten() {
                if e.file_name().to_string_lossy().starts_with(&format!("{stem}-")) { let _ = std::fs::remove_dir_all(e.path()); }
            }
        }
        Ok(())
    }).await.map_err(|e| e.to_string())?;
    result?;
    state.refresh_effects()?;
    Ok(custom_effects(&vpk))
}

/// Removes an imported custom effect zip (by its name without `.zip`).
#[tauri::command]
pub async fn remove_custom_effect(app: tauri::AppHandle, state: State<'_, AppState>, name: String) -> Result<Vec<CustomEffectDto>, String> {
    if name.is_empty() || name.contains(['/', '\\', ':']) || name.contains("..") { return Err("Not an effect name".into()); }
    let dir = effects_dir(&app)?;
    let zip = dir.join(format!("{name}.zip"));
    if zip.is_file() { std::fs::remove_file(&zip).map_err(|e| e.to_string())?; }
    if let Ok(read) = std::fs::read_dir(effects_cache_dir(&app)?) {
        for e in read.flatten() {
            if e.file_name().to_string_lossy().starts_with(&format!("{name}-")) { let _ = std::fs::remove_dir_all(e.path()); }
        }
    }
    state.refresh_effects()?;
    Ok(custom_effects(&*state.vpk()?))
}

/// Loads a material (VMT) and its decoded base texture, cached after first use.
#[tauri::command]
pub async fn load_material(
    state: State<'_, AppState>,
    path: String,
) -> Result<tauri::ipc::Response, String> {
    let bytes = state.material_payload(&path)?;
    Ok(tauri::ipc::Response::new(bytes.as_ref().clone()))
}

/// The frames of an animated texture (see `material::texture_frames`).
#[tauri::command]
pub async fn load_texture_frames(state: State<'_, AppState>, path: String, max_frames: u32) -> Result<tauri::ipc::Response, String> {
    let vpk = state.vpk()?;
    let bytes = tauri::async_runtime::spawn_blocking(move || source_formats::material::texture_frames(&vpk, &path, max_frames as usize).map_err(|e| e.to_string()))
        .await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Sequences and pose parameters of a model (JSON bytes).
#[tauri::command]
pub async fn list_sequences(state: State<'_, AppState>, path: String) -> Result<tauri::ipc::Response, String> {
    let set = state.anim_set(&path)?;
    Ok(tauri::ipc::Response::new(crate::payload::encode_anim_info(&set)))
}


/// Bakes a sequence at its native frame rate with the given encoded (0..1) pose parameters. `blend` (default on) plays a taunt over the
/// class's stand pose as the game does; off, it is sampled alone, as the animation file holds it. `on_clock`: one loop of a sequence the
/// game runs on its own clock (a worn item's autoplay or real-time idle).
#[tauri::command]
pub async fn bake_sequence(
    state: State<'_, AppState>,
    path: String,
    sequence: usize,
    params: Vec<f32>,
    target_path: Option<String>,
    blend: Option<bool>,
    on_clock: Option<bool>,
) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::dispatch::bake_sequence(&state, &path, sequence, &params, target_path.as_deref(), blend, on_clock)?))
}

/// Source-only Workshop taunts are compiled on demand into the app's cache.
#[tauri::command]
pub fn taunt_cache_path(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    Ok(app.path().app_cache_dir().map_err(|e| e.to_string())?.join("workshop-taunts").to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn clear_taunt_cache(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    use tauri::Manager;
    let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("workshop-taunts");
    let result = tauri::async_runtime::spawn_blocking(move || source_formats::workshop::cleanup_cache(&cache, None))
        .await.map_err(|e| e.to_string())??;
    Ok(serde_json::json!({ "removed": result.removed, "deferred": result.deferred, "bytes": result.bytes }))
}

#[tauri::command]
pub async fn prepare_workshop_taunt(app: tauri::AppHandle, state: State<'_, AppState>, item_id: u32, class: String) -> Result<serde_json::Value, String> {
    use tauri::Manager;
    let vpk = state.vpk()?;
    let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("workshop-taunts");
    let ready = tauri::async_runtime::spawn_blocking(move || source_formats::workshop::prepare(&vpk, item_id, &class, &cache))
        .await.map_err(|e| e.to_string())??;
    Ok(serde_json::json!({ "animation": ready.animation, "sequence": ready.sequence, "prop": ready.prop }))
}

/// A choreography scene for playback (its events, the expressions they name and the waves its speak events play); null when the game has none.
#[tauri::command]
pub async fn load_scene(state: State<'_, AppState>, path: String) -> Result<serde_json::Value, String> {
    workbench_core::voice::scene(&state, &path)
}

/// Of the given scenes, the first that plays a sequence, or null.
#[tauri::command]
pub async fn scene_playing(state: State<'_, AppState>, paths: Vec<String>, sequence: String) -> Result<Option<String>, String> {
    workbench_core::voice::scene_playing(&state, &paths, &sequence)
}

/// A class's voice lines, from its response rules.
#[tauri::command]
pub async fn voice_lines(state: State<'_, AppState>, class: String, robot: Option<String>) -> Result<serde_json::Value, String> {
    workbench_core::voice::voice_lines(&state, &class, robot.as_deref())
}

/// An NPC's lines: the waves of the sound script entries named with `sounds` (less those with `skip`) and the sound files under `folders`.
#[tauri::command]
pub async fn npc_voice_lines(state: State<'_, AppState>, sounds: Vec<String>, skip: Vec<String>, folders: Vec<String>) -> Result<serde_json::Value, String> {
    workbench_core::voice::npc_voice_lines(&state, &sounds, &skip, &folders)
}

/// A class's phoneme mouth shapes (two sets, `plain` and `hwm`: phoneme code -> controller weights).
#[tauri::command]
pub async fn phoneme_classes(state: State<'_, AppState>, class: String) -> Result<serde_json::Value, String> {
    workbench_core::voice::phoneme_classes(&state, &class)
}

/// The lip sync of a wave, when the game has one (null otherwise).
#[tauri::command]
pub async fn lip_sync(state: State<'_, AppState>, wave: String) -> Result<serde_json::Value, String> {
    workbench_core::voice::lip_sync(&state, &wave)
}

/// A sequence's animation events (the sounds and particle effects of a taunt) and the sound script entries its sound events play.
#[tauri::command]
pub async fn speak_concept(state: State<'_, AppState>, concept: String, criteria: Vec<(String, String)>) -> Result<serde_json::Value, String> {
    workbench_core::voice::speak_concept(&state, &concept, &criteria)
}

/// A Steam game's icon (its library cache's), for the content sources list.
#[tauri::command]
pub async fn steam_app_icon(state: State<'_, AppState>, app_id: u32) -> Result<tauri::ipc::Response, String> {
    let tf = state.vpk()?.game_root().map(|p| p.to_path_buf()).ok_or("no game folder")?;
    let root = source_formats::steam::steam_root(&tf).ok_or("no Steam folder")?;
    source_formats::steam::app_icon(&root, app_id).map(tauri::ipc::Response::new).ok_or_else(|| format!("no icon for app {app_id}"))
}

#[tauri::command]
pub async fn voice_menus(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    workbench_core::voice::voice_menus(&state)
}

#[tauri::command]
pub async fn class_death_sounds(state: State<'_, AppState>, class: String) -> Result<serde_json::Value, String> {
    workbench_core::voice::class_death_sounds(&state, &class)
}

#[tauri::command]
pub async fn sequence_events(state: State<'_, AppState>, path: String, sequence: usize) -> Result<serde_json::Value, String> {
    workbench_core::voice::sequence_events(&state, &path, sequence)
}

/// Sound script entries by name: the waves each plays.
#[tauri::command]
pub async fn sound_entries(state: State<'_, AppState>, names: Vec<String>) -> Result<serde_json::Value, String> {
    workbench_core::voice::sound_entries(&state, &names)
}

/// The surfaces' game materials, step and impact sounds, and impact decals (see workbench_core::voice::impact_data).
#[tauri::command]
pub async fn impact_data(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    workbench_core::voice::impact_data(&state)
}

/// A model's surface property (its QC's $surfaceprop).
#[tauri::command]
pub async fn model_surfaceprop(state: State<'_, AppState>, path: String) -> Result<String, String> {
    workbench_core::voice::model_surfaceprop(&state, &path)
}

/// A sound file's bytes (from `sound/`).
#[tauri::command]
pub async fn read_sound(state: State<'_, AppState>, wave: String) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::voice::read_sound(&state, &wave)?))
}

/// A game file's bytes, read from the VPKs (or the loose files) the way the game finds it. Only the files war paints are made of: the paint
/// kit definitions (`scripts/protodefs/proto_defs.vpd`) and their names (`resource/tf_proto_obj_defs_english.txt`).
#[tauri::command]
pub async fn read_game_file(state: State<'_, AppState>, path: String) -> Result<tauri::ipc::Response, String> {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    if !(path.starts_with("scripts/protodefs/") || path.starts_with("resource/tf_proto_obj_defs_")) || path.contains("..") {
        return Err(format!("{path}: not a file this can read"));
    }
    let vpk = state.vpk()?;
    let bytes = tauri::async_runtime::spawn_blocking(move || vpk.read(&path).map_err(|e| format!("{path}: {e}")))
        .await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// The cosmetics catalog (JSON bytes), from `items_game.txt` and `tf_english.txt`.
#[tauri::command]
pub async fn list_items(state: State<'_, AppState>) -> Result<tauri::ipc::Response, String> {
    let bytes = state.items_payload()?;
    Ok(tauri::ipc::Response::new(bytes.as_ref().clone()))
}

/// The stored app settings.
#[tauri::command]
pub fn get_settings(app: tauri::AppHandle) -> crate::settings::Settings {
    crate::settings::load(&app)
}

/// Stores the app settings. Settings that are applied when the window opens need a restart.
#[tauri::command]
pub fn set_settings(app: tauri::AppHandle, state: State<'_, AppState>, settings: crate::settings::Settings) -> Result<(), String> {
    // (tf/custom over the game's files, at once: what is read from now on is read through it, the models and animations read so far forgotten)
    if let Ok(vpk) = state.vpk() {
        if let Some(tf) = vpk.game_root().map(|p| p.to_path_buf()) {
            let dir = tf.join("custom");
            if vpk.custom_overrides_on() != settings.custom_overrides {
                vpk.set_custom_overrides(settings.custom_overrides.then_some(dir.as_path()));
                state.forget_everything_read();
            }
        }
    }
    crate::settings::save(&app, &settings)
}

/// Only these kinds of files can be written or read through the commands below (screenshots and scene files).
fn checked_path(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    match p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() {
        Some("png") | Some("json") => Ok(p),
        _ => Err(format!("refusing to touch {path}: only .png and .json files")),
    }
}

/// Where a binary file may be written: a picture (.png, .jpg), a layered export (.psd), a video (.mp4, .webm, .gif) or settings (.json).
fn output_path(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    match p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() {
        Some("png") | Some("json") | Some("psd") | Some("mp4") | Some("webm") | Some("gif") | Some("jpg") | Some("jpeg") => Ok(p),
        _ => Err(format!("refusing to write {path}: only .png, .json, .psd, .mp4, .webm, .gif and .jpg files")),
    }
}

/// Writes a text file (a scene) chosen with the save dialog.
#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(checked_path(&path)?, contents).map_err(|e| e.to_string())
}

/// Reads a text file (a scene) chosen with the open dialog.
#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(checked_path(&path)?).map_err(|e| e.to_string())
}

/// The source files the item compiler reads from the artist's folders: models and textures, nothing else.
fn source_path(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    match p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() {
        Some("fbx") | Some("smd") | Some("dmx") | Some("tga") => Ok(p),
        _ => Err(format!("refusing to read {path}: only .fbx, .smd, .dmx and .tga files")),
    }
}

/// A compiled model the user picked on disk (an `.mdl` with its `.vvd` and `.dx90.vtx`, `.dx80.vtx` or `.sw.vtx` beside it), in the
/// payload format: a cosmetic's model swapped for it in the viewer (see the Textures panel). Its materials come from the game's.
#[tauri::command]
pub async fn load_model_file(state: State<'_, AppState>, path: String) -> Result<tauri::ipc::Response, String> {
    let vpk = state.vpk()?;
    let bytes = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let p = PathBuf::from(&path);
        if !p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("mdl")) {
            return Err(format!("refusing to read {path}: not an .mdl"));
        }
        let stem = p.with_extension("");
        let sibling = |ext: &str| PathBuf::from(format!("{}.{ext}", stem.display()));
        let read = |q: &PathBuf| -> Result<Vec<u8>, String> {
            let len = std::fs::metadata(q).map_err(|e| format!("{}: {e}", q.display()))?.len();
            if len > 256 << 20 { return Err(format!("{} is larger than 256 MB", q.display())); }
            std::fs::read(q).map_err(|e| format!("{}: {e}", q.display()))
        };
        let mdl = read(&p)?;
        let vvd = read(&sibling("vvd")).map_err(|e| format!("the .vvd beside the model is missing ({e})"))?;
        let vtx_path = ["dx90.vtx", "dx80.vtx", "sw.vtx"].iter().map(|v| sibling(v)).find(|q| q.is_file())
            .ok_or_else(|| format!("no .dx90.vtx beside {path}"))?;
        let vtx = read(&vtx_path)?;
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("model.mdl").to_string();
        let model = source_formats::model::load_files(&vpk, &name, &mdl, &vvd, &vtx).map_err(|e| e.to_string())?;
        Ok(crate::payload::encode(&model))
    }).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Reads a source model or texture for the item compiler (at most 256 MB).
#[tauri::command]
pub async fn read_source_file(path: String) -> Result<tauri::ipc::Response, String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let p = source_path(&path)?;
        let len = std::fs::metadata(&p).map_err(|e| format!("{path}: {e}"))?.len();
        if len > 256 << 20 { return Err(format!("{path} is larger than 256 MB")); }
        std::fs::read(&p).map_err(|e| format!("{path}: {e}"))
    }).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// The model and texture files (.fbx, .smd, .dmx, .tga) that share a folder with a source file: the compiler fills in the LODs and textures that go with the one picked.
#[tauri::command]
pub fn source_siblings(path: String) -> Vec<String> {
    let Ok(p) = source_path(&path) else { return Vec::new() };
    let Some(dir) = p.parent() else { return Vec::new() };
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    entries.filter_map(|e| e.ok()).filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| { let l = n.to_ascii_lowercase(); l.ends_with(".fbx") || l.ends_with(".smd") || l.ends_with(".dmx") || l.ends_with(".tga") })
        .take(5000).collect()
}

/// When a source file was last modified (milliseconds since the epoch), or null while it is missing: the compiler reloads what changed.
#[tauri::command]
pub fn source_stamp(path: String) -> Option<u64> {
    let p = source_path(&path).ok()?;
    let modified = std::fs::metadata(p).ok()?.modified().ok()?;
    modified.duration_since(std::time::UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

/// The folder of the backpack icons the icon studio makes: `icons` next to the program (so it travels with the app), or in the app's config
/// folder when that place cannot be written to.
fn icons_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let beside = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("icons")));
    if let Some(d) = beside {
        if std::fs::create_dir_all(&d).is_ok() && writable(&d) { return Ok(d); }
    }
    let config = config_dir(app)?.join("icons");
    std::fs::create_dir_all(&config).map_err(|e| e.to_string())?;
    Ok(config)
}

/// The importer's session folder (tf/workshop/import_source), where the open dialog of the compiler starts.
#[tauri::command]
pub fn import_source_dir(state: State<'_, AppState>) -> Result<String, String> {
    let tf = state.vpk()?.game_root().ok_or("TF2's game folder is unavailable")?.to_path_buf();
    Ok(tf.join("workshop").join("import_source").to_string_lossy().into_owned())
}

/// Reads an importer session file (a .txt) for the compiler's Open.
#[tauri::command]
pub fn read_item_session(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() != Some("txt") { return Err("a session file is a .txt".into()); }
    let bytes = std::fs::read(&p).map_err(|e| format!("{path}: {e}"))?;
    if bytes.len() > 4 << 20 { return Err("that file is too large to be a session".into()); }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// Saves a backpack icon (the raw request body, a 512x512 32 bit TGA) as `<name>_icon.tga` in the tool's `icons` folder; the `name` header is
/// the item's name (percent-encoded). Returns the path.
#[tauri::command]
pub fn save_item_icon(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let name = percent_decode(request.headers().get("name").and_then(|v| v.to_str().ok()).ok_or("missing name header")?);
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_') { return Err(format!("\"{name}\" is not a usable item name")); }
    // a TGA header: uncompressed true colour, 512x512, 32 bits
    if bytes.len() != 18 + 512 * 512 * 4 || bytes[2] != 2 || bytes[16] != 32 || bytes[12] != 0 || bytes[13] != 2 || bytes[14] != 0 || bytes[15] != 2 { return Err("not a 512x512 32 bit TGA".into()); }
    let path = icons_dir(&app)?.join(format!("{name}_icon.tga"));
    std::fs::write(&path, bytes).map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

/// Writes the raw request body (a PNG screenshot) to the path in the `path` header (percent-encoded).
#[tauri::command]
pub fn write_binary_file(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let path = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("missing path header")?;
    let decoded = percent_decode(path);
    std::fs::write(output_path(&decoded)?, bytes).map_err(|e| e.to_string())
}

/// Writes a copy of an artist's file beside the original (the adjusted copy of a model, a temporary LOD, a texture made smaller): the raw body
/// to the path in the `path` header (percent-encoded), which has to be an .fbx whose name starts with `adjusted_` or `temp_`, or a .tga whose
/// name starts with `resized_` (nothing else is written this way, and no file of another name is replaced).
#[tauri::command]
pub fn write_adjusted_model(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let path = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("missing path header")?;
    let path = PathBuf::from(percent_decode(path));
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_ascii_lowercase();
    let ext = |x: &str| path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case(x));
    let model = ext("fbx") && (name.starts_with("adjusted_") || name.starts_with("temp_"));
    let texture = ext("tga") && name.starts_with("resized_");
    if !model && !texture { return Err(format!("refusing to write {}: only adjusted_*.fbx, temp_*.fbx and resized_*.tga files", path.display())); }
    std::fs::write(&path, bytes).map_err(|e| format!("Cannot write {}: {e}", path.display()))
}

/// Writes a model file again where it is: only an .fbx that already exists (the armature node taken out of it). It is written beside it and then
/// moved over it, so that a file that fails to be written is not lost.
#[tauri::command]
pub fn rewrite_model_file(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let path = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("missing path header")?;
    let path = PathBuf::from(percent_decode(path));
    let is_fbx = path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("fbx"));
    if !is_fbx || !path.is_file() { return Err(format!("refusing to rewrite {}: only an existing .fbx file", path.display())); }
    let temp = path.with_extension("fbx.tmp");
    std::fs::write(&temp, bytes).map_err(|e| format!("Cannot write {}: {e}", temp.display()))?;
    std::fs::rename(&temp, &path).map_err(|e| { let _ = std::fs::remove_file(&temp); format!("Cannot replace {}: {e}", path.display()) })
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The folder of the app's settings, session and saved things. `TF2_WORKBENCH_CONFIG_DIR` puts it somewhere else, so a test copy of the app
/// (which would otherwise share, and overwrite, the real session) can run on its own.
pub fn config_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    if let Some(dir) = std::env::var_os("TF2_WORKBENCH_CONFIG_DIR") {
        return Ok(PathBuf::from(dir));
    }
    app.path().app_config_dir().map_err(|e| e.to_string())
}

fn session_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    config_dir(app).ok().map(|d| d.join("session.json"))
}

/// The scene saved when the app was last used (JSON text), if any.
#[tauri::command]
pub fn load_session(app: tauri::AppHandle) -> Option<String> {
    std::fs::read_to_string(session_path(&app)?).ok()
}

/// Stores the current scene as the session to restore at the next start.
#[tauri::command]
pub fn save_session(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    let p = session_path(&app).ok_or("no config folder")?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(p, contents).map_err(|e| e.to_string())
}

/// The folder of a kept promo board (`promos/<id>` in the config folder); `id` and `name` are plain names, not paths.
fn promo_path(app: &tauri::AppHandle, id: &str, name: Option<&str>) -> Result<PathBuf, String> {
    let plain = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.') && !s.starts_with('.');
    if !plain(id) || name.is_some_and(|n| !plain(n)) {
        return Err("a promo board's id and file names are plain names".into());
    }
    let dir = config_dir(app)?.join("promos").join(id);
    Ok(match name { Some(n) => dir.join(n), None => dir })
}

/// A custom war paint's folder in the app's config folder (`warpaints/<id>`), or a file of it (`name`: a relative path of plain parts).
fn warpaint_path(app: &tauri::AppHandle, id: &str, name: Option<&str>) -> Result<PathBuf, String> {
    let plain = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) && !s.starts_with('.');
    // (a file of a package keeps its own name: anything but a separator, a drive, a control character or Windows' reserved ones)
    let part = |s: &str| !s.is_empty() && s != "." && s != ".." && !s.chars().any(|c| c.is_control() || matches!(c, '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'));
    if !plain(id) || name.is_some_and(|n| n.split('/').any(|p| !part(p))) {
        return Err("a custom war paint's id and file names are plain names".into());
    }
    let dir = config_dir(app)?.join("warpaints").join(id);
    Ok(match name { Some(n) => dir.join(n), None => dir })
}

/// What a war paint package may hold that the viewer reads: its definitions (the JSON of an operation, an item definition or a paint kit,
/// or a whole `proto_defs.vpd`), its localization, and its textures.
fn warpaint_file_kind(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    [".json", ".vpd", ".vtf", ".png", ".jpg", ".jpeg", ".tga", ".txt", ".vmt"].iter().any(|e| n.ends_with(e))
}

/**
 * Copies what war paint packages and files hold into a custom war paint's folder (`pkg/`, each file under its own path in it): a `.zip`
 * or a `.vpk` (every file of it), a folder (every file under it), or single files (by their names). Only definitions, localization and
 * textures are kept. Returns the paths written, relative to the folder.
 */
#[tauri::command]
pub async fn import_warpaint_files(app: tauri::AppHandle, id: String, paths: Vec<String>) -> Result<Vec<String>, String> {
    let root = warpaint_path(&app, &id, Some("pkg"))?;
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<String>, String> {
        let mut written = Vec::new();
        let mut total = 0u64;
        let mut put = |rel: &str, bytes: Vec<u8>| -> Result<(), String> {
            let rel = rel.replace('\\', "/").trim_start_matches('/').to_ascii_lowercase();
            let bad = |p: &str| p.is_empty() || p == ".." || p == "." || p.chars().any(|c| c.is_control() || matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|'));
            if rel.is_empty() || rel.split('/').any(bad) || !warpaint_file_kind(&rel) { return Ok(()); }
            total += bytes.len() as u64;
            if total > 1 << 30 { return Err("the package is larger than 1 GB".into()); }
            let p = root.join(&rel);
            if let Some(dir) = p.parent() { std::fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
            std::fs::write(&p, bytes).map_err(|e| format!("{}: {e}", p.display()))?;
            if !written.contains(&rel) { written.push(rel); }
            Ok(())
        };
        for path in &paths {
            let p = PathBuf::from(path);
            let ext = p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
            if p.is_dir() {
                let mut stack = vec![p.clone()];
                while let Some(dir) = stack.pop() {
                    for e in std::fs::read_dir(&dir).map_err(|e| format!("{}: {e}", dir.display()))?.flatten() {
                        let f = e.path();
                        if f.is_dir() { stack.push(f); continue; }
                        let Ok(rel) = f.strip_prefix(&p) else { continue };
                        let rel = rel.to_string_lossy().replace('\\', "/");
                        if warpaint_file_kind(&rel) { put(&rel, std::fs::read(&f).map_err(|e| format!("{}: {e}", f.display()))?)?; }
                    }
                }
            } else if ext == "zip" {
                let zip = source_formats::zipfs::ZipFile::open_all(&p).map_err(|e| format!("{path}: {e}"))?;
                let names: Vec<String> = zip.paths().map(str::to_string).collect();
                for n in names {
                    if warpaint_file_kind(&n) { if let Some(b) = zip.read(&n) { put(&n, b)?; } continue; }
                    // (a .vpk in it, as the war paint viewer ships one beside its README: what is in that)
                    if n.ends_with(".vpk") {
                        let Some(b) = zip.read(&n) else { continue };
                        let tmp = std::env::temp_dir().join(format!("tf2wb-warpaint-{}-{}.vpk", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
                        std::fs::write(&tmp, &b).map_err(|e| e.to_string())?;
                        let read = (|| -> Result<Vec<(String, Vec<u8>)>, String> {
                            let vpk = VpkSet::open_dirs(&[tmp.clone()]).map_err(|e| format!("{n}: {e}"))?;
                            let inner: Vec<String> = vpk.search("", usize::MAX).into_iter().filter(|m| warpaint_file_kind(m)).map(str::to_string).collect();
                            inner.into_iter().map(|m| vpk.read_archived(&m).map(|d| (m.clone(), d)).map_err(|e| format!("{m}: {e}"))).collect()
                        })();
                        let _ = std::fs::remove_file(&tmp);
                        for (m, d) in read? { put(&m, d)?; }
                    }
                }
            } else if ext == "vpk" {
                let vpk = VpkSet::open_dirs(&[p.clone()]).map_err(|e| format!("{path}: {e}"))?;
                let names: Vec<String> = vpk.search("", usize::MAX).into_iter().filter(|n| warpaint_file_kind(n)).map(str::to_string).collect();
                for n in names { put(&n, vpk.read_archived(&n).map_err(|e| format!("{n}: {e}"))?)?; }
            } else if p.is_file() {
                let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                if warpaint_file_kind(&name) { put(&name, std::fs::read(&p).map_err(|e| format!("{path}: {e}"))?)?; }
            } else {
                return Err(format!("{path} was not found"));
            }
        }
        Ok(written)
    }).await.map_err(|e| e.to_string())?
}

/// Writes a file of a custom war paint: the raw body to `<name>` (the `name` header) in its folder (the `id` header).
#[tauri::command]
pub fn write_warpaint_file(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(percent_decode).ok_or(format!("missing {k} header"));
    let p = warpaint_path(&app, &header("id")?, Some(&header("name")?))?;
    if let Some(dir) = p.parent() { std::fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
    std::fs::write(p, bytes).map_err(|e| e.to_string())
}

/// A file of a custom war paint: its bytes, or for a `.vtf` with `decode`, its first frame decoded (`VTF0`, width, height, RGBA8).
#[tauri::command]
pub async fn read_warpaint_file(app: tauri::AppHandle, id: String, name: String, decode: bool) -> Result<tauri::ipc::Response, String> {
    let p = warpaint_path(&app, &id, Some(&name))?;
    let bytes = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let data = std::fs::read(&p).map_err(|e| format!("{name}: {e}"))?;
        if !decode || !name.to_ascii_lowercase().ends_with(".vtf") { return Ok(data); }
        let image = source_formats::vtf::decode(&data, 0).map_err(|e| format!("{name}: {e}"))?;
        let mut out = Vec::with_capacity(12 + image.rgba.len());
        out.extend_from_slice(b"VTF0");
        out.extend_from_slice(&image.width.to_le_bytes());
        out.extend_from_slice(&image.height.to_le_bytes());
        out.extend_from_slice(&image.rgba);
        Ok(out)
    }).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// A war paint's texture as the game keeps it: a `.vtf` of the picture (raw body: width u32, height u32, then RGBA8), DXT1 (DXT5 when the
/// picture has see-through parts) with all its mip maps, as the game's own pattern textures are.
#[tauri::command]
pub fn encode_warpaint_vtf(request: tauri::ipc::Request<'_>) -> Result<tauri::ipc::Response, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let num = |i: usize| bytes.get(i..i + 4).map(|b| u32::from_le_bytes(b.try_into().unwrap()) as usize).ok_or("a truncated picture");
    let (w, h) = (num(0)?, num(4)?);
    let rgba = bytes.get(8..8 + w * h * 4).ok_or("a truncated picture")?;
    if w == 0 || h == 0 || w > 4096 || h > 4096 { return Err(format!("a picture of {w}x{h}")); }
    let alpha = rgba.chunks_exact(4).any(|p| p[3] < 255);
    let src = source_formats::vtf_write::Source { width: w, height: h, rgba };
    Ok(tauri::ipc::Response::new(source_formats::vtf_write::encode(&src, source_formats::vtf_write::Kind::Color, alpha)))
}

/// Writes a zip (the `path` header) of files (raw body: per file its name's length u32, its name, its length u32, its bytes).
#[tauri::command]
pub fn write_zip_file(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let path = request.headers().get("path").and_then(|v| v.to_str().ok()).map(percent_decode).ok_or("missing path header")?;
    let mut zip = source_formats::zipw::ZipBuilder::new();
    let mut at = 0usize;
    let num = |i: usize| bytes.get(i..i + 4).map(|b| u32::from_le_bytes(b.try_into().unwrap()) as usize).ok_or("a truncated file list");
    while at < bytes.len() {
        let n = num(at)?;
        let name = std::str::from_utf8(bytes.get(at + 4..at + 4 + n).ok_or("a truncated file list")?).map_err(|e| e.to_string())?.to_string();
        at += 4 + n;
        let len = num(at)?;
        let data = bytes.get(at + 4..at + 4 + len).ok_or("a truncated file list")?.to_vec();
        at += 4 + len;
        if name.split('/').any(|p| p.is_empty() || p == "..") { return Err(format!("a bad file name in the zip: {name}")); }
        zip.add(&name, data);
    }
    zip.write(std::path::Path::new(&path)).map_err(|e| format!("{path}: {e}"))
}

/// The custom war paints kept (the folders with a `paint.json`).
#[tauri::command]
pub fn list_warpaints(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let dir = config_dir(&app)?.join("warpaints");
    let Ok(entries) = std::fs::read_dir(&dir) else { return Ok(Vec::new()) };
    Ok(entries.flatten().filter(|e| e.path().join("paint.json").is_file()).filter_map(|e| e.file_name().to_str().map(String::from)).collect())
}

/// Forgets a custom war paint (its folder, with its files).
#[tauri::command]
pub fn remove_warpaint(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let dir = warpaint_path(&app, &id, None)?;
    if dir.is_dir() { std::fs::remove_dir_all(dir).map_err(|e| e.to_string())?; }
    Ok(())
}

/// Writes a file of a kept promo board: the raw body to `<name>` (the `name` header) in the board's folder (the `id` header).
#[tauri::command]
pub fn save_promo_file(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("expected a raw body".into()) };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(percent_decode).ok_or(format!("missing {k} header"));
    let p = promo_path(&app, &header("id")?, Some(&header("name")?))?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(p, bytes).map_err(|e| e.to_string())
}

/// A file of a kept promo board (its bytes).
#[tauri::command]
pub fn read_promo_file(app: tauri::AppHandle, id: String, name: String) -> Result<tauri::ipc::Response, String> {
    let p = promo_path(&app, &id, Some(&name))?;
    Ok(tauri::ipc::Response::new(std::fs::read(p).map_err(|e| e.to_string())?))
}

/// The ids of the kept promo boards (the folders with a `board.json`).
#[tauri::command]
pub fn list_promos(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let dir = config_dir(&app)?.join("promos");
    let Ok(entries) = std::fs::read_dir(&dir) else { return Ok(Vec::new()) };
    Ok(entries.flatten().filter(|e| e.path().join("board.json").is_file()).filter_map(|e| e.file_name().to_str().map(String::from)).collect())
}

/// Forgets a kept promo board (its folder, with its images).
#[tauri::command]
pub fn remove_promo(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let dir = promo_path(&app, &id, None)?;
    if dir.is_dir() {
        std::fs::remove_dir_all(dir).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Deletes the images of a kept promo board that its `board.json` no longer names (`keep`): a shot taken again, a layer rasterized or
/// deleted, leaves its old image behind. Only the board's own `image-*.png` files are touched. Returns how many were deleted.
#[tauri::command]
pub fn prune_promo(app: tauri::AppHandle, id: String, keep: Vec<String>) -> Result<usize, String> {
    let dir = promo_path(&app, &id, None)?;
    let Ok(entries) = std::fs::read_dir(&dir) else { return Ok(0) };
    let keep: std::collections::HashSet<String> = keep.into_iter().collect();
    let mut removed = 0;
    for entry in entries.flatten() {
        let Some(name) = entry.file_name().to_str().map(String::from) else { continue };
        if !(name.starts_with("image-") && name.ends_with(".png")) || keep.contains(&name) || !entry.path().is_file() {
            continue;
        }
        if std::fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

/// The folder of the saved poses: `poses` next to the program, so the folder travels with the app and poses can be shared by copying
/// files in and out of it. When that place cannot be written to (a program installed under Program Files, say) the app's config
/// folder is used instead. Poses saved there by earlier versions are copied over once.
fn poses_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let config = config_dir(app)?.join("poses");
    let beside = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("poses")));
    let dir = match beside {
        Some(d) if std::fs::create_dir_all(&d).is_ok() && writable(&d) => d,
        _ => {
            std::fs::create_dir_all(&config).map_err(|e| e.to_string())?;
            return Ok(config);
        }
    };
    static MIGRATED: std::sync::Once = std::sync::Once::new();
    MIGRATED.call_once(|| {
        if let Ok(old) = std::fs::read_dir(&config) {
            for e in old.filter_map(|e| e.ok()) {
                let p = e.path();
                if p.extension().and_then(|x| x.to_str()) == Some("json") {
                    let target = dir.join(e.file_name());
                    if !target.exists() {
                        let _ = std::fs::copy(&p, &target);
                    }
                }
            }
        }
    });
    Ok(dir)
}

fn writable(dir: &std::path::Path) -> bool {
    let probe = dir.join(".write-test");
    let ok = std::fs::write(&probe, b"").is_ok();
    let _ = std::fs::remove_file(&probe);
    ok
}

/// A pose name as a file stem: letters, digits, spaces, `-`, `_` and `.` only.
fn pose_file(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    let name = name.trim();
    let ok = !name.is_empty()
        && name.len() <= 80
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.'));
    if !ok {
        return Err("a pose name may use letters, digits, spaces, - _ and . (up to 80 characters)".into());
    }
    Ok(poses_dir(app)?.join(format!("{name}.json")))
}

/// Every saved pose with its file contents (they are small: a pose and a thumbnail), newest first, for the library's thumbnails.
#[tauri::command]
pub fn read_poses(app: tauri::AppHandle) -> Result<Vec<(String, String)>, String> {
    let mut found: Vec<(std::time::SystemTime, String, String)> = std::fs::read_dir(poses_dir(&app)?)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("json") {
                return None;
            }
            let stem = p.file_stem()?.to_string_lossy().into_owned();
            let text = std::fs::read_to_string(&p).ok()?;
            Some((e.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH), stem, text))
        })
        .collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(found.into_iter().map(|(_, n, t)| (n, t)).collect())
}

/// Shows the poses folder in the file explorer and returns its path.
#[tauri::command]
pub fn open_poses_folder(app: tauri::AppHandle) -> Result<String, String> {
    let dir = poses_dir(&app)?;
    #[cfg(windows)]
    std::process::Command::new("explorer").arg(&dir).spawn().map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Names of the saved poses, newest first.
#[tauri::command]
pub fn list_poses(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let mut found: Vec<(std::time::SystemTime, String)> = std::fs::read_dir(poses_dir(&app)?)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("json") {
                return None;
            }
            let stem = p.file_stem()?.to_string_lossy().into_owned();
            Some((e.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH), stem))
        })
        .collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(found.into_iter().map(|(_, n)| n).collect())
}

#[tauri::command]
pub fn save_pose(app: tauri::AppHandle, name: String, contents: String) -> Result<(), String> {
    std::fs::write(pose_file(&app, &name)?, contents).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn load_pose(app: tauri::AppHandle, name: String) -> Result<String, String> {
    std::fs::read_to_string(pose_file(&app, &name)?).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_pose(app: tauri::AppHandle, name: String) -> Result<(), String> {
    std::fs::remove_file(pose_file(&app, &name)?).map_err(|e| e.to_string())
}

/// The family names of the fonts installed on the computer, for the interface's font.
#[tauri::command]
pub async fn list_system_fonts() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(source_formats::fontnames::installed_families).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn load_overlay_font(state: State<'_, AppState>, path: String) -> Result<tauri::ipc::Response, String> {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    if !["resource/tf.ttf", "resource/tf2.ttf", "resource/tf2build.ttf", "resource/tf2secondary.ttf", "resource/tf2professor.ttf", "resource/tfd.ttf", "resource/ocra.ttf"].contains(&path.as_str()) {
        return Err("Not a supported TF2 overlay font".into());
    }
    let vpk = state.vpk()?;
    let bytes = tauri::async_runtime::spawn_blocking(move || vpk.read(&path).map_err(|e| e.to_string())).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Like poses, lighting presets travel with the executable when its folder is writable.
fn light_setups_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let beside = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("light-setups")));
    if let Some(dir) = beside {
        if std::fs::create_dir_all(&dir).is_ok() && writable(&dir) { return Ok(dir); }
    }
    let dir = config_dir(app)?.join("light-setups");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn light_setup_file(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    let name = name.trim();
    if name.is_empty() || name.len() > 80 || name.starts_with('.')
        || !name.chars().all(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.')) {
        return Err("a light setup name may use letters, digits, spaces, - _ and . (up to 80 characters)".into());
    }
    Ok(light_setups_dir(app)?.join(format!("{name}.json")))
}

#[tauri::command]
pub fn read_light_setups(app: tauri::AppHandle) -> Result<Vec<(String, String)>, String> {
    let mut found: Vec<(std::time::SystemTime, String, String)> = std::fs::read_dir(light_setups_dir(&app)?)
        .map_err(|e| e.to_string())?.filter_map(|e| e.ok()).filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("json") { return None; }
            Some((e.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH),
                p.file_stem()?.to_string_lossy().into_owned(), std::fs::read_to_string(&p).ok()?))
        }).collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(found.into_iter().map(|(_, n, t)| (n, t)).collect())
}

#[tauri::command]
pub fn save_light_setup(app: tauri::AppHandle, name: String, contents: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&contents).map_err(|e| e.to_string())?;
    std::fs::write(light_setup_file(&app, &name)?, contents).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_light_setup(app: tauri::AppHandle, name: String) -> Result<(), String> {
    std::fs::remove_file(light_setup_file(&app, &name)?).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_light_setups_folder(app: tauri::AppHandle) -> Result<String, String> {
    let dir = light_setups_dir(&app)?;
    #[cfg(windows)]
    std::process::Command::new("explorer").arg(&dir).spawn().map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Evaluates poses live (for play mode): each request is `[sequence, cycle, layers]`, the layers being `[sequence, cycle, weight]` triples
/// accumulated over the first in order (the sequences being faded out of, then the gestures: an attack, the landing), the IK solved once
/// all are on; the reply is, per request, the local bone positions (`bones * 3` f32) followed by the rotations (`bones * 4` f32, x y z w),
/// all little endian. `params` are the encoded (0..1) pose parameters.
#[tauri::command]
pub async fn eval_poses(
    state: State<'_, AppState>,
    path: String,
    requests: Vec<workbench_core::dispatch::PoseRequest>,
    params: Vec<f32>,
) -> Result<tauri::ipc::Response, String> {
    Ok(tauri::ipc::Response::new(workbench_core::dispatch::eval_poses(&state, &path, requests, &params)?))
}

#[tauri::command]
pub fn player_gibs(state:State<'_,AppState>,path:String)->Result<serde_json::Value,String>{let vpk=state.vpk()?;gib_definitions(&vpk,&path)}
#[tauri::command]
pub fn model_physics(state:State<'_,AppState>,path:String)->Result<serde_json::Value,String>{ let vpk=state.vpk()?; workbench_core::game::model_physics(&vpk,&path) }

/// Reads an image the user picked to put in place of a texture (.png, .jpg, .tga or .vtf, at most 64 MB). A .vtf is decoded here (its
/// largest mip, the first frame): the reply is then `VTF0`, the width and height (u32 little endian) and the RGBA8 pixels, top row first;
/// any other file comes back as it is, for the interface to decode.
#[tauri::command]
pub async fn read_texture_file(path: String) -> Result<tauri::ipc::Response, String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let p = PathBuf::from(&path);
        let ext = p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
        if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "tga" | "vtf") {
            return Err(format!("refusing to read {path}: only .png, .jpg, .tga and .vtf images"));
        }
        let len = std::fs::metadata(&p).map_err(|e| format!("{path}: {e}"))?.len();
        if len > 64 << 20 { return Err(format!("{path} is larger than 64 MB")); }
        let data = std::fs::read(&p).map_err(|e| format!("{path}: {e}"))?;
        if ext != "vtf" { return Ok(data); }
        let image = source_formats::vtf::decode(&data, 0).map_err(|e| format!("{path}: {e}"))?;
        let mut out = Vec::with_capacity(12 + image.rgba.len());
        out.extend_from_slice(b"VTF0");
        out.extend_from_slice(&image.width.to_le_bytes());
        out.extend_from_slice(&image.height.to_le_bytes());
        out.extend_from_slice(&image.rgba);
        Ok(out)
    }).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// The text of a material's VMT as the game has it (for the VMT editor of the Textures panel).
#[tauri::command]
pub async fn read_material_text(state: State<'_, AppState>, path: String) -> Result<String, String> {
    let vpk = state.vpk()?;
    let bytes = vpk.read(&path.to_ascii_lowercase()).map_err(|e| format!("{path}: {e}"))?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// A material made from edited VMT text (decoded like `load_material`, not cached): what the VMT editor shows as it is typed.
#[tauri::command]
pub async fn material_from_text(state: State<'_, AppState>, path: String, text: String) -> Result<tauri::ipc::Response, String> {
    let vpk = state.vpk()?;
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        source_formats::material::from_text(&vpk, &path, &text).map(|m| workbench_core::payload::encode_material(&m)).map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Opens a page of the app's releases on GitHub in the default browser (only those pages: the update check links there).
#[tauri::command]
pub fn open_release_page(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/getgrenade/tf2-workbench/") || url.contains(['"', ' ', '\n']) {
        return Err("Not a release page of TF2 Workbench".into());
    }
    std::process::Command::new("explorer").arg(&url).spawn().map_err(|e| e.to_string())?;
    Ok(())
}
