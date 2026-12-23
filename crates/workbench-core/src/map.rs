//! Maps for the scene: the list of the game's maps, a map's geometry, lightmap and props as one binary payload, and its materials.

use crate::state::AppState;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

/// The light of the map loaded last, to ask it where the characters stand.
static LIGHT: Mutex<Option<(String, Arc<source_formats::bsp::MapLight>)>> = Mutex::new(None);

/// The maps in the game's `maps` folder (names without `.bsp`), sorted.
pub fn list_maps(state: &AppState) -> Result<Vec<String>, String> {
    let vpk = state.vpk()?;
    let Some(root) = vpk.game_root() else { return Ok(Vec::new()) };
    // the .bsp files of a folder: their names (without .bsp), lower case
    let bsps = |dir: &std::path::Path| -> Vec<String> {
        std::fs::read_dir(dir)
            .map(|d| {
                d.flatten()
                    .filter(|e| e.path().is_file())
                    .filter_map(|e| e.file_name().to_string_lossy().to_ascii_lowercase().strip_suffix(".bsp").filter(|n| !n.is_empty() && !n.contains('/')).map(str::to_string))
                    .collect()
            })
            .unwrap_or_default()
    };
    let subdirs = |dir: &std::path::Path| -> Vec<String> {
        std::fs::read_dir(dir).map(|d| d.flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().to_string()).collect()).unwrap_or_default()
    };
    // the game's own
    let mut out: Vec<String> = bsps(&root.join("maps")).into_iter().filter(|n| n.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-' || b == b'.')).collect();
    // the others, by their path: the servers' (download/maps), the custom folders', the workshop's
    out.extend(bsps(&root.join("download").join("maps")).into_iter().map(|n| format!("download/maps/{n}")));
    for pack in subdirs(&root.join("custom")) {
        out.extend(bsps(&root.join("custom").join(&pack).join("maps")).into_iter().map(|n| format!("custom/{pack}/maps/{n}")));
    }
    let workshop = root.join("maps").join("workshop");
    out.extend(bsps(&workshop).into_iter().map(|n| format!("maps/workshop/{n}")));
    for id in subdirs(&workshop) {
        out.extend(bsps(&workshop.join(&id)).into_iter().map(|n| format!("maps/workshop/{id}/{n}")));
    }
    // Source Filmmaker's workshop items' maps: the items it unpacked (one folder of maps) and those Steam keeps (one folder per item)
    for dir in source_formats::steam::sfm_workshop_dirs(root) {
        out.extend(bsps(&dir.join("maps")).into_iter().map(|n| format!("sfm/{n}")));
        for id in subdirs(&dir) {
            out.extend(bsps(&dir.join(&id).join("maps")).into_iter().chain(bsps(&dir.join(&id))).map(|n| format!("sfm-workshop/{id}/{n}")));
        }
    }
    // the other Source games' maps (those whose content is mounted, as for the props), of a version the map reader reads (19 to 21)
    let readable = |p: &std::path::Path| -> bool {
        use std::io::Read;
        let mut head = [0u8; 8];
        std::fs::File::open(p).and_then(|mut f| f.read_exact(&mut head)).is_ok() && &head[..4] == b"VBSP" && (19..=21).contains(&u32::from_le_bytes([head[4], head[5], head[6], head[7]]))
    };
    for m in vpk.custom_mounts().into_iter().filter(|m| m.game) {
        let (Some(dir), Some(install)) = (m.root.file_name(), m.root.parent().and_then(|p| p.file_name())) else { continue };
        let (dir, install) = (dir.to_string_lossy().into_owned(), install.to_string_lossy().into_owned());
        if dir.contains('/') || install.contains('/') { continue; }
        let maps = m.root.join("maps");
        out.extend(bsps(&maps).into_iter().filter(|n| readable(&maps.join(format!("{n}.bsp")))).map(|n| format!("game/{install}/{dir}/{n}")));
    }
    // Garry's Mod's addons' maps (its workshop downloads), of a version the map reader reads
    out.extend(vpk.gmod_maps());
    if let Some(steam) = source_formats::vpk::steam_workshop(root) {
        for id in subdirs(&steam) {
            out.extend(bsps(&steam.join(&id)).into_iter().map(|n| format!("steam-workshop/{id}/{n}")));
        }
    }
    out.sort();
    out.dedup();
    Ok(out)
}

/// A map's file, by its name (see `VpkSet::map_path`).
fn map_bytes(vpk: &source_formats::VpkSet, name: &str) -> Result<Vec<u8>, String> {
    let path = vpk.map_path(name).ok_or("not a map name")?;
    std::fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))
}

