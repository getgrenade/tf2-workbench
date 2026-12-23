//! Resolves a material (VMT) to the data a renderer needs: the flattened
//! parameters plus the decoded textures its shading uses.

use std::collections::HashMap;

use crate::{
    binary::{fail, ParseError, Result},
    vmt::{self, Proxy},
    vtf,
    vpk::VpkSet,
};

/// Texture slots a material can fill. Each is `(slot name, VMT parameters that may name it)`.
const SLOTS: [(&str, &[&str]); 12] = [
    ("base", &["$basetexture", "$iris", "$diffuse", "$texture1", "$hdrbasetexture", "$hdrcompressedtexture"]),
    ("bump", &["$bumpmap", "$normalmap"]),
    ("warp", &["$lightwarptexture"]),
    ("phongwarp", &["$phongwarptexture"]),
    ("exponent", &["$phongexponenttexture"]),
    ("cornea", &["$corneatexture"]),
    ("ao", &["$ambientocclTexture"]),
    ("envmask", &["$envmapmask"]),
    ("illum", &["$selfillummask"]),
    // the detail layer of a material (a screen's noise: blend modes 0, 1 and 8 are drawn)
    ("detail", &["$detail"]),
    // UnlitTwoTexture multiplies its second texture into the first
    ("tex2", &["$texture2"]),
    // the pupil of the older Eyes shader (HL2's characters), projected over its $basetexture (the white of the eye); EyeRefract's $iris is
    // its base
    ("iris", &["$iris"]),
];

/// Most frames kept of an animated base texture.
const MAX_ANIMATION_FRAMES: usize = 64;

/// hlmv binds this texture as the local cubemap, so it is what `$envmap env_cubemap` reflects there. (It is read from the game's archives
/// only: a copy that somebody extracted into the game folder must not make the viewer's own cubemap differ from machine to machine.)
const HLMV_CUBEMAP: &str = "hlmv/cubemap";
/// What `$envmap env_cubemap` reflects in the viewer: the cubemap of 2fort that comes with the program, the same on every machine.
const DEFAULT_CUBEMAP: &str = "maps/2fort";
/// The default cubemap is HDR and large; reflections are blurry, so a 256 pixel face is plenty.
const DEFAULT_CUBEMAP_FACE: u32 = 256;

#[derive(Debug, Clone)]
pub struct Material {
    pub path: String,
    pub shader: String,
    /// Flattened VMT parameters (lowercased keys).
    pub params: HashMap<String, String>,
    /// Material proxies in file order (evaluated by the renderer).
    pub proxies: Vec<Proxy>,
    /// Decoded textures by slot (`base`, `bump`, `warp`, `phongwarp`, `exponent`). Slots whose
    /// texture is missing or undecodable are listed in `errors` instead.
    pub textures: Vec<(String, vtf::Image)>,
    pub errors: Vec<String>,
}

impl Material {
    pub fn param(&self, key: &str) -> Option<&str> {
        self.params.get(key).map(String::as_str)
    }

    pub fn flag(&self, key: &str) -> bool {
        self.param(key).is_some_and(|v| v.trim().parse::<f32>().map_or(false, |n| n != 0.0))
    }
}

/// The VTF a material names. Whatever extension the name ends with goes, as the game drops it: some of TF2's own VMTs name the
/// artist's source file (the Frontier Justice's festive texture, shared by the Festive Grenade Launcher, and the Festive Ubersaw's are
/// `.psd`), which the game reads as the `.vtf` of that name.
fn vtf_path(name: &str) -> String {
    let mut p = name.replace('\\', "/").to_ascii_lowercase();
    if let Some(dot) = p.rfind('.') {
        if !p[dot..].contains('/') {
            p.truncate(dot);
        }
    }
    format!("materials/{}.vtf", p.trim_start_matches('/'))
}

/// Source's missing texture, the pink and black checkerboard, for a $basetexture the game files don't have.
fn error_texture() -> vtf::Image {
    const N: u32 = 64;
    const CELL: u32 = 16;
    let mut rgba = Vec::with_capacity((N * N * 4) as usize);
    for y in 0..N {
        for x in 0..N {
            let pink = (x / CELL + y / CELL) % 2 == 0;
            rgba.extend_from_slice(if pink { &[255, 0, 255, 255] } else { &[0, 0, 0, 255] });
        }
    }
    vtf::Image { width: N, height: N, flags: 0, rgba }
}

