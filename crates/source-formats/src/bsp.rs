//! A compiled map (`.bsp`, version 19 to 21) as something to look at: its brush faces and displacements as triangles grouped by material,
//! with texture and lightmap coordinates; its lightmaps packed into one atlas; its static props and the models of its prop entities; the
//! sky it names and where its spawn points are. Faces nobody sees in the game (tool textures, nodraw, sky, triggers) are left out.

use std::collections::HashMap;

fn bytes<const N: usize>(b: &[u8], i: usize) -> Option<[u8; N]> {
    b.get(i..i.checked_add(N)?)?.try_into().ok()
}
fn u16_at(b: &[u8], i: usize) -> Option<u16> {
    bytes(b, i).map(u16::from_le_bytes)
}
fn i16_at(b: &[u8], i: usize) -> Option<i16> {
    bytes(b, i).map(i16::from_le_bytes)
}
fn u32_at(b: &[u8], i: usize) -> Option<u32> {
    bytes(b, i).map(u32::from_le_bytes)
}
fn i32_at(b: &[u8], i: usize) -> Option<i32> {
    bytes(b, i).map(i32::from_le_bytes)
}
fn f32_at(b: &[u8], i: usize) -> Option<f32> {
    bytes(b, i).map(f32::from_le_bytes)
}

/// Why a map could not be read.
#[derive(Debug)]
pub struct BspError(pub String);

impl std::fmt::Display for BspError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for BspError {}

type Result<T> = std::result::Result<T, BspError>;

fn bad(what: &str) -> BspError {
    BspError(format!("not a map this can read: {what}"))
}

const LUMP_ENTITIES: usize = 0;
const LUMP_PLANES: usize = 1;
const LUMP_VISIBILITY: usize = 4;
const LUMP_NODES: usize = 5;
const LUMP_LEAFS: usize = 10;
const LUMP_AREAS: usize = 20;
const LUMP_AREAPORTALS: usize = 21;
const LUMP_CLIPPORTALVERTS: usize = 41;
const LUMP_LEAFFACES: usize = 16;
const LUMP_LEAF_BRUSHES: usize = 17;
const LUMP_BRUSHES: usize = 18;
const LUMP_BRUSH_SIDES: usize = 19;
const LUMP_WORLDLIGHTS: usize = 15;
const LUMP_WORLDLIGHTS_HDR: usize = 54;
const LUMP_LEAF_AMBIENT_INDEX_HDR: usize = 51;
const LUMP_LEAF_AMBIENT_INDEX: usize = 52;
const LUMP_LEAF_AMBIENT_LIGHTING_HDR: usize = 55;
const LUMP_LEAF_AMBIENT_LIGHTING: usize = 56;
const LUMP_TEXDATA: usize = 2;
const LUMP_VERTEXES: usize = 3;
const LUMP_TEXINFO: usize = 6;
const LUMP_FACES: usize = 7;
const LUMP_LIGHTING: usize = 8;
const LUMP_EDGES: usize = 12;
const LUMP_SURFEDGES: usize = 13;
const LUMP_MODELS: usize = 14;
const LUMP_DISPINFO: usize = 26;
const LUMP_DISP_VERTS: usize = 33;
const LUMP_GAME_LUMP: usize = 35;
const LUMP_TEXDATA_STRING_DATA: usize = 43;
const LUMP_TEXDATA_STRING_TABLE: usize = 44;
const LUMP_OVERLAYS: usize = 45;
const LUMP_CUBEMAPS: usize = 42;
const LUMP_LIGHTING_HDR: usize = 53;
const LUMP_FACES_HDR: usize = 58;

// texinfo flags of surfaces the game does not draw
const SURF_SKY2D: i32 = 0x2;
const SURF_SKY: i32 = 0x4;
const SURF_WARP: i32 = 0x8;
const SURF_TRIGGER: i32 = 0x40;
const SURF_NODRAW: i32 = 0x80;
const SURF_HINT: i32 = 0x100;
const SURF_SKIP: i32 = 0x200;
const SURF_NOLIGHT: i32 = 0x400;
/// A face lit with three more lightmaps, one per direction of the bump basis (for its normal map).
const SURF_BUMPLIGHT: i32 = 0x800;
const CONTENTS_SOLID: i32 = 0x1;
const CONTENTS_WINDOW: i32 = 0x2;
const CONTENTS_GRATE: i32 = 0x8;
const CONTENTS_SLIME: i32 = 0x10;
const CONTENTS_WATER: i32 = 0x20;

/// The triangles of one material.
#[derive(Default)]
pub struct MapMesh {
    /// The material, as the map names it (`concrete/concretefloor001a`, no `materials/` or `.vmt`).
    pub material: String,
    /// xyz per vertex, in the map's units and axes (Z up).
    pub positions: Vec<f32>,
    pub normals: Vec<f32>,
    /// The texture coordinates, in texels divided by the texture's size (the size the map gives it, `tex_size`).
    pub uvs: Vec<f32>,
    /// The size the map gives a brush face's texture (its texdata): what `uvs` were divided by. It is the size of the material's preview
    /// image when the map was compiled (its %tooltexture, or 128 without one: utilmatlib GetMaterialDimensions), while the game maps the
    /// texture by its material's own (IMaterial::GetMappingWidth): the renderer scales the uvs by the two. None: uvs of their own (the
    /// overlays', the sky's).
    pub tex_size: Option<[f32; 2]>,
    /// Where in the lightmap atlas the vertex is (0..1); (-1, -1) for a face without a lightmap (fullbright).
    pub lightmap_uvs: Vec<f32>,
    /// A displacement's painted alpha (0..1): how much of a blend material's second texture shows, and with `$vertexalpha` how much of a
    /// single-texture material does (the vertex alpha the engine gives a displacement's vertices). -1 elsewhere (no painted alpha: the
    /// first texture of a blend, a vertex alpha of 1).
    pub blend: Vec<f32>,
    /// The tangent frame the face's normal map and bump lightmaps are in (the game's: from its texture axes), xyz per vertex.
    pub tangents_s: Vec<f32>,
    pub tangents_t: Vec<f32>,
    pub indices: Vec<u32>,
    /// Part of the 3D skybox (see [`SkyCamera`]): in the skybox's own small units, where the map keeps it.
    pub sky: bool,
    /// Part of a door (an index into [`Map::doors`]): it moves as the door opens.
    pub door: Option<usize>,
    /// The colour its brush entity tints it by (`rendercolor`, linear), when not white.
    pub tint: Option<[f32; 3]>,
    /// Part of a rotating brush (an index into [`Map::spins`]): it turns with it.
    pub spin: Option<usize>,
    /// The picture of an area portal window (an index into [`Map::windows`]): drawn fading in with distance, opaque once the portal shuts.
    pub window: Option<usize>,
    /// Part of a brush entity drawn with a render alpha (an index into [`Map::faders`]): as see-through as its alpha, which its
    /// inputs change (`Alpha`).
    pub fader: Option<usize>,
    /// What of it the game draws from where: runs of `indices` (start, count) and the visibility group (an index into
    /// [`Map::vis_groups`]: the clusters of the leaves they are in) of each; none when it is always drawn (a brush entity's, the 3D
    /// skybox's). The indices are ordered by group.
    pub vis_runs: Vec<[u32; 3]>,
    /// While it is built: where each face's indices start and its group (ALWAYS, or BY_BOX: found from the box of its vertices).
    marks: Vec<(u32, u32)>,
}

const ALWAYS: u32 = u32::MAX;
const BY_BOX: u32 = u32::MAX - 1;

/// A brush that turns for ever (`func_rotating`, started on): around `origin`, about `axis` (the map's axes), `speed` degrees a second.
pub struct MapSpin {
    pub name: String,
    pub origin: [f32; 3],
    pub axis: [f32; 3],
    pub speed: f32,
}

/// A sprite the map places (`env_sprite`, shown): a picture facing the eye, as the game draws it (C_SpriteRenderer::DrawSprite).
pub struct MapSprite {
    pub origin: [f32; 3],
    /// Its material (`materials/sprites/....vmt`, lower case).
    pub material: String,
    pub scale: f32,
    /// `rendercolor` (0..1, gamma) and `renderamt` (0..1).
    pub color: [f32; 3],
    pub alpha: f32,
    /// `rendermode` (3 glow: as big on screen wherever it is; 9 world glow: its size in the map; both fade with distance and when hidden)
    /// and `renderfx` (14: no fading with distance).
    pub mode: u8,
    pub fx: u8,
    /// How big a spot has to be seen for it to show (`GlowProxySize`, map units).
    pub proxy: f32,
    pub sky: bool,
    pub spin: Option<usize>,
}

/// The beam of a spotlight (`point_spotlight`, started on): from `origin` along `dir` (its angles), as the game draws its beam
/// (CPointSpotlight::SpotlightCreate: `sprites/glow_test02`, brightness 64, faded out to nothing at its end, a halo where it starts).
pub struct MapBeam {
    pub origin: [f32; 3],
    pub dir: [f32; 3],
    pub width: f32,
    /// How far it reaches: to the first brush in its way, at most twice its `spotlightlength`.
    pub length: f32,
    /// `rendercolor` (0..1, gamma).
    pub color: [f32; 3],
    pub sky: bool,
    pub spin: Option<usize>,
}

/// The colour an entity tints what it draws by (`rendercolor`, made linear as the game's shaders take it:
/// SetModulationPixelShaderDynamicState_LinearColorSpace), when not white.
fn render_tint(e: &HashMap<String, String>) -> Option<[u8; 3]> {
    let c: Vec<u8> = e.get("rendercolor")?.split_whitespace().filter_map(|v| v.parse::<f32>().ok()).map(|v| v.clamp(0.0, 255.0) as u8).collect();
    (c.len() >= 3 && c[..3] != [255, 255, 255]).then(|| [c[0], c[1], c[2]])
}

/// An entity's render alpha (`renderamt` / 255) when its `rendermode` uses it (any but Normal, 0, and None, 10): one at 0 is not drawn
/// (C_BaseEntity's ShouldDraw: an alpha of 0 in a blended mode). None for an entity drawn whole.
fn render_alpha(e: &HashMap<String, String>) -> Option<f32> {
    let mode = e.get("rendermode").and_then(|m| m.trim().parse::<i32>().ok()).unwrap_or(0);
    if mode == 0 || mode == 10 { return None; }
    let amt = e.get("renderamt").and_then(|a| a.trim().parse::<f32>().ok()).unwrap_or(255.0);
    Some((amt / 255.0).clamp(0.0, 1.0))
}

/// A brush entity drawn with a render alpha (see [`render_alpha`]): its name (lower case: what its `Alpha` inputs target) and alpha.
pub struct MapFader {
    pub name: String,
    pub alpha: f32,
}

fn linear_tint(c: [u8; 3]) -> [f32; 3] {
    c.map(|v| (v as f32 / 255.0).powf(2.2))
}

/// A sliding door (`func_door`): which way it opens and how far (map units), how fast (units a second), and whether it starts open
/// (its spawn position, or a gate the round's logic opens rather than a trigger: open, as the round has begun).
pub struct MapDoor {
    pub name: String,
    pub dir: [f32; 3],
    pub distance: f32,
    pub speed: f32,
    pub start_open: bool,
    /// The animations it starts on props as it opens or closes (`OnOpen`/`OnClose` outputs to `SetAnimation`): (`open` or `close`, the
    /// prop's name, a pattern maybe ending in `*`, the sequence).
    pub anims: Vec<(String, String, String)>,
    /// Its sounds (CBaseDoor: noise1 as it moves, noise2 when it arrives, startclosesound / closesound for closing when given;
    /// DoorSound.DefaultMove / DefaultArrive when not; none when silent, spawnflag 4096), whether its moving sound loops
    /// (loopmovesound), and where it is (its middle).
    pub sounds: Option<DoorSounds>,
    pub center: [f32; 3],
    /// A func_movelinear whose own outputs send it back the other way at each end (OnFullyOpen → Close, OnFullyClosed → Open), set
    /// going by another entity's Open (a logic_auto's OnMapSpawn): it moves back and forth for ever (koth_sawmill's saws).
    pub cycle: bool,
    /// Where its closed end is from where it stands (map units along `dir`): 0 for a door; a func_movelinear's m_vecPosition1 is its
    /// origin less movedistance × startposition (CFuncMoveLinear::Spawn), so it starts between its ends.
    pub closed_at: f32,
    /// It stays where it is until something opens or closes it (a func_movelinear no input has moved yet); a door goes to its place.
    pub idle: bool,
    /// A func_movelinear (Open, Close, SetPosition; OnFullyOpen / OnFullyClosed) rather than a func_door.
    pub linear: bool,
    /// func_door: seconds it stays open before it closes by itself (wait; -1 never), whether it waits for the next input at each end
    /// instead (spawnflag 32, no auto return), starts locked (2048), opens on a player's touch (1024), never turns back when blocked
    /// (forceclosed), or uses the obsolete start-open flag (1: its full open / closed outputs swapped).
    pub wait: f32,
    pub toggle: bool,
    pub locked: bool,
    pub touch: bool,
    pub force_closed: bool,
    pub obsolete_open: bool,
    /// Something the viewer does not run (the round's logic, a button) opens it: open, as the round has begun.
    pub opened_elsewhere: bool,
    /// Its box where it is closed (map units), and its outputs.
    pub min: [f32; 3],
    pub max: [f32; 3],
    pub outputs: Vec<MapOutput>,
}

#[derive(Clone, Debug)]
pub struct DoorSounds {
    pub moving: String,
    pub arrived: String,
    pub moving_closed: Option<String>,
    pub arrived_closed: Option<String>,
    pub looping: bool,
}

/// One output of an entity (`OnStartTouch` → `door_red,Open,,0,-1`): the output's name (lower case), the entities it targets (a name,
/// maybe ending in `*`, or `!self`/`!activator`/`!caller`; lower case), the input it sends (lower case), its parameter, its delay
/// (seconds) and how many times it fires (-1: every time).
#[derive(Clone, Debug)]
pub struct MapOutput {
    pub output: String,
    pub target: String,
    pub input: String,
    pub param: String,
    pub delay: f32,
    pub times: i32,
}

/// An entity's outputs (its keys starting with `on`, each value one per line: `target,input,parameter,delay,times`, commas or ESC).
pub fn entity_outputs(e: &HashMap<String, String>) -> Vec<MapOutput> {
    let mut out = Vec::new();
    for (k, v) in e {
        if !k.starts_with("on") { continue; }
        for line in v.lines() {
            let parts: Vec<&str> = line.split([',', '\u{1b}']).collect();
            if parts.len() < 2 { continue; }
            out.push(MapOutput {
                output: k.clone(),
                target: parts[0].trim().to_ascii_lowercase(),
                input: parts[1].trim().to_ascii_lowercase(),
                param: parts.get(2).map(|s| s.trim().to_string()).unwrap_or_default(),
                delay: parts.get(3).and_then(|s| s.trim().parse().ok()).unwrap_or(0.0),
                times: parts.get(4).and_then(|s| s.trim().parse().ok()).unwrap_or(-1),
            });
        }
    }
    out
}

/// A `logic_relay` (its OnTrigger, OnSpawn outputs; whether it starts disabled) for the doors' inputs and outputs to go through.
pub struct MapRelay {
    pub name: String,
    pub outputs: Vec<MapOutput>,
    pub disabled: bool,
}

/// Whether an entity's name is what an output targets (a name, or the start of names ending in `*`; lower case).
pub fn name_matches(name: &str, target: &str) -> bool {
    match target.strip_suffix('*') {
        Some(prefix) => name.starts_with(prefix),
        None => name == target,
    }
}

/// Whether a player of `team` (2 RED, 3 BLU) passes the filter entity `name` (CBaseFilter::PassesFilter, its `Negated` turning the
/// answer round): a team filter (filter_activator_tfteam, CFilterTFTeam: the team its `TeamNum` names; filter_activator_team the same),
/// or a filter_multi of them (all, or any with `filtertype` 1). None for a filter it cannot tell for a player (by name, class...).
fn filter_passes(entities: &[HashMap<String, String>], name: &str, team: i32, depth: u32) -> Option<bool> {
    if depth > 8 { return None; }
    let e = entities.iter().find(|e| e.get("targetname").is_some_and(|n| n.trim().eq_ignore_ascii_case(name)))?;
    let int = |k: &str| e.get(k).and_then(|v| v.trim().parse::<i64>().ok()).unwrap_or(0);
    let base = match e.get("classname").map(|c| c.as_str()).unwrap_or("") {
        "filter_activator_tfteam" | "filter_activator_team" => int("teamnum") == team as i64,
        "filter_multi" => {
            let parts: Vec<Option<bool>> = (1..=10)
                .filter_map(|i| e.get(&format!("filter{i:02}")).map(|f| f.trim().to_ascii_lowercase()).filter(|f| !f.is_empty()))
                .map(|f| filter_passes(entities, &f, team, depth + 1))
                .collect();
            if parts.iter().any(Option::is_none) { return None; }
            let parts = parts.into_iter().flatten();
            if int("filtertype") == 1 { parts.into_iter().any(|p| p) } else { parts.into_iter().all(|p| p) }
        }
        _ => return None,
    };
    Some(base != (int("negated") != 0))
}

/// A trigger (`trigger_multiple`) that opens doors while someone is in it: its box (map units) and the doors it opens on being entered
/// and closes on being left (by name).
pub struct MapTrigger {
    pub min: [f32; 3],
    pub max: [f32; 3],
    pub open: Vec<String>,
    pub close: Vec<String>,
    /// Its name, its brushes (planes: normal, distance), its outputs, whether its filter lets RED, BLU players in (one the viewer cannot
    /// tell lets them), whether it starts disabled, its wait (trigger_multiple: 0.2 when not given; trigger_once: -1).
    pub name: String,
    pub brushes: Vec<Vec<[f32; 4]>>,
    pub outputs: Vec<MapOutput>,
    pub teams: [bool; 2],
    pub disabled: bool,
    pub wait: f32,
}

/// The 3D skybox: a small copy of the scenery around the map, built somewhere out of the way in the map. The game draws it first, seen
/// from `origin + eye / scale` (so a point `p` of it shows where `(p - origin) * scale` is in the map), then the map over it.
#[derive(Clone, Copy)]
pub struct SkyCamera {
    pub origin: [f32; 3],
    pub scale: f32,
    /// Its fog (`fogenable`): its distances in the map's units (the game divides them by `scale` to fog the skybox in its own, CSkyboxView::Enable3dSkyboxFog).
    pub fog: Option<EntityFog>,
}

/// The fog an entity sets (`env_fog_controller`, `sky_camera`) when it turns it on.
#[derive(Clone, Copy, Debug)]
pub struct EntityFog {
    /// Colour (0..1, gamma).
    pub color: [f32; 3],
    /// With `fogblend`: the second colour and the direction (Source axes) the first one is seen in; the game blends them by where the eye
    /// looks (viewrender.cpp GetFogColor: `0.5 * dot(forward, dir) + 0.5` of the first). None: the first colour alone.
    pub blend: Option<([f32; 3], [f32; 3])>,
    /// `fogradial`: by the distance from the eye rather than the depth.
    pub radial: bool,
    pub start: f32,
    pub end: f32,
    /// How thick it gets at most.
    pub max: f32,
}

/// The fog of an entity (`env_fog_controller`, `sky_camera`), when it turns it on.
fn entity_fog(e: &HashMap<String, String>, angles: [f32; 3]) -> Option<EntityFog> {
    if !e.get("fogenable").is_some_and(|v| v.trim() == "1") {
        return None;
    }
    let num = |k: &str| e.get(k).and_then(|v| v.trim().parse::<f32>().ok());
    let colour = |k: &str| -> Option<[f32; 3]> {
        let c: Vec<f32> = e.get(k)?.split_whitespace().filter_map(|v| v.parse().ok()).collect();
        (c.len() >= 3).then(|| [c[0] / 255.0, c[1] / 255.0, c[2] / 255.0])
    };
    let flag = |k: &str| e.get(k).is_some_and(|v| v.trim() == "1");
    // (`use_angles`: the direction is the entity's backwards, as its Activate sets it; else `fogdir`)
    let dir = if flag("use_angles") {
        let (p, y) = (angles[0].to_radians(), angles[1].to_radians());
        [-p.cos() * y.cos(), -p.cos() * y.sin(), p.sin()]
    } else {
        parse3(e.get("fogdir").map(String::as_str).unwrap_or("1 0 0"))
    };
    let len = (dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]).sqrt();
    let blend = (flag("fogblend") && len > 1e-6).then(|| (colour("fogcolor2").unwrap_or([0.0; 3]), [dir[0] / len, dir[1] / len, dir[2] / len]));
    Some(EntityFog {
        color: colour("fogcolor").unwrap_or([1.0; 3]),
        blend,
        radial: flag("fogradial"),
        start: num("fogstart").unwrap_or(500.0),
        end: num("fogend").unwrap_or(2000.0),
        max: num("fogmaxdensity").filter(|d| *d > 0.0).unwrap_or(1.0).min(1.0),
    })
}

/// A model the map places: a static prop or a prop entity.
pub struct MapProp {
    /// A static prop's number in the map (what its baked lighting, `sp_hdr_<n>.vhv`, is named by); none for a prop entity.
    pub static_index: Option<u32>,
    /// `models/....mdl`, in lower case with forward slashes.
    pub model: String,
    pub origin: [f32; 3],
    /// Pitch, yaw, roll in degrees, as the game gives them.
    pub angles: [f32; 3],
    pub skin: i32,
    pub scale: f32,
    /// The light around it, as the game lights a prop: the ambient cube of the map where it stands with the map's lights that reach it
    /// folded in (+X -X +Y -Y +Z -Z, linear), and whether the sun reaches it.
    pub ambient: [[f32; 3]; 6],
    pub sunlit: bool,
    /// The strongest light that reaches it (not in `ambient`): the direction toward it and its colour.
    pub key: Option<([f32; 3], [f32; 3])>,
    /// The door it is attached to (`parentname`, an index into [`Map::doors`]): it moves with it.
    pub door: Option<usize>,
    /// Where the game lights it from, when the map says (a static prop's lighting origin).
    pub lighting_origin: Option<[f32; 3]>,
    /// The sequence a prop entity plays (its DefaultAnim; none: its first). Static props do not move.
    pub animation: Option<String>,
    /// It stands in the 3D skybox (see [`SkyCamera`]).
    pub sky: bool,
    /// A prop entity's name (`targetname`, lower case), when it has one.
    pub name: Option<String>,
    /// A static prop's collision (`m_Solid`: 0 none, 2 its bounding box, 6 its collision model); 0 for a prop entity.
    pub solid: u8,
    /// The colour a prop entity tints it by (`rendercolor`, linear), when not white.
    pub tint: Option<[f32; 3]>,
    /// A physics prop (prop_physics, _override, _multiplayer) that stands on its own: it falls and is knocked about.
    pub physics: bool,
    /// The leaves a static prop is in (the map lists them: where its bounds reach, not only its origin; what the game draws it by).
    pub leaves: Vec<u16>,
    /// Where it fades out (min, max: Source units from the view; drawn whole nearer than min, not at all past max), when it does.
    pub fade: Option<[f32; 2]>,
    /// A health or ammo kit drawn with the game's own model (`medkit_small`, `ammopack_large`...: what it is, for the model a holiday or
    /// Pyrovision gives it); none for one the map gives a model of its own (powerup_model) and for anything else.
    pub kit: Option<&'static str>,
}

/// A prop's fade distances as the game reads them (cdll_util.cpp ComputeDistanceFade): none when both are 0 or less; the smaller first;
/// a negative minimum is 400 short of the maximum.
pub fn fade_range(min: f32, max: f32) -> Option<[f32; 2]> {
    if !(min.is_finite() && max.is_finite()) || (min <= 0.0 && max <= 0.0) {
        return None;
    }
    let (min, max) = if min > max { (max, min) } else { (min, max) };
    let min = if min < 0.0 { (max - 400.0).max(0.0) } else { min };
    Some([min, max])
}

/// How the map's characters cast their shadows (its `shadow_control`): the way the shadows fall (a direction, the map's axes), their
/// colour (0..1) and how far they reach from what casts them.
#[derive(Debug, Clone, Copy)]
pub struct MapShadow {
    pub dir: [f32; 3],
    pub color: [f32; 3],
    pub distance: f32,
}

/// The sun of the map (`light_environment`): the direction toward it and its colour (linear).
#[derive(Clone, Copy)]
pub struct MapSun {
    pub dir: [f32; 3],
    pub color: [f32; 3],
}

/// A spawn point (`info_player_teamspawn`).
pub struct MapSpawn {
    pub origin: [f32; 3],
    pub yaw: f32,
    /// 2 RED, 3 BLU, 0 either.
    pub team: i32,
    /// Off as the map starts (`StartDisabled`: its logic turns it on later, CTFTeamSpawn::IsDisabled).
    pub disabled: bool,
    /// The classes that spawn on it (`spawnflags`, bit 0 Scout .. bit 8 Spy; 0: any, as maps from before the flags were added).
    pub classes: u32,
    /// Kept for the match summary at the end of a competitive match (`MatchSummary`), not used to spawn.
    pub summary: bool,
}

