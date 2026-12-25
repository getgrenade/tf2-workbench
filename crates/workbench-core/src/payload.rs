//! Binary wire format for sending a parsed model to the frontend:
//! `[u32 LE json_len][json][pad to 4][blob]`. The JSON describes every mesh and
//! gives its array offsets (in bytes) into the blob.

use serde::Serialize;
use source_formats::Model;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MeshJson<'a> {
    material: &'a str,
    /// Material per skin family (RED, BLU, ...).
    materials: &'a [String],
    flexes: Vec<FlexJson>,
    vertex_count: usize,
    index_count: usize,
    pos: usize,
    normal: usize,
    uv: usize,
    tangent: usize,
    /// 4 x u8 bone indices per vertex.
    skin_index: usize,
    /// 4 x f32 bone weights per vertex.
    skin_weight: usize,
    index: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FlexJson {
    desc: u32,
    targets: [f32; 4],
    count: usize,
    /// u32 vertex indices, then f32 xyz deltas, then f32 xyz normal deltas (byte offsets into the blob).
    vertices: usize,
    deltas: usize,
    normal_deltas: usize,
    /// A stereo flex: the other side's descriptor, and the byte offset of its u8 side per vertex.
    #[serde(skip_serializing_if = "Option::is_none")]
    pair: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sides: Option<usize>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FlexControllerJson<'a> {
    name: &'a str,
    min: f32,
    max: f32,
}