fn load_texture(vpk: &VpkSet, name: &str) -> Result<vtf::Image> {
    let path = vtf_path(name);
    if !vpk.contains(&path) {
        return fail(format!("texture not found: {path}"));
    }
    let bytes = vpk.read(&path).map_err(|e| ParseError(e.to_string()))?;
    vtf::decode(&bytes, 0).map_err(|e| ParseError(format!("{path}: {e}")))
}

/// A cubemap texture of the game as a material of its own, so that it travels like any other: `materials/__cubemap__/<name>.vmt` (no such file
/// exists) holds the six faces of `materials/<name>.vtf` as `env0`..`env5`. The viewer asks for one to light the scene with it.
pub const CUBEMAP_PREFIX: &str = "materials/__cubemap__/";
/// The size of the faces of those (reflections are blurry, so this is plenty).
const CUBEMAP_FACE: u32 = 512;

fn cubemap_material(vpk: &VpkSet, vmt_path: &str) -> Result<Material> {
    let name = vmt_path[CUBEMAP_PREFIX.len()..].trim_end_matches(".vmt");
    let faces = load_cubemap(vpk, name, CUBEMAP_FACE)?;
    let textures = faces.into_iter().enumerate().map(|(i, img)| (format!("env{i}"), img)).collect();
    Ok(Material { path: vmt_path.to_string(), shader: "cubemap".to_string(), params: HashMap::new(), proxies: Vec::new(), textures, errors: Vec::new() })
}

static USER_CUBEMAPS: std::sync::RwLock<Option<std::path::PathBuf>> = std::sync::RwLock::new(None);

/// Sets the folder of the user's cubemaps (`user/<name>` is `<name>.vtf` in it).
pub fn set_user_cubemaps_dir(dir: std::path::PathBuf) {
    *USER_CUBEMAPS.write().unwrap() = Some(dir);
}

/// The names of the cubemaps in that folder (the `.vtf` files, without the extension), in alphabetical order.
pub fn user_cubemaps() -> Vec<String> {
    let Some(dir) = USER_CUBEMAPS.read().unwrap().clone() else { return Vec::new() };
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.is_file() && p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("vtf")))
        .filter_map(|p| p.file_stem().map(|s| s.to_string_lossy().into_owned()))
        .collect();
    names.sort_by_key(|n| n.to_ascii_lowercase());
    names
}

/// The six faces of a cubemap file, at the smallest size that is at least `max_face`; one that is black all through (a map saved before its
/// cubemaps were built) lights nothing and is refused.
fn faces_of(bytes: &[u8], name: &str, max_face: u32) -> Result<Vec<vtf::Image>> {
    let info = vtf::info(bytes).map_err(|e| ParseError(format!("{name}: {e}")))?;
    let mut mip = 0;
    while (info.width >> mip) > max_face && mip + 1 < info.mip_count { mip += 1; }
    let faces = vtf::decode_faces(bytes, mip).map_err(|e| ParseError(format!("{name}: {e}")))?;
    if faces.iter().all(|f| f.rgba.chunks_exact(4).all(|p| p[0] | p[1] | p[2] == 0)) { return fail(format!("the cubemap {name} is empty")); }
    Ok(faces)
}

fn load_cubemap(vpk: &VpkSet, name: &str, max_face: u32) -> Result<Vec<vtf::Image>> {
    // a cubemap of the user's folder (`user/2fort`)
    if let Some(stem) = name.strip_prefix("user/") {
        let dir = USER_CUBEMAPS.read().unwrap().clone();
        let file = dir.filter(|_| !stem.is_empty() && !stem.contains(['/', '\\', ':'])).map(|d| d.join(format!("{stem}.vtf")));
        let Some(bytes) = file.and_then(|f| std::fs::read(f).ok()) else { return fail(format!("no cubemap {stem} in the cubemaps folder")) };
        return faces_of(&bytes, name, max_face);
    }
    // the cubemap of a map (`maps/2fort`) is kept in the program
    if let Some(map) = name.strip_prefix("maps/") {
        let Some(bytes) = crate::map_cubemaps::get(map) else { return fail(format!("no cubemap of the map {map}")) };
        return faces_of(bytes, name, max_face);
    }
    let mut path = vtf_path(name);
    // some cubemaps exist only in their HDR form (the goggles of Pyroland)
    if !vpk.contains(&path) && vpk.contains(&path.replace(".vtf", ".hdr.vtf")) {
        path = path.replace(".vtf", ".hdr.vtf");
    }
    if !vpk.contains(&path) {
        return fail(format!("cubemap not found: {path}"));
    }
    let bytes = if name.eq_ignore_ascii_case(HLMV_CUBEMAP) { vpk.read_archived(&path).or_else(|_| vpk.read(&path)) } else { vpk.read(&path) }.map_err(|e| ParseError(e.to_string()))?;
    // Smallest mip whose faces still fit within `max_face`.
    let info = vtf::info(&bytes).map_err(|e| ParseError(format!("{path}: {e}")))?;
    let mut mip = 0;
    while (info.width >> mip) > max_face && mip + 1 < info.mip_count {
        mip += 1;
    }
    vtf::decode_faces(&bytes, mip).map_err(|e| ParseError(format!("{path}: {e}")))
}