/// A brush of the world's water, or slime (CONTENTS_SLIME: swum slower): the planes a point in it is inside of (normal, distance).
#[derive(Debug, Clone)]
pub struct MapWater {
    pub planes: Vec<[f32; 4]>,
    pub slime: bool,
}

/// A `trigger_hurt` that hurts players (CTriggerHurt): its brushes (each the planes it is inside of: normal and distance, map units),
/// their box, its damage a second (`damage`: half of it every half second, the first on touching), its `damagetype`, whether it pushes
/// (`nodmgforce`), and the teams its filter lets it hurt (RED, BLU).
pub struct MapHurt {
    pub min: [f32; 3],
    pub max: [f32; 3],
    pub brushes: Vec<Vec<[f32; 4]>>,
    pub damage: f32,
    pub damage_type: i32,
    pub damage_cap: f32,
    /// `damagemodel` 1 (DAMAGEMODEL_DOUBLE_FORGIVENESS): its damage doubles each time it hurts someone, up to the cap.
    pub doubling: bool,
    pub no_force: bool,
    pub teams: [bool; 2],
}

/// A resupply locker's zone (`func_regenerate`, CRegenerateZone): its brushes and their box, the team it serves (`TeamNum`: 0 both, 2 RED,
/// 3 BLU), the locker it opens (`associatedmodel`, a prop's name, lower case), and whether it starts off (`StartDisabled`).
pub struct MapRegen {
    pub min: [f32; 3],
    pub max: [f32; 3],
    pub brushes: Vec<Vec<[f32; 4]>>,
    pub team: u8,
    pub model: Option<String>,
    pub disabled: bool,
}

pub struct Map {
    pub meshes: Vec<MapMesh>,
    pub props: Vec<MapProp>,
    pub spawns: Vec<MapSpawn>,
    /// The lightmap atlas: [`LIGHTMAP_PAGES`] pages of `width` x `height` RGBA one above the other (the plain light, then the light from
    /// the three directions of the bump basis), each colour the square root of the light over [`LIGHTMAP_RANGE`] (so 8 bits keep the
    /// darks); alpha is 255.
    pub lightmap_width: u32,
    pub lightmap_height: u32,
    pub lightmap: Vec<u8>,
    /// The 2D sky (`skyname` of worldspawn), when it names one.
    pub sky: Option<String>,
    /// The world's bounds (min xyz, max xyz).
    pub bounds: [f32; 6],
    /// The sun, when the map has one.
    pub sun: Option<MapSun>,
    /// The limits the map gives the game's auto exposure (`env_tonemap_controller`'s SetAutoExposureMin / Max, when it sets them).
    pub exposure_min: Option<f32>,
    pub exposure_max: Option<f32>,
    /// How its characters cast their shadows (its shadow_control; the game's default without one); none when it turns them off.
    pub shadow: Option<MapShadow>,
    /// Where the map's cubemaps were taken (`env_cubemap`s): their pictures are `materials/maps/<map>/c<x>_<y>_<z>.vtf` in its files.
    pub cubemaps: Vec<[i32; 3]>,
    /// The map's light where something stands (for the characters).
    pub light: MapLight,
    /// Its 3D skybox, when it has one (the meshes and props with `sky` set).
    pub sky_camera: Option<SkyCamera>,
    /// Its fog: the `env_fog_controller` the game starts the players with (the last one marked Master, else the first; none when that
    /// one is off).
    pub fog: Option<EntityFog>,
    /// All its `env_fog_controller`s, in the file's order: name (`targetname`) and fog (none: off). The map's own logic may switch the
    /// players between them (SetFogController, by the areas they walk into).
    pub fog_controllers: Vec<(String, Option<EntityFog>)>,
    /// Which of them `fog` is.
    pub fog_start: Option<usize>,
    /// Its sliding doors and the triggers that open them.
    pub doors: Vec<MapDoor>,
    pub triggers: Vec<MapTrigger>,
    /// The logic_relays, and what logic_auto fires as the map starts.
    pub relays: Vec<MapRelay>,
    pub autos: Vec<MapOutput>,
    /// Its `trigger_hurt`s that hurt players (pits, the saws, the train tracks), as the map starts.
    pub hurts: Vec<MapHurt>,
    /// Its resupply lockers' zones.
    pub regens: Vec<MapRegen>,
    /// The world's water brushes (see MapLight::water_brushes): what a player swims in.
    pub water: Vec<MapWater>,
    /// Its rotating brushes, sprites and spotlight beams.
    pub spins: Vec<MapSpin>,
    pub faders: Vec<MapFader>,
    pub sprites: Vec<MapSprite>,
    pub beams: Vec<MapBeam>,
    /// The clusters of each visibility group of the world's faces (see [`MapMesh::vis_runs`]).
    pub vis_groups: Vec<Vec<u32>>,
    /// The area portal windows (func_areaportalwindow) whose picture it draws.
    pub windows: Vec<MapWindow>,
}

impl Map {
    /// Whether a point is in its 3D skybox: in the area its sky_camera is in (as its props, sprites and beams are marked `sky`).
    pub fn in_skybox(&self, p: [f32; 3]) -> bool {
        self.sky_camera.is_some_and(|c| self.light.area_at(c.origin).is_some_and(|a| self.light.area_at(p) == Some(a)))
    }
}

/// What the light of a map is made of, to ask it where things stand: its BSP tree (which leaf a point is in), its brushes (whether a
/// ray to the sun is blocked or reaches the sky) and the ambient light samples of its leaves.
pub struct MapLight {
    planes: Vec<([f32; 3], f32)>,
    nodes: Vec<(usize, [i32; 2])>,
    head: i32,
    /// contents, area, mins, maxs, first leaf brush, leaf brush count, first ambient sample, sample count
    leaves: Vec<Leaf>,
    leaf_brushes: Vec<u16>,
    /// contents, first side, side count, has a sky side
    brushes: Vec<(i32, usize, usize, bool)>,
    /// plane, bevel
    sides: Vec<(usize, bool)>,
    /// position (0..1 in its leaf), cube
    samples: Vec<([f32; 3], [[f32; 3]; 6])>,
    lights: Vec<WorldLight>,
    /// The potentially visible set (vvis): how many clusters, and per cluster a row of bits of those seen from it, decompressed.
    clusters: usize,
    pvs: Vec<u8>,
    /// Each area's portals (dareaportal_t): the portal's key (its func_areaportal's portalnumber), the area on its other side, and where
    /// its outline's points start and how many there are in `portal_verts`.
    areas: Vec<Vec<[u32; 4]>>,
    portal_verts: Vec<f32>,
    pub sun: Option<MapSun>,
    /// The solid displacements (the terrain, which blocks light as brushes do): their bounds and triangles.
    disps: Vec<([f32; 3], [f32; 3], Vec<[[f32; 3]; 3]>)>,
    /// The brush entities a player runs into where they stand (a func_brush, func_wall, func_breakable...: not the ones that move, whose
    /// place changes): their model's head node, origin and angles.
    pub(crate) solid_models: Vec<(i32, [f32; 3], [f32; 3])>,
    /// The prop entities a player runs into (prop_dynamic and the like that are solid and stay put): their collision, placed.
    pub(crate) entity_tris: Vec<[[f32; 3]; 3]>,
    /// The static props' collision (what the engine's light traces hit besides the world: static props, not entities).
    props: Occluders,
}

/// Triangles to trace rays against, in a tree of bounds (each node its bounds and its two children, or a run of triangles).
#[derive(Default)]
struct Occluders {
    nodes: Vec<([f32; 3], [f32; 3], OccluderNode)>,
    tris: Vec<[[f32; 3]; 3]>,
}

enum OccluderNode {
    Split(usize, usize),
    Leaf(usize, usize),
}

impl Occluders {
    fn build(mut tris: Vec<[[f32; 3]; 3]>) -> Self {
        let mut nodes = Vec::new();
        if !tris.is_empty() {
            let n = tris.len();
            Self::node(&mut tris, 0, n, &mut nodes);
        }
        Occluders { nodes, tris }
    }

    fn node(tris: &mut [[[f32; 3]; 3]], start: usize, end: usize, nodes: &mut Vec<([f32; 3], [f32; 3], OccluderNode)>) -> usize {
        let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]);
        for t in &tris[start..end] {
            for v in t {
                for k in 0..3 {
                    lo[k] = lo[k].min(v[k]);
                    hi[k] = hi[k].max(v[k]);
                }
            }
        }
        let at = nodes.len();
        nodes.push((lo, hi, OccluderNode::Leaf(start, end - start)));
        if end - start <= 8 {
            return at;
        }
        // (split at the middle triangle along the longest side)
        let axis = (0..3).max_by(|&a, &b| (hi[a] - lo[a]).total_cmp(&(hi[b] - lo[b]))).unwrap_or(0);
        let mid = (start + end) / 2;
        let centre = |t: &[[f32; 3]; 3]| t[0][axis] + t[1][axis] + t[2][axis];
        tris[start..end].select_nth_unstable_by(mid - start, |a, b| centre(a).total_cmp(&centre(b)));
        let left = Self::node(tris, start, mid, nodes);
        let right = Self::node(tris, mid, end, nodes);
        nodes[at].2 = OccluderNode::Split(left, right);
        at
    }

    /// The nearest triangle a segment (from `a`, `d` long) crosses from its front, nearer than `best` (0..1).
    fn hit(&self, a: [f32; 3], d: [f32; 3], mut best: f32) -> Option<f32> {
        let mut found = None;
        let mut stack = vec![0usize];
        while let Some(i) = stack.pop() {
            let Some((lo, hi, node)) = self.nodes.get(i) else { continue };
            if !slab(a, d, *lo, *hi, best) {
                continue;
            }
            match *node {
                OccluderNode::Split(l, r) => stack.extend([l, r]),
                OccluderNode::Leaf(start, count) => {
                    for tri in &self.tris[start..start + count] {
                        if let Some(t) = ray_triangle(a, d, tri).filter(|&t| t < best) {
                            best = t;
                            found = Some(t);
                        }
                    }
                }
            }
        }
        found
    }
}

/// Whether a segment (from `a`, `d` long; up to `max` of it) passes through a box.
fn slab(a: [f32; 3], d: [f32; 3], lo: [f32; 3], hi: [f32; 3], max: f32) -> bool {
    let (mut t0, mut t1) = (0.0f32, max);
    for k in 0..3 {
        if d[k].abs() < 1e-9 {
            if a[k] < lo[k] || a[k] > hi[k] {
                return false;
            }
            continue;
        }
        let (ta, tb) = ((lo[k] - a[k]) / d[k], (hi[k] - a[k]) / d[k]);
        t0 = t0.max(ta.min(tb));
        t1 = t1.min(ta.max(tb));
    }
    t0 <= t1
}

/// A light of the map, as the game lights models with it (`dworldlight_t`).
#[derive(Clone, Copy)]
struct WorldLight {
    kind: i32,
    origin: [f32; 3],
    intensity: [f32; 3],
    normal: [f32; 3],
    stopdot: f32,
    stopdot2: f32,
    exponent: f32,
    radius: f32,
    attn: [f32; 3],
}

const EMIT_SURFACE: i32 = 0;
const EMIT_POINT: i32 = 1;
const EMIT_SPOTLIGHT: i32 = 2;
const EMIT_SKYLIGHT: i32 = 3;

/// The light at a point, as the game lights a model there: an ambient cube (the map's, with the lesser lights added to it) and the
/// strongest light that reaches it, as a direction toward it and a colour.
pub struct LightAt {
    pub cube: [[f32; 3]; 6],
    pub key: Option<([f32; 3], [f32; 3])>,
}

/// The six directions of an ambient cube.
const CUBE_AXES: [[f32; 3]; 6] = [[1.0, 0.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, 1.0], [0.0, 0.0, -1.0]];

#[derive(Clone, Copy)]
struct Leaf {
    contents: i32,
    /// Its visibility cluster (-1: solid, or no visibility compiled).
    cluster: i16,
    area: u16,
    mins: [f32; 3],
    maxs: [f32; 3],
    first_brush: usize,
    brush_count: usize,
    first_sample: usize,
    sample_count: usize,
}

/// See [`MapLight::vis`].
pub struct MapVis {
    pub planes: Vec<f32>,
    pub nodes: Vec<i32>,
    pub head: i32,
    pub leaf_clusters: Vec<i32>,
    pub clusters: usize,
    pub row: usize,
    pub pvs: Vec<u8>,
    /// Each leaf's area (0: none, outside the map or in a solid), and each area's portals: (portal key, the area on its other side).
    pub leaf_areas: Vec<u32>,
    pub areas: Vec<Vec<[u32; 4]>>,
    /// The portals' outlines (x, y, z each).
    pub portal_verts: Vec<f32>,
}

/// The visibility lump: the cluster count, then per cluster the offsets of its PVS and PAS; each a row of bits run-length coded (a zero
/// byte, then how many zero bytes it stands for: CM_DecompressVis). Returns the count and the rows decompressed.
fn decompress_pvs(vis: &[u8]) -> (usize, Vec<u8>) {
    let Some(count) = i32_at(vis, 0).filter(|&c| c > 0 && (c as usize) < 65536) else { return (0, Vec::new()) };
    let count = count as usize;
    let row = count.div_ceil(8);
    let mut out = vec![0u8; count * row];
    for c in 0..count {
        let Some(mut at) = i32_at(vis, 4 + c * 8).filter(|&o| o > 0).map(|o| o as usize) else { continue };
        let dst = &mut out[c * row..(c + 1) * row];
        let mut i = 0;
        while i < row {
            let Some(&b) = vis.get(at) else { break };
            at += 1;
            if b != 0 {
                dst[i] = b;
                i += 1;
            } else {
                let n = vis.get(at).copied().unwrap_or(0) as usize;
                at += 1;
                if n == 0 { break; }
                i += n;
            }
        }
    }
    (count, out)
}

/// What a player collides with (MASK_PLAYERSOLID): solid, window, grate, moveable, player clip and monster.
const MASK_PLAYERSOLID: i32 = 0x1 | 0x2 | 0x8 | 0x4000 | 0x10000 | 0x2000000;

impl MapLight {
    /**
     * What a player moves against, as one binary blob (little endian): counts (planes, brushes, sides, triangles: u32 each), the planes
     * (normal and distance: 4 f32), the world's brushes a player collides with (first side and side count: 2 u32), the brush sides
     * (plane: u32; their bevels too, which a box trace needs), and the triangles of the solid displacements and the static props'
     * collision (9 f32 each). Map units.
     */
    pub fn player_collision(&self) -> Vec<u8> {
        // the world's brushes: those of the leaves under its head node (not the brush entities')
        let mut world = vec![false; self.brushes.len()];
        let mut stack = vec![self.head];
        while let Some(n) = stack.pop() {
            if n < 0 {
                if let Some(leaf) = self.leaves.get((-1 - n) as usize) {
                    for i in leaf.first_brush..leaf.first_brush + leaf.brush_count {
                        if let Some(&b) = self.leaf_brushes.get(i) { if let Some(w) = world.get_mut(b as usize) { *w = true; } }
                    }
                }
            } else if let Some(&(_, children)) = self.nodes.get(n as usize) {
                stack.extend(children);
            }
        }
        let mut brushes: Vec<(usize, usize)> = self.brushes.iter().enumerate().filter(|(i, b)| world[*i] && b.0 & MASK_PLAYERSOLID != 0).map(|(_, b)| (b.1, b.2)).collect();
        // (the world's brushes with a sky face, by their place in the list: where a grappling hook is not let latch)
        let sky: Vec<u32> = self.brushes.iter().enumerate().filter(|(i, b)| world[*i] && b.0 & MASK_PLAYERSOLID != 0).map(|(_, b)| b.3).enumerate().filter(|(_, s)| *s).map(|(k, _)| k as u32).collect();
        // the solid brush entities' brushes, where the entity puts them: their sides' planes turned and moved (added after the world's)
        let mut planes = self.planes.clone();
        let mut sides: Vec<usize> = self.sides.iter().map(|(p, _)| *p).collect();
        for &(headnode, origin, angles) in &self.solid_models {
            let rot = rotation(angles);
            let mut own = std::collections::BTreeSet::new();
            let mut stack = vec![headnode];
            while let Some(n) = stack.pop() {
                if n < 0 {
                    if let Some(leaf) = self.leaves.get((-1 - n) as usize) {
                        for i in leaf.first_brush..leaf.first_brush + leaf.brush_count {
                            if let Some(&b) = self.leaf_brushes.get(i) { own.insert(b as usize); }
                        }
                    }
                } else if let Some(&(_, children)) = self.nodes.get(n as usize) {
                    stack.extend(children);
                }
            }
            for b in own {
                let Some(&(contents, first, count, _)) = self.brushes.get(b) else { continue };
                if contents & MASK_PLAYERSOLID == 0 { continue; }
                let start = sides.len();
                for k in first..first + count {
                    let Some(&(plane, _)) = self.sides.get(k) else { continue };
                    let Some(&(n, d)) = self.planes.get(plane) else { continue };
                    let n2 = mul3(&rot, n);
                    planes.push((n2, d + dot(n2, origin)));
                    sides.push(planes.len() - 1);
                }
                brushes.push((start, sides.len() - start));
            }
        }
        let tris: Vec<&[[f32; 3]; 3]> = self.disps.iter().flat_map(|d| d.2.iter()).chain(self.props.tris.iter()).chain(self.entity_tris.iter()).collect();
        let mut out = Vec::new();
        for n in [planes.len(), brushes.len(), sides.len(), tris.len()] { out.extend_from_slice(&(n as u32).to_le_bytes()); }
        for (n, d) in &planes { for v in [n[0], n[1], n[2], *d] { out.extend_from_slice(&v.to_le_bytes()); } }
        for b in &brushes { out.extend_from_slice(&(b.0 as u32).to_le_bytes()); out.extend_from_slice(&(b.1 as u32).to_le_bytes()); }
        for plane in &sides { out.extend_from_slice(&(*plane as u32).to_le_bytes()); }
        for t in tris { for p in t { for v in p { out.extend_from_slice(&v.to_le_bytes()); } } }
        // then, a section the older readers stop before: the sky brushes, a count and their numbers
        out.extend_from_slice(&(sky.len() as u32).to_le_bytes());
        for b in &sky { out.extend_from_slice(&b.to_le_bytes()); }
        out
    }

    /// The world's water (MASK_WATER: CONTENTS_WATER, CONTENTS_SLIME), as the game finds a point in it (GetPointContents): each brush the
    /// planes it is inside of (normal, distance; bevels too) and whether it is slime.
    pub fn water_brushes(&self) -> Vec<MapWater> {
        let mut seen = vec![false; self.brushes.len()];
        let mut stack = vec![self.head];
        let mut out = Vec::new();
        while let Some(n) = stack.pop() {
            if n < 0 {
                let Some(leaf) = self.leaves.get((-1 - n) as usize) else { continue };
                for i in leaf.first_brush..leaf.first_brush + leaf.brush_count {
                    let Some(&b) = self.leaf_brushes.get(i) else { continue };
                    let b = b as usize;
                    if seen.get(b).copied().unwrap_or(true) { continue; }
                    seen[b] = true;
                    let Some(&(contents, first, count, _)) = self.brushes.get(b) else { continue };
                    if contents & (CONTENTS_WATER | CONTENTS_SLIME) == 0 { continue; }
                    let planes: Vec<[f32; 4]> = (first..first + count)
                        .filter_map(|k| self.sides.get(k).and_then(|&(p, _)| self.planes.get(p)))
                        .map(|&(n, d)| [n[0], n[1], n[2], d])
                        .collect();
                    if !planes.is_empty() { out.push(MapWater { planes, slime: contents & CONTENTS_WATER == 0 }); }
                }
            } else if let Some(&(_, children)) = self.nodes.get(n as usize) {
                stack.extend(children);
            }
        }
        out
    }

    /// The brushes of a brush entity's model (all of them, whatever their contents: a trigger's too), from its head node down: each the
    /// planes of its sides (bevels included, as a box tested against it needs), moved to where the entity is.
    pub fn model_brushes(&self, head: i32, origin: [f32; 3]) -> Vec<Vec<[f32; 4]>> {
        let mut own = std::collections::BTreeSet::new();
        let mut stack = vec![head];
        while let Some(n) = stack.pop() {
            if own.len() > 65536 { break; }
            if n < 0 {
                if let Some(leaf) = self.leaves.get((-1 - n) as usize) {
                    for i in leaf.first_brush..leaf.first_brush + leaf.brush_count {
                        if let Some(&b) = self.leaf_brushes.get(i) { own.insert(b as usize); }
                    }
                }
            } else if let Some(&(_, children)) = self.nodes.get(n as usize) {
                stack.extend(children);
            }
        }
        own.into_iter()
            .filter_map(|b| self.brushes.get(b))
            .map(|&(_, first, count, _)| {
                (first..first + count)
                    .filter_map(|k| self.sides.get(k).and_then(|&(p, _)| self.planes.get(p)))
                    .map(|&(n, d)| [n[0], n[1], n[2], d + dot(n, origin)])
                    .collect()
            })
            .filter(|planes: &Vec<[f32; 4]>| !planes.is_empty())
            .collect()
    }

    fn leaf_at(&self, p: [f32; 3]) -> Option<usize> {
        let mut node = self.head;
        for _ in 0..4096 {
            if node < 0 {
                let leaf = (-1 - node) as usize;
                return (leaf < self.leaves.len()).then_some(leaf);
            }
            let (plane, children) = *self.nodes.get(node as usize)?;
            let (n, d) = *self.planes.get(plane)?;
            node = if dot(n, p) - d >= 0.0 { children[0] } else { children[1] };
        }
        None
    }

    /// What the viewer needs to tell what the game draws from where (Map_VisSetup): the tree (its planes, normal and distance; its nodes,
    /// plane and children; its head), each leaf's cluster, and the PVS, `row` bytes a cluster. None without visibility (a map compiled
    /// without vvis: the game draws all of it).
    pub fn vis(&self) -> Option<MapVis> {
        if self.clusters == 0 {
            return None;
        }
        Some(MapVis {
            planes: self.planes.iter().flat_map(|(n, d)| [n[0], n[1], n[2], *d]).collect(),
            nodes: self.nodes.iter().flat_map(|(plane, c)| [*plane as i32, c[0], c[1]]).collect(),
            head: self.head,
            leaf_clusters: self.leaves.iter().map(|l| l.cluster as i32).collect(),
            clusters: self.clusters,
            row: self.clusters.div_ceil(8),
            pvs: self.pvs.clone(),
            leaf_areas: self.leaves.iter().map(|l| l.area as u32).collect(),
            areas: self.areas.clone(),
            portal_verts: self.portal_verts.clone(),
        })
    }

    /// The clusters of the leaves a box reaches (as the engine finds the leaves of a displacement or an overlay: down the tree by its box).
    pub fn clusters_in_box(&self, lo: [f32; 3], hi: [f32; 3]) -> Vec<u32> {
        let mut out = Vec::new();
        let mut stack = vec![self.head];
        while let Some(node) = stack.pop() {
            if out.len() > 65536 { break; }
            if node < 0 {
                if let Some(l) = self.leaves.get((-1 - node) as usize) { if l.cluster >= 0 { out.push(l.cluster as u32); } }
                continue;
            }
            let Some(&(plane, children)) = self.nodes.get(node as usize) else { continue };
            let Some(&(n, d)) = self.planes.get(plane) else { continue };
            // the box's corner furthest along the normal and the one furthest against it
            let far = dot(n, [if n[0] >= 0.0 { hi[0] } else { lo[0] }, if n[1] >= 0.0 { hi[1] } else { lo[1] }, if n[2] >= 0.0 { hi[2] } else { lo[2] }]) - d;
            let near = dot(n, [if n[0] >= 0.0 { lo[0] } else { hi[0] }, if n[1] >= 0.0 { lo[1] } else { hi[1] }, if n[2] >= 0.0 { lo[2] } else { hi[2] }]) - d;
            if far >= 0.0 { stack.push(children[0]); }
            if near < 0.0 { stack.push(children[1]); }
        }
        out.sort_unstable();
        out.dedup();
        out
    }

    /// The clusters of some leaves (a static prop's), each once.
    pub fn clusters_of(&self, leaves: &[u16]) -> Vec<u32> {
        let mut out: Vec<u32> = leaves.iter().filter_map(|&l| self.leaves.get(l as usize)).filter(|l| l.cluster >= 0).map(|l| l.cluster as u32).collect();
        out.sort_unstable();
        out.dedup();
        out
    }

    /// The area (the part of the map portals split off) a point is in.
    /// The area of a leaf.
    fn leaf_area(&self, leaf: usize) -> Option<u16> {
        self.leaves.get(leaf).map(|l| l.area)
    }

