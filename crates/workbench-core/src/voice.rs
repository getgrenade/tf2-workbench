//! Faces and voices: the choreography scenes of taunts (`scenes/scenes.image`), the expression settings their events name, the sound
//! scripts that name the waves their speak events play, the lip sync of those waves and the class's phoneme mouth shapes. Read once per
//! indexed install and kept.

use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};
use source_formats::{choreo, sentence, soundscript, vfe, VpkSet};

use crate::state::AppState;

/// What is read once: the scenes, the sound scripts and the voice lines' lip sync; the expression files as they are asked for.
pub struct VoiceData {
    image: Arc<Option<choreo::SceneImage>>,
    sounds: Arc<BTreeMap<String, soundscript::SoundEntry>>,
    /// The voice lines' sentences (`scripts/game_sounds_vo_phonemes.txt`), by wave path from `sound/`.
    sentences: Arc<HashMap<String, sentence::Sentence>>,
    /// Expression files by path (`player/heavy/emotion/emotion`), parsed when first asked for.
    expressions: Arc<Mutex<HashMap<String, Option<Arc<vfe::ExpressionFile>>>>>,
    /// The mounted maps' own sound scripts (`maps/<map>_level_sounds.txt`, which the game loads with the map), by map: what a map's
    /// VScript plays (Versus Saxton Hale's `saxton_hale.kill_generic`, each Hale map its own Hale's). Ask for one as `<map>|<name>`.
    level: HashMap<String, BTreeMap<String, soundscript::SoundEntry>>,
    /// The level sound scripts read into `level` (their paths): read again once another map with one is mounted.
    level_files: Vec<String>,
}

impl VoiceData {
    fn load(vpk: &VpkSet) -> Self {
        let image = vpk.read_archived("scenes/scenes.image").ok().and_then(|b| choreo::SceneImage::parse(b).ok());
        let mut sounds = BTreeMap::new();
        if let Ok(manifest) = vpk.read("scripts/game_sounds_manifest.txt") {
            for file in soundscript::manifest_files(&String::from_utf8_lossy(&manifest)) {
                if let Ok(b) = vpk.read(&file) {
                    soundscript::parse_script(&String::from_utf8_lossy(&b), &mut sounds);
                }
            }
        }
        // the workshop importer's sound scripts packed in the item zips (a taunt's sounds: scripts/game_sounds_taunt_workshop.txt), each
        // zip's own, as the game's item test loads them (what the game has of the same name stays the game's)
        for zip in vpk.workshop_archives() {
            for file in zip.paths().filter(|p| p.starts_with("scripts/game_sounds") && p.ends_with(".txt")).map(str::to_string).collect::<Vec<_>>() {
                if let Some(b) = zip.read(&file) {
                    let mut own = BTreeMap::new();
                    soundscript::parse_script(&String::from_utf8_lossy(&b), &mut own);
                    for (k, v) in own { sounds.entry(k).or_insert(v); }
                }
            }
        }
        // a taunt's sounds as the game's importer names them: its animation's exported sounds (the DMX's `exportedSounds`, wave files of
        // the game's own) written to scripts/game_sounds_taunt_workshop.txt as `<class>_<taunt>_<wave name>`, which the zip does not carry
        for zip in vpk.workshop_archives() {
            for (key, entry) in taunt_dmx_sounds(vpk, &zip) { sounds.entry(key).or_insert(entry); }
        }
        let sentences = vpk
            .read("scripts/game_sounds_vo_phonemes.txt")
            .map(|b| sentence::parse_phoneme_script(&String::from_utf8_lossy(&b)))
            .unwrap_or_default();
        Self { image: Arc::new(image), sounds: Arc::new(sounds), sentences: Arc::new(sentences), expressions: Arc::new(Mutex::new(HashMap::new())), level: HashMap::new(), level_files: Vec::new() }
    }

    /// The level sound scripts of the mounted maps (`maps/<map>_level_sounds.txt`).
    fn level_files(vpk: &VpkSet) -> Vec<String> {
        let mut files: Vec<String> = vpk.map_packed_paths("maps/").into_iter().filter(|p| p.ends_with("_level_sounds.txt")).collect();
        files.sort();
        files
    }

