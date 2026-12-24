//! App settings, stored as JSON in the app's config folder. Some settings (see `Settings::browser_args`) are only
//! read when the window is created, so changing them takes effect after a restart.

use std::{collections::BTreeMap, fs, path::PathBuf};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Turn off the web view's colour management so saturated colours reach the screen unconverted, like hlmv.exe (on by default).
    /// On wide-gamut displays this is what makes our reds and oranges match hlmv's; the UI gets more saturated too.
    pub match_hlmv_colors: bool,
    /// Picking a weapon switches the animation to the matching `stand_*` sequence (on by default).
    pub auto_weapon_animation: bool,
    /// Picking a weapon animation from the list with empty hands holds a weapon that plays it (off by default).
    pub auto_stock_weapon: bool,
    /// The robots' own items (Scoutbot Armor, the gate bots' lights, the Deflector) are left out of the Cosmetics and Weapons lists.
    pub hide_robot_items: bool,
    /// Ease camera movement and navigation-axis transitions (on by default).
    pub camera_smoothing: bool,
    /// The view carries on turning for a moment after a drag (off by default: it stops where the mouse stops).
    pub orbit_inertia: bool,
    /// Leaving a camera's view puts the viewport back exactly where it was before (position, rotation, field of view) instead of
    /// keeping the camera's own place (off by default).
    pub restore_viewport_on_camera_exit: bool,
    pub play_hit_reactions: bool,
    /// Play mode says over the view why a weapon does not fire and what its projectiles did (off by default: for finding faults).
    pub play_weapon_reports: bool,
    /// A player killed in Play mode waits out its team's respawn wave as well as the death and freeze cam before it is back on a spawn
    /// point (on by default, as the game: mp_respawnwavetime 10); off: the death and freeze cam alone (mp_disable_respawn_times 1).
    pub play_respawn_waves: bool,
    /// How many seconds a bot (any character but the player) killed in Play mode stays dead before it is back where it was placed.
    pub play_bot_respawn: f32,
    /// Bots killed in Play mode stay dead: they do not come back, nor when Play mode is entered again (Reset damage brings them back).
    pub play_keep_bots_dead: bool,
    /// How many seconds the player killed in Play mode stays dead before coming back (on a map at a spawn point; default 3).
    pub play_respawn: f32,
    /// The player killed in Play mode stays dead (until he clicks to respawn or Play mode is left).
    pub play_keep_player_dead: bool,
    /// Dead in Play mode, a click brings the player back at once (Garry's Mod's way; on by default).
    pub play_click_respawn: bool,
    /// Play mode draws an arrow on the floor in front of the player, which way he faces, from a still view (off by default).
    pub play_facing_arrow: bool,
    /// Play mode's hit and kill sounds (the game's tf_dingalingaling, tf_dingalingaling_lasthit), and which of the game's sounds each is.
    /// Play mode's attacks hurt teammates too (the game's mp_friendlyfire).
    pub play_friendly_fire: bool,
    /// tf/custom's addons (folders and .vpks) replace the game's own files, as in the game.
    pub custom_overrides: bool,
    /// Play mode hides the game's HUD over the view (crosshair, sniper scope).
    pub play_hide_game_ui: bool,
    /// The full-charge bell of a sniper rifle (tf_sniper_fullcharge_bell).
    pub play_sniper_bell: bool,
    /// A shot kicks the view up (the weapon script's PunchAngle), as in the game.
    pub play_view_punch: bool,
    pub play_hit_sounds: bool,
    pub play_hit_sound_effect: u32,
    pub play_kill_sounds: bool,
    pub play_kill_sound_effect: u32,
    /// Mouse-wheel zoom multiplier (1 preserves the original strength).
    pub scroll_strength: f32,
    /// The camera behind a followed character: how far back (character heights), how much higher than its spine it looks (units), and
    /// its horizontal field of view (degrees).
    pub behind_distance: f32,
    pub behind_height: f32,
    pub behind_fov: f32,
    /// The horizontal field of view from a followed character's own eyes (first person), in degrees.
    pub first_person_fov: f32,
    /// Start with the scene of the last session (characters, loadouts, camera, lights) instead of a single Soldier (on by default).
    pub restore_last_scene: bool,
    /// Ask before closing a scene tab (on by default).
    pub confirm_close_scene: bool,
    /// Equipping a cosmetic leaves the ones in the same equip region on (off by default: the game's rule, the newer one replaces them).
    pub allow_overlapping_cosmetics: bool,
    /// A pasted character takes the place, turn and size of the one it was copied from (on by default; off: it gets a place of its own).
    pub paste_in_place: bool,
    /// Entering the compiler pauses every character; leaving it puts back what was playing (on by default).
    pub pause_in_compiler: bool,
    /// Items in the browsers show a tooltip like the game's backpack (name, level and type, paint, description) in place of the plain
    /// title (off by default).
    pub item_tooltips: bool,
    /// The paint picker offers the Halloween spell paints, whose colour moves (off by default; scenes that use one still show it).
    pub spell_paints: bool,
    /// The base tone of the interface and its highlight ("#rrggbb"); every colour of the interface is mixed from these two.
    pub ui_base: String,
    /// The size of the interface: 0 fits it to the screen (the layout is made for 1440p), otherwise a factor (0.5–2).
    pub ui_scale: f32,
    pub ui_accent: String,
    /// The fonts of the interface: "" its own, "tf2" the game's (TF2 Build titles, TF2 Secondary text), read from the TF2 install.
    pub ui_font: String,
    /// A whole look for the interface: "" its own, "tf2" the game's menus.
    pub ui_template: String,
    /// Interface colours of the 3D view: the wireframe overlay and the floor grid ("#rrggbb" display colours, opacities 0..1).
    pub wire_color: String,
    pub wire_opacity: f32,
    pub grid_color: String,
    pub grid_opacity: f32,
    /// The glow around a character or cosmetic that was clicked in the 3D view.
    pub flash_color: String,
    /// How strong the outline around what is selected is, 0..1 (the glow of a click is in proportion to it).
    pub selection_opacity: f32,
    /// Screenshots: size relative to the view (1, 2 or 4) and whether the background is left out.
    pub screenshot_scale: u32,
    pub screenshot_transparent: bool,
    /// With a map in the scene, the studio lights (the light rig) light the characters and props too, over the map's own light (off by
    /// default: they are lit by the map alone, as the game lights them).
    pub studio_lights_on_map: bool,
    /// Key and mouse bindings the user changed, by action id ("tool.move" -> "KeyW"); an action that is missing has its default,
    /// an empty string is no binding. The ids and the default bindings are in `src/hotkeys.ts`.
    pub hotkeys: BTreeMap<String, String>,
    /// The World panel's saved setups (`{ name, setup }`, see `src/viewer/worldSetups.ts`), kept as the page wrote them.
    pub world_setups: Vec<serde_json::Value>,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            match_hlmv_colors: true,
            auto_weapon_animation: true,
            auto_stock_weapon: false,
            hide_robot_items: true,
            camera_smoothing: true,
            orbit_inertia: false,
            restore_viewport_on_camera_exit: false,
            play_hit_reactions: true,
            play_weapon_reports: false,
            play_respawn_waves: true,
            play_bot_respawn: 10.0,
            play_keep_bots_dead: false,
            play_respawn: 3.0,
            play_keep_player_dead: false,
            play_click_respawn: true,
            play_facing_arrow: false,
            play_friendly_fire: false,
            custom_overrides: false,
            play_hide_game_ui: false,
            play_sniper_bell: true,
            play_view_punch: true,
            play_hit_sounds: true,
            play_hit_sound_effect: 0,
            play_kill_sounds: true,
            play_kill_sound_effect: 0,
            scroll_strength: 1.0,
            behind_distance: 1.8,
            behind_height: 0.0,
            behind_fov: 90.0,
            first_person_fov: 65.0,
            restore_last_scene: true,
            confirm_close_scene: true,
            allow_overlapping_cosmetics: false,
            paste_in_place: true,
            pause_in_compiler: true,
            item_tooltips: false,
            spell_paints: false,
            ui_base: "#222226".into(),
            ui_scale: 0.0,
            ui_accent: "#e08a3c".into(),
            ui_font: String::new(),
            ui_template: String::new(),
            wire_color: "#b7d2be".into(),
            wire_opacity: 0.1,
            grid_color: "#5fab60".into(),
            grid_opacity: 0.46,
            flash_color: "#4ef320".into(),
            selection_opacity: 0.85,
            screenshot_scale: 2,
            screenshot_transparent: true,
            studio_lights_on_map: false,
            hotkeys: BTreeMap::new(),
            world_setups: Vec::new(),
        }
    }
}

