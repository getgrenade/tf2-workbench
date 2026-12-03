//! Sound scripts (`scripts/game_sounds_*.txt`, listed by `scripts/game_sounds_manifest.txt`): a sound's name (`Heavy.Taunts05`) and the
//! wave files it plays: one (`wave`), or one of a pool picked at random each time (`rndwave`).

use std::collections::BTreeMap;

use crate::kv::{self, Node};

#[derive(Debug, Clone, PartialEq)]
pub struct SoundEntry {
    /// The name as the script spells it.
    pub name: String,
    /// Paths from `sound/`, with forward slashes, in lower case, without the leading characters that set how a sound plays (`)`, `^`,
    /// `#`, `*`, `@`, ...).
    pub waves: Vec<String>,
    /// How loud (`volume`: 0..1; a range "lo,hi" or VOL_NORM as the engine reads them: here its middle, VOL_NORM 1).
    pub volume: f32,
    /// What it plays on (`channel`, upper case: CHAN_WEAPON, CHAN_STATIC...; "" when the script does not say). A sound started on an
    /// entity's channel stops what played on it before, except CHAN_STATIC (and CHAN_AUTO), which play on top.
    pub channel: String,
    /// Its pitch as a range of rates (`pitch`: "95,105" is 0.95..1.05; PITCH_NORM 1), picked at random each time.
    pub pitch: (f32, f32),
    /// How far it carries (`soundlevel`, dB: SNDLVL_85dB, SNDLVL_NORM...; a range's middle); SNDLVL_NORM (75) when the script does not
    /// say, as CSoundParametersInternal starts.
    pub soundlevel: f32,
}

/// A sound level as soundflags.h names them (`SNDLVL_85dB`, `SNDLVL_NORM`, `SNDLVL_GUNFIRE`...) or a number of dB.
fn sound_level(text: &str) -> Option<f32> {
    let word = |w: &str| -> Option<f32> {
        let t = w.trim().to_ascii_uppercase();
        match t.as_str() {
            "SNDLVL_NONE" => Some(0.0),
            "SNDLVL_IDLE" => Some(60.0),
            "SNDLVL_STATIC" => Some(66.0),
            "SNDLVL_NORM" => Some(75.0),
            "SNDLVL_TALKING" => Some(80.0),
            "SNDLVL_GUNFIRE" => Some(140.0),
            _ => t.strip_prefix("SNDLVL_").and_then(|d| d.strip_suffix("DB")).unwrap_or(&t).parse::<f32>().ok(),
        }
    };
    let mut parts = text.split(',').map(word);
    let lo = parts.next().flatten()?;
    let hi = parts.next().flatten().unwrap_or(lo);
    Some((lo + hi) / 2.0)
}

/// A sound script number or range ("0.8", ".25", "95,105", "VOL_NORM", "PITCH_LOW") as (low, high), with `norm` for the *_NORM names.
fn range(text: &str, norm: f32) -> Option<(f32, f32)> {
    let word = |w: &str| match w.trim().to_ascii_uppercase().as_str() {
        "VOL_NORM" | "PITCH_NORM" => Some(norm),
        "PITCH_LOW" => Some(95.0),
        "PITCH_HIGH" => Some(120.0),
        t => t.parse::<f32>().ok(),
    };
    let mut parts = text.split(',').map(word);
    let lo = parts.next().flatten()?;
    let hi = parts.next().flatten().unwrap_or(lo);
    Some((lo.min(hi), lo.max(hi)))
}

/// A wave path as the engine looks it up (`)vo\Heavy_Taunts05.mp3` -> `vo/heavy_taunts05.mp3`).
pub fn clean_wave(path: &str) -> String {
    path.trim_start_matches(|c: char| !c.is_ascii_alphanumeric() && c != '_' && c != '.').replace('\\', "/").to_ascii_lowercase()
}

/// The script files the manifest lists, in its order.
pub fn manifest_files(text: &str) -> Vec<String> {
    let Ok(nodes) = kv::parse(text) else { return Vec::new() };
    let root = nodes.first().and_then(Node::block).unwrap_or(&[]);
    root.iter().filter_map(|n| n.as_str()).map(|p| p.replace('\\', "/").to_ascii_lowercase()).collect()
}

