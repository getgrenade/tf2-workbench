use std::{
    collections::HashMap,
    sync::{Arc, Mutex, RwLock},
};

use source_formats::{anim::AnimSet, Model, VpkSet};

/// Shared app state. Parsed models and decoded materials stay cached so
/// switching is instant.
#[derive(Default)]
pub struct AppState {
    vpk: RwLock<Option<Arc<VpkSet>>>,
    models: Mutex<HashMap<String, Arc<Model>>>,
    /// Encoded material payloads (JSON + RGBA pixels), keyed by lowercased VMT path.
    materials: Mutex<HashMap<String, Arc<Vec<u8>>>>,
    /// Animation sets (model + $includemodel files), keyed by lowercased model path.
    anims: Mutex<HashMap<String, Arc<AnimSet>>>,
    /// Encoded cosmetics catalog (parsed once per indexed install).
    items: Mutex<Option<Arc<Vec<u8>>>>,
    particles: Mutex<Option<Arc<HashMap<String, String>>>>,
    /// `items_game.txt` parsed (its root nodes), for the weapons' play data; parsed on first use.
    schema: Mutex<Option<Arc<Vec<source_formats::kv::Node>>>>,
    /// Play mode's data of a weapon (see game::weapon_profile), by item, class and team.
    weapon_profiles: Mutex<HashMap<(u32, String, u32), serde_json::Value>>,
    /// The taunts' scenes and the expressions they name (see voice.rs), read on first use.
    pub(crate) voice: Mutex<Option<Arc<crate::voice::VoiceData>>>,
}

impl AppState {
    pub fn set_vpk(&self, vpk: VpkSet) {
        *self.vpk.write().unwrap() = Some(Arc::new(vpk));
        self.models.lock().unwrap().clear();
        self.materials.lock().unwrap().clear();
        self.anims.lock().unwrap().clear();
        *self.items.lock().unwrap() = None;
        *self.particles.lock().unwrap() = None;
        *self.voice.lock().unwrap() = None;
        self.forget_schema();
    }

    fn forget_schema(&self) {
        *self.schema.lock().unwrap() = None;
        self.weapon_profiles.lock().unwrap().clear();
    }

    /// Forgets all that was read from the game's files (they now read otherwise: tf/custom put over them or taken off).
    pub fn forget_everything_read(&self) {
        self.forget_read_files();
        *self.items.lock().unwrap() = None;
        *self.particles.lock().unwrap() = None;
        *self.voice.lock().unwrap() = None;
        self.forget_schema();
    }

    /// Forgets the models and materials that were read (a folder of loose files was mounted or built into: what it has may be newer).
    pub fn forget_read_files(&self) {
        // (and which file each particle system is in: a mounted game brings its own, see particle_files)
        *self.particles.lock().unwrap() = None;
        self.models.lock().unwrap().clear();
        self.materials.lock().unwrap().clear();
        self.anims.lock().unwrap().clear();
    }

    /// Rescans the custom effect zips after one was added, replaced or removed, and forgets what was read from them.
    pub fn refresh_effects(&self) -> Result<(), String> {
        let vpk = self.vpk()?;
        vpk.rescan_workshop();
        self.materials.lock().unwrap().clear();
        *self.particles.lock().unwrap() = None;
        Ok(())
    }

    /// Rescans the workshop importer's zips and forgets what was cached from them (models, materials) and the cosmetics catalog.
    pub fn refresh_workshop(&self) -> Result<(), String> {
        let vpk = self.vpk()?;
        vpk.rescan_workshop();
        let is_workshop = |k: &String| k.contains("workshop");
        self.models.lock().unwrap().retain(|k, _| !is_workshop(k));
        self.materials.lock().unwrap().retain(|k, _| !is_workshop(k));
        self.anims.lock().unwrap().retain(|k, _| !is_workshop(k));
        *self.items.lock().unwrap() = None;
        // (the scenes and sound scripts the zips bring: a taunt's)
        *self.voice.lock().unwrap() = None;
        self.forget_schema();
        Ok(())
    }

    /// Takes dropped item zips to mount in place (read-only, session-only); `refresh_workshop` mounts them and forgets the caches, once
    /// for all of them.
    pub fn mount_item_zips(&self, paths: Vec<std::path::PathBuf>) -> Result<(), String> {
        self.vpk()?.add_item_zips(paths);
        Ok(())
    }

    pub fn vpk(&self) -> Result<Arc<VpkSet>, String> {
        self.vpk
            .read()
            .unwrap()
            .clone()
            .ok_or_else(|| "TF2 has not been indexed yet".to_string())
    }