    fn area_at(&self, p: [f32; 3]) -> Option<u16> {
        self.leaf_at(p).map(|l| self.leaves[l].area)
    }

    /// The brush a point is in, when it is in a solid one: whether it has a sky side.
    pub fn solid_at(&self, p: [f32; 3]) -> Option<bool> {
        let leaf = self.leaves.get(self.leaf_at(p)?)?;
        for &b in self.leaf_brushes.get(leaf.first_brush..leaf.first_brush + leaf.brush_count).unwrap_or(&[]) {
            let Some(&(contents, first, count, sky)) = self.brushes.get(b as usize) else { continue };
            if contents & (CONTENTS_SOLID | CONTENTS_WINDOW | CONTENTS_GRATE) == 0 {
                continue;
            }
            let inside = self.sides.get(first..first + count).unwrap_or(&[]).iter().filter(|(_, bevel)| !bevel).all(|&(plane, _)| {
                self.planes.get(plane).is_some_and(|&(n, d)| dot(n, p) - d <= 0.01)
            });
            if inside {
                return Some(sky || contents & CONTENTS_SOLID == 0);
            }
        }
        (leaf.contents & CONTENTS_SOLID != 0).then_some(false)
    }

    /// Whether the sun reaches a point: a ray toward it, followed through the map until it is in the sky (a sky brush) or outside the
    /// world, or blocked by a solid brush.
    pub fn sunlit(&self, p: [f32; 3]) -> bool {
        let Some(sun) = self.sun else { return false };
        self.sunlit_toward(p, sun.dir)
    }

    /// Whether the sun reaches a point from a direction, as the game asks it of a model's lighting origin: a ray from the point that
    /// first hits the sky (else something opaque, or nothing: out of the world).
    fn sunlit_toward(&self, p: [f32; 3], dir: [f32; 3]) -> bool {
        let end = [p[0] + dir[0] * 32768.0, p[1] + dir[1] * 32768.0, p[2] + dir[2] * 32768.0];
        self.trace(p, end).map_or(true, |(_, sky)| sky)
    }

    /// Whether nothing opaque is between two points.
    fn clear_between(&self, a: [f32; 3], b: [f32; 3]) -> bool {
        self.trace(a, b).is_none()
    }

    /// The first opaque brush a ray from `a` to `b` hits (exactly: its leaves in order down the tree, each one's brushes clipped by
    /// their planes, as the engine traces): where along it (0..1) and whether the brush is sky. A ray that starts in one hits it at 0.
    fn trace(&self, a: [f32; 3], b: [f32; 3]) -> Option<(f32, bool)> {
        // (what blocks light: MASK_OPAQUE, not grates or windows)
        self.trace_with(a, b, CONTENTS_SOLID | 0x80 | 0x4000, false)
    }

    /// How far along a ray from `a` to `b` (0..1) the game's `UTIL_TraceLine(a, b, MASK_SOLID_BRUSHONLY)` gets: the brushes (solid,
    /// moveable, window, grate) and displacements, not props; a brush it starts in only stops it when it ends in it too (startsolid).
    pub fn trace_brushes(&self, a: [f32; 3], b: [f32; 3]) -> f32 {
        self.trace_with(a, b, CONTENTS_SOLID | CONTENTS_WINDOW | CONTENTS_GRATE | 0x4000, true).map_or(1.0, |(t, _)| t)
    }

    /// `trace` with what blocks it (`mask`: contents) and, `engine`, as a movement trace: no props, a brush it starts in let go of.
    fn trace_with(&self, a: [f32; 3], b: [f32; 3], mask: i32, engine: bool) -> Option<(f32, bool)> {
        let mut leaves = Vec::new();
        self.leaves_along(self.head, a, b, &mut leaves, 0);
        let mut seen = std::collections::HashSet::new();
        let mut best: Option<(f32, bool)> = None;
        for leaf in leaves {
            let Some(leaf) = self.leaves.get(leaf) else { continue };
            for &bi in self.leaf_brushes.get(leaf.first_brush..leaf.first_brush + leaf.brush_count).unwrap_or(&[]) {
                if !seen.insert(bi) {
                    continue;
                }
                let Some(&(contents, first, count, sky)) = self.brushes.get(bi as usize) else { continue };
                if contents & mask == 0 {
                    continue;
                }
                let (mut enter, mut exit) = (0.0f32, 1.0f32);
                let mut hit = true;
                let (mut start_out, mut end_out) = (false, false);
                for &(plane, bevel) in self.sides.get(first..first + count).unwrap_or(&[]) {
                    if bevel {
                        continue;
                    }
                    let Some(&(n, d)) = self.planes.get(plane) else { continue };
                    let (d0, d1) = (dot(n, a) - d, dot(n, b) - d);
                    start_out |= d0 > 0.0;
                    end_out |= d1 > 0.0;
                    if d0 > 0.0 && d1 > 0.0 {
                        hit = false;
                        break;
                    }
                    if d0 <= 0.0 && d1 <= 0.0 {
                        continue;
                    }
                    let f = d0 / (d0 - d1);
                    if d0 > d1 { enter = enter.max(f) } else { exit = exit.min(f) }
                    if enter > exit {
                        hit = false;
                        break;
                    }
                }
                if hit && engine && !start_out {
                    // (started in it: only all in it stops it)
                    if end_out {
                        continue;
                    }
                }
                if hit && best.map_or(true, |(t, _)| enter < t) {
                    best = Some((enter, sky));
                }
            }
        }
        // the displacements (the engine traces them too)
        let d = sub(b, a);
        for (lo, hi, tris) in &self.disps {
            // (its bounds first)
            let (mut t0, mut t1) = (0.0f32, best.map_or(1.0, |(t, _)| t));
            for k in 0..3 {
                if d[k].abs() < 1e-9 {
                    if a[k] < lo[k] || a[k] > hi[k] {
                        t0 = 2.0;
                    }
                    continue;
                }
                let (ta, tb) = ((lo[k] - a[k]) / d[k], (hi[k] - a[k]) / d[k]);
                t0 = t0.max(ta.min(tb));
                t1 = t1.min(ta.max(tb));
            }
            if t0 > t1 {
                continue;
            }
            for tri in tris {
                if let Some(t) = ray_triangle(a, d, tri) {
                    if best.map_or(true, |(bt, _)| t < bt) {
                        best = Some((t, false));
                    }
                }
            }
        }
        // the static props (the engine's light traces hit them too: CTraceFilterWorldAndPropsOnly)
        if engine {
            return best;
        }
        if let Some(t) = self.props.hit(a, d, best.map_or(1.0, |(t, _)| t)) {
            best = Some((t, false));
        }
        // (the nearest of all: a brush listed in an earlier leaf may be hit beyond a later one's)
        best
    }

    /// The leaves a segment passes through, in order from `a` (as the engine walks the tree to trace).
    fn leaves_along(&self, node: i32, a: [f32; 3], b: [f32; 3], out: &mut Vec<usize>, depth: u32) {
        if depth > 256 {
            return;
        }
        if node < 0 {
            out.push((-1 - node) as usize);
            return;
        }
        let Some(&(plane, children)) = self.nodes.get(node as usize) else { return };
        let Some(&(n, d)) = self.planes.get(plane) else { return };
        let (d0, d1) = (dot(n, a) - d, dot(n, b) - d);
        if d0 >= 0.0 && d1 >= 0.0 {
            self.leaves_along(children[0], a, b, out, depth + 1);
        } else if d0 < 0.0 && d1 < 0.0 {
            self.leaves_along(children[1], a, b, out, depth + 1);
        } else {
            let f = d0 / (d0 - d1);
            let m = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
            let (near, far) = if d0 >= 0.0 { (children[0], children[1]) } else { (children[1], children[0]) };
            self.leaves_along(near, a, m, out, depth + 1);
            self.leaves_along(far, m, b, out, depth + 1);
        }
    }

    /// The light the game would give a model at a point (see [`LightAt`]): the leaf's ambient cube, and the map's lights that reach it.
    pub fn light_at(&self, p: [f32; 3]) -> LightAt {
        let mut cube = self.ambient_at(p);
        let mut direct: Vec<([f32; 3], [f32; 3])> = Vec::new();
        for l in &self.lights {
            let (dir, ratio) = match l.kind {
                EMIT_SKYLIGHT => {
                    let dir = l.normal.map(|v| -v);
                    let lit = self.sun.map_or(false, |_| true) && self.sunlit_toward(p, dir);
                    (dir, if lit { 1.0 } else { 0.0 })
                }
                EMIT_POINT | EMIT_SPOTLIGHT | EMIT_SURFACE => {
                    let delta = sub(l.origin, p);
                    let dist2 = dot(delta, delta).max(1.0);
                    let dist = dist2.sqrt();
                    if l.radius > 0.0 && dist > l.radius {
                        continue;
                    }
                    let dir = delta.map(|v| v / dist);
                    let mut ratio = match l.kind {
                        EMIT_SURFACE => {
                            let d = -dot(dir, l.normal);
                            if d <= 0.0 { 0.0 } else { d / dist2 }
                        }
                        // (no light where the falloff turns negative, past its peak)
                        _ => {
                            let d = l.attn[0] + l.attn[1] * dist + l.attn[2] * dist2;
                            if d <= 0.0 { 0.0 } else { 1.0 / d }
                        }
                    };
                    if l.kind == EMIT_SPOTLIGHT {
                        let d = -dot(dir, l.normal);
                        if d <= l.stopdot2 {
                            ratio = 0.0;
                        } else {
                            if l.exponent > 0.0 {
                                ratio *= d.powf(l.exponent);
                            }
                            if d <= l.stopdot && l.stopdot > l.stopdot2 {
                                ratio *= (d - l.stopdot2) / (l.stopdot - l.stopdot2);
                            }
                        }
                    }
                    (dir, ratio)
                }
                _ => continue,
            };
            let color = l.intensity.map(|c| c * ratio);
            if color[0] + color[1] + color[2] < 0.003 {
                continue;
            }
            if l.kind != EMIT_SKYLIGHT && !self.clear_between(p, l.origin) {
                continue;
            }
            direct.push((dir, color));
        }
        // the strongest is the key light; the others go into the cube, as the game folds the lights beyond its few into it
        direct.sort_by(|a, b| (b.1[0] + b.1[1] + b.1[2]).total_cmp(&(a.1[0] + a.1[1] + a.1[2])));
        let key = direct.first().copied();
        for &(dir, color) in direct.iter().skip(1) {
            for (face, axis) in cube.iter_mut().zip(CUBE_AXES) {
                let d = dot(dir, axis);
                if d > 0.0 {
                    for c in 0..3 {
                        face[c] += color[c] * d;
                    }
                }
            }
        }
        LightAt { cube, key }
    }

    /// The light at a point with the key light folded into the cube too (for a prop, which is lit by its cube alone).
    pub fn cube_at(&self, p: [f32; 3]) -> [[f32; 3]; 6] {
        let LightAt { mut cube, key } = self.light_at(p);
        if let Some((dir, color)) = key {
            for (face, axis) in cube.iter_mut().zip(CUBE_AXES) {
                let d = dot(dir, axis);
                if d > 0.0 {
                    for c in 0..3 {
                        face[c] += color[c] * d;
                    }
                }
            }
        }
        cube
    }

    /// The ambient cube of the map at a point (+X -X +Y -Y +Z -Z, linear), as the game reconstructs it (Mod_LeafAmbientColorAtPos,
    /// leaf_ambient_lighting.cpp): its leaf's samples weighed by 1 / (distance² + 1); a leaf without any refers to a lit one near it
    /// (VRAD stores that leaf in place of its first sample). Else the nearest sample of the map.
    pub fn ambient_at(&self, p: [f32; 3]) -> [[f32; 3]; 6] {
        let near = |range: &mut dyn Iterator<Item = ([f32; 3], [[f32; 3]; 6])>| {
            range.min_by(|a, b| {
                let da = sub(a.0, p);
                let db = sub(b.0, p);
                dot(da, da).total_cmp(&dot(db, db))
            })
        };
        if let Some(mut leaf) = self.leaf_at(p).map(|l| self.leaves[l]) {
            if leaf.sample_count == 0 && leaf.first_sample != 0 {
                leaf = self.leaves.get(leaf.first_sample).copied().unwrap_or(leaf);
            }
            let size = sub(leaf.maxs, leaf.mins);
            let mut out = [[0.0f32; 3]; 6];
            let mut total = 0.0f32;
            for (f, cube) in self.samples.get(leaf.first_sample..leaf.first_sample + leaf.sample_count).unwrap_or(&[]) {
                let d = sub([leaf.mins[0] + f[0] * size[0], leaf.mins[1] + f[1] * size[1], leaf.mins[2] + f[2] * size[2]], p);
                let w = 1.0 / (dot(d, d) + 1.0);
                total += w;
                for (o, c) in out.iter_mut().zip(cube) {
                    for k in 0..3 {
                        o[k] += c[k] * w;
                    }
                }
            }
            if total > 0.0 {
                return out.map(|o| o.map(|v| v / total));
            }
        }
        // a point in no lit leaf (in a wall, under the floor): the nearest sample of any leaf
        let mut all = self.leaves.iter().flat_map(|leaf| {
            let size = sub(leaf.maxs, leaf.mins);
            let mins = leaf.mins;
            self.samples.get(leaf.first_sample..leaf.first_sample + leaf.sample_count).unwrap_or(&[]).iter().map(move |(f, c)| {
                ([mins[0] + f[0] * size[0], mins[1] + f[1] * size[1], mins[2] + f[2] * size[2]], *c)
            })
        });
        near(&mut all).map(|(_, c)| c).unwrap_or([[0.3; 3]; 6])
    }
}

/// Where along a segment (from `a`, `d` long; 0..1) it crosses a triangle from its front (wound counter-clockwise seen from there).
fn ray_triangle(a: [f32; 3], d: [f32; 3], tri: &[[f32; 3]; 3]) -> Option<f32> {
    let e1 = sub(tri[1], tri[0]);
    let e2 = sub(tri[2], tri[0]);
    let p = cross(d, e2);
    let det = dot(e1, p);
    // (det > 0: the segment runs against the triangle's normal, into its front)
    if det < 1e-9 {
        return None;
    }
    let inv = 1.0 / det;
    let s = sub(a, tri[0]);
    let u = dot(s, p) * inv;
    if !(0.0..=1.0).contains(&u) {
        return None;
    }
    let q = cross(s, e1);
    let v = dot(d, q) * inv;
    if v < 0.0 || u + v > 1.0 {
        return None;
    }
    let t = dot(e2, q) * inv;
    (0.0..=1.0).contains(&t).then_some(t)
}

fn rgbe(s: &[u8]) -> [f32; 3] {
    let scale = 2f32.powi(s[3] as i8 as i32) / 255.0;
    [s[0] as f32 * scale, s[1] as f32 * scale, s[2] as f32 * scale]
}

/// The light of a map: its tree, brushes, ambient samples and sun.
fn map_light(bsp: &Bsp, sun: Option<MapSun>, texinfo_flags: &[i32], disps: Vec<([f32; 3], [f32; 3], Vec<[[f32; 3]; 3]>)>) -> MapLight {
    let planes: Vec<([f32; 3], f32)> = bsp.lump(LUMP_PLANES).data.chunks_exact(20).map(|p| (vec3(p, 0), f32_at(p, 12).unwrap_or(0.0))).collect();
    let nodes = bsp.lump(LUMP_NODES).data.chunks_exact(32).map(|n| (i32_at(n, 0).unwrap_or(0).max(0) as usize, [i32_at(n, 4).unwrap_or(-1), i32_at(n, 8).unwrap_or(-1)])).collect();
    let head = bsp.lump(LUMP_MODELS).data.get(..48).and_then(|m| i32_at(m, 36)).unwrap_or(0);
    let version = u32_at(bsp.file, 4).unwrap_or(20);
    let leaf_size = if version <= 19 { 56 } else { 32 };
    let hdr = !bsp.lump(LUMP_LEAF_AMBIENT_LIGHTING_HDR).data.is_empty();
    let index = bsp.lump(if hdr { LUMP_LEAF_AMBIENT_INDEX_HDR } else { LUMP_LEAF_AMBIENT_INDEX });
    let lighting = bsp.lump(if hdr { LUMP_LEAF_AMBIENT_LIGHTING_HDR } else { LUMP_LEAF_AMBIENT_LIGHTING });
    let leaves = bsp
        .lump(LUMP_LEAFS)
        .data
        .chunks_exact(leaf_size)
        .enumerate()
        .map(|(i, l)| {
            let s16 = |at: usize| i16_at(l, at).unwrap_or(0) as f32;
            Leaf {
                contents: i32_at(l, 0).unwrap_or(0),
                cluster: i16_at(l, 4).unwrap_or(-1),
                area: u16_at(l, 6).unwrap_or(0) & 0x1ff,
                mins: [s16(8), s16(10), s16(12)],
                maxs: [s16(14), s16(16), s16(18)],
                first_brush: u16_at(l, 24).unwrap_or(0) as usize,
                brush_count: u16_at(l, 26).unwrap_or(0) as usize,
                sample_count: u16_at(&index.data, i * 4).unwrap_or(0) as usize,
                first_sample: u16_at(&index.data, i * 4 + 2).unwrap_or(0) as usize,
            }
        })
        .collect();
    let samples = lighting
        .data
        .chunks_exact(28)
        .map(|s| {
            // (255 times the lightmaps' scale: VRAD lights these with its lights' intensity / 255, lightmap.cpp, and the game reads them
            // with ColorRGBExp32ToVector, 255 times the lightmaps' TexLightToLinear)
            let cube = std::array::from_fn(|k| rgbe(&s[k * 4..k * 4 + 4]).map(|v| v * 255.0));
            ([s[24] as f32 / 255.0, s[25] as f32 / 255.0, s[26] as f32 / 255.0], cube)
        })
        .collect();
    let sides: Vec<(usize, bool)> = bsp.lump(LUMP_BRUSH_SIDES).data.chunks_exact(8).map(|s| (u16_at(s, 0).unwrap_or(0) as usize, s[6] != 0)).collect();
    let side_sky: Vec<bool> = bsp
        .lump(LUMP_BRUSH_SIDES)
        .data
        .chunks_exact(8)
        .map(|s| {
            let ti = i16_at(s, 2).unwrap_or(-1);
            ti >= 0 && texinfo_flags.get(ti as usize).is_some_and(|f| f & (SURF_SKY | SURF_SKY2D) != 0)
        })
        .collect();
    let brushes = bsp
        .lump(LUMP_BRUSHES)
        .data
        .chunks_exact(12)
        .map(|b| {
            let first = i32_at(b, 0).unwrap_or(0).max(0) as usize;
            let count = i32_at(b, 4).unwrap_or(0).max(0) as usize;
            let sky = side_sky.get(first..first + count).is_some_and(|s| s.iter().any(|&x| x));
            (i32_at(b, 8).unwrap_or(0), first, count, sky)
        })
        .collect();
    let leaf_brushes = bsp.lump(LUMP_LEAF_BRUSHES).data.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
    let lights_lump = bsp.lump(if bsp.lump(LUMP_WORLDLIGHTS_HDR).data.is_empty() { LUMP_WORLDLIGHTS } else { LUMP_WORLDLIGHTS_HDR });
    // (version 1 of the lump has a shadow cast offset after the normal: 12 more bytes)
    let stride = if lights_lump.data.len() % 88 == 0 { 88 } else { 100 };
    let o = stride - 88;
    let hdr = !bsp.lump(LUMP_WORLDLIGHTS_HDR).data.is_empty();
    let lights: Vec<WorldLight> = lights_lump
        .data
        .chunks_exact(stride)
        .map(|l| {
            let f = |at: usize| f32_at(l, at + o).unwrap_or(0.0);
            let mut light = WorldLight {
                origin: vec3(l, 0),
                intensity: vec3(l, 12),
                normal: vec3(l, 24),
                kind: i32_at(l, 40 + o).unwrap_or(-1),
                stopdot: f(48),
                stopdot2: f(52),
                exponent: f(56),
                radius: f(60),
                attn: [f(64), f(68), f(72)],
            };
            light.radius = light_radius(&light, hdr);
            light
        })
        .collect();
    // the sun: the map's sky light (its colour as the compile made it), else light_environment's
    let sun = lights.iter().find(|l| l.kind == EMIT_SKYLIGHT).map(|l| MapSun { dir: normalize(l.normal.map(|v| -v)), color: l.intensity }).or(sun);
    let (clusters, pvs) = decompress_pvs(&bsp.lump(LUMP_VISIBILITY).data);
    // the areas (darea_t: portal count, first portal) and their portals (dareaportal_t: key, other area, clip verts, plane: 12 bytes)
    let portals: Vec<[u32; 4]> = bsp.lump(LUMP_AREAPORTALS).data.chunks_exact(12).map(|p| [0, 2, 4, 6].map(|o| u16_at(p, o).unwrap_or(0) as u32)).collect();
    let areas = bsp.lump(LUMP_AREAS).data.chunks_exact(8).map(|a| {
        let (n, first) = (i32_at(a, 0).unwrap_or(0).max(0) as usize, i32_at(a, 4).unwrap_or(0).max(0) as usize);
        portals.get(first..first + n).map(<[[u32; 4]]>::to_vec).unwrap_or_default()
    }).collect();
    let portal_verts = bsp.lump(LUMP_CLIPPORTALVERTS).data.chunks_exact(4).map(|f| f32::from_le_bytes([f[0], f[1], f[2], f[3]])).collect();
    MapLight { areas, portal_verts, planes, nodes, head, leaves, clusters, pvs, leaf_brushes, brushes, sides, samples, lights, sun, disps, solid_models: Vec::new(), entity_tris: Vec::new(), props: Occluders::default() }
}

/// A light's reach as the engine sets it when it loads the map (ComputeLightRadius): its own, else where it falls below the least light
/// the engine draws (0.015 in HDR, 0.03 else). A light with a "50 / 0 percent distance" falloff has a negative quadratic term that
/// would make it brighter, then infinite, far away; this stops it before.
fn light_radius(l: &WorldLight, hdr: bool) -> f32 {
    if l.radius != 0.0 || !matches!(l.kind, EMIT_POINT | EMIT_SPOTLIGHT) {
        return l.radius;
    }
    let least = if hdr { 0.015 } else { 0.03 };
    let intensity = dot(l.intensity, l.intensity).sqrt();
    let [c, b, a] = l.attn;
    if a == 0.0 {
        return if b == 0.0 { 2000.0 } else { (intensity / least - c) / b };
    }
    let c = c - intensity / least;
    let discrim = b * b - 4.0 * a * c;
    if discrim < 0.0 { 2000.0 } else { ((-b + discrim.sqrt()) / (2.0 * a)).max(0.0) }
}

/// The brightest light the lightmap atlas keeps (linear; 1 is a surface lit to its own colour).
pub const LIGHTMAP_RANGE: f32 = 4.0;
/// The pages of the lightmap atlas (see [`Map::lightmap`]).
pub const LIGHTMAP_PAGES: u32 = 4;

struct Lump<'a> {
    data: std::borrow::Cow<'a, [u8]>,
}

/// Whether a map's lump directory has Left 4 Dead 2's order (each entry version, offset, length, uncompressed size: the l4d2 branch's
/// lump_t) rather than Source's (offset, length, version, uncompressed size). Both are version 21 (Counter-Strike: Global Offensive's
/// too, in Source's order), so it is told by the values: in Source's order every lump with data starts past the header (1036 bytes),
/// in Left 4 Dead 2's the first field is a small lump version and the second the offset.
fn l4d2_lump_order(head: &[u8]) -> bool {
    if u32_at(head, 4) != Some(21) { return false; }
    let entries: Vec<(u32, u32, u32)> = (0..64).filter_map(|i| Some((u32_at(head, 8 + i * 16)?, u32_at(head, 8 + i * 16 + 4)?, u32_at(head, 8 + i * 16 + 8)?))).collect();
    let header = (8 + 64 * 16 + 4) as u32;
    entries.iter().all(|&(a, _, _)| a < header) && entries.iter().any(|&(_, b, c)| b >= header && c > 0)
}

/// A map's lump `index`: its offset, length and the size it unpacks to (0 when stored), in either lump order (see `l4d2_lump_order`).
pub fn lump_entry(head: &[u8], index: usize) -> (usize, usize, u32) {
    let at = 8 + index * 16;
    let f = |o: usize| u32_at(head, at + o).unwrap_or(0);
    if l4d2_lump_order(head) { (f(4) as usize, f(8) as usize, f(12)) } else { (f(0) as usize, f(4) as usize, f(12)) }
}

/// The lumps of a map, uncompressed.
struct Bsp<'a> {
    file: &'a [u8],
    lumps: Vec<(usize, usize, u32)>,
}

impl<'a> Bsp<'a> {
    fn new(file: &'a [u8]) -> Result<Self> {
        if file.len() < 8 + 64 * 16 || &file[..4] != b"VBSP" {
            return Err(bad("no VBSP header"));
        }
        let version = u32_at(file, 4).unwrap_or(0);
        if !(19..=21).contains(&version) {
            return Err(bad(&format!("version {version}")));
        }
        let lumps = (0..64).map(|i| lump_entry(file, i)).collect();
        Ok(Bsp { file, lumps })
    }