    /// The same, with the level sound scripts of the maps mounted now.
    fn with_level(&self, vpk: &VpkSet, files: Vec<String>) -> Self {
        let mut level = HashMap::new();
        for file in &files {
            let Some(b) = vpk.map_packed(file) else { continue };
            let map = file.trim_start_matches("maps/").trim_end_matches("_level_sounds.txt").to_string();
            let mut own = BTreeMap::new();
            soundscript::parse_script(&String::from_utf8_lossy(&b), &mut own);
            level.insert(map, own);
        }
        Self { image: self.image.clone(), sounds: self.sounds.clone(), sentences: self.sentences.clone(), expressions: self.expressions.clone(), level, level_files: files }
    }

    /// A sound script entry by name (`Ambient.Waterfall`, any case): the game's, else a mounted map's. `<map>|<name>`: that map's own
    /// first (a map's level sounds override the game's while it is loaded), then the game's.
    pub fn sound(&self, name: &str) -> Option<&soundscript::SoundEntry> {
        let name = name.to_ascii_lowercase();
        if let Some((map, n)) = name.split_once('|') {
            let map = map.rsplit('/').next().unwrap_or(map).trim_end_matches(".bsp");
            return self.level.get(map).and_then(|l| l.get(n)).or_else(|| self.sounds.get(n));
        }
        self.sounds.get(&name).or_else(|| self.level.values().find_map(|l| l.get(&name)))
    }

    fn expression_file(&self, vpk: &VpkSet, path: &str) -> Option<Arc<vfe::ExpressionFile>> {
        let key = path.replace('\\', "/").to_ascii_lowercase();
        let key = key.strip_suffix(".vfe").unwrap_or(&key).to_string();
        let mut cache = self.expressions.lock().unwrap();
        cache
            .entry(key.clone())
            .or_insert_with(|| vpk.read(&format!("expressions/{key}.vfe")).ok().and_then(|b| vfe::parse(&b).ok()).map(Arc::new))
            .clone()
    }
}

impl AppState {
    pub fn voice(&self) -> Result<Arc<VoiceData>, String> {
        let mut cache = self.voice.lock().unwrap();
        let vpk = self.vpk()?;
        let files = VoiceData::level_files(&vpk);
        if let Some(v) = &*cache {
            if v.level_files == files { return Ok(v.clone()); }
            // (another map with sounds of its own mounted: its level sounds read in, the rest kept)
            let data = Arc::new(v.with_level(&vpk, files));
            *cache = Some(data.clone());
            return Ok(data);
        }
        let base = VoiceData::load(&vpk);
        let data = Arc::new(if files.is_empty() { base } else { base.with_level(&vpk, files) });
        *cache = Some(data.clone());
        Ok(data)
    }
}

fn samples(list: &[choreo::Sample]) -> Value {
    Value::Array(list.iter().map(|s| json!([s.time, s.value, s.curve])).collect())
}

/// A scene for playback: its active events (times in seconds from the start of the scene), the expression settings they name
/// (controller weights and influences) and the waves of the sounds its speak events play. Null when the game has no such scene.
pub fn scene(state: &AppState, path: &str) -> Result<Value, String> {
    let v = state.voice()?;
    let vpk = state.vpk()?;
    let Some(scene) = find_scene(&v, &vpk, path) else { return Ok(Value::Null) };
    let mut expressions = serde_json::Map::new();
    let mut sounds = serde_json::Map::new();
    let mut events = Vec::new();
    for e in scene.all_events().filter(|e| e.active) {
        match e.kind {
            choreo::EXPRESSION => {
                let file_key = e.params.replace('\\', "/").to_ascii_lowercase();
                if let Some(file) = v.expression_file(&vpk, &e.params) {
                    if let Some(setting) = file.settings.iter().find(|s| s.name.eq_ignore_ascii_case(&e.params2)) {
                        let entry = expressions.entry(file_key).or_insert_with(|| json!({}));
                        entry[e.params2.to_ascii_lowercase()] = Value::Array(setting.weights.iter().map(|(c, w, i)| json!([c, w, i])).collect());
                    }
                }
            }
            choreo::SPEAK => {
                // a speak event names a sound script entry, or (rarely) a wave itself
                let waves = waves_of(&v, &e.params);
                // (on the entry's channel: CSceneEntity::DispatchStartSpeak asks CHAN_VOICE, which a script entry's own channel
                // overrides in the sound emitter; a wave named itself stays on CHAN_VOICE)
                let channel = v.sound(&e.params).map_or("CHAN_VOICE", |s| s.channel.as_str());
                sounds.insert(e.params.to_ascii_lowercase(), json!({ "name": e.params, "waves": waves, "channel": channel }));
            }
            _ => {}
        }
        events.push(json!({
            "kind": choreo::EVENT_NAMES.get(e.kind as usize).copied().unwrap_or("unknown"),
            "name": e.name,
            "start": e.start,
            "end": e.end,
            "params": e.params,
            "params2": e.params2,
            "ramp": samples(&e.ramp),
            "tracks": e.tracks.iter().filter(|t| t.active).map(|t| json!({
                "controller": t.controller, "combo": t.combo, "min": t.min, "max": t.max,
                "samples": samples(&t.samples), "balance": samples(&t.balance),
            })).collect::<Vec<_>>(),
        }));
    }
    Ok(json!({ "path": path, "events": events, "ramp": samples(&scene.ramp), "expressions": expressions, "sounds": sounds }))
}