/// A box's 12 triangles, wound counter-clockwise from outside.
fn box_triangles(lo: [f32; 3], hi: [f32; 3]) -> Vec<[[f32; 3]; 3]> {
    let c = |i: usize| [if i & 1 != 0 { hi[0] } else { lo[0] }, if i & 2 != 0 { hi[1] } else { lo[1] }, if i & 4 != 0 { hi[2] } else { lo[2] }];
    // (each side's corners counter-clockwise seen from outside)
    [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
        .iter()
        .flat_map(|q| [[c(q[0]), c(q[1]), c(q[2])], [c(q[0]), c(q[2]), c(q[3])]])
        .collect()
}

/// A map's area portals as their entities say (func_areaportal, func_areaportalwindow): the portal's key (its portalnumber, what vbsp gave
/// the portal between two areas), the door it opens and closes with (its target: CBaseDoor's UpdateAreaPortals opens it as the door opens
/// and closes it once the door is shut), whether it starts open (StartOpen, 1 unless it says), whether something else opens or closes it
/// (an output of the map's aimed at its name: what it does then is not known here) and whether it is a window (open or not by the
/// distance of the one looking).
fn map_area_portals(ents: &[std::collections::HashMap<String, String>]) -> Vec<Value> {
    let get = |e: &std::collections::HashMap<String, String>, k: &str| e.get(k).map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
    // the names the map's outputs are aimed at ("target,input,..." with commas or ESC between)
    let mut aimed = std::collections::HashSet::new();
    for e in ents {
        for (k, v) in e {
            if !k.starts_with("on") { continue; }
            for line in v.lines() {
                if let Some(t) = line.split(|c| c == ',' || c == '\u{1b}').next() { aimed.insert(t.trim().to_ascii_lowercase()); }
            }
        }
    }
    ents.iter()
        .filter_map(|e| {
            let class = get(e, "classname")?.to_ascii_lowercase();
            let window = match class.as_str() { "func_areaportal" => false, "func_areaportalwindow" => true, _ => return None };
            let key: u32 = get(e, "portalnumber")?.parse().ok()?;
            let name = get(e, "targetname").map(|n| n.to_ascii_lowercase());
            let toggled = name.as_ref().is_some_and(|n| aimed.contains(n) || aimed.iter().any(|a| a.ends_with('*') && n.starts_with(&a[..a.len() - 1])));
            Some(json!({ "key": key, "door": get(e, "target").map(|t| t.to_ascii_lowercase()), "startOpen": get(e, "startopen").map_or(true, |v| v != "0"), "toggled": toggled, "window": window }))
        })
        .collect()
}

/// A map's ropes as CRopeKeyframe makes them from its move_rope and keyframe_rope entities (rope.cpp): each entity with a next key
/// (`NextKey`) is a rope from it to that one; one that dangles (`Dangling` 1) hangs from it with no end held. Its keys as the entity reads
/// them: Slack, Width (2), TextureScale (4), Subdiv (2), Type (segments: 0 ten, 1 four, 2 two; five when not given), RopeMaterial
/// (cable/cable.vmt; the old RopeShader picks cable, rope or chain), Collide, Barbed. Its length is the distance between its ends.
fn map_ropes(ents: &[std::collections::HashMap<String, String>]) -> Vec<Value> {
    let get = |e: &std::collections::HashMap<String, String>, k: &str| e.iter().find(|(key, _)| key.eq_ignore_ascii_case(k)).map(|(_, v)| v.trim().to_string());
    let origin = |e: &std::collections::HashMap<String, String>| -> [f32; 3] {
        let v: Vec<f32> = get(e, "origin").map(|o| o.split_whitespace().filter_map(|x| x.parse().ok()).collect()).unwrap_or_default();
        if v.len() >= 3 { [v[0], v[1], v[2]] } else { [0.0; 3] }
    };
    let is_rope = |e: &std::collections::HashMap<String, String>| matches!(get(e, "classname").as_deref(), Some("move_rope" | "keyframe_rope"));
    let mut named: std::collections::HashMap<String, [f32; 3]> = std::collections::HashMap::new();
    for e in ents {
        if let Some(n) = get(e, "targetname") {
            named.entry(n.to_ascii_lowercase()).or_insert_with(|| origin(e));
        }
    }
    let mut out = Vec::new();
    for e in ents.iter().filter(|e| is_rope(e)) {
        let int = |k: &str| get(e, k).and_then(|v| v.parse::<f32>().ok().map(|f| f as i64));
        let num = |k: &str| get(e, k).and_then(|v| v.parse::<f32>().ok());
        let start = origin(e);
        let dangling = int("Dangling") == Some(1);
        let end = get(e, "NextKey").filter(|n| !n.is_empty()).and_then(|n| named.get(&n.to_ascii_lowercase()).copied());
        // (no next key and not dangling: no rope comes out of it)
        if end.is_none() && !dangling {
            continue;
        }
        let segments = match int("Type") {
            Some(0) => 10,
            Some(1) => 4,
            Some(_) => 2,
            None => 5,
        };
        let material = get(e, "RopeMaterial").filter(|m| m.to_ascii_lowercase().contains(".vmt")).map(|m| m.replace('\\', "/").to_ascii_lowercase()).unwrap_or_else(|| {
            match int("RopeShader") { Some(1) => "cable/rope.vmt", Some(2) => "cable/chain.vmt", _ => "cable/cable.vmt" }.to_string()
        });
        let length = end.map(|b| ((b[0] - start[0]).powi(2) + (b[1] - start[1]).powi(2) + (b[2] - start[2]).powi(2)).sqrt() as i64).unwrap_or(0);
        out.push(json!({
            "start": start, "end": end, "endLocked": !dangling, "length": length, "slack": int("Slack").unwrap_or(0),
            "width": num("Width").unwrap_or(2.0), "textureScale": num("TextureScale").unwrap_or(4.0), "subdiv": int("Subdiv").unwrap_or(2).clamp(0, 7),
            "segments": segments.clamp(2, 10), "material": material, "collide": int("Collide") == Some(1), "barbed": int("Barbed") == Some(1),
        }));
    }
    out
}

/// A map's particle systems that play from the start (info_particle_system with `start_active`: CParticleSystem::Activate): the
/// system (`effect_name`), where it is and how it is turned, and its control points 1.. (`cpoint1`..`cpoint63`: where the entities they
/// name are; null for none), and whether it is in the 3D skybox (`in_sky`: drawn there, as the game's skybox view draws what is in its
/// area). One that waits for an input to start is not played.
fn map_particles(ents: &[std::collections::HashMap<String, String>], in_sky: &dyn Fn([f32; 3]) -> bool) -> Vec<Value> {
    let get = |e: &std::collections::HashMap<String, String>, k: &str| e.iter().find(|(key, _)| key.eq_ignore_ascii_case(k)).map(|(_, v)| v.trim().to_string());
    let vec3 = |s: Option<String>| -> [f32; 3] {
        let v: Vec<f32> = s.map(|o| o.split_whitespace().filter_map(|x| x.parse().ok()).collect()).unwrap_or_default();
        if v.len() >= 3 { [v[0], v[1], v[2]] } else { [0.0; 3] }
    };
    let mut named: std::collections::HashMap<String, [f32; 3]> = std::collections::HashMap::new();
    for e in ents {
        if let Some(n) = get(e, "targetname") {
            named.entry(n.to_ascii_lowercase()).or_insert_with(|| vec3(get(e, "origin")));
        }
    }
    let mut out = Vec::new();
    for e in ents.iter().filter(|e| get(e, "classname").as_deref() == Some("info_particle_system")) {
        let Some(system) = get(e, "effect_name").filter(|s| !s.is_empty()) else { continue };
        if get(e, "start_active").and_then(|v| v.parse::<f32>().ok()).unwrap_or(0.0) == 0.0 {
            continue;
        }
        // (the control points it names, up to the last one named)
        let mut cps: Vec<Option<[f32; 3]>> = (1..64).map(|i| get(e, &format!("cpoint{i}")).filter(|n| !n.is_empty()).and_then(|n| named.get(&n.to_ascii_lowercase()).copied())).collect();
        while cps.last().is_some_and(|c| c.is_none()) { cps.pop(); }
        let origin = vec3(get(e, "origin"));
        out.push(json!({ "system": system, "origin": origin, "angles": vec3(get(e, "angles")), "controlPoints": cps, "sky": in_sky(origin) }));
    }
    out
}

/// A fog for the viewer. The game makes the fogs of its official maps (Valve's and the community ones it ships) radial whatever the
/// map says (CFogSystem::LevelInitPostEntity and CSkyCamera::Activate, `IsOfficialMap`).
/// The map's colour corrections (C_ColorCorrection): each `color_correction`'s lookup (its `filename`, a .raw of 32×32×32 RGB bytes,
/// red fastest, read from the game or the map's pakfile) put in the blob, with where it is and how it weighs: `maxweight` at most,
/// in full within `minfalloff` of it and none past `maxfalloff` (both -1: everywhere), and whether it starts disabled.
fn map_color_corrections(ents: &[std::collections::HashMap<String, String>], vpk: &source_formats::VpkSet, blob: &mut Vec<u8>) -> Vec<Value> {
    let get = |e: &std::collections::HashMap<String, String>, k: &str| e.iter().find(|(key, _)| key.eq_ignore_ascii_case(k)).map(|(_, v)| v.trim().to_string());
    let num = |e: &std::collections::HashMap<String, String>, k: &str, d: f32| get(e, k).and_then(|v| v.parse::<f32>().ok()).unwrap_or(d);
    ents.iter().filter(|e| get(e, "classname").is_some_and(|c| c.eq_ignore_ascii_case("color_correction"))).filter_map(|e| {
        let file = get(e, "filename")?.replace('\\', "/");
        let lut = vpk.read(&file).ok().filter(|b| b.len() >= 32 * 32 * 32 * 3)?;
        while blob.len() % 4 != 0 { blob.push(0); }
        let at = blob.len();
        blob.extend_from_slice(&lut[..32 * 32 * 32 * 3]);
        let o: Vec<f32> = get(e, "origin").map(|o| o.split_whitespace().filter_map(|x| x.parse().ok()).collect()).unwrap_or_default();
        Some(json!({ "name": get(e, "targetname").unwrap_or_default(), "file": file, "lut": at,
            "origin": if o.len() >= 3 { [o[0], o[1], o[2]] } else { [0.0; 3] },
            "minFalloff": num(e, "minfalloff", -1.0), "maxFalloff": num(e, "maxfalloff", -1.0), "maxWeight": num(e, "maxweight", 1.0),
            "disabled": get(e, "StartDisabled").is_some_and(|v| v == "1") }))
    }).collect()
}

fn fog_json(f: &source_formats::bsp::EntityFog, official: bool) -> Value {
    json!({
        "color": f.color, "start": f.start, "end": f.end, "max": f.max, "radial": f.radial || official,
        "blend": f.blend.map(|(color2, dir)| json!({ "color": color2, "dir": dir })),
    })
}

/// A door (or func_movelinear) as the viewer moves it: where and how it goes, its sounds, the props its opening animates, and what it
/// needs to run its inputs and outputs as the game's.
fn door_json(d: &source_formats::bsp::MapDoor) -> Value {
    let mut v = json!({ "name": d.name, "dir": d.dir, "distance": d.distance, "speed": d.speed, "startOpen": d.start_open, "center": d.center, "cycle": d.cycle, "closedAt": d.closed_at, "idle": d.idle,
        "anims": d.anims.iter().map(|(on, target, sequence)| json!({ "on": on, "target": target, "sequence": sequence })).collect::<Vec<_>>(),
        "sounds": d.sounds.as_ref().map(|s| json!({ "moving": s.moving, "arrived": s.arrived, "movingClosed": s.moving_closed, "arrivedClosed": s.arrived_closed, "loop": s.looping })) });
    let more = json!({ "linear": d.linear, "wait": d.wait, "toggle": d.toggle, "locked": d.locked, "touch": d.touch, "forceClosed": d.force_closed, "obsoleteOpen": d.obsolete_open, "openedElsewhere": d.opened_elsewhere, "min": d.min, "max": d.max, "outputs": outputs_json(&d.outputs) });
    if let (Some(a), Value::Object(b)) = (v.as_object_mut(), more) { a.extend(b); }
    v
}

/// Entity outputs as the viewer runs them (see source_formats::bsp::MapOutput).
fn outputs_json(outputs: &[source_formats::bsp::MapOutput]) -> Value {
    Value::Array(outputs.iter().map(|o| json!({ "output": o.output, "target": o.target, "input": o.input, "param": o.param, "delay": o.delay, "times": o.times })).collect())
}

const SOLDIER_STATUE_MODEL: &str = "models/soldier_statue/soldier_statue.mdl";
/// The statue's name among the map's props (what the view knows it by).
const SOLDIER_STATUE_NAME: &str = "__soldier_statue";

/// Where the game puts the Soldier statue on a map of its own (s_StatueMaps in tf_gamerules.cpp): its origin and yaw.
fn soldier_statue(map: &str) -> Option<([f32; 3], f32)> {
    const MAPS: &[(&str, [f32; 3], f32)] = &[
        ("ctf_2fort", [483.0, 613.0, 0.0], 180.0), ("cp_dustbowl", [-596.0, 2650.0, -256.0], 180.0), ("cp_granary", [-544.0, -510.0, -416.0], 180.0),
        ("cp_well", [1255.0, 515.0, -512.0], 180.0), ("cp_foundry", [-85.0, 912.0, 0.0], -90.0), ("cp_gravelpit", [-4624.0, 660.0, -512.0], 0.0),
        ("ctf_well", [1000.0, -240.0, -512.0], 180.0), ("cp_badlands", [808.0, -1079.0, 64.0], 135.0), ("pl_goldrush", [-2780.0, -650.0, 0.0], 90.0),
        ("pl_badwater", [2690.0, -416.0, 131.0], -90.0), ("plr_pipeline", [220.0, -2527.0, 128.0], 90.0), ("cp_gorge", [-6970.0, 5920.0, -42.0], 0.0),
        ("ctf_doublecross", [1304.0, -206.0, 8.0], 180.0), ("pl_thundermountain", [-720.0, -1058.0, 128.0], -90.0), ("cp_mountainlab", [-2930.0, 1606.0, -1069.0], 90.0),
        ("cp_degrootkeep", [-1000.0, 4580.0, -255.0], -25.0), ("pl_barnblitz", [3415.0, -2144.0, -54.0], 90.0), ("pl_upward", [-736.0, -2275.0, 63.0], 0.0),
        ("plr_hightower", [5632.0, 7747.0, 8.0], 0.0), ("koth_viaduct", [-979.0, 0.0, 240.0], 180.0), ("koth_king", [715.0, -395.0, -224.0], 135.0),
        ("sd_doomsday", [-1025.0, 675.0, 128.0], 90.0), ("cp_mercenarypark", [-2800.0, -775.0, -40.0], 0.0), ("ctf_turbine", [718.0, 0.0, -256.0], 180.0),
        ("koth_harvest_final", [-1428.0, 220.0, -15.0], 0.0), ("pl_swiftwater_final1", [706.0, -2785.0, -934.0], 0.0), ("pl_frontier_final", [3070.0, -3013.0, -193.0], -90.0),
        ("cp_process_final", [650.0, -980.0, 535.0], 90.0), ("cp_gullywash_final1", [200.0, 83.0, 47.0], -102.0), ("cp_sunshine", [-4725.0, 5860.0, 65.0], 180.0),
    ];
    let stem = map.rsplit(['/', '\\']).next().unwrap_or(map).trim_end_matches(".bsp");
    MAPS.iter().find(|(m, _, _)| m.eq_ignore_ascii_case(stem)).map(|&(_, o, y)| (o, y))
}

fn push_f32(blob: &mut Vec<u8>, v: &[f32]) -> usize {
    let at = blob.len();
    for x in v {
        blob.extend_from_slice(&x.to_le_bytes());
    }
    at
}

/// A map as `[u32 json length][json][pad to 4][blob]`: the meshes (offsets into the blob of their f32 / u32 arrays), the props, the spawn
/// points, the lightmap atlas (RGBA), the sky and the bounds. The files the map packs are mounted first (its materials and models).
pub fn load_map(state: &AppState, name: &str) -> Result<Vec<u8>, String> {
    let vpk = state.vpk()?;
    vpk.mount_map(name).map_err(|e| e.to_string())?;
    let bytes = map_bytes(&vpk, name)?;
    // (a prop entity is lit at its model's illumination position: studiohdr_t's illumposition, after id, version, checksum, name,
    // length and eyeposition)
    let illum = |model: &str| -> Option<[f32; 3]> {
        let mdl = vpk.read(model).ok()?;
        let f = |o: usize| mdl.get(o..o + 4).map(|b| f32::from_le_bytes(b.try_into().unwrap()));
        Some([f(92)?, f(96)?, f(100)?]).filter(|v| v.iter().all(|x| x.is_finite()))
    };
    // (a static prop's collision: its model's .phy, or its hull's box for m_Solid 2, SOLID_BBOX; studiohdr_t's hull_min/max at 104)
    let collision = |model: &str, solid: u8| -> Option<Vec<[[f32; 3]; 3]>> {
        if solid == 2 {
            let mdl = vpk.read(model).ok()?;
            let f = |o: usize| mdl.get(o..o + 4).map(|b| f32::from_le_bytes(b.try_into().unwrap()));
            let (lo, hi) = ([f(104)?, f(108)?, f(112)?], [f(116)?, f(120)?, f(124)?]);
            return Some(box_triangles(lo, hi));
        }
        let phy = vpk.read(&format!("{}.phy", model.strip_suffix(".mdl")?)).ok()?;
        Some(source_formats::phy::triangles(&phy)).filter(|t| !t.is_empty())
    };
    // (the Soldier statue the game puts up on its maps in the Soldier's holiday, there but hidden till asked for: see soldier_statue)
    let statue: Vec<_> = soldier_statue(name).into_iter().map(|(o, yaw)| {
        std::collections::HashMap::from([
            ("classname".to_string(), "prop_dynamic".to_string()),
            ("model".to_string(), SOLDIER_STATUE_MODEL.to_string()),
            ("origin".to_string(), format!("{} {} {}", o[0], o[1], o[2])),
            ("angles".to_string(), format!("0 {yaw} 0")),
            ("solid".to_string(), "2".to_string()),
            ("targetname".to_string(), SOLDIER_STATUE_NAME.to_string()),
        ])
    }).collect();
    let map = source_formats::bsp::read_with_extra(&bytes, &illum, &collision, &statue).map_err(|e| e.to_string())?;
    // (the game's own maps, in its maps folder, stand for its official ones: their fogs are radial, see fog_json)
    let official = !name.contains('/');
    let mut blob = Vec::new();
    let meshes: Vec<_> = map
        .meshes
        .iter()
        .map(|m| {
            let pos = push_f32(&mut blob, &m.positions);
            let normal = push_f32(&mut blob, &m.normals);
            let uv = push_f32(&mut blob, &m.uvs);
            let lightmap = push_f32(&mut blob, &m.lightmap_uvs);
            let blend = push_f32(&mut blob, &m.blend);
            let tangent_s = push_f32(&mut blob, &m.tangents_s);
            let tangent_t = push_f32(&mut blob, &m.tangents_t);
            // (its runs of indices by visibility group: start, count, group, u32 each)
            let vis_runs = (!m.vis_runs.is_empty()).then(|| {
                let at = blob.len();
                for r in &m.vis_runs { for x in r { blob.extend_from_slice(&x.to_le_bytes()); } }
                at
            });
            let index = blob.len();
            for i in &m.indices {
                blob.extend_from_slice(&i.to_le_bytes());
            }
            json!({ "material": m.material, "vertexCount": m.positions.len() / 3, "indexCount": m.indices.len(), "pos": pos, "normal": normal, "uv": uv, "lightmap": lightmap, "blend": blend, "tangentS": tangent_s, "tangentT": tangent_t, "index": index, "sky": m.sky, "door": m.door, "tint": m.tint, "spin": m.spin, "window": m.window, "fader": m.fader, "texSize": m.tex_size, "visRuns": vis_runs, "visRunCount": m.vis_runs.len() })
        })
        .collect();
    let lightmap = blob.len();
    blob.extend_from_slice(&map.lightmap);
    let props: Vec<_> = map.props.iter().map(|p| json!({ "index": p.static_index, "model": p.model, "origin": p.origin, "angles": p.angles, "skin": p.skin, "scale": p.scale, "ambient": p.ambient, "sunlit": p.sunlit, "key": p.key.map(|(dir, color)| json!({ "dir": dir, "color": color })), "animation": p.animation, "sky": p.sky, "door": p.door, "name": p.name, "tint": p.tint, "physics": p.physics, "solid": p.solid, "kit": p.kit, "fade": p.fade, "clusters": (!p.leaves.is_empty()).then(|| map.light.clusters_of(&p.leaves)), "cubemap": source_formats::bsp::nearest_cubemap(&map.cubemaps, p.lighting_origin.unwrap_or(p.origin)) })).collect();
    // what the game draws from where (its PVS): the tree, the leaves' clusters and the rows of the PVS (little-endian f32 / i32 / bytes)
    let vis = map.light.vis().map(|v| {
        let planes = push_f32(&mut blob, &v.planes);
        let nodes = blob.len();
        for x in &v.nodes { blob.extend_from_slice(&x.to_le_bytes()); }
        let leaves = blob.len();
        for x in &v.leaf_clusters { blob.extend_from_slice(&x.to_le_bytes()); }
        let pvs = blob.len();
        blob.extend_from_slice(&v.pvs);
        // the visibility groups: where each one's clusters start (one more than there are groups), then the clusters (u32)
        let group_starts = blob.len();
        let mut at = 0u32;
        for g in &map.vis_groups { blob.extend_from_slice(&at.to_le_bytes()); at += g.len() as u32; }
        blob.extend_from_slice(&at.to_le_bytes());
        let group_clusters = blob.len();
        for g in &map.vis_groups { for c in g { blob.extend_from_slice(&c.to_le_bytes()); } }
        // each leaf's area (u32), and each area's portals as JSON (portal key, the other area)
        let leaf_areas = blob.len();
        for a in &v.leaf_areas { blob.extend_from_slice(&a.to_le_bytes()); }
        let portal_verts = push_f32(&mut blob, &v.portal_verts);
        json!({ "leafAreas": leaf_areas, "areas": v.areas, "portalVerts": portal_verts, "portalVertCount": v.portal_verts.len() / 3, "groups": map.vis_groups.len(), "groupStarts": group_starts, "groupClusters": group_clusters, "planes": planes, "planeCount": v.planes.len() / 4, "nodes": nodes, "nodeCount": v.nodes.len() / 3, "head": v.head, "leaves": leaves, "leafCount": v.leaf_clusters.len(), "clusters": v.clusters, "row": v.row, "pvs": pvs })
    });
    // the average light of the lit faces (linear), to set the exposure by, as the game's auto exposure does
    let page = (map.lightmap_width * map.lightmap_height * 4) as usize;
    let (mut sum, mut n) = (0.0f64, 0usize);
    for px in map.lightmap[..page.min(map.lightmap.len())].chunks_exact(4) {
        if px[0] | px[1] | px[2] == 0 {
            continue;
        }
        let lum = 0.2126 * (px[0] as f64 / 255.0).powi(2) + 0.7152 * (px[1] as f64 / 255.0).powi(2) + 0.0722 * (px[2] as f64 / 255.0).powi(2);
        sum += lum * source_formats::bsp::LIGHTMAP_RANGE as f64;
        n += 1;
    }
    let average_light = if n > 0 { sum / n as f64 } else { 0.0 };
    let spawns: Vec<_> = map.spawns.iter().map(|s| json!({ "origin": s.origin, "yaw": s.yaw, "team": s.team, "disabled": s.disabled, "classes": s.classes, "summary": s.summary })).collect();
    let ents = source_formats::bsp::entities(&bytes).unwrap_or_default();
    let ropes = map_ropes(&ents);
    let area_portals = map_area_portals(&ents);
    // (whether its ropes may carry holiday lights: tf_gamerules' ropes_holiday_lights_allowed, 1 unless the map says)
    let rope_lights = !ents.iter().any(|e| e.get("classname").is_some_and(|c| c.eq_ignore_ascii_case("tf_gamerules"))
        && e.iter().any(|(k, v)| k.eq_ignore_ascii_case("ropes_holiday_lights_allowed") && v.trim() == "0"));
    let particles = map_particles(&ents, &|p| map.in_skybox(p));
    let color_corrections = map_color_corrections(&ents, &vpk, &mut blob);
    // the detail sprites: their sheet's sprites, and each one as 16 f32 in the blob (origin, angles, sprite, light, orientation, kind,
    // scale, shape angle and size), with the sheet's material (worldspawn's detailmaterial) and how far they are drawn (cl_detaildist and
    // cl_detailfade, or less by an env_detail_controller)
    let details = {
        let d = source_formats::bsp::detail_sprites(&bytes);
        let get = |e: &std::collections::HashMap<String, String>, k: &str| e.iter().find(|(key, _)| key.eq_ignore_ascii_case(k)).map(|(_, v)| v.trim().to_string());
        let class = |e: &std::collections::HashMap<String, String>, c: &str| get(e, "classname").is_some_and(|v| v.eq_ignore_ascii_case(c));
        let material = ents.iter().find(|e| class(e, "worldspawn")).and_then(|e| get(e, "detailmaterial")).filter(|m| !m.is_empty()).unwrap_or_else(|| "detail/detailsprites".to_string());
        let controller = ents.iter().find(|e| class(e, "env_detail_controller"));
        let num = |k: &str| controller.and_then(|e| get(e, k)).and_then(|v| v.parse::<f32>().ok());
        let (fade, dist) = (num("fademindist").map_or(400.0, |v| v.min(400.0)), num("fademaxdist").map_or(1200.0, |v| v.min(1200.0)));
        if d.objects.is_empty() { Value::Null } else {
            while blob.len() % 4 != 0 { blob.push(0); }
            let at = blob.len();
            for o in &d.objects {
                let v = [o.origin[0], o.origin[1], o.origin[2], o.angles[0], o.angles[1], o.angles[2], o.sprite as f32, o.light[0], o.light[1], o.light[2],
                    o.orientation as f32, o.kind as f32, o.scale, o.shape_angle as f32, o.shape_size as f32, 0.0];
                push_f32(&mut blob, &v);
            }
            json!({ "material": material.replace('\\', "/"), "sprites": d.sprites, "objects": at, "count": d.objects.len(), "fade": fade, "dist": dist })
        }
    };
    let faders: Vec<_> = map.faders.iter().map(|f| json!({ "name": f.name, "alpha": f.alpha })).collect();
    let header = serde_json::to_vec(&json!({
        "ropes": ropes,
        "ropeLights": rope_lights,
        "areaPortals": area_portals,
        "windows": map.windows.iter().map(|w| json!({ "key": w.key, "mins": w.mins, "maxs": w.maxs, "fadeStart": w.fade_start, "fadeDist": w.fade_dist, "limit": w.limit })).collect::<Vec<_>>(),
        "particles": particles,
        "colorCorrections": color_corrections,
        "details": details,
        "name": name,
        "meshes": meshes,
        "props": props,
        "spawns": spawns,
        "lightmap": { "width": map.lightmap_width, "height": map.lightmap_height, "pages": source_formats::bsp::LIGHTMAP_PAGES, "offset": lightmap, "range": source_formats::bsp::LIGHTMAP_RANGE, "average": average_light },
        "sun": map.sun.map(|s| json!({ "dir": s.dir, "color": s.color })),
        "exposureMin": map.exposure_min,
        "cubemaps": map.cubemaps,
        "shadow": map.shadow.map(|s| json!({ "dir": s.dir, "color": s.color, "distance": s.distance })),
        "exposureMax": map.exposure_max,
        "sky": map.sky,
        "fog": map.fog.map(|f| fog_json(&f, official)),
        "fogControllers": map.fog_controllers.iter().map(|(name, f)| json!({ "name": name, "fog": f.map(|f| fog_json(&f, official)) })).collect::<Vec<_>>(),
        "fogStart": map.fog_start,
        "doors": map.doors.iter().map(door_json).collect::<Vec<_>>(),
        "triggers": map.triggers.iter().map(|t| json!({ "min": t.min, "max": t.max, "open": t.open, "close": t.close, "name": t.name, "brushes": t.brushes, "outputs": outputs_json(&t.outputs), "teams": t.teams, "disabled": t.disabled, "wait": t.wait })).collect::<Vec<_>>(),
        "faders": faders,
        "relays": map.relays.iter().map(|r| json!({ "name": r.name, "outputs": outputs_json(&r.outputs), "disabled": r.disabled })).collect::<Vec<_>>(),
        "autos": outputs_json(&map.autos),
        "water": map.water.iter().map(|w| json!({ "planes": w.planes, "slime": w.slime })).collect::<Vec<_>>(),
        "regens": map.regens.iter().map(|r| json!({ "min": r.min, "max": r.max, "brushes": r.brushes, "team": r.team, "model": r.model, "disabled": r.disabled })).collect::<Vec<_>>(),
        "hurts": map.hurts.iter().map(|h| json!({ "min": h.min, "max": h.max, "brushes": h.brushes, "damage": h.damage, "damageType": h.damage_type, "damageCap": h.damage_cap, "doubling": h.doubling, "noForce": h.no_force, "teams": h.teams })).collect::<Vec<_>>(),
        "spins": map.spins.iter().map(|s| json!({ "origin": s.origin, "axis": s.axis, "speed": s.speed })).collect::<Vec<_>>(),
        "sprites": map.sprites.iter().map(|s| json!({ "origin": s.origin, "material": s.material, "scale": s.scale, "color": s.color, "alpha": s.alpha, "mode": s.mode, "fx": s.fx, "proxy": s.proxy, "sky": s.sky, "spin": s.spin })).collect::<Vec<_>>(),
        "beams": map.beams.iter().map(|b| json!({ "origin": b.origin, "dir": b.dir, "width": b.width, "length": b.length, "color": b.color, "sky": b.sky, "spin": b.spin })).collect::<Vec<_>>(),
        "skyCamera": map.sky_camera.map(|c| json!({ "origin": c.origin, "scale": c.scale, "fog": c.fog.map(|f| fog_json(&f, official)) })),
        "bounds": map.bounds,
        "vis": vis,
    }))
    .map_err(|e| e.to_string())?;
    *LIGHT.lock().unwrap() = Some((name.to_string(), Arc::new(map.light)));
    let mut out = Vec::with_capacity(8 + header.len() + blob.len());
    out.extend_from_slice(&(header.len() as u32).to_le_bytes());
    out.extend_from_slice(&header);
    while out.len() % 4 != 0 {
        out.push(0);
    }
    out.extend_from_slice(&blob);
    Ok(out)
}

/// What a player moves against in the loaded map (see `MapLight::player_collision`); empty when no map is loaded or it is another.
pub fn player_collision(name: &str) -> Vec<u8> {
    LIGHT.lock().unwrap().as_ref().filter(|(n, _)| n == name).map(|(_, l)| l.player_collision()).unwrap_or_default()
}

/// The light of the loaded map at points (map units): per point its ambient cube (+X -X +Y -Y +Z -Z, linear) and its key light (the
/// direction toward it and its colour), as the game would light a character there; null when no map is loaded or it is another.
pub fn light_at(name: &str, points: &[[f32; 3]]) -> Result<serde_json::Value, String> {
    let light = LIGHT.lock().unwrap().as_ref().filter(|(n, _)| n == name).map(|(_, l)| l.clone());
    let Some(light) = light else { return Ok(serde_json::Value::Null) };
    Ok(serde_json::Value::Array(
        points
            .iter()
            .map(|&p| {
                let at = light.light_at(p);
                json!({ "cube": at.cube, "key": at.key.map(|(dir, color)| json!({ "dir": dir, "color": color })) })
            })
            .collect(),
    ))
}

/// A map material as `[u32 json length][json][pad to 4][blob]`: its shader, the parameters that change how it is drawn, and its base
/// textures (RGBA) no bigger than `max_size`.
/// Which of these map materials reflect "the cubemap of the level" (env_cubemap): a prop's take the cubemap nearest it.
pub fn map_materials_reflect(state: &AppState, names: &[String]) -> Result<Vec<bool>, String> {
    let vpk = state.vpk()?;
    Ok(names.iter().map(|n| source_formats::bsp::reflects_level_cubemap(&vpk, n)).collect())
}

/// A map material for the renderer: a JSON header (shader, parameters, proxies, textures) and the textures' bytes after it. A texture is
/// RGBA (`offset`), or with `compressed` a DXT one as the file keeps it (`format` dxt1 / dxt3 / dxt5, and `levels`: each level's
/// `offset` and `size`, the largest first, down to 1 x 1).
pub fn map_material(state: &AppState, name: &str, max_size: u32, level_cubemap: Option<&str>, compressed: bool, pyroland: bool) -> Result<Vec<u8>, String> {
    let vpk = state.vpk()?;
    let m = source_formats::bsp::map_material_compressed(&vpk, name, max_size.clamp(16, 4096), level_cubemap, compressed, pyroland)?;
    let mut blob = Vec::new();
    let mut put = |bytes: &[u8]| {
        let offset = blob.len();
        blob.extend_from_slice(bytes);
        while blob.len() % 4 != 0 {
            blob.push(0);
        }
        offset
    };
    let mut textures: Vec<_> = m
        .textures
        .iter()
        .map(|(slot, img)| json!({ "slot": slot, "width": img.width, "height": img.height, "offset": put(&img.rgba) }))
        .collect();
    use source_formats::vtf::Format;
    for (slot, b) in &m.compressed {
        let format = match b.format { Format::Dxt3 => "dxt3", Format::Dxt5 => "dxt5", _ => "dxt1" };
        let levels: Vec<_> = b.levels.iter().map(|l| json!({ "offset": put(l), "size": l.len() })).collect();
        textures.push(json!({ "slot": slot, "width": b.width, "height": b.height, "format": format, "levels": levels }));
    }
    // an HDR cubemap's faces as half floats (linear light, unclamped)
    for (i, (w, h, half)) in m.hdr_env.iter().enumerate() {
        let bytes: Vec<u8> = half.iter().flat_map(|v| v.to_le_bytes()).collect();
        textures.push(json!({ "slot": format!("env{i}"), "width": w, "height": h, "hdr": true, "offset": put(&bytes) }));
    }
    let proxies: Vec<_> = m.proxies.iter().map(|p| json!({ "name": p.name, "params": p.params })).collect();
    // its base texture's reflectivity: the colour the game gives the debris a bullet knocks off it (GetColorForSurface)
    let reflectivity = m.params.get("$basetexture").and_then(|t| {
        let t = t.replace('\\', "/").to_lowercase();
        vpk.read(&format!("materials/{}.vtf", t.trim_end_matches(".vtf"))).ok()
    }).and_then(|b| source_formats::vtf::reflectivity(&b));
    let header = serde_json::to_vec(&json!({ "shader": m.shader, "params": m.params, "textures": textures, "proxies": proxies, "mapping": m.mapping, "reflectivity": reflectivity })).map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(8 + header.len() + blob.len());
    out.extend_from_slice(&(header.len() as u32).to_le_bytes());
    out.extend_from_slice(&header);
    while out.len() % 4 != 0 {
        out.push(0);
    }
    out.extend_from_slice(&blob);
    Ok(out)
}

/// A 3x4 row-major transform.
type M34 = [f32; 12];

fn quat_pos(q: [f32; 4], p: [f32; 3]) -> M34 {
    let [x, y, z, w] = q;
    [
        1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - z * w), 2.0 * (x * z + y * w), p[0],
        2.0 * (x * y + z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - x * w), p[1],
        2.0 * (x * z - y * w), 2.0 * (y * z + x * w), 1.0 - 2.0 * (x * x + y * y), p[2],
    ]
}

