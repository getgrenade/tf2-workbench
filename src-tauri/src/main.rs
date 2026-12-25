#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod blender;
mod commands;
mod payload;
mod settings;
mod thumbcache;
mod state;
mod native_particles;
mod play_mouse;
mod screen_color;
mod alt_menu;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state::AppState::default())
        .manage(native_particles::NativeParticles::default())
        .manage(play_mouse::PlayMouse::default())
        .invoke_handler(tauri::generate_handler![
            blender::find_blender,
            blender::export_blend_rig,
            play_mouse::play_mouse_start,
            play_mouse::play_mouse_stop,
            play_mouse::play_mouse_take,
            screen_color::pick_screen_color,
            commands::find_tf2,
            commands::index_tf2,
            commands::list_dir,
            commands::search_paths,
            commands::file_preview,
            commands::load_model,
            commands::load_material,
            commands::load_texture_frames,
            commands::load_particle_asset,
            commands::load_overlay_font,
            commands::list_system_fonts,
            commands::list_unusual_effects,
            commands::list_cubemaps,
            commands::cubemaps_dir,
            commands::list_custom_effects,
            commands::import_effect_zip,
            commands::remove_custom_effect,
            commands::load_pyroland_material,
            commands::pyroland_maps,
            commands::max_health,
            commands::get_weapon_profile,
            commands::particle_system_file,
            commands::particle_system_names,
            native_particles::native_particle_start,
            native_particles::native_particle_reset,
            native_particles::native_particle_step,
            native_particles::native_particle_stop,
            commands::list_sequences,
            commands::bake_sequence,
            commands::prepare_workshop_taunt,
            commands::clear_taunt_cache,
            commands::taunt_cache_path,
            commands::eval_poses,
            commands::list_items,
            commands::load_scene,
            commands::scene_playing,
            commands::voice_lines,
            commands::npc_voice_lines,
            commands::phoneme_classes,
            commands::lip_sync,
            commands::read_sound,
            commands::read_texture_file,
            commands::read_material_text,
            commands::material_from_text,
            commands::sequence_events,
            commands::speak_concept,
            commands::class_death_sounds,
            commands::voice_menus,
            commands::steam_app_icon,
            commands::sound_entries,
            commands::impact_data,
            commands::model_surfaceprop,
            commands::read_game_file,
            commands::player_gibs,
            commands::model_physics,
            commands::get_settings,
            commands::set_settings,
            commands::write_text_file,
            commands::read_text_file,
            commands::read_source_file,
            commands::load_model_file,
            commands::build_item,
            commands::build_prop,
            commands::read_prop_session,
            commands::thumb_cache_get,
            commands::thumb_cache_put,
            commands::list_models,
            commands::list_custom_content,
            commands::add_custom_content,
            commands::custom_content_models,
            commands::import_festivizer,
            commands::edit_festivizer,
            commands::set_festivizer_model,
            commands::delete_festivizer,
            commands::remove_custom_content,
            commands::list_content_sources,
            commands::set_content_enabled,
            commands::content_cache_info,
            commands::clear_content_cache,
            commands::reveal_file,
            commands::source_stamp,
            commands::source_siblings,
            commands::write_binary_file,
            commands::write_adjusted_model,
            commands::rewrite_model_file,
            commands::save_item_icon,
            commands::import_source_dir,
            commands::preview_in_game,
            commands::clean_up_in_game,
            commands::read_item_session,
            commands::load_session,
            commands::save_session,
            commands::save_promo_file,
            commands::import_warpaint_files,
            commands::write_warpaint_file,
            commands::read_warpaint_file,
            commands::list_warpaints,
            commands::remove_warpaint,
            commands::encode_warpaint_vtf,
            commands::write_zip_file,
            commands::read_promo_file,
            commands::list_promos,
            commands::remove_promo,
            commands::prune_promo,
            commands::refresh_workshop,
            commands::mount_item_zips,
            commands::install_workshop_zip,
            commands::delete_workshop_zip,
            commands::list_maps,
            commands::map_thumbnail,
            commands::load_map,
            commands::load_map_material,
            commands::map_materials_reflect,
            commands::map_light_at,
            commands::map_collision,
            commands::load_map_model,
            commands::load_map_prop_light,
            commands::map_sounds,
            commands::refresh_custom_content,
            commands::forget_read_files,
            commands::game_icon,
            commands::mount_map,
            commands::workshop_stamp,
            commands::list_poses,
            commands::read_poses,
            commands::open_poses_folder,
            commands::save_pose,
            commands::load_pose,
            commands::delete_pose,
            commands::read_light_setups,
            commands::save_light_setup,
            commands::delete_light_setup,
            commands::open_light_setups_folder,
            commands::open_release_page,
        ])
        .setup(|app| {
            use tauri::Manager;
            let cache = app.path().app_cache_dir()?.join("workshop-taunts");
            tauri::async_runtime::spawn_blocking(move || {
                if let Err(error) = source_formats::workshop::cleanup_cache(&cache, Some(std::time::Duration::from_secs(30 * 24 * 60 * 60))) {
                    eprintln!("Taunt cache cleanup: {error}");
                }
            });
            // The main window is created here (not in tauri.conf.json) so that settings such as colour management,
            // which are fixed once the web view exists, can be applied.
            let settings = settings::load(app.handle());
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title(format!("TF2 Workbench {}", app.package_info().version))
                .inner_size(1280.0, 800.0)
                .min_inner_size(800.0, 500.0)
                .maximized(true)
                .additional_browser_args(&settings.browser_args())
                .build()?;
            if let Some(window) = app.get_webview_window("main") { alt_menu::suppress(&window); }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running TF2 Workbench");
}