    /// Forgets which file each particle system is in: files were mounted (a map's packed ones, Zombie Infection's zombie_spawn_parent).
    pub fn forget_particle_files(&self) { if let Ok(mut c) = self.particles.lock() { *c = None; } }

    pub fn particle_files(&self) -> Result<Arc<HashMap<String,String>>,String> {
        let mut cache = self.particles.lock().map_err(|e| e.to_string())?;
        if let Some(files) = &*cache { return Ok(files.clone()); }
        let vpk = self.vpk()?; let mut files = HashMap::new();
        for path in vpk.search("particles/",usize::MAX).into_iter().filter(|p| p.ends_with(".pcf") && !p.contains("_dx80") && !p.contains("_high")) {
            if let Ok(bytes) = vpk.read(path) { if let Some(names) = crate::game::pcf_system_names(&bytes) {
                for name in names { files.insert(name,path.to_owned()); }
            }}
        }
        // (and the mounted Source games' own, as `particles/@<game>/<its path>`: Half-Life 2's, Garry's Mod's; read from that game, see
        // read_particle_file; a name TF2 has stays TF2's)
        for (game, path) in vpk.game_particle_files() {
            if let Ok(bytes) = vpk.read_from_game(&game, &path) { if let Some(names) = crate::game::pcf_system_names(&bytes) {
                let tagged = format!("particles/@{}/{}", game, path);
                for name in names { files.entry(name).or_insert_with(|| tagged.clone()); }
            }}
        }
        // (and those the mounted maps pack: a zi_ map's Zombie Infection effects; the game's own come first)
        for path in vpk.map_packed_paths("particles/").into_iter().filter(|p| p.ends_with(".pcf")) {
            if let Some(bytes) = vpk.map_packed(&path) { if let Some(names) = crate::game::pcf_system_names(&bytes) {
                for name in names { files.entry(name).or_insert_with(|| path.clone()); }
            }}
        }
        let files = Arc::new(files); *cache = Some(files.clone()); Ok(files)
    }

    /// A particle file as `particle_files` names it: one of a mounted Source game's (`particles/@<game>/<path>`) read from that game.
    pub fn read_particle_file(&self, path: &str) -> Result<Vec<u8>, String> {
        let vpk = self.vpk()?;
        if let Some(rest) = path.strip_prefix("particles/@") {
            let (game, inner) = rest.split_once('/').ok_or_else(|| format!("bad particle file {path}"))?;
            return vpk.read_from_game(game, inner).map_err(|e| e.to_string());
        }
        vpk.read(path).map_err(|e| e.to_string())
    }

    /// Returns the cached model, parsing it on first use.
    pub fn model(&self, path: &str) -> Result<Arc<Model>, String> {
        self.model_lod(path, 0)
    }

    /// The model at a LOD (past its last, the last one); cached per LOD.
    pub fn model_lod(&self, path: &str, lod: usize) -> Result<Arc<Model>, String> {
        let name = path.to_ascii_lowercase();
        let key = if lod == 0 { name.clone() } else { format!("{name}#{lod}") };
        if let Some(m) = self.models.lock().unwrap().get(&key) {
            return Ok(m.clone());
        }
        let vpk = self.vpk()?;
        let model = Arc::new(source_formats::model::load_lod(&vpk, &name, lod).map_err(|e| e.to_string())?);
        self.models.lock().unwrap().insert(key, model.clone());
        Ok(model)
    }

    /// Returns the cached encoded material, decoding it on first use.
    pub fn material_payload(&self, path: &str) -> Result<Arc<Vec<u8>>, String> {
        let key = path.to_ascii_lowercase();
        if let Some(m) = self.materials.lock().unwrap().get(&key) {
            return Ok(m.clone());
        }
        let vpk = self.vpk()?;
        let mat = source_formats::material::load(&vpk, &key).map_err(|e| format!("{key}: {e}"))?;
        let bytes = Arc::new(crate::payload::encode_material(&mat));
        self.materials.lock().unwrap().insert(key, bytes.clone());
        Ok(bytes)
    }
}

impl AppState {
    /// Returns the cached animation set for a model, loading it on first use.
    pub fn anim_set(&self, path: &str) -> Result<Arc<AnimSet>, String> {
        let key = path.to_ascii_lowercase();
        if let Some(a) = self.anims.lock().unwrap().get(&key) {
            return Ok(a.clone());
        }
        let vpk = self.vpk()?;
        let set = Arc::new(AnimSet::load(&vpk, &key).map_err(|e| format!("{key}: {e}"))?);
        self.anims.lock().unwrap().insert(key, set.clone());
        Ok(set)
    }
}