/// Every frame of an animated texture (the fire layer of a burning player is 121 frames of 64x64), as the width, the height and the frame
/// count (u32 little endian each) followed by the RGBA8 pixels of each frame. Loaded on demand rather than with every material that names it.
pub fn texture_frames(vpk: &VpkSet, name: &str, max_frames: usize) -> Result<Vec<u8>> {
    let path = vtf_path(name);
    let bytes = vpk.read(&path).map_err(|e| ParseError(format!("{path}: {e}")))?;
    let frames = vtf::decode_frames(&bytes, 0, max_frames.min(MAX_ANIMATION_FRAMES * 2)).map_err(|e| ParseError(format!("{path}: {e}")))?;
    let first = frames.first().ok_or_else(|| ParseError(format!("{path}: no frames")))?;
    let mut out = Vec::with_capacity(12 + frames.len() * first.rgba.len());
    for v in [first.width, first.height, frames.len() as u32] { out.extend_from_slice(&v.to_le_bytes()); }
    for frame in &frames { out.extend_from_slice(&frame.rgba); }
    Ok(out)
}

/// Loads `materials/.../x.vmt` and decodes the textures its shading uses.
/// The mount a material's path names (`materials/@<addon>/...`): its textures and included materials come from it first.
fn scope_of(vmt_path: &str) -> Option<String> {
    crate::vpk::split_scope(vmt_path).map(|(s, _)| s)
}

pub fn load(vpk: &VpkSet, vmt_path: &str) -> Result<Material> {
    crate::vpk::with_scope(scope_of(vmt_path).as_deref(), || load_unscoped(vpk, vmt_path))
}

fn load_unscoped(vpk: &VpkSet, vmt_path: &str) -> Result<Material> {
    if vmt_path.starts_with(CUBEMAP_PREFIX) {
        return cubemap_material(vpk, vmt_path);
    }
    let vmt = vmt::load(vpk, vmt_path)?;
    Ok(build(vpk, vmt_path, vmt))
}

/// A material as Pyroland shows it (`vmt::pyroland`; itself when it has no replacement).
pub fn load_pyroland(vpk: &VpkSet, vmt_path: &str) -> Result<Material> {
    crate::vpk::with_scope(scope_of(vmt_path).as_deref(), || load_pyroland_unscoped(vpk, vmt_path))
}

fn load_pyroland_unscoped(vpk: &VpkSet, vmt_path: &str) -> Result<Material> {
    let vmt = vmt::load(vpk, vmt_path)?;
    let vmt = vmt::pyroland(vpk, vmt_path, &vmt).unwrap_or(vmt);
    Ok(build(vpk, vmt_path, vmt))
}

/// A material from the text of its VMT (one being edited in the app) rather than its file; the textures it names are read from the VPKs.
pub fn from_text(vpk: &VpkSet, vmt_path: &str, text: &str) -> Result<Material> {
    crate::vpk::with_scope(scope_of(vmt_path).as_deref(), || {
        let vmt = vmt::load_text(vpk, text)?;
        Ok(build(vpk, vmt_path, vmt))
    })
}