    fn lump(&self, index: usize) -> Lump<'a> {
        let (ofs, len, uncompressed) = self.lumps[index];
        let Some(raw) = self.file.get(ofs..ofs.saturating_add(len)) else { return Lump { data: std::borrow::Cow::Borrowed(&[]) } };
        if uncompressed > 0 && raw.starts_with(b"LZMA") {
            return Lump { data: std::borrow::Cow::Owned(lzma(raw).unwrap_or_default()) };
        }
        Lump { data: std::borrow::Cow::Borrowed(raw) }
    }
}

/// A lump (or game lump) Valve's tools compressed: `LZMA`, the size it unpacks to, the size packed, the properties, then the stream.
fn lzma(raw: &[u8]) -> Option<Vec<u8>> {
    let size = u32_at(raw, 4)? as u64;
    let packed = u32_at(raw, 8)? as usize;
    let props = raw.get(12..17)?;
    let mut stream = Vec::with_capacity(13 + packed);
    stream.extend_from_slice(props);
    stream.extend_from_slice(&size.to_le_bytes());
    stream.extend_from_slice(raw.get(17..17 + packed.min(raw.len() - 17))?);
    let mut out = Vec::with_capacity(size as usize);
    lzma_rs::lzma_decompress(&mut std::io::Cursor::new(stream), &mut out).ok()?;
    Some(out)
}