/// The entries of one script file, by name in lower case (a later definition of a name replaces an earlier one, as in the engine).
pub fn parse_script(text: &str, into: &mut BTreeMap<String, SoundEntry>) {
    let Ok(nodes) = kv::parse(text) else { return };
    for entry in &nodes {
        let Some(body) = entry.block() else { continue };
        let mut waves = Vec::new();
        let (mut volume, mut channel, mut pitch, mut soundlevel) = (1.0f32, String::new(), (1.0f32, 1.0f32), 75.0f32);
        for n in body {
            if n.key.eq_ignore_ascii_case("volume") { if let Some((a, b)) = n.as_str().and_then(|t| range(t, 1.0)) { volume = ((a + b) / 2.0).clamp(0.0, 1.0); } }
            if n.key.eq_ignore_ascii_case("soundlevel") { if let Some(l) = n.as_str().and_then(sound_level) { soundlevel = l; } }
            if n.key.eq_ignore_ascii_case("channel") { channel = n.as_str().unwrap_or("").trim().to_ascii_uppercase(); }
            if n.key.eq_ignore_ascii_case("pitch") { if let Some((a, b)) = n.as_str().and_then(|t| range(t, 100.0)) { pitch = ((a / 100.0).clamp(0.01, 2.55), (b / 100.0).clamp(0.01, 2.55)); } }
            if n.key.eq_ignore_ascii_case("wave") {
                waves.extend(n.as_str().map(clean_wave));
            } else if n.key.eq_ignore_ascii_case("rndwave") {
                waves.extend(n.block().unwrap_or(&[]).iter().filter_map(|w| w.as_str()).map(clean_wave));
            }
        }
        if !waves.is_empty() {
            into.insert(entry.key.to_ascii_lowercase(), SoundEntry { name: entry.key.clone(), waves, volume, channel, pitch, soundlevel });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entries_with_one_wave_or_a_pool() {
        let mut map = BTreeMap::new();
        parse_script(
            r#""Heavy.Taunts05" { "channel" "CHAN_VOICE" "wave" ")vo\Heavy_Taunts05.mp3" }
               "Heavy.Laugh" { "rndwave" { "wave" "vo/heavy_laugh01.mp3" "wave" "^vo/heavy_laugh02.mp3" } }
               "Heavy.Nothing" { "channel" "CHAN_VOICE" }"#,
            &mut map,
        );
        assert_eq!(map["heavy.taunts05"].waves, vec!["vo/heavy_taunts05.mp3"]);
        assert_eq!(map["heavy.laugh"].waves, vec!["vo/heavy_laugh01.mp3", "vo/heavy_laugh02.mp3"]);
        assert!(!map.contains_key("heavy.nothing"));
        assert_eq!(map["heavy.taunts05"].channel, "CHAN_VOICE");
    }

    #[test]
    fn volume_channel_and_pitch() {
        let mut map = BTreeMap::new();
        parse_script(
            r#""Weapon_FlameThrower.PilotLoop" { "channel" "CHAN_WEAPON" "volume" ".25" "wave" "weapons/flame_thrower_pilot.wav" }
               "Weapon_FlameThrower.AirBurstAttack" { "channel" "CHAN_WEAPON" "volume" "1.0" "pitch" "95,105" "wave" "a.wav" }
               "X" { "volume" "VOL_NORM" "pitch" "PITCH_NORM" "wave" "b.wav" }"#,
            &mut map,
        );
        let pilot = &map["weapon_flamethrower.pilotloop"];
        assert_eq!((pilot.volume, pilot.channel.as_str()), (0.25, "CHAN_WEAPON"));
        assert_eq!(map["weapon_flamethrower.airburstattack"].pitch, (0.95, 1.05));
        assert_eq!((map["x"].volume, map["x"].pitch), (1.0, (1.0, 1.0)));
        assert_eq!(map["x"].soundlevel, 75.0);
    }

    #[test]
    fn sound_levels() {
        let mut map = BTreeMap::new();
        parse_script(r#""A" { "soundlevel" "SNDLVL_85dB" "wave" "a.wav" } "B" { "soundlevel" "SNDLVL_NORM" "wave" "b.wav" } "C" { "soundlevel" "SNDLVL_GUNFIRE" "wave" "c.wav" } "D" { "soundlevel" "90" "wave" "d.wav" }"#, &mut map);
        assert_eq!([map["a"].soundlevel, map["b"].soundlevel, map["c"].soundlevel, map["d"].soundlevel], [85.0, 75.0, 140.0, 90.0]);
    }
}