/// Decodes the textures a flattened VMT's shading uses.
fn build(vpk: &VpkSet, vmt_path: &str, vmt: vmt::Vmt) -> Material {
    let mut textures = Vec::new();
    let mut errors = Vec::new();
    for (slot, keys) in SLOTS {
        let Some(name) = keys.iter().find_map(|k| vmt.get(k)) else { continue };
        if slot == "iris" && vmt.shader != "eyes" { continue; }
        // only the detail layers that change the base colour are read (the burn's fire layer has its own frames)
        if slot == "detail" && !matches!(vmt.get("$detailblendmode").and_then(|v| v.trim().parse::<i32>().ok()).unwrap_or(0), 0 | 1 | 8) { continue; }
        match load_texture(vpk, name) {
            Ok(img) => textures.push((slot.to_string(), img)),
            Err(e) => {
                if slot == "base" {
                    textures.push((slot.to_string(), error_texture()));
                }
                errors.push(format!("{slot}: {e}"));
            }
        }
    }
    // `AnimatedTexture` on $basetexture (the Festive lights blink this way): keep every frame as slot `base_f<N>`
    // (frame 0 stays `base`), up to a limit; the renderer picks the frame from the clock.
    // (and `StatTrakDigit`, which picks the frame of $basetexture that shows a digit of a Strange counter: the dial's ten digits)
    if vmt.proxies.iter().any(|p| (p.name == "animatedtexture" && p.params.get("animatedtexturevar").is_some_and(|v| v.eq_ignore_ascii_case("$basetexture"))) || p.name == "stattrakdigit") {
        if let Some(name) = vmt.base_texture() {
            let path = vtf_path(name);
            if let Ok(bytes) = vpk.read(&path) {
                if let Ok(frames) = vtf::decode_frames(&bytes, 0, MAX_ANIMATION_FRAMES) {
                    textures.extend(frames.into_iter().enumerate().skip(1).map(|(i, img)| (format!("base_f{i}"), img)));
                }
            }
        }
    }
    // The same for `AnimatedTexture` on $bumpmap (the Ubercharge material shimmers by cycling the frames of a water normal map): `bump_f<N>`.
    if vmt.proxies.iter().any(|p| p.name == "animatedtexture" && p.params.get("animatedtexturevar").is_some_and(|v| v.eq_ignore_ascii_case("$bumpmap"))) {
        if let Some(name) = vmt.get("$bumpmap") {
            if let Ok(bytes) = vpk.read(&vtf_path(name)) {
                if let Ok(frames) = vtf::decode_frames(&bytes, 0, MAX_ANIMATION_FRAMES) {
                    textures.extend(frames.into_iter().enumerate().skip(1).map(|(i, img)| (format!("bump_f{i}"), img)));
                }
            }
        }
    }
    // Environment cubemap: stored as six faces `env0`..`env5`. `env_cubemap` means "nearest map cubemap",
    // which the engine resolves per level; there is no level here, so it is the cubemap of 2fort that comes with the program.
    if let Some(name) = vmt.get("$envmap") {
        let (name, max_face) = if name.eq_ignore_ascii_case("env_cubemap") { (DEFAULT_CUBEMAP, DEFAULT_CUBEMAP_FACE) } else { (name, u32::MAX) };
        match load_cubemap(vpk, name, max_face) {
            Ok(faces) => textures.extend(faces.into_iter().enumerate().map(|(i, img)| (format!("env{i}"), img))),
            Err(e) => errors.push(format!("envmap: {e}")),
        }
    }
    Material { path: vmt_path.to_string(), shader: vmt.shader, params: vmt.params, proxies: vmt.proxies, textures, errors }
}

#[cfg(test)]
mod texture_name_tests {
    use super::*;

    #[test]
    fn a_named_extension_goes() {
        assert_eq!(vtf_path("models/weapons/c_items/c_frontierjustice_xmas.psd"), "materials/models/weapons/c_items/c_frontierjustice_xmas.vtf");
        assert_eq!(vtf_path("Models\\Weapons\\c_items\\c_ubersaw_xms.PSD"), "materials/models/weapons/c_items/c_ubersaw_xms.vtf");
        assert_eq!(vtf_path("models/player/scout.vtf"), "materials/models/player/scout.vtf");
        assert_eq!(vtf_path("models/player/scout"), "materials/models/player/scout.vtf");
        assert_eq!(vtf_path("models/v1.5/scout"), "materials/models/v1.5/scout.vtf");
    }

    #[test]
    fn the_error_texture_is_the_checkerboard() {
        let t = error_texture();
        assert_eq!((t.width, t.height, t.rgba.len()), (64, 64, 64 * 64 * 4));
        assert_eq!(&t.rgba[0..4], &[255, 0, 255, 255]);
        assert_eq!(&t.rgba[16 * 4..16 * 4 + 4], &[0, 0, 0, 255]);
    }
}