fn vec3(d: &[u8], at: usize) -> [f32; 3] {
    [f32_at(d, at).unwrap_or(0.0), f32_at(d, at + 4).unwrap_or(0.0), f32_at(d, at + 8).unwrap_or(0.0)]
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

fn lerp3(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

fn normalize(v: [f32; 3]) -> [f32; 3] {
    let l = dot(v, v).sqrt();
    if l > 1e-8 { [v[0] / l, v[1] / l, v[2] / l] } else { [0.0, 0.0, 1.0] }
}

struct TexInfo {
    texture: [[f32; 4]; 2],
    lightmap: [[f32; 4]; 2],
    flags: i32,
    texdata: i32,
}

struct Face {
    /// Its own plane: facing the way it does (a face on the back of a plane names the plane's flipped twin, the odd one of the pair;
    /// its `side` byte only says which, and is not to flip it again).
    plane: usize,
    first_edge: i32,
    num_edges: i32,
    texinfo: i32,
    dispinfo: i32,
    lightofs: i32,
    lm_mins: [i32; 2],
    lm_size: [i32; 2],
}

/// Packs rectangles into rows of a square atlas.
struct Atlas {
    width: u32,
    x: u32,
    y: u32,
    row: u32,
}

impl Atlas {
    fn place(&mut self, w: u32, h: u32) -> (u32, u32) {
        if self.x + w > self.width {
            self.x = 0;
            self.y += self.row;
            self.row = 0;
        }
        let at = (self.x, self.y);
        self.x += w + 1;
        self.row = self.row.max(h + 1);
        at
    }
}

/// Reads a map from its bytes.
pub fn read(file: &[u8]) -> Result<Map> {
    read_with(file, &|_| None, &|_, _| None)
}

/// [`read`], with where each model is lit from (`illum`: a model's illumination position, its own units, by its path): a prop is lit
/// there, as the game lights it, rather than a little up from its origin (a gate whose origin is at the floor of a dark doorway, a boulder
/// sunk in the ground).
///
/// `collision`: a model's collision triangles (its own units; wound counter-clockwise from outside) for a static prop's `m_Solid`: the
/// static props block the light the props get, as the engine traces them.
pub fn read_with(file: &[u8], illum: &dyn Fn(&str) -> Option<[f32; 3]>, collision: &dyn Fn(&str, u8) -> Option<Vec<[[f32; 3]; 3]>>) -> Result<Map> {
    read_with_extra(file, illum, collision, &[])
}

/// `read_with`, with entities the game adds to the map of its own after its entities (keys in lower case): the Soldier statue
/// (CTFGameRules::CreateSoldierStatue), lit and solid as the map's props are.
pub fn read_with_extra(file: &[u8], illum: &dyn Fn(&str) -> Option<[f32; 3]>, collision: &dyn Fn(&str, u8) -> Option<Vec<[[f32; 3]; 3]>>, extra: &[HashMap<String, String>]) -> Result<Map> {
    let bsp = Bsp::new(file)?;
    let planes = bsp.lump(LUMP_PLANES);
    let verts = bsp.lump(LUMP_VERTEXES);
    let edges = bsp.lump(LUMP_EDGES);
    let surfedges = bsp.lump(LUMP_SURFEDGES);
    let texinfo_lump = bsp.lump(LUMP_TEXINFO);
    let texdata = bsp.lump(LUMP_TEXDATA);
    let strings = bsp.lump(LUMP_TEXDATA_STRING_DATA);
    let string_table = bsp.lump(LUMP_TEXDATA_STRING_TABLE);
    let dispinfo = bsp.lump(LUMP_DISPINFO);
    let dispverts = bsp.lump(LUMP_DISP_VERTS);
    let models = bsp.lump(LUMP_MODELS);
    let entities_lump = bsp.lump(LUMP_ENTITIES);
    // the HDR faces and light, when the map was compiled with them (every TF2 map is), else the LDR ones
    let (faces_lump, lighting) = {
        let hdr_light = bsp.lump(LUMP_LIGHTING_HDR);
        let hdr_faces = bsp.lump(LUMP_FACES_HDR);
        if !hdr_light.data.is_empty() {
            (if hdr_faces.data.is_empty() { bsp.lump(LUMP_FACES) } else { hdr_faces }, hdr_light)
        } else {
            (bsp.lump(LUMP_FACES), bsp.lump(LUMP_LIGHTING))
        }
    };
    let (planes, verts, edges, surfedges, texdata, strings, string_table, dispinfo, dispverts) =
        (&planes.data[..], &verts.data[..], &edges.data[..], &surfedges.data[..], &texdata.data[..], &strings.data[..], &string_table.data[..], &dispinfo.data[..], &dispverts.data[..]);

    let texinfos: Vec<TexInfo> = texinfo_lump
        .data
        .chunks_exact(72)
        .map(|t| {
            let f = |i: usize| f32_at(t, i * 4).unwrap_or(0.0);
            TexInfo {
                texture: [[f(0), f(1), f(2), f(3)], [f(4), f(5), f(6), f(7)]],
                lightmap: [[f(8), f(9), f(10), f(11)], [f(12), f(13), f(14), f(15)]],
                flags: i32_at(t, 64).unwrap_or(0),
                texdata: i32_at(t, 68).unwrap_or(-1),
            }
        })
        .collect();
    let texdata_of = |i: i32| -> Option<(String, f32, f32)> {
        let t = texdata.get(i as usize * 32..i as usize * 32 + 32)?;
        let name_id = i32_at(t, 12)? as usize;
        let (w, h) = (i32_at(t, 16)? as f32, i32_at(t, 20)? as f32);
        let ofs = i32_at(string_table, name_id * 4)? as usize;
        let rest = strings.get(ofs..)?;
        let end = rest.iter().position(|&b| b == 0).unwrap_or(rest.len());
        Some((String::from_utf8_lossy(&rest[..end]).replace('\\', "/").to_ascii_lowercase(), w.max(1.0), h.max(1.0)))
    };
    let faces: Vec<Face> = faces_lump
        .data
        .chunks_exact(56)
        .map(|f| Face {
            plane: u16_at(f, 0).unwrap_or(0) as usize,
            first_edge: i32_at(f, 4).unwrap_or(0),
            num_edges: i16_at(f, 8).unwrap_or(0) as i32,
            texinfo: i16_at(f, 10).unwrap_or(-1) as i32,
            dispinfo: i16_at(f, 12).unwrap_or(-1) as i32,
            lightofs: i32_at(f, 20).unwrap_or(-1),
            lm_mins: [i32_at(f, 28).unwrap_or(0), i32_at(f, 32).unwrap_or(0)],
            lm_size: [i32_at(f, 36).unwrap_or(0), i32_at(f, 40).unwrap_or(0)],
        })
        .collect();
    let vertex = |i: usize| vec3(verts, i * 12);
    let face_vertices = |f: &Face| -> Vec<[f32; 3]> {
        (0..f.num_edges.max(0))
            .filter_map(|k| {
                let se = i32_at(surfedges, (f.first_edge + k) as usize * 4)?;
                let e = se.unsigned_abs() as usize * 4;
                let v = if se >= 0 { u16_at(edges, e)? } else { u16_at(edges, e + 2)? };
                Some(vertex(v as usize))
            })
            .collect()
    };

    // the entities: brush entities shown (by model number, with where they are) and the props and spawns
    let mut entities = parse_entities(&String::from_utf8_lossy(&entities_lump.data));
    entities.extend(extra.iter().cloned());
    let mut props = Vec::new();
    let mut spawns = Vec::new();
    // (another Source game's starts, for a map without team spawns: Left 4 Dead 2's survivors', its own maps' info_player_start)
    let mut other_starts: Vec<(bool, MapSpawn)> = Vec::new();
    let mut sky = None;
    let mut shown_models: Vec<(usize, [f32; 3], [f32; 3], Option<[u8; 3]>, Option<usize>)> = vec![(0, [0.0; 3], [0.0; 3], None, None)];
    let mut faders: Vec<MapFader> = Vec::new();
    let mut solid_entity_models: Vec<(usize, [f32; 3], [f32; 3])> = Vec::new();
    let mut sun = None;
    let mut sky_camera = None;
    let mut fog_controllers: Vec<(String, Option<EntityFog>)> = Vec::new();
    let mut fog_start: Option<usize> = None;
    // the doors (model, name, movedir angles, speed, lip, starts open), the triggers (model, origin, opens, closes), and the doors that
    // something other than a trigger opens
    let mut door_ents: Vec<(usize, String, [f32; 3], f32, f32, bool, Vec<(String, String, String)>, Option<DoorSounds>, [f32; 3])> = Vec::new();
    let mut trigger_ents: Vec<(usize, [f32; 3], Vec<String>, Vec<String>)> = Vec::new();
    // (each door's and trigger's own keys for running their inputs and outputs, by brush model; the relays; logic_auto's map start)
    #[allow(clippy::type_complexity)]
    let mut door_extra: HashMap<usize, (f32, bool, bool, bool, bool, bool, Vec<MapOutput>)> = HashMap::new();
    #[allow(clippy::type_complexity)]
    let mut trigger_extra: HashMap<usize, (String, Vec<MapOutput>, Option<String>, bool, f32)> = HashMap::new();
    let mut relays: Vec<MapRelay> = Vec::new();
    let mut autos: Vec<MapOutput> = Vec::new();
    #[allow(clippy::type_complexity)]
    let mut hurt_ents: Vec<(usize, [f32; 3], f32, i32, f32, bool, bool, Option<String>)> = Vec::new();
    let mut regen_ents: Vec<(usize, [f32; 3], u8, Option<String>, bool)> = Vec::new();
    let mut opened_elsewhere: std::collections::HashSet<String> = std::collections::HashSet::new();
    // the prop entities attached to something (by its name): the ones on a door move with it
    let mut prop_parents: Vec<(usize, String)> = Vec::new();
    #[allow(clippy::type_complexity)]
    let mut movers: Vec<(usize, String, [f32; 3], f32, f32, f32, bool, Option<DoorSounds>, [f32; 3])> = Vec::new();
    // the rotating brushes (with their model), the sprites and beams (with what they are attached to, by name)
    let mut spins: Vec<MapSpin> = Vec::new();
    let mut spin_models: Vec<(usize, usize)> = Vec::new();
    let mut sprites: Vec<(MapSprite, String)> = Vec::new();
    let mut beams: Vec<(MapBeam, String)> = Vec::new();
    let (mut exposure_min, mut exposure_max) = (None, None);
    // the brushes area portal windows fade in from far away (a picture of what is behind the portal, drawn while the game does not draw
    // that: pd_galleria's shop fronts): never seen from near, where the view is, so not drawn
    let portal_pictures: std::collections::HashSet<String> = entities
        .iter()
        .filter(|e| e.get("classname").is_some_and(|c| c == "func_areaportalwindow"))
        .filter_map(|e| e.get("target").map(|t| t.to_ascii_lowercase()))
        .collect();
    // the windows, by the name of the brush they draw (its model's box filled in below)
    let mut windows: Vec<MapWindow> = Vec::new();
    let mut window_of_name: HashMap<String, usize> = HashMap::new();
    // (the brush entities something shows, hides or fades in turn: their own meshes, see MapFader; by name, lower case)
    let switched: std::collections::HashSet<String> = entities.iter().flat_map(entity_outputs)
        .filter(|o| matches!(o.input.as_str(), "alpha" | "enable" | "disable" | "toggle" | "turnon" | "turnoff"))
        .map(|o| o.target.clone()).collect();
    for e in entities.iter().filter(|e| e.get("classname").is_some_and(|c| c == "func_areaportalwindow")) {
        let num = |k: &str, d: f32| e.get(k).and_then(|v| v.trim().parse::<f32>().ok()).unwrap_or(d);
        let (Some(target), Some(key)) = (e.get("target"), e.get("portalnumber").and_then(|v| v.trim().parse::<u32>().ok())) else { continue };
        window_of_name.insert(target.to_ascii_lowercase(), windows.len());
        windows.push(MapWindow { key, mins: [f32::MAX; 3], maxs: [f32::MIN; 3], fade_start: num("fadestartdist", 128.0), fade_dist: num("fadedist", 512.0), limit: num("translucencylimit", 0.2) });
    }
    let mut window_models: HashMap<usize, usize> = HashMap::new();
    for e in &entities {
        // the outputs that set the auto exposure's limits (target, input, parameter, delay, times; split by commas or ESC): only those
        // fired as the map starts (logic_auto's), not a relay's (sd_doomsday's flash sets them to 8..10 for a moment)
        for (k, v) in e {
            if !matches!(k.as_str(), "onmapspawn" | "onnewgame" | "onmultinewmap" | "onmultinewround") {
                continue;
            }
            for output in v.lines() {
                let parts: Vec<&str> = output.split([',', '\u{1b}']).collect();
                if parts.len() >= 3 {
                    let value = parts[2].trim().parse::<f32>().ok();
                    match parts[1].trim().to_ascii_lowercase().as_str() {
                        "setautoexposuremin" => exposure_min = value.or(exposure_min),
                        "setautoexposuremax" => exposure_max = value.or(exposure_max),
                        _ => {}
                    }
                }
            }
        }
        let class = e.get("classname").map(String::as_str).unwrap_or("");
        let origin = e.get("origin").map(|s| parse3(s)).unwrap_or([0.0; 3]);
        let angles = e.get("angles").map(|s| parse3(s)).unwrap_or([0.0; 3]);
        match class {
            "worldspawn" => sky = e.get("skyname").filter(|s| !s.is_empty()).cloned(),
            "sky_camera" => {
                let scale = e.get("scale").and_then(|v| v.trim().parse::<f32>().ok()).filter(|s| *s > 0.0).unwrap_or(16.0);
                sky_camera = Some(SkyCamera { origin, scale, fog: entity_fog(e, angles) });
            }
            // (CFogSystem::LevelInitPostEntity: the first controller, each later one marked Master (spawnflags 1) taking its place: the
            // last Master wins)
            "env_fog_controller" => {
                let master = e.get("spawnflags").and_then(|v| v.trim().parse::<u32>().ok()).is_some_and(|f| f & 1 != 0);
                if fog_start.is_none() || master {
                    fog_start = Some(fog_controllers.len());
                }
                fog_controllers.push((e.get("targetname").cloned().unwrap_or_default(), entity_fog(e, angles)));
            }
            "light_environment" => {
                // the direction the light comes from: its angles, with "pitch" in place of theirs when given
                let pitch = e.get("pitch").and_then(|p| p.parse::<f32>().ok()).unwrap_or(angles[0]);
                let (p, y) = (pitch.to_radians(), angles[1].to_radians());
                let toward = [p.cos() * y.cos(), p.cos() * y.sin(), -p.sin()];
                let light: Vec<f32> = e.get("_light").map(|l| l.split_whitespace().filter_map(|v| v.parse().ok()).collect()).unwrap_or_default();
                let (rgb, bright) = match light.as_slice() {
                    [r, g, b, i, ..] => ([*r, *g, *b], *i / 255.0),
                    [r, g, b] => ([*r, *g, *b], 1.0),
                    _ => ([255.0, 255.0, 255.0], 1.0),
                };
                let color = rgb.map(|c| (c / 255.0).powf(2.2) * bright);
                sun = Some(MapSun { dir: normalize(toward), color });
            }
            "info_survivor_position" | "info_player_start" => {
                other_starts.push((class == "info_survivor_position", MapSpawn { origin, yaw: angles[1], team: 0, disabled: false, classes: 0, summary: false }));
            }
            "info_player_teamspawn" => {
                let int = |k: &str| e.get(k).and_then(|t| t.trim().parse::<i64>().ok()).unwrap_or(0);
                spawns.push(MapSpawn { origin, yaw: angles[1], team: int("teamnum") as i32, disabled: int("startdisabled") != 0, classes: int("spawnflags") as u32 & 0x1ff, summary: int("matchsummary") != 0 });
            }
            "func_rotating" | "env_sprite" | "env_glow" | "point_spotlight" => {
                let num = |k: &str| e.get(k).and_then(|v| v.trim().parse::<f32>().ok());
                let flags = num("spawnflags").unwrap_or(0.0) as i64;
                let parent = e.get("parentname").map(|p| p.trim().to_ascii_lowercase()).unwrap_or_default();
                let color = || -> [f32; 3] {
                    let c: Vec<f32> = e.get("rendercolor").map(|c| c.split_whitespace().filter_map(|v| v.parse().ok()).collect()).unwrap_or_default();
                    if c.len() >= 3 { [c[0] / 255.0, c[1] / 255.0, c[2] / 255.0] } else { [1.0; 3] }
                };
                match class {
                    // (bmodels.cpp CFuncRotating::Spawn: yaw, or roll for flag 4, pitch for 8; backwards for 2; started on for 1)
                    "func_rotating" if flags & 1 != 0 => {
                        if let Some(n) = e.get("model").and_then(|m| m.strip_prefix('*')).and_then(|n| n.parse::<usize>().ok()) {
                            let axis = if flags & 4 != 0 { [1.0, 0.0, 0.0] } else if flags & 8 != 0 { [0.0, 1.0, 0.0] } else { [0.0, 0.0, 1.0] };
                            let speed = num("maxspeed").unwrap_or(100.0) * if flags & 2 != 0 { -1.0 } else { 1.0 };
                            spin_models.push((n, spins.len()));
                            spins.push(MapSpin { name: e.get("targetname").map(|n| n.trim().to_ascii_lowercase()).unwrap_or_default(), origin, axis, speed });
                        }
                    }
                    // (shown unless it starts off: flag 1, start on, only counts with a name to turn it on by)
                    "env_sprite" | "env_glow" if flags & 1 != 0 || !e.contains_key("targetname") => {
                        let Some(model) = e.get("model").filter(|m| m.ends_with(".vmt") || m.ends_with(".spr")) else { continue };
                        let path = model.replace('\\', "/").to_ascii_lowercase();
                        let material = if path.starts_with("materials/") { path } else { format!("materials/{path}") };
                        let material = material.strip_suffix(".spr").map(|m| format!("{m}.vmt")).unwrap_or(material);
                        sprites.push((MapSprite {
                            origin,
                            material,
                            scale: num("scale").filter(|s| *s > 0.0).unwrap_or(1.0),
                            color: color(),
                            alpha: num("renderamt").unwrap_or(255.0) / 255.0,
                            mode: num("rendermode").unwrap_or(0.0) as u8,
                            fx: num("renderfx").unwrap_or(0.0) as u8,
                            proxy: num("glowproxysize").filter(|s| *s > 0.0).unwrap_or(2.0),
                            sky: false,
                            spin: None,
                        }, parent));
                    }
                    "point_spotlight" if flags & 1 != 0 => {
                        let (p, y) = (angles[0].to_radians(), angles[1].to_radians());
                        let dir = [p.cos() * y.cos(), p.cos() * y.sin(), -p.sin()];
                        let width = num("spotlightwidth").filter(|w| *w > 0.0).unwrap_or(10.0).min(102.375);
                        let length = num("spotlightlength").filter(|l| *l > 0.0).unwrap_or(500.0);
                        beams.push((MapBeam { origin, dir, width, length, color: color(), sky: false, spin: None }, parent));
                    }
                    _ => {}
                }
            }
            _ => {}
        }
        // the outputs' targets with a given input (`target,input,parameter,delay,times`, one per line), of the keys starting with any of
        // the given names
        let targets = |keys: &[&str], input: &str| -> Vec<String> {
            e.iter()
                .filter(|(k, _)| keys.iter().any(|p| k.starts_with(p)))
                .flat_map(|(_, v)| v.lines())
                .filter_map(|o| {
                    let parts: Vec<&str> = o.split([',', '\u{1b}']).collect();
                    (parts.len() >= 2 && parts[1].trim().eq_ignore_ascii_case(input)).then(|| parts[0].trim().to_ascii_lowercase())
                })
                .collect()
        };
        let brush = e.get("model").and_then(|m| m.strip_prefix('*')).and_then(|n| n.parse::<usize>().ok());
        match (class, brush) {
            ("func_door", Some(n)) => {
                let num = |k: &str| e.get(k).and_then(|v| v.trim().parse::<f32>().ok());
                let start_open = num("spawnflags").is_some_and(|f| (f as i64) & 1 != 0) || num("spawnpos").is_some_and(|p| p == 1.0);
                let name = e.get("targetname").map(|n| n.to_ascii_lowercase()).unwrap_or_default();
                let movedir = e.get("movedir").map(|s| parse3(s)).unwrap_or([0.0; 3]);
                // the animations its opening and closing start on props
                let mut anims = Vec::new();
                for (key, event) in [("onopen", "open"), ("onclose", "close")] {
                    for o in e.get(key).into_iter().flat_map(|v| v.lines()) {
                        let parts: Vec<&str> = o.split([',', '\u{1b}']).collect();
                        if parts.len() >= 3 && parts[1].trim().eq_ignore_ascii_case("setanimation") && !parts[2].trim().is_empty() {
                            anims.push((event.to_string(), parts[0].trim().to_ascii_lowercase(), parts[2].trim().to_string()));
                        }
                    }
                }
                // (its sounds, CBaseDoor::Precache's defaults for the ones not given; none for a silent one)
                let snd = |k: &str| e.get(k).map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
                let sounds = (num("spawnflags").map_or(0, |f| f as i64) & 4096 == 0).then(|| DoorSounds {
                    moving: snd("noise1").unwrap_or_else(|| "DoorSound.DefaultMove".into()),
                    arrived: snd("noise2").unwrap_or_else(|| "DoorSound.DefaultArrive".into()),
                    moving_closed: snd("startclosesound"),
                    arrived_closed: snd("closesound"),
                    looping: num("loopmovesound").is_some_and(|v| v != 0.0),
                });
                door_ents.push((n, name, movedir, num("speed").filter(|v| *v > 0.0).unwrap_or(100.0), num("lip").unwrap_or(0.0), start_open, anims, sounds, origin));
                let flags = num("spawnflags").map_or(0, |f| f as i64);
                door_extra.insert(n, (num("wait").unwrap_or(0.0), flags & 32 != 0, flags & 2048 != 0, flags & 1024 != 0, num("forceclosed").is_some_and(|v| v != 0.0), flags & 1 != 0, entity_outputs(e)));
            }
            // a func_movelinear (CFuncMoveLinear): along movedir by movedistance at speed, from its start position (startposition, 0..1);
            // its Open moves it to the far end, Close back; its StartSound / StopSound as a door's moving / arrived sounds
            ("func_movelinear", Some(n)) => {
                let num = |k: &str| e.get(k).and_then(|v| v.trim().parse::<f32>().ok());
                let name = e.get("targetname").map(|n| n.to_ascii_lowercase()).unwrap_or_default();
                let movedir = e.get("movedir").map(|s| parse3(s)).unwrap_or([0.0; 3]);
                let distance = num("movedistance").unwrap_or(100.0).max(0.0);
                let start = num("startposition").unwrap_or(0.0).clamp(0.0, 1.0);
                // (its outputs naming itself: back at the end it reached)
                let selfish = |key: &str, input: &str| e.iter().filter(|(k, _)| k.as_str() == key).flat_map(|(_, v)| v.lines()).any(|o| {
                    let parts: Vec<&str> = o.split([',', '\u{1b}']).collect();
                    parts.len() >= 2 && !name.is_empty() && name_matches(&name, &parts[0].trim().to_ascii_lowercase()) && parts[1].trim().eq_ignore_ascii_case(input)
                });
                let cycle = selfish("onfullyopen", "close") && selfish("onfullyclosed", "open");
                let snd = |k: &str| e.get(k).map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
                let sounds = (snd("startsound").is_some() || snd("stopsound").is_some()).then(|| DoorSounds {
                    moving: snd("startsound").unwrap_or_default(),
                    arrived: snd("stopsound").unwrap_or_default(),
                    moving_closed: None,
                    arrived_closed: None,
                    looping: false,
                });
                movers.push((n, name, movedir, num("speed").filter(|v| *v > 0.0).unwrap_or(100.0), distance, start, cycle, sounds, origin));
                door_extra.insert(n, (0.0, false, false, false, false, false, entity_outputs(e)));
            }
            ("func_regenerate", Some(n)) => {
                let team = e.get("teamnum").and_then(|v| v.trim().parse::<i32>().ok()).filter(|t| *t == 2 || *t == 3).unwrap_or(0) as u8;
                let model = e.get("associatedmodel").map(|m| m.trim().to_ascii_lowercase()).filter(|m| !m.is_empty());
                let disabled = e.get("startdisabled").and_then(|v| v.trim().parse::<i32>().ok()).unwrap_or(0) != 0;
                regen_ents.push((n, origin, team, model, disabled));
            }
            ("trigger_hurt", Some(n)) => {
                let num = |k: &str| e.get(k).and_then(|v| v.trim().parse::<f32>().ok());
                let flags = num("spawnflags").unwrap_or(0.0) as i64;
                // (players: SF_TRIGGER_ALLOW_CLIENTS or SF_TRIGGER_ALLOW_ALL, and not only those in vehicles; on as the map starts)
                let players = flags & (0x01 | 0x40) != 0 && flags & 0x20 == 0;
                let damage = num("damage").unwrap_or(0.0);
                if players && num("startdisabled").unwrap_or(0.0) == 0.0 && damage > 0.0 {
                    let filter = e.get("filtername").map(|f| f.trim().to_ascii_lowercase()).filter(|f| !f.is_empty());
                    hurt_ents.push((n, origin, damage, num("damagetype").unwrap_or(0.0) as i32, num("damagecap").unwrap_or(20.0), num("damagemodel").unwrap_or(0.0) == 1.0, num("nodmgforce").unwrap_or(0.0) != 0.0, filter));
                }
            }
            ("trigger_multiple" | "trigger_once", Some(n)) => {
                let open = targets(&["onstarttouch", "ontrigger"], "open");
                let close = targets(&["onendtouch"], "close");
                let num = |k: &str| e.get(k).and_then(|v| v.trim().parse::<f32>().ok());
                let flags = num("spawnflags").unwrap_or(0.0) as i64;
                let outputs = entity_outputs(e);
                // (one players set off: SF_TRIGGER_ALLOW_CLIENTS or _ALL, not only those in vehicles)
                if flags & (0x01 | 0x40) != 0 && flags & 0x20 == 0 && !outputs.is_empty() {
                    let name = e.get("targetname").map(|n| n.trim().to_ascii_lowercase()).unwrap_or_default();
                    let filter = e.get("filtername").map(|f| f.trim().to_ascii_lowercase()).filter(|f| !f.is_empty());
                    // (CTriggerMultiple::Spawn: no wait is 0.2; CTriggerOnce's -1)
                    let wait = if class == "trigger_once" { -1.0 } else { num("wait").filter(|w| *w != 0.0).unwrap_or(0.2) };
                    trigger_extra.insert(n, (name, outputs, filter, num("startdisabled").is_some_and(|v| v != 0.0), wait));
                    trigger_ents.push((n, origin, open, close));
                }
            }
            ("logic_relay", _) => {
                let name = e.get("targetname").map(|n| n.trim().to_ascii_lowercase()).unwrap_or_default();
                relays.push(MapRelay { name, outputs: entity_outputs(e), disabled: e.get("startdisabled").is_some_and(|v| v.trim() != "0") });
                opened_elsewhere.extend(targets(&["on"], "open"));
            }
            // (logic_auto: what it fires as a multiplayer map starts, OnMapSpawn, OnMultiNewMap, OnMultiNewRound; run by the viewer)
            ("logic_auto", _) => autos.extend(entity_outputs(e).into_iter().filter(|o| matches!(o.output.as_str(), "onmapspawn" | "onmultinewmap" | "onmultinewround"))),
            _ => opened_elsewhere.extend(targets(&["on"], "open")),
        }
        // (the health and ammo kits have no model key: CTFPowerup::GetPowerupModel, its powerup_model, else the kit's own)
        let kit_model = match class {
            "item_healthkit_full" => Some("models/items/medkit_large.mdl"),
            "item_healthkit_medium" | "item_healthammokit" => Some("models/items/medkit_medium.mdl"),
            "item_healthkit_small" => Some("models/items/medkit_small.mdl"),
            "item_ammopack_full" => Some("models/items/ammopack_large.mdl"),
            "item_ammopack_medium" => Some("models/items/ammopack_medium.mdl"),
            "item_ammopack_small" => Some("models/items/ammopack_small.mdl"),
            _ => None,
        };
        let custom_kit = e.get("powerup_model").filter(|m| m.ends_with(".mdl")).cloned();
        let kit = kit_model.map(|d| custom_kit.clone().unwrap_or_else(|| d.to_string()));
        let kit_kind = match (kit_model, &custom_kit) {
            (Some(d), None) => d.strip_prefix("models/items/").and_then(|m| m.strip_suffix(".mdl")),
            _ => None,
        };
        // (the Intelligence: its flag_model, else TF_FLAG_MODEL (CCaptureFlag::GetFlagModel), at home in its team's skin (TeamNum - 2;
        // 2, neutral, for one of no team) playing "spin", as a flag that is not held does)
        let flag = class == "item_teamflag";
        let flag_model = flag.then(|| e.get("flag_model").map(|m| m.trim().to_string()).filter(|m| m.ends_with(".mdl")).unwrap_or_else(|| "models/flag/briefcase.mdl".to_string()));
        let Some(model) = kit.as_ref().or(flag_model.as_ref()).or_else(|| e.get("model")) else { continue };
        // (one that starts disabled is not drawn until something enables it: StartDisabled, EF_NODRAW; a map's finale, say, its
        // wreckage and the explosion that makes it)
        if e.get("startdisabled").and_then(|v| v.trim().parse::<f32>().ok()).is_some_and(|v| v != 0.0) {
            continue;
        }
        if let Some(n) = model.strip_prefix('*') {
            // (what a player runs into: the brush entities that are solid and stay where they are; func_brush unless its Solidity is
            // "never", 1)
            let solid = match class {
                "func_brush" => e.get("solidity").map_or(true, |v| v.trim() != "1"),
                "func_wall" | "func_wall_toggle" | "func_breakable" | "func_physbox" | "func_physbox_multiplayer" | "func_button" | "func_detail_blocker" => true,
                _ => false,
            };
            if solid && e.get("parentname").map_or(true, |p| p.is_empty()) {
                if let Ok(n) = n.parse::<usize>() { solid_entity_models.push((n, origin, angles)); }
            }
            let portal_picture = e.get("targetname").is_some_and(|n| portal_pictures.contains(&n.to_ascii_lowercase()));
            if BRUSH_SHOWN.contains(&class) && e.get("rendermode").map_or(true, |m| m != "10") && !portal_picture {
                // (one with a render alpha: its own meshes, as see-through as it is, its inputs fading it; Canaveral's projector slides,
                // three func_brushes in one place at alpha 0 that its logic shows in turn)
                // (and one that something switches on and off, func_brush's Enable / Disable / Toggle: its own meshes too, at alpha 1)
                let name = e.get("targetname").map(|n| n.trim().to_ascii_lowercase()).unwrap_or_default();
                let switched_here = !name.is_empty() && switched.iter().any(|t| name_matches(&name, t));
                let fader = (render_alpha(e).is_some() || switched_here).then(|| {
                    faders.push(MapFader { name, alpha: render_alpha(e).unwrap_or(1.0) });
                    faders.len() - 1
                });
                if let Ok(n) = n.parse::<usize>() { shown_models.push((n, origin, angles, render_tint(e), fader)); }
            }
            // (a window's picture: drawn by the window, whatever the brush is; its box is the model's, where the brush stands)
            if let (true, Some(w), Ok(m)) = (portal_picture, e.get("targetname").and_then(|t| window_of_name.get(&t.to_ascii_lowercase())).copied(), n.parse::<usize>()) {
                if let Some(md) = bsp.lump(LUMP_MODELS).data.get(m * 48..m * 48 + 48) {
                    let (lo, hi) = (vec3(md, 0), vec3(md, 12));
                    windows[w].mins = [lo[0] + origin[0], lo[1] + origin[1], lo[2] + origin[2]];
                    windows[w].maxs = [hi[0] + origin[0], hi[1] + origin[1], hi[2] + origin[2]];
                    window_models.insert(m, w);
                    shown_models.push((m, origin, angles, render_tint(e), None));
                }
            }
        } else if model.ends_with(".mdl") && PROP_SHOWN.contains(&class) && e.get("rendermode").map_or(true, |m| m != "10") && render_alpha(e) != Some(0.0) {
            props.push(MapProp {
                static_index: None,
                model: model.replace('\\', "/").to_ascii_lowercase(),
                origin,
                angles,
                skin: if flag { match e.get("teamnum").and_then(|t| t.trim().parse::<i32>().ok()) { Some(t @ 2..=3) => t - 2, _ => 2 } } else { e.get("skin").and_then(|s| s.parse().ok()).unwrap_or(0) },
                scale: e.get("modelscale").and_then(|s| s.parse().ok()).filter(|s: &f32| *s > 0.0).unwrap_or(1.0),
                ambient: [[0.0; 3]; 6],
                sunlit: false,
                key: None,
                lighting_origin: None,
                animation: if flag { Some("spin".to_string()) } else { e.get("defaultanim").map(|a| a.trim().to_string()).filter(|a| !a.is_empty()) },
                sky: false,
                name: e.get("targetname").map(|n| n.trim().to_ascii_lowercase()).filter(|n| !n.is_empty()),
                door: None,
                // (its Solid key: 6, VPhysics, unless it says; a prop_physics is always solid; one attached to something moves with it)
                solid: if e.get("parentname").is_some_and(|p| !p.is_empty()) { 0 } else if class.starts_with("prop_physics") { 6 } else if class.starts_with("prop_dynamic") || class == "prop_static" { e.get("solid").and_then(|v| v.trim().parse().ok()).unwrap_or(6) } else { 0 },
                tint: render_tint(e).map(linear_tint),
                physics: class.starts_with("prop_physics") && !e.get("parentname").is_some_and(|p| !p.is_empty()),
                fade: fade_range(e.get("fademindist").and_then(|v| v.trim().parse().ok()).unwrap_or(-1.0), e.get("fademaxdist").and_then(|v| v.trim().parse().ok()).unwrap_or(0.0)),
                leaves: Vec::new(),
                kit: kit_kind,
            });
            if let Some(parent) = e.get("parentname").filter(|p| !p.is_empty()) {
                prop_parents.push((props.len() - 1, parent.to_ascii_lowercase()));
            }
        }
    }
    props.extend(static_props(&bsp));
    let texinfo_flags: Vec<i32> = texinfos.iter().map(|t| t.flags).collect();
    // the solid displacements' triangles (their grids over their faces, as drawn below), for the light's rays
    let mut disps = Vec::new();
    for d in dispinfo.chunks_exact(176) {
        if i32_at(d, 32).unwrap_or(0) & CONTENTS_SOLID == 0 {
            continue;
        }
        let Some(f) = faces.get(u16_at(d, 36).unwrap_or(u16::MAX) as usize) else { continue };
        let corners = face_vertices(f);
        if corners.len() != 4 {
            continue;
        }
        let start = vec3(d, 0);
        let first_vert = i32_at(d, 12).unwrap_or(0).max(0) as usize;
        let n = (1usize << i32_at(d, 20).unwrap_or(2).clamp(1, 4)) + 1;
        let k = (0..4).min_by(|&a, &b| dot(sub(corners[a], start), sub(corners[a], start)).total_cmp(&dot(sub(corners[b], start), sub(corners[b], start)))).unwrap_or(0);
        let c: Vec<[f32; 3]> = (0..4).map(|j| corners[(k + j) % 4]).collect();
        let mut grid = Vec::with_capacity(n * n);
        for y in 0..n {
            let ty = y as f32 / (n - 1) as f32;
            let (left, right) = (lerp3(c[0], c[1], ty), lerp3(c[3], c[2], ty));
            for x in 0..n {
                let flat = lerp3(left, right, x as f32 / (n - 1) as f32);
                let dv = dispverts.get((first_vert + y * n + x) * 20..(first_vert + y * n + x) * 20 + 20);
                let (offset, dist) = dv.map_or(([0.0; 3], 0.0), |v| (vec3(v, 0), f32_at(v, 12).unwrap_or(0.0)));
                grid.push([flat[0] + offset[0] * dist, flat[1] + offset[1] * dist, flat[2] + offset[2] * dist]);
            }
        }
        // (each wound to face the way its face does: only its front blocks a ray, as a ray from under the ground goes through it)
        let up = vec3(planes, f.plane * 20);
        let mut tris = Vec::with_capacity((n - 1) * (n - 1) * 2);
        for y in 0..n - 1 {
            for x in 0..n - 1 {
                let (a, b, c2, d2) = (y * n + x, (y + 1) * n + x, (y + 1) * n + x + 1, y * n + x + 1);
                let pair = if (x + y) % 2 == 0 { [[a, b, c2], [a, c2, d2]] } else { [[a, b, d2], [b, c2, d2]] };
                for t in pair {
                    let t = t.map(|v| grid[v]);
                    let facing = dot(cross(sub(t[1], t[0]), sub(t[2], t[0])), up) >= 0.0;
                    tris.push(if facing { t } else { [t[0], t[2], t[1]] });
                }
            }
        }
        let lo = grid.iter().fold([f32::MAX; 3], |m, p| [m[0].min(p[0]), m[1].min(p[1]), m[2].min(p[2])]);
        let hi = grid.iter().fold([f32::MIN; 3], |m, p| [m[0].max(p[0]), m[1].max(p[1]), m[2].max(p[2])]);
        disps.push((lo, hi, tris));
    }
    let mut light = map_light(&bsp, sun, &texinfo_flags, disps);
    // the static props' collision, placed
    let mut shapes: HashMap<(String, u8), Option<Vec<[[f32; 3]; 3]>>> = HashMap::new();
    let mut occluders = Vec::new();
    for p in props.iter().filter(|p| p.static_index.is_some() && p.solid != 0) {
        let Some(tris) = shapes.entry((p.model.clone(), p.solid)).or_insert_with(|| collision(&p.model, p.solid)) else { continue };
        let rot = rotation(p.angles);
        let s = p.scale;
        let place = |v: [f32; 3]| -> [f32; 3] { std::array::from_fn(|i| p.origin[i] + (rot[i][0] * v[0] + rot[i][1] * v[1] + rot[i][2] * v[2]) * s) };
        occluders.extend(tris.iter().map(|t| t.map(place)));
    }
    light.props = Occluders::build(occluders);
    // the prop entities that are solid, for the player (not the light: the game's light traces hit static props only); a door's are not
    let mut entity_tris = Vec::new();
    for p in props.iter().filter(|p| p.static_index.is_none() && p.solid != 0 && p.door.is_none()) {
        let Some(tris) = shapes.entry((p.model.clone(), p.solid)).or_insert_with(|| collision(&p.model, p.solid)) else { continue };
        let rot = rotation(p.angles);
        let s = p.scale;
        let place = |v: [f32; 3]| -> [f32; 3] { std::array::from_fn(|i| p.origin[i] + (rot[i][0] * v[0] + rot[i][1] * v[1] + rot[i][2] * v[2]) * s) };
        entity_tris.extend(tris.iter().map(|t| t.map(place)));
    }
    light.entity_tris = entity_tris;
    // the solid brush entities' head nodes (a dmodel_t's at 36)
    light.solid_models = solid_entity_models.iter().filter_map(|&(n, o, a)| models.data.get(n * 48..n * 48 + 48).and_then(|m| i32_at(m, 36)).map(|h| (h, o, a))).collect();
    let sun = light.sun;
    // the 3D skybox (the small copy of the scenery around the map that the game draws far away): what is in its area is marked
    let sky_area = sky_camera.and_then(|c| light.area_at(c.origin)).filter(|&a| a != 0);
    let sky_camera = sky_camera.filter(|_| sky_area.is_some());
    let in_sky = |p: [f32; 3]| sky_area.is_some() && light.area_at(p) == sky_area;
    for p in &mut props {
        // (a static prop by the leaves it is listed in: a big one standing below the skybox's floor still shows in it, as the game draws
        // the props of the leaves it sees; else by its origin)
        p.sky = if p.leaves.is_empty() { in_sky(p.origin) } else { sky_area.is_some() && p.leaves.iter().any(|&l| light.leaf_area(l as usize) == sky_area) };
    }
    // (the sprites and beams on a rotating brush turn with it)
    let spin_of = |parent: &str| (!parent.is_empty()).then(|| spins.iter().position(|s| s.name == parent)).flatten();
    let sprites: Vec<MapSprite> = sprites.into_iter().map(|(mut s, parent)| { s.sky = in_sky(s.origin); s.spin = spin_of(&parent); s }).collect();
    // (a beam reaches as far as its trace toward twice its length gets: CPointSpotlight::SpotlightCurrentPos; one that turns, all of it)
    let beams: Vec<MapBeam> = beams
        .into_iter()
        .map(|(mut b, parent)| {
            b.sky = in_sky(b.origin);
            b.spin = spin_of(&parent);
            let end = std::array::from_fn(|i| b.origin[i] + b.dir[i] * 2.0 * b.length);
            b.length *= 2.0 * if b.spin.is_none() { light.trace_brushes(b.origin, end) } else { 1.0 };
            b
        })
        .collect();
    let mut illum_of: HashMap<String, Option<[f32; 3]>> = HashMap::new();
    // (static props too: the game lights one without its own lighting origin there, CStaticProp's lighting origin; a boulder sunk in the
    // ground was lit from under it, black)
    for p in props.iter_mut().filter(|p| p.lighting_origin.is_none()) {
        let Some(at) = *illum_of.entry(p.model.clone()).or_insert_with(|| illum(&p.model)) else { continue };
        let rot = rotation(p.angles);
        let s = p.scale;
        p.lighting_origin = Some(std::array::from_fn(|i| p.origin[i] + (rot[i][0] * at[0] + rot[i][1] * at[1] + rot[i][2] * at[2]) * s));
    }
    let mut lit_at: HashMap<[i32; 3], ([[f32; 3]; 6], bool, Option<([f32; 3], [f32; 3])>)> = HashMap::new();
    for p in &mut props {
        // lit where the game lights it: its lighting origin when it has one, else a little up from its origin; a point in a wall (a
        // prop set into one: a vent, a sign) moves out of it first
        let up = [p.origin[0], p.origin[1], p.origin[2] + 16.0];
        let rot = rotation(p.angles);
        let fwd = [rot[0][0], rot[1][0], rot[2][0]];
        let left = [rot[0][1], rot[1][1], rot[2][1]];
        let at = p.lighting_origin.unwrap_or(up);
        let at = [at, up, [up[0], up[1], up[2] + 24.0]]
            .into_iter()
            .chain([fwd, left].into_iter().flat_map(|d| [1.0f32, -1.0].map(|s| [up[0] + d[0] * 20.0 * s, up[1] + d[1] * 20.0 * s, up[2] + d[2] * 20.0 * s])))
            .find(|q| light.solid_at(*q).is_none())
            .unwrap_or(at);
        let key = at.map(|v| (v / 8.0).round() as i32);
        let (ambient, sunlit, key_light) = *lit_at.entry(key).or_insert_with(|| {
            let l = light.light_at(at);
            (l.cube, light.sunlit(at), l.key)
        });
        p.ambient = ambient;
        p.sunlit = sunlit;
        p.key = key_light;
    }

    // the lightmap atlas: the faces' first light style, the plain (not bumped) samples
    let lit = |f: &Face| -> bool {
        f.lightofs >= 0 && f.lm_size[0] >= 0 && f.lm_size[1] >= 0 && texinfos.get(f.texinfo as usize).is_some_and(|t| t.flags & SURF_NOLIGHT == 0)
    };
    let luxels: usize = faces.iter().filter(|f| lit(f)).map(|f| ((f.lm_size[0] + 2) * (f.lm_size[1] + 2)) as usize).sum();
    let width = ((luxels as f32 * 1.2).sqrt().ceil() as u32).clamp(64, 8192).next_power_of_two();
    let mut atlas = Atlas { width, x: 0, y: 0, row: 0 };
    let mut placed: HashMap<usize, (u32, u32)> = HashMap::new();
    // (tallest first, so the rows waste little)
    let mut order: Vec<usize> = (0..faces.len()).filter(|&i| lit(&faces[i])).collect();
    order.sort_by_key(|&i| std::cmp::Reverse((faces[i].lm_size[1], faces[i].lm_size[0])));
    for i in order {
        let f = &faces[i];
        placed.insert(i, atlas.place(f.lm_size[0] as u32 + 1, f.lm_size[1] as u32 + 1));
    }
    let height = (atlas.y + atlas.row).max(1).next_power_of_two();
    // four pages, one above the other: the plain lightmap, then the three of the bump basis (copies of the plain one for a face without)
    let mut lightmap = vec![0u8; (width * height * 4 * LIGHTMAP_PAGES) as usize];
    for px in lightmap.chunks_exact_mut(4) {
        px[3] = 255;
    }
    let lighting_data = &lighting.data[..];
    for (&i, &(ax, ay)) in &placed {
        let f = &faces[i];
        let (w, h) = (f.lm_size[0] as u32 + 1, f.lm_size[1] as u32 + 1);
        let bumped = texinfos.get(f.texinfo as usize).is_some_and(|t| t.flags & SURF_BUMPLIGHT != 0);
        for page in 0..LIGHTMAP_PAGES {
            let from = if bumped { page } else { 0 };
            for y in 0..h {
                for x in 0..w {
                    let at = f.lightofs as usize + ((from * w * h + y * w + x) as usize) * 4;
                    let Some(s) = lighting_data.get(at..at + 4) else { continue };
                    let c3 = rgbe(s);
                    let o = (((page * height + ay + y) * width + ax + x) * 4) as usize;
                    for c in 0..3 {
                        let v = (c3[c] / LIGHTMAP_RANGE).clamp(0.0, 1.0).sqrt();
                        lightmap[o + c] = (v * 255.0 + 0.5) as u8;
                    }
                }
            }
        }
    }
    let lightmap_uv = |i: usize, f: &Face, t: &TexInfo, p: [f32; 3]| -> [f32; 2] {
        let Some(&(ax, ay)) = placed.get(&i) else { return [-1.0, -1.0] };
        let s = dot(p, [t.lightmap[0][0], t.lightmap[0][1], t.lightmap[0][2]]) + t.lightmap[0][3] - f.lm_mins[0] as f32;
        let u = dot(p, [t.lightmap[1][0], t.lightmap[1][1], t.lightmap[1][2]]) + t.lightmap[1][3] - f.lm_mins[1] as f32;
        [(ax as f32 + s + 0.5) / width as f32, (ay as f32 + u + 0.5) / height as f32]
    };

    // the doors and their triggers: a door opens as far as it is wide along its direction, less its lip (func_door's Spawn)
    let model_box = |n: usize| -> Option<([f32; 3], [f32; 3])> {
        let m = models.data.get(n * 48..n * 48 + 48)?;
        Some((vec3(m, 0), vec3(m, 12)))
    };
    let opened_by_trigger: Vec<&String> = trigger_ents.iter().flat_map(|t| t.2.iter()).collect();
    let mut doors = Vec::new();
    let mut door_of: HashMap<usize, usize> = HashMap::new();
    for (n, name, movedir, speed, lip, start_open, anims, sounds, origin) in &door_ents {
        let Some((lo, hi)) = model_box(*n) else { continue };
        let (p, y) = (movedir[0].to_radians(), movedir[1].to_radians());
        let dir = [p.cos() * y.cos(), p.cos() * y.sin(), -p.sin()];
        let size = sub(hi, lo);
        let distance = (dir[0].abs() * (size[0] - 2.0) + dir[1].abs() * (size[1] - 2.0) + dir[2].abs() * (size[2] - 2.0) - lip).max(0.0);
        // (outputs may name many doors at once: `door_middle_*`)
        let gate = !name.is_empty()
            && opened_elsewhere.iter().any(|t| name_matches(name, t))
            && !opened_by_trigger.iter().any(|t| name_matches(name, t));
        door_of.insert(*n, doors.len());
        let center = [(lo[0] + hi[0]) / 2.0 + origin[0], (lo[1] + hi[1]) / 2.0 + origin[1], (lo[2] + hi[2]) / 2.0 + origin[2]];
        let (wait, toggle, locked, touch, force_closed, obsolete_open, outputs) = door_extra.remove(n).unwrap_or_default();
        doors.push(MapDoor {
            name: name.clone(), dir, distance, speed: *speed, start_open: *start_open || gate, anims: anims.clone(), sounds: sounds.clone(), center, cycle: false, closed_at: 0.0, idle: false,
            linear: false, wait, toggle, locked, touch, force_closed, obsolete_open, opened_elsewhere: gate,
            min: [lo[0] + origin[0], lo[1] + origin[1], lo[2] + origin[2]], max: [hi[0] + origin[0], hi[1] + origin[1], hi[2] + origin[2]], outputs,
        });
    }
    for (n, name, movedir, speed, distance, start, cycle, sounds, origin) in &movers {
        let Some((lo, hi)) = model_box(*n) else { continue };
        let (p, y) = (movedir[0].to_radians(), movedir[1].to_radians());
        let dir = [p.cos() * y.cos(), p.cos() * y.sin(), -p.sin()];
        // (set going by another's Open: it starts moving out at once; else it stays where it starts)
        let opened = !name.is_empty() && opened_elsewhere.iter().any(|t| name_matches(name, t));
        let center = [(lo[0] + hi[0]) / 2.0 + origin[0], (lo[1] + hi[1]) / 2.0 + origin[1], (lo[2] + hi[2]) / 2.0 + origin[2]];
        door_of.insert(*n, doors.len());
        doors.push(MapDoor {
            name: name.clone(), dir, distance: *distance, speed: *speed, start_open: *start >= 1.0, anims: Vec::new(), sounds: sounds.clone(), center,
            cycle: *cycle && opened,
            closed_at: -distance * start,
            // (another's Open sends it to its far end at once: InputOpen's MoveTo(m_vecPosition2))
            idle: !opened,
            linear: true, wait: 0.0, toggle: false, locked: false, touch: false, force_closed: false, obsolete_open: false, opened_elsewhere: opened,
            min: [lo[0] + origin[0], lo[1] + origin[1], lo[2] + origin[2]], max: [hi[0] + origin[0], hi[1] + origin[1], hi[2] + origin[2]],
            outputs: door_extra.remove(n).map(|x| x.6).unwrap_or_default(),
        });
    }
    for (n, parent) in prop_parents {
        props[n].door = doors.iter().position(|d: &MapDoor| d.name == parent);
    }
    let triggers: Vec<MapTrigger> = trigger_ents
        .into_iter()
        .filter_map(|(n, origin, open, close)| {
            let (lo, hi) = model_box(n)?;
            let head = models.data.get(n * 48..n * 48 + 48).and_then(|m| i32_at(m, 36))?;
            let (name, outputs, filter, disabled, wait) = trigger_extra.remove(&n).unwrap_or_default();
            // (a filter it names: which teams pass it; one the viewer cannot tell lets players in)
            let teams = match &filter {
                None => [true, true],
                Some(f) => [2, 3].map(|team| filter_passes(&entities, f, team, 0).unwrap_or(true)),
            };
            Some(MapTrigger {
                min: [lo[0] + origin[0], lo[1] + origin[1], lo[2] + origin[2]], max: [hi[0] + origin[0], hi[1] + origin[1], hi[2] + origin[2]], open, close,
                name, brushes: light.model_brushes(head, origin), outputs, teams, disabled, wait,
            })
        })
        .collect();
    let regens: Vec<MapRegen> = regen_ents
        .into_iter()
        .filter_map(|(n, origin, team, model, disabled)| {
            let (lo, hi) = model_box(n)?;
            let head = models.data.get(n * 48..n * 48 + 48).and_then(|m| i32_at(m, 36))?;
            Some(MapRegen {
                min: [lo[0] + origin[0], lo[1] + origin[1], lo[2] + origin[2]],
                max: [hi[0] + origin[0], hi[1] + origin[1], hi[2] + origin[2]],
                brushes: light.model_brushes(head, origin),
                team, model, disabled,
            })
        })
        .collect();
    let hurts: Vec<MapHurt> = hurt_ents
        .into_iter()
        .filter_map(|(n, origin, damage, damage_type, damage_cap, doubling, no_force, filter)| {
            let (lo, hi) = model_box(n)?;
            let head = models.data.get(n * 48..n * 48 + 48).and_then(|m| i32_at(m, 36))?;
            // (a filter it names: which teams pass it; one the viewer does not know hurts nobody, not everybody)
            let teams = match &filter {
                None => [true, true],
                Some(name) => [2, 3].map(|team| filter_passes(&entities, name, team, 0).unwrap_or(false)),
            };
            if teams == [false, false] { return None; }
            Some(MapHurt {
                min: [lo[0] + origin[0], lo[1] + origin[1], lo[2] + origin[2]],
                max: [hi[0] + origin[0], hi[1] + origin[1], hi[2] + origin[2]],
                brushes: light.model_brushes(head, origin),
                damage, damage_type, damage_cap, doubling, no_force, teams,
            })
        })
        .collect();

    // the clusters each face of the world is in (the leaves that list it: LUMP_LEAFFACES; the game draws a face when one is visible)
    let mut face_clusters: Vec<Vec<u32>> = vec![Vec::new(); faces.len()];
    {
        let leaf_faces = bsp.lump(LUMP_LEAFFACES);
        let leaf_size = if u32_at(bsp.file, 4).unwrap_or(20) <= 19 { 56 } else { 32 };
        for l in bsp.lump(LUMP_LEAFS).data.chunks_exact(leaf_size) {
            let cluster = i16_at(l, 4).unwrap_or(-1);
            if cluster < 0 { continue; }
            let (first, n) = (u16_at(l, 20).unwrap_or(0) as usize, u16_at(l, 22).unwrap_or(0) as usize);
            for k in first..first + n {
                if let Some(f) = u16_at(&leaf_faces.data, k * 2).map(|f| f as usize).filter(|&f| f < faces.len()) {
                    if !face_clusters[f].contains(&(cluster as u32)) { face_clusters[f].push(cluster as u32); }
                }
            }
        }
    }
    let mut vis_groups: Vec<Vec<u32>> = Vec::new();
    let mut group_of: HashMap<Vec<u32>, u32> = HashMap::new();
    let mut intern = |mut c: Vec<u32>| -> u32 {
        c.sort_unstable();
        *group_of.entry(c.clone()).or_insert_with(|| { vis_groups.push(c); vis_groups.len() as u32 - 1 })
    };
    let face_group: Vec<u32> = face_clusters.into_iter().map(|c| if c.is_empty() { BY_BOX } else { intern(c) }).collect();
    // the faces of the shown models, by material
    let mut by_material: HashMap<(String, bool, Option<usize>, Option<[u8; 3]>, Option<usize>, Option<usize>, Option<usize>), MapMesh> = HashMap::new();
    // the displacements of the world, by face: the overlays on them follow their surface
    let mut disp_grids: HashMap<usize, DispGrid> = HashMap::new();
    let mut bounds = [f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN];
    for &(model, origin, angles, tint, fader) in &shown_models {
        let Some(m) = models.data.get(model * 48..model * 48 + 48) else { continue };
        let (first, count) = (i32_at(m, 40).unwrap_or(0).max(0) as usize, i32_at(m, 44).unwrap_or(0).max(0) as usize);
        let rotate = rotation(angles);
        let door = door_of.get(&model).copied();
        let spin = spin_models.iter().find(|(m, _)| *m == model).map(|(_, s)| *s);
        let window = window_models.get(&model).copied();
        let place = |p: [f32; 3]| -> [f32; 3] {
            let r = mul3(&rotate, p);
            [r[0] + origin[0], r[1] + origin[1], r[2] + origin[2]]
        };
        for i in first..(first + count).min(faces.len()) {
            let f = &faces[i];
            let Some(t) = texinfos.get(f.texinfo as usize) else { continue };
            if t.flags & (SURF_TRIGGER | SURF_NODRAW | SURF_HINT | SURF_SKIP) != 0 {
                continue;
            }
            // the sky's faces show the sky (as the game draws its sky brushes), whatever their material
            let sky_face = t.flags & (SURF_SKY | SURF_SKY2D) != 0;
            let Some((material, tw, th)) = (if sky_face { Some((SKY_MATERIAL.to_string(), 1.0, 1.0)) } else { texdata_of(t.texdata) }) else { continue };
            // (no filter by name: the tool materials that should not show have their faces flagged by the compiler from their
            // %compile keys, nodraw, trigger, skip, hint, sky, above; the others are drawn like any, toolsblack's black silhouettes of
            // the 3D skyboxes say)
            let water = t.flags & SURF_WARP != 0;
            // (a face of the 3D skybox, the world's or a brush entity's there: the point just in front of its middle, where it is placed, is
            // in the skybox's area)
            let sky = sky_area.is_some() && {
                let poly = face_vertices(f);
                !poly.is_empty() && {
                    let c = place(poly.iter().fold([0.0; 3], |a, v| [a[0] + v[0], a[1] + v[1], a[2] + v[2]]).map(|v| v / poly.len() as f32));
                    let pn = vec3(planes, f.plane * 20);
                    let n = mul3(&rotate, pn);
                    in_sky([c[0] + n[0] * 2.0, c[1] + n[1] * 2.0, c[2] + n[2] * 2.0])
                }
            };
            let mesh = by_material.entry((material.clone(), sky, door, tint, spin, window, fader)).or_insert_with(|| MapMesh { material: material.clone(), sky, door, tint: tint.map(linear_tint), spin, window, fader, ..Default::default() });
            // (the world's faces by the leaves they are in; a brush entity's always: the game draws those by the entity's box)
            mesh.marks.push((mesh.indices.len() as u32, if model == 0 && !sky && door.is_none() && spin.is_none() { face_group[i] } else { ALWAYS }));
            if !sky_face {
                mesh.tex_size = Some([tw, th]);
            }
            let uv = |p: [f32; 3]| -> [f32; 2] {
                [(dot(p, [t.texture[0][0], t.texture[0][1], t.texture[0][2]]) + t.texture[0][3]) / tw, (dot(p, [t.texture[1][0], t.texture[1][1], t.texture[1][2]]) + t.texture[1][3]) / th]
            };
            let corners = face_vertices(f);
            if corners.len() < 3 {
                continue;
            }
            // the front, from the winding (clockwise seen from the front): what the game culls by (its plane the fallback for a
            // degenerate polygon)
            let wound = corners.windows(2).skip(1).fold([0.0f32; 3], |acc, w| {
                let c = cross(sub(w[0], corners[0]), sub(w[1], corners[0]));
                [acc[0] - c[0], acc[1] - c[1], acc[2] - c[2]]
            });
            let plane_normal = vec3(planes, f.plane * 20);
            let front = if dot(wound, wound) > 1e-8 { normalize(wound) } else { plane_normal };
            let normal = mul3(&rotate, front);
            // the tangent frame, as the game makes it (TangentSpaceSurfaceSetup / TangentSpaceComputeBasis)
            let tangents = |n: [f32; 3]| -> ([f32; 3], [f32; 3]) {
                let sv = normalize(mul3(&rotate, [t.texture[0][0], t.texture[0][1], t.texture[0][2]]));
                let tv = normalize(mul3(&rotate, [t.texture[1][0], t.texture[1][1], t.texture[1][2]]));
                let negate = dot(normal, cross(sv, tv)) > 0.0;
                let mut ts = normalize(cross(n, tv));
                let tt = normalize(cross(ts, n));
                if negate {
                    ts = ts.map(|v| -v);
                }
                (ts, tt)
            };
            let base = (mesh.positions.len() / 3) as u32;
            if f.dispinfo >= 0 && !water {
                let Some(d) = dispinfo.get(f.dispinfo as usize * 176..f.dispinfo as usize * 176 + 176) else { continue };
                if corners.len() != 4 {
                    continue;
                }
                let start = vec3(d, 0);
                let first_vert = i32_at(d, 12).unwrap_or(0).max(0) as usize;
                let power = i32_at(d, 20).unwrap_or(2).clamp(1, 4) as u32;
                let n = (1usize << power) + 1;
                // the corners, from the one nearest the displacement's start
                let k = (0..4).min_by(|&a, &b| dot(sub(corners[a], start), sub(corners[a], start)).total_cmp(&dot(sub(corners[b], start), sub(corners[b], start)))).unwrap_or(0);
                let c: Vec<[f32; 3]> = (0..4).map(|j| corners[(k + j) % 4]).collect();
                // its lightmap lies over its grid, not by the texture's projection: lm_size + 1 luxels along the grid's x (from its start
                // corner toward the fourth) and y (toward the second) (stitched to its neighbours' at the shared edges)
                let lm_at = placed.get(&i).copied();
                let mut grid = Vec::with_capacity(n * n);
                for y in 0..n {
                    let ty = y as f32 / (n - 1) as f32;
                    let left = lerp3(c[0], c[1], ty);
                    let right = lerp3(c[3], c[2], ty);
                    for x in 0..n {
                        let tx = x as f32 / (n - 1) as f32;
                        let flat = lerp3(left, right, tx);
                        let dv = dispverts.get((first_vert + y * n + x) * 20..(first_vert + y * n + x) * 20 + 20);
                        let (offset, dist, alpha) = dv.map_or(([0.0; 3], 0.0, 0.0), |v| (vec3(v, 0), f32_at(v, 12).unwrap_or(0.0), f32_at(v, 16).unwrap_or(0.0)));
                        let p = [flat[0] + offset[0] * dist, flat[1] + offset[1] * dist, flat[2] + offset[2] * dist];
                        let tuv = uv(flat);
                        let luv = lm_at.map_or([-1.0, -1.0], |(ax, ay)| {
                            [(ax as f32 + 0.5 + tx * f.lm_size[0] as f32) / width as f32, (ay as f32 + 0.5 + ty * f.lm_size[1] as f32) / height as f32]
                        });
                        grid.push((place(p), tuv, luv, alpha / 255.0));
                    }
                }
                let mut normals = vec![[0.0f32; 3]; n * n];
                for y in 0..n - 1 {
                    for x in 0..n - 1 {
                        let (a, b, c2, d2) = (y * n + x, (y + 1) * n + x, (y + 1) * n + x + 1, y * n + x + 1);
                        // alternate the diagonal, as the game does
                        let tris = if (x + y) % 2 == 0 { [[a, b, c2], [a, c2, d2]] } else { [[a, b, d2], [b, c2, d2]] };
                        for tri in tris {
                            let nn = cross(sub(grid[tri[1]].0, grid[tri[0]].0), sub(grid[tri[2]].0, grid[tri[0]].0));
                            for &v in &tri {
                                normals[v] = [normals[v][0] + nn[0], normals[v][1] + nn[1], normals[v][2] + nn[2]];
                            }
                            mesh.indices.extend(tri.iter().map(|&v| base + v as u32));
                        }
                    }
                }
                // the winding follows the face's normal
                let flip = {
                    let s: [f32; 3] = normals.iter().fold([0.0; 3], |acc, v| [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]]);
                    dot(s, normal) < 0.0
                };
                if flip {
                    let from = mesh.indices.len() - (n - 1) * (n - 1) * 6;
                    for tri in mesh.indices[from..].chunks_exact_mut(3) {
                        tri.swap(1, 2);
                    }
                }
                if model == 0 {
                    let up = |v: [f32; 3]| if flip { normalize(v).map(|x| -x) } else { normalize(v) };
                    disp_grids.insert(i, DispGrid {
                        corners: [c[0], c[1], c[2], c[3]],
                        n,
                        positions: grid.iter().map(|g| g.0).collect(),
                        lightmap: grid.iter().map(|g| g.2).collect(),
                        normals: normals.iter().map(|&v| up(v)).collect(),
                    });
                }
                for (j, (p, tuv, luv, alpha)) in grid.into_iter().enumerate() {
                    let nn = normalize(normals[j]);
                    let nn = if flip { [-nn[0], -nn[1], -nn[2]] } else { nn };
                    mesh.positions.extend_from_slice(&p);
                    mesh.normals.extend_from_slice(&nn);
                    mesh.uvs.extend_from_slice(&tuv);
                    mesh.lightmap_uvs.extend_from_slice(&luv);
                    mesh.blend.push(alpha);
                    let (ts, tt) = tangents(nn);
                    mesh.tangents_s.extend_from_slice(&ts);
                    mesh.tangents_t.extend_from_slice(&tt);
                    if !sky {
                        grow(&mut bounds, p);
                    }
                }
            } else {
                for &p in &corners {
                    let at = place(p);
                    mesh.positions.extend_from_slice(&at);
                    mesh.normals.extend_from_slice(&normal);
                    mesh.uvs.extend_from_slice(&uv(p));
                    mesh.lightmap_uvs.extend_from_slice(&lightmap_uv(i, f, t, p));
                    mesh.blend.push(-1.0);
                    let (ts, tt) = tangents(normal);
                    mesh.tangents_s.extend_from_slice(&ts);
                    mesh.tangents_t.extend_from_slice(&tt);
                    if !sky {
                        grow(&mut bounds, at);
                    }
                }
                // a convex polygon, wound clockwise seen from its front (the game's way): a fan, turned to counter-clockwise
                for k in 1..corners.len() as u32 - 1 {
                    mesh.indices.extend_from_slice(&[base, base + k + 1, base + k]);
                }
            }
        }
    }
    // the overlays (posters, signs, stripes on floors: info_overlay, compiled into the map): their quads, a hair off the surface, lit
    // by the lightmap of the face they lie on
    let overlays = bsp.lump(LUMP_OVERLAYS);
    // (one on a face of a brush entity drawn with a render alpha fades with it: the engine draws a brush model's overlays with it)
    let mut face_fader: HashMap<usize, usize> = HashMap::new();
    for &(model, _, _, _, fader) in &shown_models {
        let (Some(fader), Some(m)) = (fader, models.data.get(model * 48..model * 48 + 48)) else { continue };
        let (first, count) = (i32_at(m, 40).unwrap_or(0).max(0) as usize, i32_at(m, 44).unwrap_or(0).max(0) as usize);
        for i in first..first + count { face_fader.insert(i, fader); }
    }
    for o in overlays.data.chunks_exact(352) {
        let texinfo = i16_at(o, 4).unwrap_or(-1);
        let Some(t) = texinfos.get(texinfo.max(0) as usize).filter(|_| texinfo >= 0) else { continue };
        let Some((material, _, _)) = texdata_of(t.texdata) else { continue };
        let face = i32_at(o, 8).unwrap_or(-1);
        let u = [f32_at(o, 264).unwrap_or(0.0), f32_at(o, 268).unwrap_or(1.0)];
        let v = [f32_at(o, 272).unwrap_or(0.0), f32_at(o, 276).unwrap_or(1.0)];
        let pts: Vec<[f32; 3]> = (0..4).map(|k| vec3(o, 280 + k * 12)).collect();
        let origin = vec3(o, 328);
        let normal = normalize(vec3(o, 340));
        let sky = in_sky(origin);
        // the basis: U from the points' third components, V = normal x U, turned round when the fourth point's third component is 1
        // (vbsp's packing, overlay.cpp: set when the mapper's basis was left-handed, normal x U against V; else the overlay is mirrored)
        let bu = normalize([pts[0][2], pts[1][2], pts[2][2]]);
        let bv = cross(normal, bu);
        let bv = if pts[3][2] == 1.0 { bv.map(|c| -c) } else { bv };
        let corners: Vec<[f32; 3]> = pts.iter().map(|q| {
            let p = [origin[0] + bu[0] * q[0] + bv[0] * q[1], origin[1] + bu[1] * q[0] + bv[1] * q[1], origin[2] + bu[2] * q[0] + bv[2] * q[1]];
            [p[0] + normal[0] * 0.25, p[1] + normal[1] * 0.25, p[2] + normal[2] * 0.25]
        }).collect();
        let uvs = [[u[0], v[0]], [u[0], v[1]], [u[1], v[1]], [u[1], v[0]]];
        let fader = usize::try_from(face).ok().and_then(|f| face_fader.get(&f).copied());
        let mesh = by_material.entry((format!("{OVERLAY_PREFIX}{material}"), sky, None, None, None, None, fader)).or_insert_with(|| MapMesh { material: format!("{OVERLAY_PREFIX}{material}"), sky, fader, ..Default::default() });
        mesh.marks.push((mesh.indices.len() as u32, if sky { ALWAYS } else { BY_BOX }));
        let ts = bu;
        let tt = bv.map(|c| -c);
        // wound to face along the normal
        let n = cross(sub(corners[1], corners[0]), sub(corners[2], corners[0]));
        let along = dot(n, normal) >= 0.0;
        // the faces it lies on (as many as 64: a long stripe crosses several): each piece of it on a face, lit by that face's lightmap
        let count = (u16_at(o, 6).unwrap_or(0) & 0x3fff).min(64) as usize;
        let on: Vec<usize> = (0..count).filter_map(|k| i32_at(o, 8 + k * 4)).filter(|&f| f >= 0 && (f as usize) < faces.len()).map(|f| f as usize).collect();
        let quad: Vec<([f32; 3], [f32; 2])> = corners.iter().copied().zip(uvs).collect();
        let mut pieces: Vec<(Vec<([f32; 3], [f32; 2])>, Option<usize>)> = Vec::new();
        if on.len() <= 1 {
            pieces.push((quad.clone(), on.first().copied().or((face >= 0).then_some(face as usize))));
        } else {
            for &fi in &on {
                let poly = face_vertices(&faces[fi]);
                if poly.len() < 3 {
                    continue;
                }
                let c = poly.iter().fold([0.0; 3], |a, v| [a[0] + v[0], a[1] + v[1], a[2] + v[2]]).map(|v| v / poly.len() as f32);
                // the face's edges, each a plane the piece must be inside of (toward the face's middle)
                let mut piece = quad.clone();
                for k in 0..poly.len() {
                    let (a, b) = (poly[k], poly[(k + 1) % poly.len()]);
                    let mut en = cross(sub(b, a), normal);
                    if dot(en, sub(c, a)) < 0.0 {
                        en = en.map(|x| -x);
                    }
                    let side = |p: [f32; 3]| dot(en, sub(p, a));
                    let mut out = Vec::new();
                    for j in 0..piece.len() {
                        let (p, q) = (piece[j], piece[(j + 1) % piece.len()]);
                        let (dp, dq) = (side(p.0), side(q.0));
                        if dp >= 0.0 {
                            out.push(p);
                        }
                        if (dp >= 0.0) != (dq >= 0.0) {
                            let t = dp / (dp - dq);
                            out.push(([p.0[0] + (q.0[0] - p.0[0]) * t, p.0[1] + (q.0[1] - p.0[1]) * t, p.0[2] + (q.0[2] - p.0[2]) * t], [p.1[0] + (q.1[0] - p.1[0]) * t, p.1[1] + (q.1[1] - p.1[1]) * t]));
                        }
                    }
                    piece = out;
                    if piece.len() < 3 {
                        break;
                    }
                }
                if piece.len() >= 3 {
                    pieces.push((piece, Some(fi)));
                }
            }
        }
        for (piece, fi) in pieces {
            // on a displacement: laid over its triangles (as the game clips an overlay to a displacement's surface)
            if let Some(g) = fi.and_then(|fi| disp_grids.get(&fi)) {
                for tri in g.drape(&piece, normal) {
                    let base = (mesh.positions.len() / 3) as u32;
                    let n = normalize(cross(sub(tri[1].0, tri[0].0), sub(tri[2].0, tri[0].0)));
                    let up = tri.iter().fold([0.0; 3], |a, v| [a[0] + v.3[0], a[1] + v.3[1], a[2] + v.3[2]]);
                    for (p, uv, luv, vn) in &tri {
                        // (a little off the surface, along it)
                        mesh.positions.extend_from_slice(&[p[0] + vn[0] * 0.5, p[1] + vn[1] * 0.5, p[2] + vn[2] * 0.5]);
                        mesh.normals.extend_from_slice(vn);
                        mesh.uvs.extend_from_slice(uv);
                        mesh.lightmap_uvs.extend_from_slice(luv);
                        mesh.blend.push(-1.0);
                        mesh.tangents_s.extend_from_slice(&ts);
                        mesh.tangents_t.extend_from_slice(&tt);
                    }
                    // wound counter-clockwise seen from above the surface
                    if dot(n, up) >= 0.0 {
                        mesh.indices.extend_from_slice(&[base, base + 1, base + 2]);
                    } else {
                        mesh.indices.extend_from_slice(&[base, base + 2, base + 1]);
                    }
                }
                continue;
            }
            let lit = fi.and_then(|fi| faces.get(fi).and_then(|f| texinfos.get(f.texinfo as usize).map(|ft| (fi, f, ft))));
            // on its face's plane, along its normal, as the engine projects an overlay (its origin may be well off the surface)
            let plane = lit.map(|(_, f, _)| (vec3(planes, f.plane * 20), f32_at(planes, f.plane * 20 + 12).unwrap_or(0.0)));
            let piece: Vec<([f32; 3], [f32; 2])> = piece
                .into_iter()
                .map(|(p, uv)| {
                    let Some((pn, pd)) = plane else { return (p, uv) };
                    let along_n = dot(pn, normal);
                    if along_n.abs() < 1e-3 {
                        return (p, uv);
                    }
                    // (a little off it along its normal, as the corners were)
                    let t = (dot(pn, p) - pd) / along_n - 0.25;
                    ([p[0] - normal[0] * t, p[1] - normal[1] * t, p[2] - normal[2] * t], uv)
                })
                .collect();
            let base = (mesh.positions.len() / 3) as u32;
            for (p, uv) in &piece {
                mesh.positions.extend_from_slice(p);
                mesh.normals.extend_from_slice(&normal);
                mesh.uvs.extend_from_slice(uv);
                mesh.lightmap_uvs.extend_from_slice(&lit.map_or([-1.0, -1.0], |(fi, f, ft)| lightmap_uv(fi, f, ft, *p)));
                mesh.blend.push(-1.0);
                mesh.tangents_s.extend_from_slice(&ts);
                mesh.tangents_t.extend_from_slice(&tt);
            }
            for k in 1..piece.len() as u32 - 1 {
                if along {
                    mesh.indices.extend_from_slice(&[base, base + k, base + k + 1]);
                } else {
                    mesh.indices.extend_from_slice(&[base, base + k + 1, base + k]);
                }
            }
        }
    }
    let mut meshes: Vec<MapMesh> = by_material.into_values().filter(|m| !m.indices.is_empty()).collect();
    // each mesh's triangles by visibility group: a face found by the box of its vertices (a displacement, which the leaves do not list;
    // an overlay) gets the clusters of the leaves that box reaches
    for m in &mut meshes {
        let marks = std::mem::take(&mut m.marks);
        if marks.iter().all(|&(_, g)| g == ALWAYS) { continue; }
        let mut runs: Vec<(u32, u32, u32)> = Vec::new();
        for (k, &(start, g)) in marks.iter().enumerate() {
            let end = marks.get(k + 1).map_or(m.indices.len() as u32, |n| n.0);
            if end <= start { continue; }
            let g = if g == BY_BOX {
                let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]);
                for &v in &m.indices[start as usize..end as usize] {
                    for a in 0..3 { let x = m.positions[v as usize * 3 + a]; lo[a] = lo[a].min(x); hi[a] = hi[a].max(x); }
                }
                let c = light.clusters_in_box([lo[0] - 1.0, lo[1] - 1.0, lo[2] - 1.0], [hi[0] + 1.0, hi[1] + 1.0, hi[2] + 1.0]);
                if c.is_empty() { ALWAYS } else { intern(c) }
            } else { g };
            runs.push((g, start, end));
        }
        runs.sort_by_key(|r| r.0);
        let mut indices = Vec::with_capacity(m.indices.len());
        for &(g, start, end) in &runs {
            let at = indices.len() as u32;
            indices.extend_from_slice(&m.indices[start as usize..end as usize]);
            match m.vis_runs.last_mut() {
                Some(last) if last[2] == g && last[0] + last[1] == at => last[1] += end - start,
                _ => m.vis_runs.push([at, end - start, g]),
            }
        }
        m.indices = indices;
    }
    meshes.sort_by(|a, b| (a.sky, &a.material).cmp(&(b.sky, &b.material)));
    if bounds[0] > bounds[3] {
        bounds = [0.0; 6];
    }
    let cubemaps = bsp.lump(LUMP_CUBEMAPS).data.chunks_exact(16).map(|c| [i32_at(c, 0).unwrap_or(0), i32_at(c, 4).unwrap_or(0), i32_at(c, 8).unwrap_or(0)]).collect();
    // shadow_control: its angles (the default 80 30 0 without one), colour (64 64 64) and distance (75)
    let control = entities.iter().find(|e| e.get("classname").is_some_and(|c| c == "shadow_control"));
    let number3 = |s: Option<&String>| -> Option<[f32; 3]> {
        let v: Vec<f32> = s?.split_whitespace().filter_map(|x| x.parse().ok()).collect();
        (v.len() >= 3).then(|| [v[0], v[1], v[2]])
    };
    let shadow = if control.and_then(|c| c.get("disableallshadows")).is_some_and(|d| d.trim() == "1") {
        None
    } else {
        let [pitch, yaw, _] = number3(control.and_then(|c| c.get("angles"))).unwrap_or([80.0, 30.0, 0.0]);
        let (p, y) = (pitch.to_radians(), yaw.to_radians());
        let color = number3(control.and_then(|c| c.get("color"))).unwrap_or([64.0, 64.0, 64.0]).map(|c| (c / 255.0).clamp(0.0, 1.0));
        let distance = control.and_then(|c| c.get("distance")).and_then(|d| d.trim().parse().ok()).filter(|d: &f32| *d > 0.0).unwrap_or(75.0);
        Some(MapShadow { dir: [p.cos() * y.cos(), p.cos() * y.sin(), -p.sin()], color, distance })
    };
    let water = light.water_brushes();
    if spawns.is_empty() {
        // (the survivors' positions when it has them: Left 4 Dead 2 starts its players there, not at info_player_start)
        let survivors = other_starts.iter().any(|(s, _)| *s);
        spawns.extend(other_starts.into_iter().filter(|(s, _)| *s == survivors).map(|(_, sp)| sp));
    }
    Ok(Map { meshes, props, spawns, lightmap_width: width, lightmap_height: height, lightmap, sky, bounds, sun, light, exposure_min, exposure_max, cubemaps, shadow, sky_camera, fog: fog_start.and_then(|i| fog_controllers[i].1), fog_controllers, fog_start, doors, triggers, hurts, regens, water, spins, faders, sprites, beams, vis_groups, windows, relays, autos })
}