fn mul34(a: &M34, b: &M34) -> M34 {
    let mut o = [0.0; 12];
    for r in 0..3 {
        for c in 0..4 {
            o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + if c == 3 { a[r * 4 + 3] } else { 0.0 };
        }
    }
    o
}

/// A model as a map shows it: its vertices in the pose of its first sequence (the game draws a prop posed by its bones, and a model's
/// bind pose can be turned from that: a resupply locker's is a quarter turn off), as `load_model` encodes a model.
/// The lighting the map baked into its static props' vertices (`sp_hdr_<n>.vhv`, else `sp_<n>.vhv`, in its own files), as the game
/// draws them by: for each of `indices` (the props' static numbers), RGBA bytes (gamma, half the light: the game doubles it) for
/// every vertex of the model's meshes as `load_map_model` gives them (each body part's first model). A prop the map baked nothing
/// for (or whose list doesn't fit its model) has all zero there, and so does a mesh the game doesn't draw by it: one whose material
/// (in the prop's skin, `skins` by `indices`) is VertexLitGeneric with a bump map or a light warp, which the game's shader lights
/// with the prop's ambient cube and lights instead (vertexlitgeneric_dx9_helper.cpp: the bump path takes no static vertex light).
pub fn load_map_prop_light(state: &AppState, map: &str, path: &str, indices: &[u32], skins: &[i32]) -> Result<Vec<u8>, String> {
    let vpk = state.vpk()?;
    vpk.mount_map(map).map_err(|e| e.to_string())?;
    let model = source_formats::model::load(&vpk, &path.to_ascii_lowercase()).map_err(|e| e.to_string())?;
    // the meshes the lighting lists (all of every body part's models), and which of them are drawn
    let mut all: Vec<(&source_formats::model::Mesh, bool)> = Vec::new();
    for part in &model.body_parts {
        for (m, sub) in part.models.iter().enumerate() {
            all.extend(sub.meshes.iter().map(|mesh| (mesh, m == 0)));
        }
    }
    let drawn: usize = all.iter().filter(|(_, d)| *d).map(|(m, _)| m.vertex_ids.len()).sum();
    // whether a material takes the baked light (by its path)
    let mut takes: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
    let mut takes_light = |material: &str| -> bool {
        *takes.entry(material.to_string()).or_insert_with(|| {
            let Ok(vmt) = source_formats::vmt::load(&vpk, material) else { return true };
            let set = |k: &str| vmt.get(k).is_some_and(|v| !v.trim().is_empty());
            !(vmt.shader == "vertexlitgeneric" && (set("$bumpmap") || set("$lightwarptexture")))
        })
    };
    let mut out = vec![0u8; indices.len() * drawn * 4];
    for (k, &index) in indices.iter().enumerate() {
        let Some(file) = vpk.map_file(map, &format!("sp_hdr_{index}.vhv")).or_else(|| vpk.map_file(map, &format!("sp_{index}.vhv"))) else { continue };
        let Some(lists) = vhv_lists(&file) else { continue };
        // the first level of detail's lists, a mesh each, in the model's order
        let lod0: Vec<&[u8]> = lists.iter().filter(|(lod, _)| *lod == 0).map(|(_, l)| *l).collect();
        if lod0.len() != all.len() || all.iter().zip(&lod0).any(|((m, _), l)| m.vertex_ids.iter().any(|&v| (v as usize + 1) * 4 > l.len())) {
            continue;
        }
        let mut at = k * drawn * 4;
        let skin = skins.get(k).copied().unwrap_or(0).max(0) as usize;
        for ((mesh, shown), list) in all.iter().zip(&lod0) {
            if !shown {
                continue;
            }
            if !takes_light(mesh.materials.get(skin).unwrap_or(&mesh.material)) {
                at += mesh.vertex_ids.len() * 4;
                continue;
            }
            for &v in &mesh.vertex_ids {
                let c = &list[v as usize * 4..v as usize * 4 + 4];
                // (stored as BGRA)
                out[at..at + 4].copy_from_slice(&[c[2], c[1], c[0], 255]);
                at += 4;
            }
        }
    }
    Ok(out)
}