/// Of `paths` (scenes, in order), the first that plays `sequence` (has a sequence event of it); None when none does or the game has
/// none of them.
pub fn scene_playing(state: &AppState, paths: &[String], sequence: &str) -> Result<Option<String>, String> {
    let v = state.voice()?;
    let vpk = state.vpk()?;
    Ok(paths
        .iter()
        .find(|p| find_scene(&v, &vpk, p).is_some_and(|s| s.all_events().any(|e| e.kind == choreo::SEQUENCE && e.params.eq_ignore_ascii_case(sequence))))
        .cloned())
}

/// A scene by its path: the game's (scenes.image), else an item zip's, as the importer packs a taunt's: a scenes.image of its own, or the
/// text VCD itself (`scenes/workshop/player/<class>/low/<taunt>.vcd`).
pub fn find_scene(v: &VoiceData, vpk: &VpkSet, path: &str) -> Option<choreo::Scene> {
    if let Some(scene) = (*v.image).as_ref().and_then(|i| i.scene(path).ok().flatten()) { return Some(scene); }
    let norm = path.replace('\\', "/").to_ascii_lowercase();
    let file = if norm.ends_with(".vcd") { norm.clone() } else { format!("{norm}.vcd") };
    let file = if file.starts_with("scenes/") { file } else { format!("scenes/{file}") };
    for zip in vpk.workshop_archives() {
        if let Some(image) = zip.read("scenes/scenes.image").and_then(|b| choreo::SceneImage::parse(b).ok()) {
            if let Some(scene) = image.scene(&file).ok().flatten() { return Some(scene); }
        }
        if let Some(text) = zip.read(&file) {
            if let Ok(scene) = choreo::parse_text_vcd(&String::from_utf8_lossy(&text)) { return Some(scene); }
        }
    }
    None
}

/// "PlayerCloakedSpyDemomanHeavy" -> "Cloaked spy demoman" (the words split, "Player" and the speaker's own class left out).
fn response_label(name: &str, class: &str) -> String {
    let mut words: Vec<String> = Vec::new();
    for c in name.chars() {
        if c == '_' || c == ' ' {
            words.push(String::new());
        } else if c.is_ascii_uppercase() || words.is_empty() {
            words.push(c.to_ascii_lowercase().to_string());
        } else if let Some(w) = words.last_mut() {
            w.push(c.to_ascii_lowercase());
        }
    }
    let words: Vec<String> = words.into_iter().filter(|w| !w.is_empty()).collect();
    let kept: Vec<&str> = words.iter().enumerate().filter(|&(i, w)| !(w == class || (i == 0 && w == "player"))).map(|(_, w)| w.as_str()).collect();
    let out = if kept.is_empty() { words.join(" ") } else { kept.join(" ") };
    let mut chars = out.chars();
    chars.next().map(|f| f.to_uppercase().collect::<String>() + chars.as_str()).unwrap_or_default()
}