/// An area portal window (func_areaportalwindow): its portal's key; the box of its picture (its target brush, which it draws in place of
/// it), what the viewer's distance is measured to (CollisionProp()->CalcDistanceFromPoint); FadeStartDist and FadeDist, between which the
/// picture goes from TranslucencyLimit to opaque (C_FuncAreaPortalWindow::GetDistanceBlend); past FadeDist (and 10 more) the portal shuts
/// (CFuncAreaPortalWindow::IsWindowOpen).
#[derive(Clone, Debug)]
pub struct MapWindow {
    pub key: u32,
    pub mins: [f32; 3],
    pub maxs: [f32; 3],
    pub fade_start: f32,
    pub fade_dist: f32,
    pub limit: f32,
}

/// A displacement of the world: its flat quad (from the corner its grid starts at: the grid's y runs toward the second, x toward the
/// fourth) and its grid (n x n, row by row): where each point is, its lightmap position and its normal.
struct DispGrid {
    corners: [[f32; 3]; 4],
    n: usize,
    positions: Vec<[f32; 3]>,
    lightmap: Vec<[f32; 2]>,
    normals: Vec<[f32; 3]>,
}

/// A vertex of an overlay laid over a displacement: where it is, its overlay uv, its lightmap uv, its normal.
type DrapedVertex = ([f32; 3], [f32; 2], [f32; 2], [f32; 3]);