/// The lists of a `.vhv` file: (level of detail, its vertices' colours, 4 bytes each).
fn vhv_lists(file: &[u8]) -> Option<Vec<(u32, &[u8])>> {
    let u32_at = |at: usize| file.get(at..at + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    if u32_at(0)? != 2 || u32_at(12)? != 4 {
        return None;
    }
    let meshes = u32_at(20)? as usize;
    (0..meshes)
        .map(|m| {
            let h = 40 + m * 28;
            let (lod, count, offset) = (u32_at(h)?, u32_at(h + 4)? as usize, u32_at(h + 8)? as usize);
            Some((lod, file.get(offset..offset + count * 4)?))
        })
        .collect()
}

pub fn load_map_model(state: &AppState, path: &str) -> Result<Vec<u8>, String> {
    let vpk = state.vpk()?;
    let mut model = source_formats::model::load(&vpk, &path.to_ascii_lowercase()).map_err(|e| e.to_string())?;
    let set = state.anim_set(path).ok();
    let n = model.bones.len();
    if let Some(set) = set.filter(|s| s.num_sequences() > 0 && n > 0) {
        let clip = set.bake(0, &set.default_pose_params());
        if clip.frames > 0 && clip.num_bones == n {
            let mut world: Vec<M34> = Vec::with_capacity(n);
            for (i, bone) in model.bones.iter().enumerate() {
                let p = [clip.pos[i * 3], clip.pos[i * 3 + 1], clip.pos[i * 3 + 2]];
                let q = [clip.quat[i * 4], clip.quat[i * 4 + 1], clip.quat[i * 4 + 2], clip.quat[i * 4 + 3]];
                let local = quat_pos(q, p);
                let w = if bone.parent >= 0 && (bone.parent as usize) < i { mul34(&world[bone.parent as usize], &local) } else { local };
                world.push(w);
            }
            let skin: Vec<M34> = model.bones.iter().zip(&world).map(|(b, w)| mul34(w, &b.pose_to_bone)).collect();
            for part in &mut model.body_parts {
                for sub in &mut part.models {
                    for mesh in &mut sub.meshes {
                        let verts = mesh.positions.len() / 3;
                        for v in 0..verts {
                            let mut m = [0.0f32; 12];
                            let mut total = 0.0;
                            for k in 0..4 {
                                let w = mesh.bone_weights.get(v * 4 + k).copied().unwrap_or(0.0);
                                let b = mesh.bone_indices.get(v * 4 + k).copied().unwrap_or(0) as usize;
                                if w <= 0.0 || b >= n {
                                    continue;
                                }
                                for (o, s) in m.iter_mut().zip(&skin[b]) {
                                    *o += s * w;
                                }
                                total += w;
                            }
                            if total <= 0.0 {
                                continue;
                            }
                            let p = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]];
                            let nn = [mesh.normals[v * 3], mesh.normals[v * 3 + 1], mesh.normals[v * 3 + 2]];
                            for r in 0..3 {
                                mesh.positions[v * 3 + r] = (m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]) / total;
                                mesh.normals[v * 3 + r] = (m[r * 4] * nn[0] + m[r * 4 + 1] * nn[1] + m[r * 4 + 2] * nn[2]) / total;
                            }
                            if let Some(t) = mesh.tangents.get(v * 4..v * 4 + 3).map(|t| [t[0], t[1], t[2]]) {
                                for r in 0..3 {
                                    mesh.tangents[v * 4 + r] = (m[r * 4] * t[0] + m[r * 4 + 1] * t[1] + m[r * 4 + 2] * t[2]) / total;
                                }
                            }
                            let l = (mesh.normals[v * 3].powi(2) + mesh.normals[v * 3 + 1].powi(2) + mesh.normals[v * 3 + 2].powi(2)).sqrt();
                            if l > 1e-8 {
                                for r in 0..3 {
                                    mesh.normals[v * 3 + r] /= l;
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    Ok(crate::payload::encode(&model))
}

/// The sounds of a map, as the game plays them around the listener: its `ambient_generic`s (where each is, the waves it plays, its
/// radius, volume and pitch, whether it is heard everywhere, loops, starts silent) and its soundscapes (`env_soundscape`: where each zone
/// is, its radius, the soundscape it plays; and each soundscape played, flattened: its looping waves and its random ones, with their
/// volumes, pitches and times). Positions in the map's units.
pub fn map_sounds(state: &AppState, name: &str) -> Result<Value, String> {
    use source_formats::kv::{self, Node};
    let vpk = state.vpk()?;
    vpk.mount_map(name).map_err(|e| e.to_string())?;
    let bytes = map_bytes(&vpk, name)?;
    let ents = source_formats::bsp::entities(&bytes).map_err(|e| e.to_string())?;
    let voice = state.voice().ok();
    // a wave, or a sound script's waves (and its volume / pitch when it gives them)
    let waves_of = |message: &str| -> Vec<String> {
        let m = message.trim();
        if m.to_ascii_lowercase().ends_with(".wav") || m.to_ascii_lowercase().ends_with(".mp3") {
            return vec![source_formats::soundscript::clean_wave(m)];
        }
        voice.as_ref().and_then(|v| v.sound(m)).map(|e| e.waves.clone()).unwrap_or_default()
    };
    let num = |e: &std::collections::HashMap<String, String>, k: &str, d: f32| e.get(k).and_then(|v| v.trim().parse::<f32>().ok()).unwrap_or(d);
    let origin = |e: &std::collections::HashMap<String, String>| -> [f32; 3] {
        let v: Vec<f32> = e.get("origin").map(|o| o.split_whitespace().filter_map(|x| x.parse().ok()).collect()).unwrap_or_default();
        if v.len() >= 3 { [v[0], v[1], v[2]] } else { [0.0; 3] }
    };
    // (where named entities are: a soundscape's position0..7 name them)
    let mut named: std::collections::HashMap<String, [f32; 3]> = std::collections::HashMap::new();
    for e in &ents {
        if let Some(t) = e.get("targetname") {
            named.entry(t.to_ascii_lowercase()).or_insert_with(|| origin(e));
        }
    }
    let mut ambients = Vec::new();
    let mut zones = Vec::new();
    for e in &ents {
        match e.get("classname").map(|s| s.as_str()) {
            Some("ambient_generic") => {
                let Some(message) = e.get("message") else { continue };
                let waves = waves_of(message);
                if waves.is_empty() {
                    continue;
                }
                let flags = num(e, "spawnflags", 0.0) as i32;
                let radius = num(e, "radius", 1250.0);
                let everywhere = flags & 1 != 0;
                // (CAmbientGeneric::Spawn: its sound level from its radius, ComputeSoundlevel: 40 dB at the radius; none when heard everywhere.
                // A sound script's own sound level is what plays, though: UTIL_EmitAmbientSound hands a script name to the sound emitter, which
                // takes the script's, Activate's SND_CHANGE_VOL | SND_CHANGE_PITCH keeping the entity's volume and pitch)
                let script = voice.as_ref().and_then(|v| v.sound(message.trim()));
                let soundlevel = match script {
                    Some(s) => s.soundlevel,
                    None if radius > 0.0 && !everywhere => (40.0 + 20.0 * (radius / 36.0).log10()).trunc(),
                    None => 0.0,
                };
                // (SourceEntityName: it plays where that entity is, moving with it: koth_sawmill's blades)
                let source = e.get("sourceentityname").map(|s| s.trim().to_ascii_lowercase()).filter(|s| !s.is_empty());
                ambients.push(json!({
                    "origin": origin(e), "waves": waves, "radius": radius, "soundlevel": soundlevel, "volume": (num(e, "health", 10.0) / 10.0).clamp(0.0, 1.0),
                    "pitch": num(e, "pitch", 100.0) / 100.0, "everywhere": soundlevel <= 0.0, "silent": flags & 16 != 0, "looped": flags & 32 == 0,
                    "source": source,
                }));
            }
            // a func_rotating that starts on: its running sound (message) where it turns, as CFuncRotating::RampPitchVol plays it at full
            // speed: its Volume / 10 (1 when not set), pitch FANPITCHMAX (100, sent as 99), the sound level of its radius flag
            // (ATTN_TO_SNDLVL: small 60 dB, medium 66, large or none 75)
            Some("func_rotating") if num(e, "spawnflags", 0.0) as i32 & 1 != 0 => {
                let Some(message) = e.get("message").filter(|m| !m.trim().is_empty()) else { continue };
                let waves = waves_of(message);
                if waves.is_empty() {
                    continue;
                }
                let flags = num(e, "spawnflags", 0.0) as i32;
                let soundlevel = if flags & 128 != 0 { 60.0 } else if flags & 256 != 0 { 66.0 } else { 75.0 };
                let volume = { let v = (num(e, "volume", 0.0) / 10.0).clamp(0.0, 1.0); if v == 0.0 { 1.0 } else { v } };
                ambients.push(json!({
                    "origin": origin(e), "waves": waves, "radius": 0.0, "soundlevel": soundlevel, "volume": volume, "pitch": 0.99,
                    "everywhere": false, "silent": false, "looped": true, "source": null,
                }));
            }
            Some("env_soundscape" | "env_soundscape_triggerable" | "env_soundscape_proxy") => {
                // (a proxy plays its main env_soundscape's soundscape and positions from its own place and radius: CEnvSoundscapeProxy::
                // Activate, MainSoundscapeName naming the main entity, not a soundscape)
                let main = if e.get("classname").map(|c| c.as_str()) == Some("env_soundscape_proxy") {
                    let Some(target) = e.get("mainsoundscapename").map(|t| t.trim().to_ascii_lowercase()) else { continue };
                    let Some(m) = ents.iter().find(|m| {
                        matches!(m.get("classname").map(|c| c.as_str()), Some("env_soundscape" | "env_soundscape_triggerable"))
                            && m.get("targetname").is_some_and(|t| t.trim().eq_ignore_ascii_case(&target))
                    }) else { continue };
                    m
                } else {
                    e
                };
                let Some(scape) = main.get("soundscape") else { continue };
                if e.get("startdisabled").is_some_and(|d| d.trim() == "1") {
                    continue;
                }
                // (its positions: the places its positional sounds play from, position0..7 naming entities)
                let positions: Vec<Option<[f32; 3]>> = (0..8).map(|i| main.get(&format!("position{i}")).and_then(|t| named.get(&t.trim().to_ascii_lowercase()).copied())).collect();
                zones.push(json!({ "origin": origin(e), "radius": num(e, "radius", -1.0), "soundscape": scape.to_ascii_lowercase(), "positions": positions }));
            }
            _ => {}
        }
    }
    // the soundscapes: the manifest's files, then the map's own (scripts/soundscapes_<map>.txt, in the game or packed in the map)
    let mut defs: std::collections::HashMap<String, Vec<Node>> = std::collections::HashMap::new();
    let mut files: Vec<String> = Vec::new();
    if let Ok(manifest) = vpk.read("scripts/soundscapes_manifest.txt") {
        if let Ok(nodes) = kv::parse(&String::from_utf8_lossy(&manifest)) {
            files.extend(nodes.first().and_then(Node::block).unwrap_or(&[]).iter().filter_map(|n| n.as_str()).map(|p| p.replace('\\', "/").to_ascii_lowercase()));
        }
    }
    files.push(format!("scripts/soundscapes_{}.txt", name.rsplit('/').next().unwrap_or(name).to_ascii_lowercase()));
    for file in files {
        let Ok(b) = vpk.read(&file) else { continue };
        let Ok(nodes) = kv::parse(&String::from_utf8_lossy(&b)) else { continue };
        for n in nodes {
            if let Some(body) = n.block() {
                defs.insert(n.key.to_ascii_lowercase(), body.to_vec());
            }
        }
    }
    let range = |s: Option<&str>, d: [f32; 2]| -> [f32; 2] {
        let Some(s) = s else { return d };
        let v: Vec<f32> = s.split(',').filter_map(|x| x.trim().parse().ok()).collect();
        match v.len() {
            0 => d,
            1 => [v[0], v[0]],
            _ => [v[0], v[1]],
        }
    };
    // a soundscape, flattened: its looping and random sounds (a played soundscape's, at its volume, as well)
    /// A sound level as the scripts write it (SNDLVL_75dB, SNDLVL_NORM, a number): in dB, 0 for none (heard everywhere).
    fn soundlevel(s: &str) -> Option<f32> {
        let t = s.trim().to_ascii_uppercase();
        if let Ok(n) = t.parse::<f32>() {
            return Some(n);
        }
        let named = match t.as_str() {
            "SNDLVL_NONE" => Some(0.0),
            "SNDLVL_IDLE" => Some(60.0),
            "SNDLVL_TALKING" => Some(80.0),
            "SNDLVL_STATIC" => Some(66.0),
            "SNDLVL_NORM" => Some(75.0),
            "SNDLVL_GUNFIRE" => Some(140.0),
            _ => None,
        };
        named.or_else(|| t.strip_prefix("SNDLVL_").and_then(|r| r.trim_end_matches("DB").parse().ok()))
    }
    /// The positions a played soundscape's sounds take (C_SoundscapeSystem: positionoverride puts every positional sound at one, and
    /// ambientpositionoverride puts the ones with none there too).
    #[derive(Clone, Copy)]
    struct Place {
        overall: Option<i64>,
        ambient: Option<i64>,
    }
    fn flatten(
        name: &str, scale: f32, depth: u32, place: Place, defs: &std::collections::HashMap<String, Vec<Node>>, waves_of: &dyn Fn(&str) -> Vec<String>,
        range: &dyn Fn(Option<&str>, [f32; 2]) -> [f32; 2], looping: &mut Vec<Value>, random: &mut Vec<Value>,
    ) {
        let Some(body) = defs.get(&name.to_ascii_lowercase()) else { return };
        if depth > 4 {
            return;
        }
        let get = |b: &[Node], k: &str| kv::find(b, k).and_then(|n| n.as_str()).map(|s| s.to_string());
        for n in body {
            let Some(b) = n.block() else { continue };
            let volume = range(get(b, "volume").as_deref(), [1.0, 1.0]).map(|v| v * scale);
            let pitch = range(get(b, "pitch").as_deref(), [100.0, 100.0]).map(|p| p / 100.0);
            // (where it plays: a position of the soundscape's entity, or around the listener; and how it fades with the distance)
            let own = get(b, "position").and_then(|p| p.trim().parse::<i64>().ok());
            let position = match own {
                Some(p) => place.overall.unwrap_or(p),
                None => place.ambient.unwrap_or(-1),
            };
            // (ATTN_NORM's level, 75 dB, unless the sound says)
            let level = get(b, "soundlevel").and_then(|l| soundlevel(&l)).unwrap_or(75.0);
            match n.key.to_ascii_lowercase().as_str() {
                "playlooping" => {
                    let waves: Vec<String> = get(b, "wave").map(|w| waves_of(&w)).or_else(|| get(b, "soundname").map(|w| waves_of(&w))).unwrap_or_default();
                    if let Some(wave) = waves.first() {
                        looping.push(json!({ "wave": wave, "volume": volume[0], "pitch": pitch[0], "position": position, "soundlevel": level }));
                    }
                }
                "playrandom" => {
                    let mut waves = Vec::new();
                    if let Some(r) = kv::find(b, "rndwave").and_then(Node::block) {
                        for w in r.iter().filter_map(|w| w.as_str()) {
                            waves.extend(waves_of(w));
                        }
                    }
                    if let Some(w) = get(b, "wave") {
                        waves.extend(waves_of(&w));
                    }
                    if !waves.is_empty() {
                        random.push(json!({ "waves": waves, "time": range(get(b, "time").as_deref(), [10.0, 20.0]), "volume": volume, "pitch": pitch, "position": position, "soundlevel": level }));
                    }
                }
                "playsoundscape" => {
                    if let Some(inner) = get(b, "name") {
                        let int = |k: &str| get(b, k).and_then(|p| p.trim().parse::<i64>().ok());
                        let inner_place = Place { overall: int("positionoverride").or(place.overall), ambient: int("ambientpositionoverride").or(place.ambient) };
                        flatten(&inner, volume[0], depth + 1, inner_place, defs, waves_of, range, looping, random);
                    }
                }
                _ => {}
            }
        }
    }
    let mut soundscapes = serde_json::Map::new();
    for z in &zones {
        let name = z["soundscape"].as_str().unwrap_or_default().to_string();
        if soundscapes.contains_key(&name) {
            continue;
        }
        let (mut looping, mut random) = (Vec::new(), Vec::new());
        flatten(&name, 1.0, 0, Place { overall: None, ambient: None }, &defs, &waves_of, &range, &mut looping, &mut random);
        soundscapes.insert(name, json!({ "looping": looping, "random": random }));
    }
    Ok(json!({ "ambients": ambients, "zones": zones, "soundscapes": soundscapes }))
}