/// The voice lines of a class, from its response rules (`scripts/talker/<class>.txt` and `<class>_auto.txt`): each response's scenes,
/// with the sound the scene speaks and its waves, grouped by the response (what the line is for), in the rules' order.
/// With `robot` ("norm" for a robot, "mght" for a giant), the waves are the MvM robot's own: the game plays a robot's line from
/// `vo/mvm/<norm|mght>/` (tf_player.cpp), with `_mvm_` (a giant's `_mvm_m_`) after the class's name. A giant of a class with no giant voice
/// speaks with the robot's; a line with no robot version is left out, as the game says nothing then.
pub fn voice_lines(state: &AppState, class: &str, robot: Option<&str>) -> Result<Value, String> {
    let v = state.voice()?;
    let vpk = state.vpk()?;
    let class = if class == "demo" { "demoman" } else { class }.to_ascii_lowercase();
    let Some(image) = &*v.image else { return Ok(json!([])) };
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for file in [format!("scripts/talker/{class}.txt"), format!("scripts/talker/{class}_auto.txt")] {
        let Ok(bytes) = vpk.read(&file) else { continue };
        let text = String::from_utf8_lossy(&bytes).to_string();
        let mut group = String::new();
        for line in text.lines() {
            let t = line.trim();
            let lower = t.to_ascii_lowercase();
            if let Some(rest) = lower.strip_prefix("response ") {
                let name = t[t.len() - rest.len()..].split_whitespace().next().unwrap_or("");
                group = response_label(name.trim_matches('"'), &class);
                continue;
            }
            if !lower.starts_with("scene") {
                continue;
            }
            let Some(path) = t.split('"').nth(1) else { continue };
            if !seen.insert(path.to_ascii_lowercase()) {
                continue;
            }
            let Ok(Some(scene)) = image.scene(path) else { continue };
            let Some(speak) = scene.all_events().find(|e| e.kind == choreo::SPEAK) else { continue };
            let Some(entry) = v.sound(&speak.params) else { continue };
            let end = scene.all_events().map(|e| e.end).fold(0.0f32, f32::max);
            let waves: Vec<String> = match robot {
                Some(kind) => entry.waves.iter().filter_map(|w| robot_wave(&vpk, w, &class, kind)).collect(),
                None => entry.waves.clone(),
            };
            if waves.is_empty() {
                continue;
            }
            out.push(json!({ "group": group, "scene": path, "sound": { "name": entry.name, "waves": waves }, "duration": end }));
        }
    }
    Ok(Value::Array(out))
}

/// A class's wave as an MvM robot says it (`vo/taunts/heavy_taunts01.mp3` -> `vo/mvm/norm/taunts/heavy_mvm_taunts01.mp3`), if the game has
/// it: a giant's (`mght`, `_mvm_m_`), else the robot's.
fn robot_wave(vpk: &source_formats::VpkSet, wave: &str, class: &str, kind: &str) -> Option<String> {
    let w = soundscript::clean_wave(wave);
    let rest = w.strip_prefix("vo/")?;
    let (sub, file) = match rest.strip_prefix("taunts/") { Some(f) => ("taunts/", f), None => ("", rest) };
    let line = file.strip_prefix(class)?.strip_prefix('_')?;
    let kinds: &[(&str, &str)] = if kind == "mght" { &[("mght", "_mvm_m_"), ("norm", "_mvm_")] } else { &[("norm", "_mvm_")] };
    kinds.iter().map(|(k, infix)| format!("vo/mvm/{k}/{sub}{class}{infix}{line}")).find(|p| vpk.contains(&format!("sound/{p}")))
}

/// An NPC's lines, one per wave: the sounds of its sound script entries whose names start with one of `sounds` (and contain none of
/// `skip`), grouped by the entry; and the sound files under the `folders` (paths from `sound/`, a map's packed files included), grouped by
/// their name without its number (`kill_generic03.mp3`: "kill generic").
pub fn npc_voice_lines(state: &AppState, sounds: &[String], skip: &[String], folders: &[String]) -> Result<Value, String> {
    let v = state.voice()?;
    let vpk = state.vpk()?;
    let mut out = Vec::new();
    let prefixes: Vec<String> = sounds.iter().map(|s| s.to_ascii_lowercase()).collect();
    let skip: Vec<String> = skip.iter().map(|s| s.to_ascii_lowercase()).collect();
    // (the mounted maps' own entries too: a Hale's lines, from his map's level sounds)
    for (key, entry) in v.sounds.iter().chain(v.level.values().flat_map(|l| l.iter())) {
        if !prefixes.iter().any(|p| key.starts_with(p.as_str())) || skip.iter().any(|s| key.contains(s.as_str())) {
            continue;
        }
        let group = entry.name.split('.').skip(1).collect::<Vec<_>>().join(".");
        for wave in &entry.waves {
            out.push(json!({ "group": if group.is_empty() { entry.name.clone() } else { group.clone() }, "scene": "", "sound": { "name": entry.name, "waves": [wave] }, "duration": 0 }));
        }
    }
    let mut files: Vec<String> = Vec::new();
    for folder in folders {
        let prefix = format!("sound/{}", folder.trim_start_matches('/').to_ascii_lowercase());
        files.extend(vpk.files_with_prefix(&prefix).into_iter().filter(|p| p.ends_with(".mp3") || p.ends_with(".wav")));
    }
    files.sort();
    files.dedup();
    for path in files {
        let wave = path.trim_start_matches("sound/").to_string();
        let stem = wave.rsplit('/').next().unwrap_or(&wave);
        let stem = stem.rsplit_once('.').map_or(stem, |(s, _)| s);
        let group = stem.trim_end_matches(|c: char| c.is_ascii_digit()).trim_end_matches('_').replace('_', " ");
        out.push(json!({ "group": group, "scene": "", "sound": { "name": stem, "waves": [wave] }, "duration": 0 }));
    }
    Ok(Value::Array(out))
}