impl DispGrid {
    /// Where a point over the flat quad is in its grid (x, y in 0..1), seen along a direction (the overlay's normal: the game projects
    /// an overlay onto a sloped face along it, not across the face): the bilinear quad's parameters, by a few Newton steps.
    fn param(&self, p: [f32; 3], along: [f32; 3]) -> [f32; 2] {
        // (vectors with their part along the direction taken out)
        let flat = |v: [f32; 3]| { let d = dot(v, along); [v[0] - along[0] * d, v[1] - along[1] * d, v[2] - along[2] * d] };
        let [c0, c1, c2, c3] = self.corners;
        let at = |x: f32, y: f32| lerp3(lerp3(c0, c1, y), lerp3(c3, c2, y), x);
        let (mut x, mut y) = (0.5f32, 0.5f32);
        for _ in 0..8 {
            let e = flat(sub(at(x, y), p));
            // d/dx and d/dy of the quad
            let dx = flat(sub(lerp3(c3, c2, y), lerp3(c0, c1, y)));
            let dy = flat(sub(lerp3(c1, c2, x), lerp3(c0, c3, x)));
            // least squares: [dx dy] [ix iy] = -e (seen along the direction)
            let (a, b, c) = (dot(dx, dx), dot(dx, dy), dot(dy, dy));
            let (r0, r1) = (-dot(dx, e), -dot(dy, e));
            let det = a * c - b * b;
            if det.abs() < 1e-9 {
                break;
            }
            x += (r0 * c - r1 * b) / det;
            y += (a * r1 - b * r0) / det;
        }
        [x, y]
    }

    /// An overlay's piece (a convex polygon with its uv, over the flat quad) laid over the displacement's triangles: the triangles of it.
    fn drape(&self, piece: &[([f32; 3], [f32; 2])], along: [f32; 3]) -> Vec<[DrapedVertex; 3]> {
        let n = self.n;
        let m = (n - 1) as f32;
        // the piece in the grid's space, with its uv
        let poly: Vec<([f32; 2], [f32; 2])> = piece.iter().map(|(p, uv)| (self.param(*p, along), *uv)).collect();
        let (mut lo, mut hi) = ([f32::MAX; 2], [f32::MIN; 2]);
        for (q, _) in &poly {
            for k in 0..2 {
                lo[k] = lo[k].min(q[k]);
                hi[k] = hi[k].max(q[k]);
            }
        }
        let cell = |v: f32| ((v * m).floor().max(0.0) as usize).min(n - 2);
        let mut out = Vec::new();
        for gy in cell(lo[1])..=cell(hi[1]) {
            for gx in cell(lo[0])..=cell(hi[0]) {
                let (a, b, c2, d2) = (gy * n + gx, (gy + 1) * n + gx, (gy + 1) * n + gx + 1, gy * n + gx + 1);
                let tris = if (gx + gy) % 2 == 0 { [[a, b, c2], [a, c2, d2]] } else { [[a, b, d2], [b, c2, d2]] };
                for tri in tris {
                    let gp = tri.map(|k| [(k % n) as f32 / m, (k / n) as f32 / m]);
                    // the piece clipped to the triangle (its three edges, toward its third corner)
                    let mut clipped = poly.clone();
                    for e in 0..3 {
                        let (p0, p1, p2) = (gp[e], gp[(e + 1) % 3], gp[(e + 2) % 3]);
                        let edge = |q: [f32; 2]| (p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0]);
                        let inside = edge(p2).signum();
                        let side = |q: [f32; 2]| edge(q) * inside;
                        let mut next = Vec::new();
                        for j in 0..clipped.len() {
                            let (pa, pb) = (clipped[j], clipped[(j + 1) % clipped.len()]);
                            let (da, db) = (side(pa.0), side(pb.0));
                            if da >= 0.0 {
                                next.push(pa);
                            }
                            if (da >= 0.0) != (db >= 0.0) {
                                let t = da / (da - db);
                                let l2 = |u: [f32; 2], v: [f32; 2]| [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
                                next.push((l2(pa.0, pb.0), l2(pa.1, pb.1)));
                            }
                        }
                        clipped = next;
                        if clipped.len() < 3 {
                            break;
                        }
                    }
                    if clipped.len() < 3 {
                        continue;
                    }
                    // each vertex on the displaced triangle: by its barycentric weights there
                    let det = (gp[1][1] - gp[2][1]) * (gp[0][0] - gp[2][0]) + (gp[2][0] - gp[1][0]) * (gp[0][1] - gp[2][1]);
                    if det.abs() < 1e-12 {
                        continue;
                    }
                    let vert = |(q, uv): ([f32; 2], [f32; 2])| -> DrapedVertex {
                        let w0 = ((gp[1][1] - gp[2][1]) * (q[0] - gp[2][0]) + (gp[2][0] - gp[1][0]) * (q[1] - gp[2][1])) / det;
                        let w1 = ((gp[2][1] - gp[0][1]) * (q[0] - gp[2][0]) + (gp[0][0] - gp[2][0]) * (q[1] - gp[2][1])) / det;
                        let w = [w0, w1, 1.0 - w0 - w1];
                        let mix3 = |v: &[[f32; 3]]| -> [f32; 3] {
                            let mut o = [0.0; 3];
                            for (k, &idx) in tri.iter().enumerate() {
                                for c in 0..3 {
                                    o[c] += v[idx][c] * w[k];
                                }
                            }
                            o
                        };
                        let mut l = [0.0; 2];
                        for (k, &idx) in tri.iter().enumerate() {
                            l[0] += self.lightmap[idx][0] * w[k];
                            l[1] += self.lightmap[idx][1] * w[k];
                        }
                        (mix3(&self.positions), uv, l, normalize(mix3(&self.normals)))
                    };
                    let vs: Vec<DrapedVertex> = clipped.into_iter().map(vert).collect();
                    for k in 1..vs.len() - 1 {
                        out.push([vs[0], vs[k], vs[k + 1]]);
                    }
                }
            }
        }
        out
    }
}

fn grow(b: &mut [f32; 6], p: [f32; 3]) {
    for i in 0..3 {
        b[i] = b[i].min(p[i]);
        b[i + 3] = b[i + 3].max(p[i]);
    }
}

/// The material name the sky's faces are grouped under (no such material exists: they show the sky).
pub const SKY_MATERIAL: &str = "__sky__";
/// What an overlay's material name starts with in the meshes (`overlay:decals/stripes`): drawn over the surface it lies on.
pub const OVERLAY_PREFIX: &str = "overlay:";

/// The brush entities whose faces are drawn (doors, walls, glass ...); triggers, clips and the like are not.
const BRUSH_SHOWN: &[&str] = &[
    "func_brush", "func_door", "func_door_rotating", "func_wall", "func_wall_toggle", "func_illusionary", "func_breakable", "func_breakable_surf",
    "func_movelinear", "func_rotating", "func_tracktrain", "func_lod", "func_button", "func_physbox", "func_reflective_glass", "func_water_analog",
    "func_tanktrain", "func_conveyor", "func_detail_blocker", "func_croc", "func_capturezone_visualizer",
];

/// The entities whose model is drawn.
const PROP_SHOWN: &[&str] = &[
    "prop_dynamic", "prop_dynamic_override", "prop_physics", "prop_physics_override", "prop_physics_multiplayer", "prop_dynamic_ornament",
    "prop_static", "item_healthkit_full", "item_healthkit_medium", "item_healthkit_small", "item_ammopack_full", "item_ammopack_medium",
    "item_ammopack_small", "item_healthammokit", "team_control_point", "item_teamflag", "monster_resource",
];

/// The rotation a set of game angles (pitch, yaw, roll in degrees) makes, as rows.
fn rotation(a: [f32; 3]) -> [[f32; 3]; 3] {
    let (p, y, r) = (a[0].to_radians(), a[1].to_radians(), a[2].to_radians());
    let (sp, cp, sy, cy, sr, cr) = (p.sin(), p.cos(), y.sin(), y.cos(), r.sin(), r.cos());
    // AngleMatrix (mathlib): columns are forward, left, up
    [
        [cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy],
        [cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy],
        [-sp, sr * cp, cr * cp],
    ]
}

fn mul3(m: &[[f32; 3]; 3], v: [f32; 3]) -> [f32; 3] {
    [dot(m[0], v), dot(m[1], v), dot(m[2], v)]
}

fn parse3(s: &str) -> [f32; 3] {
    let mut out = [0.0; 3];
    for (o, v) in out.iter_mut().zip(s.split_whitespace()) {
        *o = v.parse().unwrap_or(0.0);
    }
    out
}

/// The entities lump: `{ "key" "value" ... }` blocks.
/// A map's entities (keys in lower case; a key given more than once has its values joined by new lines).
pub fn entities(file: &[u8]) -> Result<Vec<HashMap<String, String>>> {
    let bsp = Bsp::new(file)?;
    let lump = bsp.lump(LUMP_ENTITIES);
    Ok(parse_entities(&String::from_utf8_lossy(&lump.data)))
}

fn parse_entities(text: &str) -> Vec<HashMap<String, String>> {
    let mut out = Vec::new();
    let mut current: Option<HashMap<String, String>> = None;
    let mut chars = text.chars().peekable();
    let mut pending: Option<String> = None;
    while let Some(c) = chars.next() {
        match c {
            '{' => current = Some(HashMap::new()),
            '}' => {
                if let Some(e) = current.take() { out.push(e); }
                pending = None;
            }
            '"' => {
                let mut s = String::new();
                for c in chars.by_ref() {
                    if c == '"' { break; }
                    s.push(c);
                }
                if let Some(e) = current.as_mut() {
                    match pending.take() {
                        // (a key given more than once, the outputs: all of its values, one per line)
                        Some(k) => {
                            e.entry(k.to_ascii_lowercase()).and_modify(|v: &mut String| { v.push('\n'); v.push_str(&s); }).or_insert(s);
                        }
                        None => pending = Some(s),
                    }
                }
            }
            _ => {}
        }
    }
    out
}