#[derive(Serialize)]
struct FlexRuleJson {
    flex: i32,
    /// `[op, operand]` pairs; the operand is the controller / descriptor index, or the constant for CONST.
    ops: Vec<(i32, f32)>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EyeballJson<'a> {
    material: &'a str,
    bone: i32,
    origin: [f32; 3],
    radius: f32,
    iris_u: [f32; 4],
    iris_v: [f32; 4],
    bone_origin: [f32; 3],
    bone_up: [f32; 3],
    iris_scale: f32,
    zoffset: f32,
    bone_forward: [f32; 3],
    lids: Option<EyeLidsJson>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EyeLidsJson {
    upper_desc: [i32; 3],
    lower_desc: [i32; 3],
    upper_target: [f32; 3],
    lower_target: [f32; 3],
    upper_lid: i32,
    lower_lid: i32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EyeAttachmentJson {
    bone: i32,
    local: [f32; 12],
}

#[derive(Serialize)]
struct SubModelJson<'a> {
    name: &'a str,
    meshes: Vec<MeshJson<'a>>,
    eyeballs: Vec<EyeballJson<'a>>,
}

#[derive(Serialize)]
struct BodyPartJson<'a> {
    name: &'a str,
    models: Vec<SubModelJson<'a>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BoneJson<'a> {
    name: &'a str,
    parent: i32,
    /// World -> bone bind transform (3x4, row-major).
    pose_to_bone: [f32; 12],
    jiggle: Option<JiggleJson>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct JiggleJson {
    flags: i32,
    length: f32,
    tip_mass: f32,
    yaw_stiffness: f32,
    yaw_damping: f32,
    pitch_stiffness: f32,
    pitch_damping: f32,
    along_stiffness: f32,
    along_damping: f32,
    angle_limit: f32,
    min_yaw: f32,
    max_yaw: f32,
    yaw_friction: f32,
    yaw_bounce: f32,
    min_pitch: f32,
    max_pitch: f32,
    pitch_friction: f32,
    pitch_bounce: f32,
    base_mass: f32,
    base_stiffness: f32,
    base_damping: f32,
    base_min: [f32; 3],
    base_max: [f32; 3],
    base_friction: [f32; 3],
    boing_impact_speed: f32,
    boing_impact_angle: f32,
    boing_damping_rate: f32,
    boing_frequency: f32,
    boing_amplitude: f32,
}

impl From<&source_formats::mdl::Jiggle> for JiggleJson {
    fn from(j: &source_formats::mdl::Jiggle) -> Self {
        JiggleJson {
            flags: j.flags,
            length: j.length,
            tip_mass: j.tip_mass,
            yaw_stiffness: j.yaw_stiffness,
            yaw_damping: j.yaw_damping,
            pitch_stiffness: j.pitch_stiffness,
            pitch_damping: j.pitch_damping,
            along_stiffness: j.along_stiffness,
            along_damping: j.along_damping,
            angle_limit: j.angle_limit,
            min_yaw: j.min_yaw,
            max_yaw: j.max_yaw,
            yaw_friction: j.yaw_friction,
            yaw_bounce: j.yaw_bounce,
            min_pitch: j.min_pitch,
            max_pitch: j.max_pitch,
            pitch_friction: j.pitch_friction,
            pitch_bounce: j.pitch_bounce,
            base_mass: j.base_mass,
            base_stiffness: j.base_stiffness,
            base_damping: j.base_damping,
            base_min: j.base_min,
            base_max: j.base_max,
            base_friction: j.base_friction,
            boing_impact_speed: j.boing_impact_speed,
            boing_impact_angle: j.boing_impact_angle,
            boing_damping_rate: j.boing_damping_rate,
            boing_frequency: j.boing_frequency,
            boing_amplitude: j.boing_amplitude,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ModelJson<'a> {
    path: &'a str,
    bones: Vec<BoneJson<'a>>,
    include_models: &'a [String],
    body_parts: Vec<BodyPartJson<'a>>,
    flex_desc_count: usize,
    flex_controllers: Vec<FlexControllerJson<'a>>,
    flex_rules: Vec<FlexRuleJson>,
    skin_count: usize,
    lod: usize,
    lod_count: usize,
    lod_switch: &'a [f32],
    eye_attachment: Option<EyeAttachmentJson>,
}

fn align4(v: &mut Vec<u8>) {
    while v.len() % 4 != 0 {
        v.push(0);
    }
}

fn push_f32(blob: &mut Vec<u8>, data: &[f32]) -> usize {
    align4(blob);
    let at = blob.len();
    blob.reserve(data.len() * 4);
    for f in data {
        blob.extend_from_slice(&f.to_le_bytes());
    }
    at
}

fn push_u8(blob: &mut Vec<u8>, data: &[u8]) -> usize {
    align4(blob);
    let at = blob.len();
    blob.extend_from_slice(data);
    at
}

fn push_u32(blob: &mut Vec<u8>, data: &[u32]) -> usize {
    align4(blob);
    let at = blob.len();
    blob.reserve(data.len() * 4);
    for u in data {
        blob.extend_from_slice(&u.to_le_bytes());
    }
    at
}

pub fn encode(model: &Model) -> Vec<u8> {
    let mut blob = Vec::new();
    let mut body_parts = Vec::new();
    for bp in &model.body_parts {
        let mut models = Vec::new();
        for sub in &bp.models {
            let mut meshes = Vec::new();
            for m in &sub.meshes {
                let flexes = m
                    .flexes
                    .iter()
                    .map(|f| FlexJson {
                        desc: f.desc,
                        targets: f.targets,
                        count: f.vertices.len(),
                        vertices: push_u32(&mut blob, &f.vertices),
                        deltas: push_f32(&mut blob, &f.deltas),
                        normal_deltas: push_f32(&mut blob, &f.normal_deltas),
                        pair: f.pair,
                        sides: f.pair.map(|_| push_u8(&mut blob, &f.sides)),
                    })
                    .collect();
                meshes.push(MeshJson {
                    material: &m.material,
                    materials: &m.materials,
                    flexes,
                    vertex_count: m.vertex_count(),
                    index_count: m.indices.len(),
                    pos: push_f32(&mut blob, &m.positions),
                    normal: push_f32(&mut blob, &m.normals),
                    uv: push_f32(&mut blob, &m.uvs),
                    tangent: push_f32(&mut blob, &m.tangents),
                    skin_index: push_u8(&mut blob, &m.bone_indices),
                    skin_weight: push_f32(&mut blob, &m.bone_weights),
                    index: push_u32(&mut blob, &m.indices),
                });
            }
            let eyeballs = sub
                .eyeballs
                .iter()
                .map(|e| EyeballJson { material: &e.material, bone: e.bone, origin: e.origin, radius: e.radius, iris_u: e.iris_u, iris_v: e.iris_v, bone_origin: e.bone_origin, bone_up: e.bone_up, iris_scale: e.iris_scale, zoffset: e.zoffset, bone_forward: e.bone_forward, lids: e.lids.as_ref().map(|l| EyeLidsJson { upper_desc: l.upper_desc, lower_desc: l.lower_desc, upper_target: l.upper_target, lower_target: l.lower_target, upper_lid: l.upper_lid, lower_lid: l.lower_lid }) })
                .collect();
            models.push(SubModelJson { name: &sub.name, meshes, eyeballs });
        }
        body_parts.push(BodyPartJson { name: &bp.name, models });
    }
    let json = serde_json::to_vec(&ModelJson {
        path: &model.path,
        bones: model.bones.iter().map(|b| BoneJson { name: &b.name, parent: b.parent, pose_to_bone: b.pose_to_bone, jiggle: b.jiggle.as_ref().map(JiggleJson::from) }).collect(),
        include_models: &model.include_models,
        body_parts,
        flex_desc_count: model.flex_desc_count,
        flex_controllers: model.flex_controllers.iter().map(|c| FlexControllerJson { name: &c.name, min: c.min, max: c.max }).collect(),
        flex_rules: model
            .flex_rules
            .iter()
            .map(|r| FlexRuleJson {
                flex: r.flex,
                // STUDIO_CONST carries a float; every other op carries an integer index.
                ops: r.ops.iter().map(|o| (o.op, if o.op == 1 { o.value } else { o.index as f32 })).collect(),
            })
            .collect(),
        skin_count: model.skin_count,
        lod: model.lod,
        lod_count: model.lod_count,
        lod_switch: &model.lod_switch,
        eye_attachment: model.eye_attachment.as_ref().map(|a| EyeAttachmentJson { bone: a.bone, local: a.local }),
    })
    .expect("model json");

    let mut out = Vec::with_capacity(4 + json.len() + 4 + blob.len());
    out.extend_from_slice(&(json.len() as u32).to_le_bytes());
    out.extend_from_slice(&json);
    align4(&mut out);
    out.extend_from_slice(&blob);
    out
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TextureJson<'a> {
    slot: &'a str,
    width: u32,
    height: u32,
    clamp_s: bool,
    clamp_t: bool,
    /// Byte offset of the RGBA8 pixels in the blob.
    offset: usize,
}

#[derive(Serialize)]
struct ProxyJson<'a> {
    name: &'a str,
    params: &'a std::collections::HashMap<String, String>,
}

#[derive(Serialize)]
struct MaterialJson<'a> {
    path: &'a str,
    shader: &'a str,
    params: &'a std::collections::HashMap<String, String>,
    proxies: Vec<ProxyJson<'a>>,
    textures: Vec<TextureJson<'a>>,
    errors: &'a [String],
}

/// Material wire format: `[u32 LE json_len][json][pad to 4][RGBA8 pixel blocks]`.
pub fn encode_material(m: &source_formats::Material) -> Vec<u8> {
    let mut blob = Vec::new();
    let textures = m
        .textures
        .iter()
        .map(|(slot, img)| {
            align4(&mut blob);
            let offset = blob.len();
            blob.extend_from_slice(&img.rgba);
            TextureJson { slot, width: img.width, height: img.height, clamp_s: img.flags & 0x4 != 0, clamp_t: img.flags & 0x8 != 0, offset }
        })
        .collect();
    let json = serde_json::to_vec(&MaterialJson {
        path: &m.path,
        shader: &m.shader,
        params: &m.params,
        proxies: m.proxies.iter().map(|p| ProxyJson { name: &p.name, params: &p.params }).collect(),
        textures,
        errors: &m.errors,
    })
    .expect("material json");
    let mut out = Vec::with_capacity(8 + json.len() + blob.len());
    out.extend_from_slice(&(json.len() as u32).to_le_bytes());
    out.extend_from_slice(&json);
    align4(&mut out);
    out.extend_from_slice(&blob);
    out
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SeqJson {
    index: usize,
    name: String,
    frames: i32,
    fps: f32,
    looping: bool,
    hidden: bool,
    /// The authored activity (`ACT_MP_THROW`), empty for a sequence that has none.
    activity: String,
    /// A taunt's part of the cycle (0..1) outside the blends in and out of it (see `taunt_window`).
    #[serde(skip_serializing_if = "Option::is_none")]
    window: Option<[f32; 2]>,
    /// The game runs the sequence on its own clock (autoplay or real time): a worn item's idle that never stops.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    on_clock: bool,
    /// How fast it carries the character over the ground at its fastest (units / s; see `AnimSet::ground_speed`), 0 when it stays put.
    #[serde(skip_serializing_if = "speed_is_zero")]
    ground_speed: f32,
    /// The seconds it fades in and out over when the model changes to or from it (`fadeintime`, `fadeouttime`).
    fade: [f32; 2],
    /// It snaps in: the sequences before it are dropped instead of faded out (`STUDIO_SNAP`).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    snap: bool,
    /// Not the game's: an unofficial pose shipped with the program (see `source_formats::unofficial_poses`).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    unofficial: bool,
    /// Listed after the other sequences in its tab.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    sort_last: bool,
    /// What an unofficial sequence or pose comes with: the weapon held (an item id) and the items worn with it.
    #[serde(skip_serializing_if = "Option::is_none")]
    weapon: Option<u32>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    worn: Vec<u32>,
    /// An unofficial sequence's note on its frames (which weapons each pose is for).
    #[serde(skip_serializing_if = "str::is_empty")]
    note: &'static str,
    /// An unofficial pose with a ball in the other hand (the Sandman's; the Wrap Assassin's ornament in its place).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    ball: bool,
    /// What an unofficial pose holds in the other hand (the Engineer's toolbox), an item id.
    #[serde(skip_serializing_if = "Option::is_none")]
    left: Option<u32>,
    /// A face flex to set when this pose is selected.
    #[serde(skip_serializing_if = "Option::is_none")]
    flex: Option<(&'static str, f32)>,
    /// Who comes with an unofficial pose: the class (`heavy`) and that class's pose, spawned where the character stands.
    #[serde(skip_serializing_if = "Option::is_none")]
    partner: Option<(&'static str, &'static str)>,
    /// The face a pose comes with (the HWM model's flex controllers, 0 to 1 over each one's range): the Meet the Team poses'.
    #[serde(skip_serializing_if = "<[_]>::is_empty")]
    face: &'static [(&'static str, f32)],
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PoseParamJson<'a> {
    name: &'a str,
    start: f32,
    end: f32,
    looping: f32,
    /// Encoded (0..1) default, `Studio_CalcDefaultPoseParameters`.
    default: f32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimInfoJson<'a> {
    sequences: Vec<SeqJson>,
    pose_params: Vec<PoseParamJson<'a>>,
}

/// Sequence list and pose parameters of an animation set, as JSON.
fn speed_is_zero(v: &f32) -> bool {
    *v == 0.0
}

pub fn encode_anim_info(set: &source_formats::anim::AnimSet) -> Vec<u8> {
    let defaults = set.default_pose_params();
    let info = AnimInfoJson {
        sequences: set
            .sequences()
            .into_iter()
            .map(|s| { let activity = set.activity_name(s.index); SeqJson { index: s.index, name: s.name, frames: s.frames, fps: s.fps, looping: s.looping, hidden: s.hidden || set.is_held_set(s.index), activity, window: set.taunt_window(s.index).map(|(a, b)| [a, b]), on_clock: set.runs_on_clock(s.index), ground_speed: set.ground_speed(s.index), fade: { let f = set.fade_times(s.index); [f.0, f.1] }, snap: set.fade_times(s.index).2, unofficial: set.is_unofficial(s.index), sort_last: set.unofficial_sort_last(s.index), weapon: set.unofficial_weapon(s.index), worn: Vec::new(), note: set.unofficial_note(s.index), ball: false, left: None, flex: None, partner: None, face: &[] } })
            // and the unofficial poses on their own, after the sequences (see dispatch::bake_sequence)
            .chain(set.pose_holds().into_iter().enumerate().map(|(k, (hold, seq))| {
                let fps = set.sequences().get(seq).map_or(30.0, |s| s.fps);
                SeqJson { index: set.num_sequences() + k, name: hold.name.to_string(), frames: 1, fps, looping: false, hidden: hold.hidden, activity: String::new(), window: None, on_clock: false, ground_speed: 0.0, fade: [0.2, 0.2], snap: false, unofficial: true, sort_last: false, weapon: hold.weapon, worn: hold.worn.to_vec(), note: "", ball: hold.ball, left: hold.left, flex: hold.flex, partner: hold.partner, face: hold.face }
            }))
            .collect(),
        pose_params: set
            .pose_params
            .iter()
            .zip(&defaults)
            .map(|(p, &d)| PoseParamJson { name: &p.name, start: p.start, end: p.end, looping: p.looping, default: d })
            .collect(),
    };
    serde_json::to_vec(&info).expect("anim info json")
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ClipJson {
    fps: f32,
    looping: bool,
    frames: usize,
    num_bones: usize,
}

/// Clip wire format: `[u32 LE json_len][json][pad to 4][pos f32 * frames*bones*3][quat f32 * frames*bones*4]`.
pub fn encode_clip(clip: &source_formats::anim::Clip) -> Vec<u8> {
    let json = serde_json::to_vec(&ClipJson { fps: clip.fps, looping: clip.looping, frames: clip.frames, num_bones: clip.num_bones })
        .expect("clip json");
    let mut out = Vec::with_capacity(8 + json.len() + (clip.pos.len() + clip.quat.len()) * 4);
    out.extend_from_slice(&(json.len() as u32).to_le_bytes());
    out.extend_from_slice(&json);
    align4(&mut out);
    for f in clip.pos.iter().chain(&clip.quat) {
        out.extend_from_slice(&f.to_le_bytes());
    }
    out
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StyleJson<'a> {
    name: &'a str,
    model: Option<&'a str>,
    per_class: &'a std::collections::BTreeMap<String, String>,
    skin_red: Option<i32>,
    skin_blu: Option<i32>,
    image: Option<&'a str>,
    bodygroups: &'a std::collections::BTreeMap<String, i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    held_body: Option<i32>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    held_groups: &'a std::collections::BTreeMap<String, i32>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    no_smoke: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    extra_models: Option<&'a [String]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    banner: Option<BannerJson<'a>>,
}

#[derive(Serialize)]
struct BannerJson<'a> {
    model: &'a str,
    sequence: &'a str,
}

/// A particle effect an item always shows: by the game's effect id, or a system by name at an attachment of the item.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ParticleJson<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    effect: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    system: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    attachment: Option<&'a str>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemJson<'a> {
    anim_slot: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    particle_suffix: &'a str,
    base_item: bool,
    pose_params: &'a std::collections::BTreeMap<String, f32>,
    extra_models: &'a [String],
    vm_extra_models: &'a [String],
    #[serde(skip_serializing_if = "Option::is_none")]
    stowed_model: Option<&'a str>,
    /// Another weapon in a different look (the Festive, Botkiller and Australium weapons, the all-class pans).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    reskin: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    vm_model: Option<&'a str>,
    #[serde(skip_serializing_if = "<[String]>::is_empty")]
    festive_models: &'a [String],
    #[serde(skip_serializing_if = "Option::is_none")]
    stat_clock_scale: Option<f32>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    canteen: bool,
    #[serde(skip_serializing_if = "<[String]>::is_empty")]
    noise_sounds: &'a [String],
    noise_delay: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    noise_particle: Option<&'a str>,
    class_slots: &'a std::collections::BTreeMap<String, String>,
    styles: Vec<StyleJson<'a>>,
    id: u32,
    name: &'a str,
    display_name: &'a str,
    slot: &'a str,
    classes: &'a [String],
    model: Option<&'a str>,
    per_class: &'a std::collections::BTreeMap<String, String>,
    image: Option<&'a str>,
    bodygroups: &'a std::collections::BTreeMap<String, i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    wm_bodygroup: Option<[i32; 2]>,
    /// A weapon that is worn, not held (a shield, the Razorback): it goes on besides the held weapon.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    worn: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    skin_red: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    skin_blu: Option<i32>,
    equip_regions: &'a [String],
    paintable: bool,
    /// Wearing the item puts the character in the zombie skin (the Voodoo-Cursed souls).
    skin_override: bool,
    /// One material the whole model is drawn with (`visuals/material_override`, the Golden Wrench), a path under `materials/`.
    #[serde(skip_serializing_if = "Option::is_none")]
    material_override: Option<&'a str>,
    /// The particle effects the item always shows.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    particles: Vec<ParticleJson<'a>>,
    #[serde(skip_serializing_if = "is_zero_i32")]
    footsteps: i32,
    #[serde(skip_serializing_if = "is_zero_i32")]
    jingle: i32,
    medal: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    halloween: bool,
    /// The seasonal events it belongs to (`halloween`, `smissmas`, `summer`, `birthday`), for the search.
    #[serde(skip_serializing_if = "<[String]>::is_empty")]
    events: &'a [String],
    /// Its grade (`common` … `ancient`), when it has one.
    #[serde(skip_serializing_if = "Option::is_none")]
    grade: Option<&'a str>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    drops: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pyroland: bool,
    quality: &'a str,
    /// The localized item type and description (what the search looks in besides the name).
    #[serde(skip_serializing_if = "str::is_empty")]
    type_name: &'a str,
    /// The item type's token (`tf_wearable_pocketbuddy`), lowercase without the `#`: the search's pets by it, whatever the language.
    #[serde(skip_serializing_if = "str::is_empty")]
    type_token: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    description: &'a str,
    /// The levels an item of this definition can have, [min, max] (absent when unset).
    #[serde(skip_serializing_if = "Option::is_none")]
    level: Option<[u32; 2]>,
    taunt_scenes: &'a std::collections::BTreeMap<String, String>,
    taunt_prop_scenes: &'a std::collections::BTreeMap<String, String>,
    taunt_scene_paths: &'a std::collections::BTreeMap<String, String>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    taunt_scene_variants: &'a std::collections::BTreeMap<String, Vec<String>>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    taunt_variant_sequences: &'a std::collections::BTreeMap<String, Vec<String>>,
    /// A taunt's `taunt attack name` (upper case) and the seconds after the taunt's start it happens at.
    #[serde(skip_serializing_if = "str::is_empty")]
    taunt_attack: &'a str,
    #[serde(skip_serializing_if = "is_zero_f32")]
    taunt_attack_time: f32,
    /// A taunt's forced weapon slot (`primary`, `secondary`, `melee`): the weapon the player takes out for it.
    #[serde(skip_serializing_if = "str::is_empty")]
    taunt_weapon_slot: &'a str,
    /// A taunt's outro scene and its attack button's scene (class -> scene path), and how a moving taunt moves.
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    taunt_outro_paths: &'a std::collections::BTreeMap<String, String>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    taunt_attack_paths: &'a std::collections::BTreeMap<String, String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    taunt_move: Option<TauntMoveJson>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    taunt_prop_scene_paths: &'a std::collections::BTreeMap<String, String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    taunt_remaps: Vec<TauntRemapJson<'a>>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    taunt_long: bool,
    taunt_min_time: f32,
    /// The sounds the item plays while its wearer taunts.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    taunt_sounds: Vec<ItemSoundJson<'a>>,
    /// The activity the item's model plays while its wearer taunts (`visuals/playback_activity`), upper case.
    #[serde(skip_serializing_if = "str::is_empty")]
    taunt_activity: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    build_activity: &'a str,
    workshop: bool,
    /// A workshop item: when its zip was last written (seconds since 1970).
    #[serde(skip_serializing_if = "is_zero")]
    added: u64,
    #[serde(skip_serializing_if = "str::is_empty")]
    zip: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    released: &'a str,
}

fn is_zero(n: &u64) -> bool { *n == 0 }
fn is_zero_f32(n: &f32) -> bool { *n == 0.0 }

/// How a moving taunt moves (units per second, degrees per second, seconds to full speed, always forward).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TauntMoveJson {
    speed: f32,
    turn: f32,
    move_accel: f32,
    turn_accel: f32,
    forward: bool,
}