/// The lip sync of a wave (from `sound/`): the voice lines' phoneme script, else the wave's own `VDAT` chunk. Null when it has none.
pub fn lip_sync(state: &AppState, wave: &str) -> Result<Value, String> {
    let v = state.voice()?;
    let key = other_extension(&*state.vpk()?, &soundscript::clean_wave(wave));
    let from_file = || {
        let bytes = state.vpk().ok()?.read(&format!("sound/{key}")).ok()?;
        sentence::parse_vdat(sentence::wav_vdat(&bytes)?).ok()
    };
    Ok(match v.sentences.get(&key).cloned().or_else(from_file) {
        Some(s) if !s.phonemes.is_empty() => json!({
            "phonemes": s.phonemes.iter().map(|p| json!([p.code, p.start, p.end])).collect::<Vec<_>>(),
            "emphasis": s.emphasis.iter().map(|(t, e)| json!([t, e])).collect::<Vec<_>>(),
        }),
        _ => Value::Null,
    })
}

/// A sound file's bytes (`vo/heavy_taunts05.mp3`, from `sound/`).
pub fn read_sound(state: &AppState, wave: &str) -> Result<Vec<u8>, String> {
    let vpk = state.vpk()?;
    let wave = other_extension(&*vpk, &soundscript::clean_wave(wave));
    vpk.read(&format!("sound/{wave}")).map_err(|e| e.to_string())
}

/// A wave named with the other extension when only that one is there, as the engine finds it: a `.wav` the game has as an `.mp3` (the
/// voice lines are mp3s; a taunt animation names them `vo\spy_painsevere03.wav`, and the game's importer writes that into its script).
fn other_extension(vpk: &VpkSet, wave: &str) -> String {
    if vpk.contains(&format!("sound/{wave}")) { return wave.to_string(); }
    let swapped = if let Some(stem) = wave.strip_suffix(".wav") { format!("{stem}.mp3") } else if let Some(stem) = wave.strip_suffix(".mp3") { format!("{stem}.wav") } else { return wave.to_string() };
    if vpk.contains(&format!("sound/{swapped}")) { swapped } else { wave.to_string() }
}

/// The class's phoneme mouth shapes, as two sets: `plain` (`expressions/player/<class>/phonemes/phonemes*.vfe`, which drive the class
/// model's viseme controllers: AH, EEE, OH, ...) and `hwm` (`expressions/player/hwm/<class>/...`, the facial muscles of the high quality
/// heads: JawV, Smile, ...). The caller takes the one whose controllers its model has. Each: the normal, weak and strong classes,
/// phoneme code -> [controller, weight] pairs.
pub fn phoneme_classes(state: &AppState, class: &str) -> Result<Value, String> {
    let v = state.voice()?;
    let vpk = state.vpk()?;
    // (the Demoman's expressions are in expressions/player/demo, as his model is named, not "demoman")
    let class = if class.eq_ignore_ascii_case("demoman") { "demo" } else { class };
    let mut sets = serde_json::Map::new();
    for (set, folder) in [("plain", format!("player/{class}")), ("hwm", format!("player/hwm/{class}"))] {
        let mut out = serde_json::Map::new();
        for (key, suffix) in [("normal", ""), ("weak", "_weak"), ("strong", "_strong")] {
            let Some(file) = v.expression_file(&vpk, &format!("{folder}/phonemes/phonemes{suffix}")) else { continue };
            let mut map = serde_json::Map::new();
            for (code, &i) in file.index.iter().enumerate() {
                if let Some(s) = (i >= 0).then(|| file.settings.get(i as usize)).flatten() {
                    map.insert(code.to_string(), Value::Array(s.weights.iter().map(|(c, w, _)| json!([c, w])).collect()));
                }
            }
            out.insert(key.to_string(), Value::Object(map));
        }
        if !out.is_empty() {
            sets.insert(set.to_string(), Value::Object(out));
        }
    }
    Ok(Value::Object(sets))
}