/// The static props of the game lump `sprp`.
fn static_props(bsp: &Bsp) -> Vec<MapProp> {
    let game = bsp.lump(LUMP_GAME_LUMP);
    let g = &game.data[..];
    let mut out = Vec::new();
    let Some(count) = i32_at(g, 0) else { return out };
    for i in 0..count.max(0) as usize {
        let h = 4 + i * 16;
        let (Some(id), Some(flags), Some(version), Some(ofs), Some(len)) = (u32_at(g, h), u16_at(g, h + 4), u16_at(g, h + 6), i32_at(g, h + 8), i32_at(g, h + 12)) else { break };
        if id != u32::from_be_bytes(*b"sprp") {
            continue;
        }
        // (offsets are from the start of the file)
        let Some(raw) = bsp.file.get(ofs.max(0) as usize..(ofs.max(0) + len.max(0)) as usize) else { continue };
        let data = if flags & 1 != 0 || raw.starts_with(b"LZMA") { std::borrow::Cow::Owned(lzma(raw).unwrap_or_default()) } else { std::borrow::Cow::Borrowed(raw) };
        let d = &data[..];
        let Some(names) = i32_at(d, 0) else { continue };
        let names: Vec<String> = (0..names.max(0) as usize)
            .filter_map(|k| d.get(4 + k * 128..4 + k * 128 + 128))
            .map(|n| String::from_utf8_lossy(&n[..n.iter().position(|&b| b == 0).unwrap_or(128)]).replace('\\', "/").to_ascii_lowercase())
            .collect();
        let mut at = 4 + names.len() * 128;
        let leaves = i32_at(d, at).unwrap_or(0).max(0) as usize;
        let leaf_list: Vec<u16> = (0..leaves).filter_map(|k| u16_at(d, at + 4 + k * 2)).collect();
        at += 4 + leaves * 2;
        let props = i32_at(d, at).unwrap_or(0).max(0) as usize;
        at += 4;
        if props == 0 {
            continue;
        }
        let stride = (d.len() - at) / props;
        if stride < 56 {
            continue;
        }
        for k in 0..props {
            let p = &d[at + k * stride..at + (k + 1) * stride];
            let Some(model) = names.get(u16_at(p, 24).unwrap_or(0) as usize) else { continue };
            // version 11 ends with a uniform scale
            let scale = if version >= 11 { f32_at(p, stride - 4).filter(|s| *s > 0.0 && s.is_finite()).unwrap_or(1.0) } else { 1.0 };
            // its flags: a byte after m_Solid, but in version 10 as Source 2013 writes it (TF2, 72 bytes) a u32 after the DX levels, the
            // byte being padding (gamebspfile.h StaticPropLump_t)
            let flags = if version == 10 && stride == 72 { u32_at(p, 64).unwrap_or(0) } else { p[31] as u32 };
            out.push(MapProp { static_index: Some(k as u32), model: model.clone(), origin: vec3(p, 0), angles: vec3(p, 12), skin: i32_at(p, 32).unwrap_or(0), scale, ambient: [[0.0; 3]; 6], sunlit: false, key: None, door: None, name: None,
                // (flag 2: STATIC_PROP_USE_LIGHTING_ORIGIN)
                lighting_origin: (flags & 2 != 0).then(|| vec3(p, 44)), animation: None, sky: false, solid: p[30], tint: None, physics: false,
                leaves: { let (first, n) = (u16_at(p, 26).unwrap_or(0) as usize, u16_at(p, 28).unwrap_or(0) as usize); leaf_list.get(first..first + n).map(<[u16]>::to_vec).unwrap_or_default() },
                // (m_FadeMinDist, m_FadeMaxDist: after the skin in every version)
                fade: fade_range(f32_at(p, 36).unwrap_or(0.0), f32_at(p, 40).unwrap_or(0.0)), kit: None });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_trigger_hurts_filter_spares_the_teams_it_does_not_pass() {
        let e = parse_entities(concat!(
            "{\n\"classname\" \"filter_activator_tfteam\"\n\"targetname\" \"red_only\"\n\"TeamNum\" \"2\"\n}\n",
            "{\n\"classname\" \"filter_activator_tfteam\"\n\"targetname\" \"not_blu\"\n\"TeamNum\" \"3\"\n\"Negated\" \"1\"\n}\n",
            "{\n\"classname\" \"filter_multi\"\n\"targetname\" \"either\"\n\"filtertype\" \"1\"\n\"Filter01\" \"red_only\"\n\"Filter02\" \"blu\"\n}\n",
            "{\n\"classname\" \"filter_activator_tfteam\"\n\"targetname\" \"blu\"\n\"TeamNum\" \"3\"\n}\n",
            "{\n\"classname\" \"filter_activator_name\"\n\"targetname\" \"by_name\"\n\"filtername\" \"bob\"\n}\n",
        ));
        assert_eq!([2, 3].map(|t| filter_passes(&e, "red_only", t, 0)), [Some(true), Some(false)]);
        assert_eq!([2, 3].map(|t| filter_passes(&e, "not_blu", t, 0)), [Some(true), Some(false)]);
        assert_eq!([2, 3].map(|t| filter_passes(&e, "either", t, 0)), [Some(true), Some(true)]);
        assert_eq!(filter_passes(&e, "by_name", 2, 0), None);
        assert_eq!(filter_passes(&e, "missing", 2, 0), None);
    }

    #[test]
    fn left_4_dead_2s_lump_order_is_read_too() {
        // a header with lump 0 at 2000 (100 bytes) and lump 40 at 3000 (50 bytes), in Source's order and in Left 4 Dead 2's
        let head = |l4d2: bool| {
            let mut h = b"VBSP".to_vec();
            h.extend_from_slice(&21u32.to_le_bytes());
            h.resize(8 + 64 * 16 + 4, 0);
            for (i, ofs, len) in [(0usize, 2000u32, 100u32), (40, 3000, 50)] {
                let fields = if l4d2 { [1, ofs, len, 0] } else { [ofs, len, 1, 0] };
                for (k, f) in fields.iter().enumerate() { h[8 + i * 16 + k * 4..8 + i * 16 + k * 4 + 4].copy_from_slice(&f.to_le_bytes()); }
            }
            h
        };
        for l4d2 in [false, true] {
            let h = head(l4d2);
            assert_eq!(l4d2_lump_order(&h), l4d2);
            assert_eq!((lump_entry(&h, 0), lump_entry(&h, 40)), ((2000, 100, 0), (3000, 50, 0)));
        }
    }

    #[test]
    fn entities_parse_with_their_keys() {
        let e = parse_entities("{\n\"classname\" \"worldspawn\"\n\"skyname\" \"sky_day01_01\"\n}\n{\n\"classname\" \"info_player_teamspawn\"\n\"origin\" \"1 2 3\"\n\"TeamNum\" \"2\"\n}\n");
        assert_eq!(e.len(), 2);
        assert_eq!(e[0]["skyname"], "sky_day01_01");
        assert_eq!(e[1]["teamnum"], "2");
        assert_eq!(parse3(&e[1]["origin"]), [1.0, 2.0, 3.0]);
    }

    #[test]
    fn angles_turn_like_the_game() {
        // yaw 90 turns forward (x) to left (y)
        let m = rotation([0.0, 90.0, 0.0]);
        let v = mul3(&m, [1.0, 0.0, 0.0]);
        assert!((v[0]).abs() < 1e-5 && (v[1] - 1.0).abs() < 1e-5);
        // pitch 90 turns forward to down
        let v = mul3(&rotation([90.0, 0.0, 0.0]), [1.0, 0.0, 0.0]);
        assert!((v[2] + 1.0).abs() < 1e-5);
    }

    #[test]
    fn a_short_or_strange_file_is_refused() {
        assert!(read(b"VBSP").is_err());
        assert!(read(&[0u8; 2000]).is_err());
    }
}

#[cfg(test)]
mod game_tests {
    use super::*;

    /// A real map, from the game folder in TF2_TF_DIR (skipped without it).
    #[test]
    fn a_game_map_reads_with_front_facing_triangles() {
        let Some(dir) = std::env::var_os("TF2_TF_DIR") else { return };
        let Ok(maps) = std::fs::read_dir(std::path::Path::new(&dir).join("maps")) else { return };
        for entry in maps.flatten() {
            let path = entry.path();
            if path.extension().is_none_or(|e| e != "bsp") {
                continue;
            }
            let map = read(&std::fs::read(&path).unwrap()).unwrap();
            let (mut agree, mut total) = (0usize, 0usize);
            for m in &map.meshes {
                let p = |i: u32| [m.positions[i as usize * 3], m.positions[i as usize * 3 + 1], m.positions[i as usize * 3 + 2]];
                for t in m.indices.chunks_exact(3) {
                    let n = cross(sub(p(t[1]), p(t[0])), sub(p(t[2]), p(t[0])));
                    if dot(n, n) < 1e-6 {
                        continue;
                    }
                    let nv = |i: u32| [m.normals[i as usize * 3], m.normals[i as usize * 3 + 1], m.normals[i as usize * 3 + 2]];
                    let (a, b, c) = (nv(t[0]), nv(t[1]), nv(t[2]));
                    let vn = [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]];
                    total += 1;
                    agree += (dot(n, vn) > 0.0) as usize;
                }
            }
            let tris: usize = map.meshes.iter().map(|m| m.indices.len() / 3).sum();
            eprintln!(
                "{}: {} materials, {tris} triangles, {} props, {} spawns, lightmap {}x{}, sky {:?}, front-facing {}/{}",
                path.display(), map.meshes.len(), map.props.len(), map.spawns.len(), map.lightmap_width, map.lightmap_height, map.sky, agree, total
            );
            // (a steep displacement folds over its face here and there: a few of its triangles face away from their neighbours)
            assert!(tris > 1000 && agree * 100 >= total * 98);
            assert!(map.meshes.iter().all(|m| m.uvs.len() / 2 == m.positions.len() / 3 && m.lightmap_uvs.len() == m.uvs.len() && m.blend.len() == m.positions.len() / 3));
        }
    }
}

/// What a map's material needs to be drawn: its shader, the parameters that change how, and its base textures (the second one of a
/// blend), each read at the first mip no bigger than `max_size`.
pub struct MapMaterial {
    pub shader: String,
    pub params: HashMap<String, String>,
    /// `base` and, for a blend (WorldVertexTransition), `base2`; an animated texture's other frames as `base_f<N>` / `bump_f<N>`.
    pub textures: Vec<(String, crate::vtf::Image)>,
    /// The textures sent as the file keeps them (DXT blocks, see `map_material_compressed`), by slot; not also in `textures`.
    pub compressed: Vec<(String, crate::vtf::Blocks)>,
    /// Its proxies (an animated texture, a scrolling one: the renderer runs them on its clock).
    pub proxies: Vec<crate::vmt::Proxy>,
    /// The size the game maps its texture coordinates by (IMaterial::GetMappingWidth / Height): its representative texture's, the
    /// first of $basetexture, $envmapmask, $bumpmap, $dudvmap and $normalmap it has (CMaterial::FindRepresentativeTexture), at full size.
    pub mapping: Option<[u32; 2]>,
    /// The cubemap it reflects as its HDR file keeps it (`.hdr.vtf`: six faces of linear RGBA half floats), in place of `env<N>`
    /// in `textures`.
    pub hdr_env: Vec<(u32, u32, Vec<u16>)>,
}

/// The most frames of an animated map texture kept (the game's run to 120 and more: Canaveral's shoreline foam).
const MAP_ANIMATION_FRAMES: usize = 256;
/// What an animated map texture's frames may take in all (RGBA bytes): a long one is kept at a smaller mip, every frame of it, so that
/// it loops whole as the game's does.
const MAP_ANIMATION_BYTES: usize = 48 << 20;

/// The cubemap nearest a point (an index into `cubemaps`), as the engine gives a model the one nearest its lighting origin.
pub fn nearest_cubemap(cubemaps: &[[i32; 3]], at: [f32; 3]) -> Option<usize> {
    cubemaps.iter().enumerate().map(|(i, c)| (i, (0..3).map(|k| (c[k] as f32 - at[k]).powi(2)).sum::<f32>())).min_by(|a, b| a.1.total_cmp(&b.1)).map(|(i, _)| i)
}

/// The parameters of a map material the viewer reads.
const MAP_MATERIAL_PARAMS: &[&str] = &[
    "$translucent", "$alphatest", "$alphatestreference", "$additive", "$nocull", "$color", "$color2", "$fogcolor", "$basetexturetransform",
    "$basetexturetransform2", "$selfillum", "$alpha", "$vertexalpha", "$maskedblending", "$surfaceprop", "$ssbump", "$envmap",
    "$envmaptint", "$basealphaenvmapmask", "$normalmapalphaenvmapmask", "$envmapcontrast", "$envmapsaturation", "$fresnelreflection",
    "$bumptransform", "$nodiffusebumplighting", "$selfillumtint", "$detailscale", "$detailblendfactor", "$detailblendmode", "$decal",
    "$detailtexturetransform", "$detailtint", "$phong", "$phongexponent", "$phongboost", "$phongfresnelranges", "$phongtint", "$basemapalphaphongmask",
    "$rimlight", "$rimlightexponent", "$rimlightboost", "$rimmask", "$selfillum", "$halflambert", "$phongalbedotint", "$invertphongmask",
    "$nofog", "$texture2transform",
    // Pyroland's pyro_vision shader
    "$effect", "$diffuse_white", "$diffuse_base", "$gray_power", "$gray_step", "$lightmap_gradients", "$vertex_lit", "$stripe_scale", "$stripe_color",
    "$stripe_lm_scale", "$vertexcolor",
];


/// Whether a map material reflects "the cubemap of the level" (`$envmap env_cubemap`): the engine gives a model's the cubemap nearest
/// where it stands (the map's own faces have a patch material naming theirs).
pub fn reflects_level_cubemap(vpk: &crate::VpkSet, name: &str) -> bool {
    let path = format!("materials/{}.vmt", name.trim_start_matches('/').trim_end_matches(".vmt"));
    crate::vmt::load(vpk, &path).is_ok_and(|vmt| vmt.get("$envmap").is_some_and(|e| e.trim().eq_ignore_ascii_case("env_cubemap")))
}

/// A map material, with `level_cubemap` the cubemap its `$envmap env_cubemap` reflects (the one nearest a prop: `maps/<map>/c<x>_<y>_<z>`).
pub fn map_material(vpk: &crate::VpkSet, name: &str, max_size: u32, level_cubemap: Option<&str>) -> std::result::Result<MapMaterial, String> {
    map_material_compressed(vpk, name, max_size, level_cubemap, false, false)
}

/// `map_material`, with `compressed`: its DXT textures as the file keeps them (in `compressed`), for a GPU that takes them, instead of
/// decoded (an animated texture's other frames and the cubemap faces are decoded still).
/// `pyroland`: the material as Pyrovision shows it (see `vmt::pyroland`): a `pyro_vision` one keeps its base textures and gains its colour
/// bar (`colorbar`) and stripes (`stripe`) and their parameters.
pub fn map_material_compressed(vpk: &crate::VpkSet, name: &str, max_size: u32, level_cubemap: Option<&str>, compressed: bool, pyroland: bool) -> std::result::Result<MapMaterial, String> {
    let path = format!("materials/{}.vmt", name.trim_start_matches('/').trim_end_matches(".vmt"));
    let vmt = crate::vmt::load(vpk, &path).map_err(|e| e.to_string())?;
    let vmt = if pyroland { crate::vmt::pyroland(vpk, &path, &vmt).unwrap_or(vmt) } else { vmt };
    let mut textures = Vec::new();
    let mut blocks_out = Vec::new();
    let vtf_of = |tex: &str| {
        let tex = tex.replace('\\', "/").to_ascii_lowercase();
        format!("materials/{}.vtf", tex.trim_start_matches('/').trim_end_matches(".vtf"))
    };
    for (slot, keys) in [
        ("base", &["$basetexture"][..]),
        ("base2", &["$basetexture2"][..]),
        // (UnlitTwoTexture's second texture, multiplied in)
        ("texture2", &["$texture2"][..]),
        ("bump", &["$bumpmap", "$normalmap"][..]),
        ("bump2", &["$bumpmap2"][..]),
        // (WorldVertexTransition's: the range of its blend, in red and green)
        ("blendmod", &["$blendmodulatetexture"][..]),
        ("envmask", &["$envmapmask"][..]),
        ("detail", &["$detail"][..]),
        ("exponent", &["$phongexponenttexture"][..]),
        // (a phong material's diffuse light ramp)
        ("lightwarp", &["$lightwarptexture"][..]),
        // (a model's self-illumination mask, in place of its base texture's alpha)
        ("illum", &["$selfillummask"][..]),
        // (Pyroland's: the colour bar its grey is looked up in, and its stripes)
        ("colorbar", &["$colorbar"][..]),
        ("stripe", &["$stripetexture"][..]),
    ] {
        let Some(tex) = keys.iter().find_map(|k| vmt.get(k)) else { continue };
        let vtf = vtf_of(tex);
        let Ok(bytes) = vpk.read(&vtf) else { continue };
        let Ok(info) = crate::vtf::info(&bytes) else { continue };
        let mut mip = 0;
        while (info.width.max(info.height) >> mip) > max_size && mip + 1 < info.mip_count {
            mip += 1;
        }
        if let Some(blocks) = compressed.then(|| crate::vtf::dxt_blocks(&bytes, mip)).flatten() {
            blocks_out.push((slot.to_string(), blocks));
        } else if let Ok(img) = crate::vtf::decode(&bytes, mip) {
            textures.push((slot.to_string(), img));
        }
        // its other frames, when an AnimatedTexture proxy cycles it
        let var = keys[0];
        let animated = vmt.proxies.iter().any(|p| p.name == "animatedtexture" && p.params.get("animatedtexturevar").is_some_and(|v| v.eq_ignore_ascii_case(var)));
        if animated && info.frames > 1 && (slot == "base" || slot == "bump") {
            let count = (info.frames as usize).min(MAP_ANIMATION_FRAMES);
            let mut anim_mip = mip;
            while anim_mip + 1 < info.mip_count
                && count * ((info.width as usize >> anim_mip).max(1) * (info.height as usize >> anim_mip).max(1) * 4) > MAP_ANIMATION_BYTES
            {
                anim_mip += 1;
            }
            if let Ok(frames) = crate::vtf::decode_frames(&bytes, anim_mip, count) {
                // (kept smaller: its first frame too, the same size as the others)
                if anim_mip != mip {
                    blocks_out.retain(|(s, _)| s != slot);
                    textures.retain(|(s, _)| s != slot);
                }
                for (i, img) in frames.into_iter().enumerate() {
                    if i == 0 { if anim_mip != mip { textures.push((slot.to_string(), img)); } continue; }
                    textures.push((format!("{slot}_f{i}"), img));
                }
            }
        }
    }
    // the cubemap it reflects: its own, or the map's nearest (a patch material of the map names that one in place of env_cubemap).
    // The game runs in HDR and reads a cubemap's HDR file then (vbsp's cubemap.cpp writes both, `<name>.hdr.vtf` beside `<name>.vtf`;
    // the LDR one is only for LDR mode, and can be black: half of ctf_sawmill's); the LDR file when there is no HDR one.
    let mut hdr_env = Vec::new();
    let env = vmt.get("$envmap").and_then(|e| if e.trim().eq_ignore_ascii_case("env_cubemap") { level_cubemap } else { Some(e) });
    if let Some(env) = env {
        let base = vtf_of(env);
        let hdr = base.replace(".vtf", ".hdr.vtf");
        for path in [hdr, base] {
            let Ok(bytes) = vpk.read(&path) else { continue };
            let Ok(info) = crate::vtf::info(&bytes) else { continue };
            // (as big as its other textures may be, as the game loads it: a map can draw its sky with one, cp_holyhell's dome)
            let mut mip = 0;
            while (info.width >> mip) > max_size && mip + 1 < info.mip_count {
                mip += 1;
            }
            if info.format == crate::vtf::Format::Rgba16161616F {
                if let Ok(faces) = crate::vtf::decode_faces_half(&bytes, mip) {
                    hdr_env = faces;
                    break;
                }
            }
            if let Ok(faces) = crate::vtf::decode_faces(&bytes, mip) {
                textures.extend(faces.into_iter().enumerate().map(|(i, img)| (format!("env{i}"), img)));
                break;
            }
        }
    }
    let mut params: HashMap<String, String> = MAP_MATERIAL_PARAMS.iter().filter_map(|k| vmt.get(k).map(|v| (k.to_string(), v.to_string()))).collect();
    // and the material's own variables its proxies read (pd_galleria's ice: an Equals proxy copies its "$aTo" 0 into $alpha)
    for proxy in &vmt.proxies {
        for v in proxy.params.values() {
            let v = v.trim().to_ascii_lowercase();
            if !v.starts_with('$') || params.contains_key(&v) { continue }
            if let Some(value) = vmt.get(&v) { params.insert(v, value.to_string()); }
        }
    }
    // (only the header of the texture's file is needed, the first that reads)
    let mapping = ["$basetexture", "$envmapmask", "$bumpmap", "$dudvmap", "$normalmap"].iter().find_map(|k| {
        let bytes = vpk.read(&vtf_of(vmt.get(k)?)).ok()?;
        let info = crate::vtf::info(&bytes).ok()?;
        Some([info.width, info.height]).filter(|[w, h]| *w > 0 && *h > 0)
    });
    Ok(MapMaterial { shader: vmt.shader.clone(), params, textures, compressed: blocks_out, proxies: vmt.proxies.clone(), mapping, hdr_env })
}

#[cfg(test)]
mod light_tests {
    /// The light of a real map (TF2_TF_DIR): props are lit, some by the sun and some not, and the ambient light is not all dark.
    #[test]
    fn a_game_maps_props_are_lit() {
        let Some(dir) = std::env::var_os("TF2_TF_DIR") else { return };
        let path = std::path::Path::new(&dir).join("maps/koth_krampus.bsp");
        let Ok(bytes) = std::fs::read(&path) else { return };
        let t = std::time::Instant::now();
        let map = super::read(&bytes).unwrap();
        let sunlit = map.props.iter().filter(|p| p.sunlit).count();
        let bright = map.props.iter().filter(|p| p.ambient.iter().flatten().sum::<f32>() + p.key.map_or(0.0, |k| k.1.iter().sum::<f32>()) > 0.05).count();
        eprintln!("{} props, {sunlit} in the sun, {bright} with ambient light, sun {:?}, {:?}", map.props.len(), map.sun.map(|s| (s.dir, s.color)), t.elapsed());
        let p = &map.props[map.props.len() / 2];
        eprintln!("sample {} {:?} {:?}", p.model, p.origin, p.ambient);
        assert!(map.sun.is_some() && sunlit > 0 && sunlit < map.props.len() && bright > map.props.len() / 2);
    }
}

#[cfg(test)]
mod overlay_tests {
    /// itemtest (TF2_TF_DIR): its floor stripes are overlays and it sets its exposure limits; vsh_maul's sky has faces.
    #[test]
    fn itemtest_has_its_overlays_sky_and_exposure() {
        let Some(dir) = std::env::var_os("TF2_TF_DIR") else { return };
        let Ok(bytes) = std::fs::read(std::path::Path::new(&dir).join("maps/itemtest.bsp")) else { return };
        let map = super::read(&bytes).unwrap();
        let overlays: Vec<&str> = map.meshes.iter().filter(|m| m.material.starts_with(super::OVERLAY_PREFIX)).map(|m| m.material.as_str()).collect();
        eprintln!("overlays {overlays:?} exposure {:?}..{:?}", map.exposure_min, map.exposure_max);
        assert!(!overlays.is_empty());
        assert_eq!((map.exposure_min, map.exposure_max), (Some(0.5), Some(0.8)));
        // an outdoor map's sky has faces
        let Ok(bytes) = std::fs::read(std::path::Path::new(&dir).join("maps/vsh_maul.bsp")) else { return };
        assert!(super::read(&bytes).unwrap().meshes.iter().any(|m| m.material == super::SKY_MATERIAL));
    }
}

#[cfg(test)]
mod overlay_light_tests {
    /// itemtest (TF2_TF_DIR): its long floor stripe crosses several faces; every piece of it reads a lit part of the lightmap.
    #[test]
    fn itemtests_stripe_is_lit_all_along() {
        let Some(dir) = std::env::var_os("TF2_TF_DIR") else { return };
        let Ok(bytes) = std::fs::read(std::path::Path::new(&dir).join("maps/itemtest.bsp")) else { return };
        let map = super::read(&bytes).unwrap();
        let (w, h) = (map.lightmap_width as usize, map.lightmap_height as usize);
        let (mut dark, mut total) = (0, 0);
        for m in map.meshes.iter().filter(|m| m.material.starts_with(super::OVERLAY_PREFIX)) {
            for uv in m.lightmap_uvs.chunks_exact(2) {
                total += 1;
                let (x, y) = ((uv[0] * w as f32) as usize, (uv[1] * h as f32) as usize);
                let px = map.lightmap.get((y.min(h - 1) * w + x.min(w - 1)) * 4..).map_or(0, |p| p[0] as u32 + p[1] as u32 + p[2] as u32);
                if uv[0] < 0.0 || px == 0 {
                    dark += 1;
                }
            }
        }
        assert!(total > 4 && dark == 0, "{dark} of {total} overlay corners unlit");
    }
}

#[cfg(test)]
mod disp_lightmap_tests {
    /// Surfaces (koth_krampus in TF2_TF_DIR) meet their neighbours' light where they share an edge: a displacement's lightmap is read
    /// over its grid, as the game lays it out (read by the texture's projection, its slopes showed their neighbours' shadows: 11 apart
    /// on average, against 4).
    #[test]
    fn displacements_meet_their_neighbours_light() {
        let Some(dir) = std::env::var_os("TF2_TF_DIR") else { return };
        let Ok(bytes) = std::fs::read(std::path::Path::new(&dir).join("maps/koth_krampus.bsp")) else { return };
        let map = super::read(&bytes).unwrap();
        let (w, h) = (map.lightmap_width as usize, map.lightmap_height as usize);
        let sample = |uv: &[f32]| {
            let (x, y) = (((uv[0] * w as f32) as usize).min(w - 1), ((uv[1] * h as f32) as usize).min(h - 1));
            let o = (y * w + x) * 4;
            map.lightmap[o] as i32 + map.lightmap[o + 1] as i32 + map.lightmap[o + 2] as i32
        };
        // the light at each point of the map's surfaces
        // (by place and facing: where two surfaces meet at an angle, a wall and a floor, their light differs)
        let mut at: std::collections::HashMap<[i32; 6], Vec<i32>> = Default::default();
        for m in &map.meshes {
            for (k, uv) in m.lightmap_uvs.chunks_exact(2).enumerate() {
                if uv[0] < 0.0 {
                    continue;
                }
                let n = |c: usize| (m.normals[k * 3 + c] * 4.0).round() as i32;
                let p = [m.positions[k * 3].round() as i32, m.positions[k * 3 + 1].round() as i32, m.positions[k * 3 + 2].round() as i32, n(0), n(1), n(2)];
                at.entry(p).or_default().push(sample(uv));
            }
        }
        let shared: Vec<i32> = at.values().filter(|v| v.len() > 1).map(|v| v.iter().max().unwrap() - v.iter().min().unwrap()).collect();
        let mean = shared.iter().sum::<i32>() as f32 / shared.len().max(1) as f32;
        assert!(shared.len() > 1000 && mean < 7.0, "{} shared points, mean light difference {mean}", shared.len());
    }
}

#[cfg(test)]
mod shadow_control_tests {
    /// koth_camp_saxton (TF2_TF_DIR): its shadow_control says how its characters' shadows fall; its lanterns play an animation.
    #[test]
    fn camp_saxtons_shadows_and_animated_props() {
        let Some(dir) = std::env::var_os("TF2_TF_DIR") else { return };
        let Ok(bytes) = std::fs::read(std::path::Path::new(&dir).join("maps/koth_camp_saxton.bsp")) else { return };
        let map = super::read(&bytes).unwrap();
        let s = map.shadow.expect("its shadows");
        let len = (s.dir[0] * s.dir[0] + s.dir[1] * s.dir[1] + s.dir[2] * s.dir[2]).sqrt();
        assert!((len - 1.0).abs() < 1e-3 && s.dir[2] < 0.0 && s.distance > 0.0, "{s:?}");
        assert!(map.props.iter().any(|p| p.static_index.is_none() && p.model.contains("lantern")));
        assert!(map.props.iter().any(|p| p.animation.as_deref() == Some("ref")));
    }
}


#[cfg(test)]
mod sawmill_probe {
    #[test]
    #[ignore]
    fn sawmill_saws_cycle() {
        let Ok(path) = std::env::var("SAWMILL_BSP") else { return };
        let map = super::read(&std::fs::read(path).unwrap()).unwrap();
        for d in &map.doors { eprintln!("{} dir {:?} dist {} speed {} cycle {} open {}", d.name, d.dir, d.distance, d.speed, d.cycle, d.start_open); }
        let saws: Vec<_> = map.doors.iter().filter(|d| d.name.starts_with("sawmovelinear")).collect();
        assert_eq!(saws.len(), 2);
        assert!(saws.iter().all(|d| d.cycle && !d.idle && d.closed_at == 0.0 && (d.distance - 390.0).abs() < 1e-3));
        let blades = map.props.iter().filter(|p| p.model.contains("sawblade_moving") && p.door.is_some()).count();
        assert_eq!(blades, 2);
    }
}

/// A map's detail sprites (the game lump `dprp`, version 4: CDetailObjectSystem::LevelInitPreEntity), the grass and flowers its
/// detail.vbsp scattered over its displacements: the sprites of its sheet (DetailSpriteDictLump_t: the corners of each, in units, and
/// its texture coordinates) and the instances (DetailObjectLump_t) of sprite types, each with its lighting (TexLightToLinear).
#[derive(Debug, Clone, Default)]
pub struct DetailSprites {
    /// Each sprite of the sheet: [ul.x, ul.y, lr.x, lr.y, texul.x, texul.y, texlr.x, texlr.y].
    pub sprites: Vec<[f32; 8]>,
    pub objects: Vec<DetailObject>,
}

#[derive(Debug, Clone)]
pub struct DetailObject {
    pub origin: [f32; 3],
    pub angles: [f32; 3],
    pub sprite: u16,
    pub light: [f32; 3],
    /// DetailPropOrientation_t: 0 as its angles, 1 facing the view, 2 turned to the view about the vertical.
    pub orientation: u8,
    /// DetailPropType_t: 1 a sprite, 2 a cross of two, 3 three in a triangle.
    pub kind: u8,
    pub scale: f32,
    pub shape_angle: u8,
    pub shape_size: u8,
}

pub fn detail_sprites(file: &[u8]) -> DetailSprites {
    let mut out = DetailSprites::default();
    let Ok(bsp) = Bsp::new(file) else { return out };
    let game = bsp.lump(LUMP_GAME_LUMP);
    let g = &game.data[..];
    let Some(count) = i32_at(g, 0) else { return out };
    for i in 0..count.max(0) as usize {
        let h = 4 + i * 16;
        let (Some(id), Some(flags), Some(version), Some(ofs), Some(len)) = (u32_at(g, h), u16_at(g, h + 4), u16_at(g, h + 6), i32_at(g, h + 8), i32_at(g, h + 12)) else { break };
        if id != u32::from_be_bytes(*b"dprp") || version != 4 {
            continue;
        }
        let Some(raw) = bsp.file.get(ofs.max(0) as usize..(ofs.max(0) + len.max(0)) as usize) else { continue };
        let data = if flags & 1 != 0 || raw.starts_with(b"LZMA") { std::borrow::Cow::Owned(lzma(raw).unwrap_or_default()) } else { std::borrow::Cow::Borrowed(raw) };
        let d = &data[..];
        // (the models' names first: detail models are not drawn here)
        let models = i32_at(d, 0).unwrap_or(0).max(0) as usize;
        let mut at = 4 + models * 128;
        let sprites = i32_at(d, at).unwrap_or(0).max(0) as usize;
        at += 4;
        for k in 0..sprites {
            let s = at + k * 32;
            let f = |o: usize| f32_at(d, s + o).unwrap_or(0.0);
            out.sprites.push(std::array::from_fn(|j| f(j * 4)));
        }
        at += sprites * 32;
        let objects = i32_at(d, at).unwrap_or(0).max(0) as usize;
        at += 4;
        for k in 0..objects {
            let o = at + k * 52;
            let Some(b) = d.get(o..o + 52) else { break };
            let f = |x: usize| f32_at(b, x).unwrap_or(0.0);
            let kind = b[44];
            if kind == 0 { continue; }
            out.objects.push(DetailObject {
                origin: [f(0), f(4), f(8)],
                angles: [f(12), f(16), f(20)],
                sprite: u16_at(b, 24).unwrap_or(0),
                light: rgbe(&b[28..32]),
                orientation: b[40],
                kind,
                scale: f(48),
                shape_angle: b[38],
                shape_size: b[39],
            });
        }
    }
    out
}