impl Settings {
    /// Command line arguments for the WebView2 browser process. They replace Tauri's defaults, which are repeated here.
    pub fn browser_args(&self) -> String {
        let mut args = String::from("--disable-features=msWebOOUI,msPdfOOUI");
        if self.match_hlmv_colors {
            args.push_str(" --force-color-profile=srgb");
        }
        args
    }
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    crate::commands::config_dir(app).ok().map(|d| d.join("settings.json"))
}

/// Reads the settings, falling back to the defaults for a missing or unreadable file.
pub fn load(app: &AppHandle) -> Settings {
    path(app)
        .and_then(|p| fs::read(p).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

pub fn save(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let p = path(app).ok_or("no config folder")?;
    if let Some(dir) = p.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(p, serde_json::to_vec_pretty(settings).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::Settings;

    #[test]
    fn scroll_strength_defaults_for_old_settings_and_round_trips() {
        let legacy: Settings = serde_json::from_str(r#"{"cameraSmoothing":false}"#).unwrap();
        assert_eq!(legacy.scroll_strength, 1.0);
        assert!(legacy.play_hit_reactions);
        assert!(!legacy.camera_smoothing);
        let settings = Settings { scroll_strength: 3.5, ..Settings::default() };
        let json = serde_json::to_string(&settings).unwrap();
        let restored: Settings = serde_json::from_str(&json).unwrap();
        assert_eq!(restored.scroll_strength, 3.5);
    }

    #[test]
    fn hotkeys_are_empty_for_old_settings_and_round_trip() {
        let legacy: Settings = serde_json::from_str(r#"{"cameraSmoothing":false}"#).unwrap();
        assert!(legacy.hotkeys.is_empty());
        let mut settings = Settings::default();
        settings.hotkeys.insert("tool.move".into(), "KeyG".into());
        settings.hotkeys.insert("select.box".into(), String::new());
        let restored: Settings = serde_json::from_str(&serde_json::to_string(&settings).unwrap()).unwrap();
        assert_eq!(restored.hotkeys.get("tool.move").map(String::as_str), Some("KeyG"));
        assert_eq!(restored.hotkeys.get("select.box").map(String::as_str), Some(""));
    }
}

#[cfg(test)]
mod hit_reaction_tests {
    use super::Settings;
    #[test]
    fn hit_reactions_default_and_roundtrip(){let legacy:Settings=serde_json::from_str("{}").unwrap();assert!(legacy.play_hit_reactions);let value=Settings {play_hit_reactions:false,..Settings::default()};let restored:Settings=serde_json::from_str(&serde_json::to_string(&value).unwrap()).unwrap();assert!(!restored.play_hit_reactions);}
}