/// The waves of a sound script entry, or of a wave named directly (`player/taunt_x.wav`); empty when the game has neither.
fn waves_of(v: &VoiceData, name: &str) -> Vec<String> {
    match v.sound(name) {
        Some(entry) => entry.waves.clone(),
        None if name.contains('.') && name.contains(['/', '\\']) => vec![soundscript::clean_wave(name)],
        None => Vec::new(),
    }
}

/// Sound script entries by name (lower case): what each plays (`{ name, waves }`), for the sounds items play while their wearer taunts.
pub fn sound_entries(state: &AppState, names: &[String]) -> Result<Value, String> {
    let v = state.voice()?;
    let mut out = serde_json::Map::new();
    for name in names {
        let entry = v.sound(name);
        out.insert(name.to_ascii_lowercase(), json!({ "name": name, "waves": waves_of(&v, name),
            "volume": entry.map_or(1.0, |e| e.volume), "channel": entry.map_or("", |e| e.channel.as_str()), "pitch": entry.map_or([1.0, 1.0], |e| [e.pitch.0, e.pitch.1]), "soundlevel": entry.map_or(75.0, |e| e.soundlevel) }));
    }
    Ok(Value::Object(out))
}

/// What a sequence does besides moving: its animation events (seconds after its start, name, options) and the sound script entries its
/// `AE_CL_PLAYSOUND` events play, as `scene` gives a scene's. A taunt's sounds and particle effects are made this way (`C_BaseAnimating::FireEvent`).
pub fn sequence_events(state: &AppState, path: &str, sequence: usize) -> Result<Value, String> {
    let set = state.anim_set(path)?;
    if sequence >= set.num_sequences() {
        return Err(format!("sequence {sequence} out of range ({})", set.num_sequences()));
    }
    let v = state.voice()?;
    let mut sounds = serde_json::Map::new();
    let events: Vec<Value> = set
        .events_with_options(sequence)
        .into_iter()
        .map(|e| {
            let options = e.options.trim().to_string();
            if e.name == "AE_CL_PLAYSOUND" && !options.is_empty() {
                let channel = v.sound(&options).map_or("", |s| s.channel.as_str());
                sounds.entry(options.to_ascii_lowercase()).or_insert_with(|| json!({ "name": options, "waves": waves_of(&v, &options), "channel": channel }));
            }
            json!({ "time": e.time, "name": e.name, "options": options })
        })
        .collect();
    Ok(json!({ "events": events, "sounds": sounds }))
}

/// What the game's surfaces are made of and what they sound and look like when stepped on or shot (see source_formats::surface): every
/// surface property's game material letter, step and bullet impact sounds, and each letter's impact decal materials.
pub fn impact_data(state: &AppState) -> Result<Value, String> {
    let vpk = state.vpk()?;
    let text = |p: &str| vpk.read(p).ok().map(|b| String::from_utf8_lossy(&b).into_owned());
    let files = text("scripts/surfaceproperties_manifest.txt").map(|m| source_formats::surface::manifest_files(&m))
        .filter(|f| !f.is_empty()).unwrap_or_else(|| vec!["scripts/surfaceproperties.txt".into()]);
    let texts: Vec<String> = files.iter().filter_map(|f| text(f)).collect();
    let surfaces = source_formats::surface::parse_surfaces(&texts.iter().map(String::as_str).collect::<Vec<_>>());
    let decal_text = text("scripts/decals_subrect.txt");
    let decals = decal_text.as_deref().map(source_formats::surface::impact_decals).unwrap_or_default();
    let groups = decal_text.as_deref().map(source_formats::surface::decal_groups).unwrap_or_default();
    let surfaces: serde_json::Map<String, Value> = surfaces.into_iter().map(|(k, s)| (k, json!({
        "material": s.game_material.to_string(), "stepLeft": s.step_left, "stepRight": s.step_right, "bulletImpact": s.bullet_impact,
        "impactHard": s.impact_hard, "impactSoft": s.impact_soft, "hardness": s.hardness, "hardThreshold": s.hard_threshold, "hardVelocity": s.hard_velocity }))).collect();
    let decals: serde_json::Map<String, Value> = decals.into_iter().map(|(k, v)| (k.to_string(), json!(v))).collect();
    Ok(json!({ "surfaces": surfaces, "decals": decals, "groups": groups }))
}