/// A button a taunt remaps: the scenes it plays pressed and released, per class.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TauntRemapJson<'a> {
    button: &'a str,
    pressed: &'a std::collections::BTreeMap<String, String>,
    released: &'a std::collections::BTreeMap<String, String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemSoundJson<'a> {
    name: &'a str,
    offset: f32,
    looping: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PaintJson<'a> {
    id: u32,
    name: &'a str,
    display_name: &'a str,
    /// Packed 0xRRGGBB.
    rgb: u32,
    rgb2: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemDbJson<'a> {
    items: Vec<ItemJson<'a>>,
    weapons: Vec<ItemJson<'a>>,
    taunts: Vec<ItemJson<'a>>,
    paints: Vec<PaintJson<'a>>,
    equip_conflicts: &'a std::collections::BTreeMap<String, Vec<String>>,
    paintkit_weapons: &'a std::collections::BTreeMap<u32, String>,
    paintkit_grades: &'a std::collections::BTreeMap<String, String>,
    paintkit_collections: &'a std::collections::BTreeMap<String, (String, String, u32)>,
}

fn item_json(i: &source_formats::items::Item) -> ItemJson<'_> {
    ItemJson {
        id: i.id,
        name: &i.name,
        display_name: &i.display_name,
        slot: &i.slot,
        anim_slot: &i.anim_slot,
        particle_suffix: &i.particle_suffix,
        base_item: i.base_item,
        pose_params: &i.pose_params,
        extra_models: &i.extra_models,
        vm_extra_models: &i.vm_extra_models,
        stowed_model: i.stowed_model.as_deref(),
        reskin: i.reskin,
        vm_model: i.vm_model.as_deref(),
        festive_models: &i.festive_models,
        stat_clock_scale: i.stat_clock_scale,
        canteen: i.canteen,
        noise_sounds: &i.noise_sounds,
        noise_delay: i.noise_delay,
        noise_particle: i.noise_particle.as_deref(),
        class_slots: &i.class_slots,
        classes: &i.classes,
        model: i.model.as_deref(),
        per_class: &i.per_class,
        image: i.image.as_deref(),
        bodygroups: &i.bodygroups,
        wm_bodygroup: i.wm_bodygroup,
        worn: i.worn_weapon(),
        skin_red: i.skin_red,
        skin_blu: i.skin_blu,
        equip_regions: &i.equip_regions,
        paintable: i.paintable,
        skin_override: i.skin_override,
        material_override: i.material_override.as_deref(),
        particles: i.particles.iter().map(|p| ParticleJson { effect: p.effect, system: p.system.as_deref(), attachment: p.attachment.as_deref() }).collect(),
        footsteps: i.footsteps,
        jingle: i.jingle,
        medal: i.is_medal(),
        halloween: i.halloween,
        events: &i.events,
        grade: i.grade.as_deref(),
        drops: i.drops,
        pyroland: i.pyroland,
        quality: &i.quality,
        type_name: &i.type_name,
        type_token: &i.type_token,
        description: &i.description,
        level: (i.min_level > 0 || i.max_level > 0).then_some([i.min_level, i.max_level]),
        taunt_scenes: &i.taunt_scenes,
        taunt_prop_scenes: &i.taunt_prop_scenes,
        taunt_scene_paths: &i.taunt_scene_paths,
        taunt_scene_variants: &i.taunt_scene_variants,
        taunt_variant_sequences: &i.taunt_variant_sequences,
        taunt_attack: &i.taunt_attack,
        taunt_attack_time: i.taunt_attack_time,
        taunt_weapon_slot: &i.taunt_weapon_slot,
        taunt_outro_paths: &i.taunt_outro_paths,
        taunt_attack_paths: &i.taunt_attack_paths,
        taunt_prop_scene_paths: &i.taunt_prop_scene_paths,
        taunt_long: i.taunt_long,
        taunt_remaps: i.taunt_remaps.iter().map(|r| TauntRemapJson { button: &r.button, pressed: &r.pressed, released: &r.released }).collect(),
        taunt_min_time: i.taunt_min_time,
        taunt_move: i.taunt_move.map(|m| TauntMoveJson { speed: m.speed, turn: m.turn, move_accel: m.move_accel, turn_accel: m.turn_accel, forward: m.forward }),
        taunt_sounds: i.taunt_sounds.iter().map(|t| ItemSoundJson { name: &t.name, offset: t.offset, looping: t.looping }).collect(),
        taunt_activity: &i.taunt_activity,
        build_activity: &i.build_activity,
        workshop: i.workshop,
        added: i.added,
        zip: &i.zip,
        released: &i.released,
        styles: i
            .styles
            .iter()
            .map(|s| StyleJson { name: &s.name, model: s.model.as_deref(), per_class: &s.per_class, skin_red: s.skin_red, skin_blu: s.skin_blu, image: s.image.as_deref(), bodygroups: &s.bodygroups, held_body: s.held_body, held_groups: &s.held_groups, no_smoke: s.no_smoke, extra_models: s.extra_models.as_deref(), banner: s.banner.as_ref().map(|b| BannerJson { model: &b.model, sequence: &b.sequence }) })
            .collect(),
    }
}

/// The cosmetics and weapons catalog as JSON bytes.
pub fn encode_items(db: &source_formats::items::ItemDb) -> Vec<u8> {
    let items = db.items.iter().map(item_json).collect();
    let weapons = db.weapons.iter().map(item_json).collect();
    let taunts = db.taunts.iter().map(item_json).collect();
    let paints = db
        .paints
        .iter()
        .map(|p| PaintJson { id: p.id, name: &p.name, display_name: &p.display_name, rgb: p.rgb, rgb2: p.rgb2 })
        .collect();
    serde_json::to_vec(&ItemDbJson { items, weapons, taunts, paints, equip_conflicts: &db.equip_conflicts, paintkit_weapons: &db.paintkit_weapons, paintkit_grades: &db.paintkit_grades, paintkit_collections: &db.paintkit_collections }).expect("items json")
}

fn is_zero_i32(v: &i32) -> bool { *v == 0 }