impl AppState {
    /// `items_game.txt` parsed, on first use (held while it parses: calls together wait for the one parse).
    pub fn item_schema(&self) -> Result<Arc<Vec<source_formats::kv::Node>>, String> {
        let mut slot = self.schema.lock().unwrap();
        if let Some(s) = slot.as_ref() { return Ok(s.clone()); }
        let vpk = self.vpk()?;
        let bytes = vpk.read("scripts/items/items_game.txt").map_err(|e| e.to_string())?;
        let nodes = Arc::new(source_formats::kv::parse(&source_formats::items::decode_text(&bytes)).map_err(|e| format!("items_game.txt: {e}"))?);
        *slot = Some(nodes.clone());
        Ok(nodes)
    }

    /// Play mode's data of a weapon for a class and team (kept: asked again, it is there at once).
    /// A character's most health: its class's with what its items add (see [`crate::game::max_health`]).
    pub fn max_health(&self, class: &str, items: &[u32]) -> Result<i32, String> {
        let vpk = self.vpk()?;
        let schema = self.item_schema()?;
        crate::game::max_health(&vpk, &schema, class, items)
    }
    pub fn weapon_profile(&self, id: u32, class: &str, team: u32) -> Result<serde_json::Value, String> {
        let key = (id, class.to_string(), team);
        if let Some(v) = self.weapon_profiles.lock().unwrap().get(&key) { return Ok(v.clone()); }
        let vpk = self.vpk()?;
        let schema = self.item_schema()?;
        let profile = crate::game::weapon_profile_in(&vpk, &schema, id, class, team, &|hands| self.anim_set(hands).ok())?;
        self.weapon_profiles.lock().unwrap().insert(key, profile.clone());
        Ok(profile)
    }

    /// Returns the encoded cosmetics catalog, parsing `items_game.txt` on first use.
    pub fn items_payload(&self) -> Result<Arc<Vec<u8>>, String> {
        if let Some(p) = self.items.lock().unwrap().as_ref() {
            return Ok(p.clone());
        }
        let vpk = self.vpk()?;
        let mut db = source_formats::items::load(&vpk).map_err(|e| format!("items_game.txt: {e}"))?;
        taunt_sequences_from_scenes(&mut db, &vpk);
        let bytes = Arc::new(crate::payload::encode_items(&db));
        *self.items.lock().unwrap() = Some(bytes.clone());
        Ok(bytes)
    }
}

/// Each class's taunt sequence as its intro scene plays it (the scene's sequence event), where the scene's file name is not the
/// sequence's (its first, not a `layer_` one laid over it): taunt_hi5_start.vcd plays taunt_highFiveStart, taunt_replay.vcd the class's <class>_taunt_replay (the Pyro's
/// pyro_taunt_replay2), taunt_dosido_intro01.vcd taunt_dosido_intro. Kept as it is when the scene is not in scenes.image.
pub fn taunt_sequences_from_scenes(db: &mut source_formats::items::ItemDb, vpk: &source_formats::vpk::VpkSet) {
    use source_formats::choreo;
    let Some(image) = vpk.read("scenes/scenes.image").ok().and_then(|b| choreo::SceneImage::parse(b).ok()) else { return };
    let sequence_of = |path: &str| -> Option<String> {
        let scene = image.scene(path).ok().flatten()?;
        let first = scene.all_events().filter(|e| e.kind == choreo::SEQUENCE && !e.params.trim().to_ascii_lowercase().starts_with("layer_")).min_by(|a, b| a.start.total_cmp(&b.start))?;
        Some(first.params.trim().to_string()).filter(|s| !s.is_empty())
    };
    for taunt in db.taunts.iter_mut().filter(|t| !t.workshop) {
        for (class, path) in &taunt.taunt_scene_paths {
            if let Some(sequence) = sequence_of(path) { taunt.taunt_scenes.insert(class.clone(), sequence); }
        }
        // (and each of a class's several scenes: the Pyro's two Director's Vision ones), all of them or none
        for (class, paths) in &taunt.taunt_scene_variants {
            let sequences: Option<Vec<String>> = paths.iter().map(|p| sequence_of(p)).collect();
            if let Some(sequences) = sequences { taunt.taunt_variant_sequences.insert(class.clone(), sequences); }
        }
    }
}