/// A model's surface property (its QC's `$surfaceprop`: studiohdr_t's surfacepropindex), "" when it has none.
pub fn model_surfaceprop(state: &AppState, path: &str) -> Result<String, String> {
    let vpk = state.vpk()?;
    let b = vpk.read(&path.replace('\\', "/").to_ascii_lowercase()).map_err(|e| e.to_string())?;
    let at = b.get(308..312).map(|x| i32::from_le_bytes(x.try_into().unwrap())).unwrap_or(0);
    if at <= 0 || at as usize >= b.len() { return Ok(String::new()); }
    let s = &b[at as usize..];
    let end = s.iter().position(|&c| c == 0).unwrap_or(s.len()).min(128);
    Ok(String::from_utf8_lossy(&s[..end]).to_ascii_lowercase())
}

/// The talker scripts' response system, read once (its responses are used up across the calls, as the game's are).
static RESPONSES: std::sync::Mutex<Option<source_formats::response::ResponseSystem>> = std::sync::Mutex::new(None);

/// What a character says for a concept (CTFPlayer::SpeakConceptIfAllowed): the response system's best rule for the concept and the
/// criteria given (playerclass, weaponmode...), its scene and how long that lasts, and the contexts saying it applies. Null when nothing
/// answers.
pub fn speak_concept(state: &AppState, concept: &str, criteria: &[(String, String)]) -> Result<Value, String> {
    let vpk = state.vpk()?;
    let mut guard = RESPONSES.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        let read = |p: &str| vpk.read(p).ok().map(|b| String::from_utf8_lossy(&b).into_owned());
        *guard = Some(source_formats::response::ResponseSystem::load("scripts/talker/response_rules.txt", &read));
    }
    let sys = guard.as_mut().unwrap();
    // (the concept at weight 5, as AI_Speech appends it; randomnum 0..100 as CBaseEntity::ModifyOrAppendCriteria)
    let mut set: Vec<(String, String, f32)> = vec![("concept".into(), concept.to_string(), 5.0)];
    let mut rng = { let mut x = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(7) | 1; move || { x ^= x << 13; x ^= x >> 7; x ^= x << 17; (x >> 40) as f32 / (1u64 << 24) as f32 } };
    if !criteria.iter().any(|(k, _)| k.eq_ignore_ascii_case("randomnum")) {
        set.push(("randomnum".into(), ((rng() * 101.0) as u32).min(100).to_string(), 1.0));
    }
    set.extend(criteria.iter().map(|(k, v)| (k.clone(), v.clone(), 1.0)));
    let Some(answer) = sys.find(&set, &mut rng) else { return Ok(Value::Null) };
    drop(guard);
    let duration = if answer.kind == "scene" {
        state.voice().ok().and_then(|v| (*v.image).as_ref().and_then(|i| i.scene(&answer.value).ok().flatten()).map(|s| s.all_events().map(|e| e.end).fold(0.0f32, f32::max))).unwrap_or(0.0)
    } else {
        0.0
    };
    Ok(json!({ "kind": answer.kind, "value": answer.value, "duration": duration, "contexts": answer.contexts }))
}

/// A class's death sounds (TFPlayerClassData_t, from scripts/playerclasses/<class>): generic, crit, melee and explosion; the game's
/// defaults for a key the script leaves out.
pub fn class_death_sounds(state: &AppState, class: &str) -> Result<Value, String> {
    let vpk = state.vpk()?;
    let file = match class.to_ascii_lowercase().as_str() { "heavy" => "heavyweapons".to_string(), "demo" => "demoman".to_string(), c => c.to_string() };
    let script = source_formats::weapon::class_script(&vpk, &file).map_err(|e| e.to_string())?;
    let get = |k: &str, d: &str| script.iter().find(|n| n.key.eq_ignore_ascii_case(k)).and_then(|n| n.as_str()).unwrap_or(d).to_string();
    Ok(json!({
        "generic": get("sound_death", "Player.Death"), "crit": get("sound_crit_death", "TFPlayer.CritDeath"),
        "melee": get("sound_melee_death", "Player.MeleeDeath"), "explosion": get("sound_explosion_death", "Player.ExplosionDeath"),
    }))
}

/// The voice command menus (`scripts/voicecommands.txt`, what Z, X and C open): each menu's items in order, with the concept each speaks,
/// its label (tf_english) and the gesture the player plays with it (its activity).
pub fn voice_menus(state: &AppState) -> Result<Value, String> {
    use source_formats::kv::{self, Node};
    let vpk = state.vpk()?;
    let bytes = vpk.read("scripts/voicecommands.txt").map_err(|e| e.to_string())?;
    let nodes = kv::parse(&String::from_utf8_lossy(&bytes)).map_err(|e| e.to_string())?;
    let english = source_formats::items::load_english(&vpk);
    let root = nodes.iter().find(|n| n.key.eq_ignore_ascii_case("voicemenus")).and_then(Node::block).unwrap_or(&[]);
    let get = |b: &[Node], k: &str| b.iter().find(|n| n.key.eq_ignore_ascii_case(k)).and_then(|n| n.as_str()).unwrap_or("").to_string();
    let mut menus = Vec::new();
    for menu in root {
        let Some(items) = menu.block() else { continue };
        let list: Vec<Value> = items.iter().filter_map(|i| i.block()).map(|b| {
            let label = get(b, "menu_label");
            let shown = english.get(&label.trim_start_matches('#').to_ascii_lowercase()).cloned().unwrap_or_else(|| label.trim_start_matches('#').replace("Voice_Menu_", "").replace('_', " "));
            json!({ "concept": get(b, "concept"), "label": shown, "activity": get(b, "activity") })
        }).collect();
        menus.push(Value::Array(list));
    }
    Ok(Value::Array(menus))
}

/// The sound entries the game's importer writes for the taunt animations in a workshop zip (`content/models/workshop/player/animations/
/// <class>/<taunt>/*.dmx`): each wave file the animation names, as `<class>_<taunt>_<its file name>` (the speak events of its scene).
fn taunt_dmx_sounds(vpk: &VpkSet, served: &source_formats::zipfs::ZipFile) -> Vec<(String, soundscript::SoundEntry)> {
    let mut out = Vec::new();
    // (its content/ side, which the game is not served from)
    let Ok(zip) = source_formats::zipfs::ZipFile::open_all(&served.path) else { return out };
    let dmxs: Vec<String> = zip
        .paths()
        .filter(|p| p.starts_with("content/models/workshop/player/animations/") && p.ends_with(".dmx"))
        .map(str::to_string)
        .collect();
    for path in dmxs {
        let parts: Vec<&str> = path.split('/').collect();
        let (Some(cls), Some(taunt)) = (parts.get(5), parts.get(6)) else { continue };
        let Some(bytes) = zip.read(&path) else { continue };
        for wave in dmx_waves(&bytes) {
            let file = wave.rsplit('/').next().unwrap_or(&wave);
            let stem = file.rsplit_once('.').map_or(file, |(a, _)| a);
            let name = format!("{cls}_{taunt}_{stem}");
            // (as the importer writes them, by what the game's own imported taunts have in scripts/game_sounds_taunt_workshop.txt: a voice
            // line on CHAN_VOICE, where the next one cuts it off, anything else on CHAN_STATIC, on top; VOL_NORM, SNDLVL_95dB)
            let channel = if wave.starts_with("vo/") { "CHAN_VOICE" } else { "CHAN_STATIC" };
            out.push((name.clone(), soundscript::SoundEntry { name, waves: vec![other_extension(vpk, &wave)], volume: 1.0, channel: channel.into(), pitch: (1.0, 1.0), soundlevel: 95.0 }));
        }
    }
    out
}

/// The wave files a DMX names (its strings ending .wav or .mp3, binary or text), as paths from `sound/` in lower case.
fn dmx_waves(bytes: &[u8]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for run in bytes.split(|&b| b == 0 || b == b'"' || b == b'\n' || b == b'\r') {
        let Ok(text) = std::str::from_utf8(run) else { continue };
        let t = text.trim().replace('\\', "/").to_ascii_lowercase();
        if (t.ends_with(".wav") || t.ends_with(".mp3")) && t.len() < 260 && !t.contains(' ') {
            let t = t.strip_prefix("sound/").unwrap_or(&t).trim_start_matches(|c: char| "*#@)(^<>!?}$&%".contains(c)).to_string();
            if !out.contains(&t) { out.push(t); }
        }
    }
    out
}

#[cfg(test)]
mod dmx_sound_tests {
    #[test]
    fn a_dmx_names_its_waves() {
        let b = b"<!-- dmx -->\0exportedSounds\0vo\\spy_painsevere03.wav\0physics\\body\\body_medium_impact_soft7.wav\0name\0";
        assert_eq!(super::dmx_waves(b), vec!["vo/spy_painsevere03.wav", "physics/body/body_medium_impact_soft7.wav"]);
    }
}
