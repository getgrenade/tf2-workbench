//! Other Source games in the Steam libraries: found by their gameinfo.txt (TF2 itself and Source Filmmaker left out), titled by it,
//! and their archives mounted so their models are listed and read.

use source_formats::VpkSet;

/// The games found for `tf`, those made under `root` only (the machine's own Steam libraries, found through the registry, are looked in too).
fn here(root: &std::path::Path, tf: &std::path::Path) -> Vec<source_formats::steam::SourceGame> {
    let base = std::fs::canonicalize(root).unwrap();
    source_formats::steam::source_games(tf).into_iter().filter(|g| std::fs::canonicalize(&g.dir).unwrap_or(g.dir.clone()).starts_with(&base)).collect()
}

#[test]
fn finds_the_other_source_games_by_their_gameinfo() {
    let root = std::env::temp_dir().join(format!("source-games-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let common = root.join("steamapps/common");
    let tf = common.join("Team Fortress 2/tf");
    std::fs::create_dir_all(&tf).unwrap();
    std::fs::write(tf.join("gameinfo.txt"), "\"GameInfo\" { game \"Team Fortress 2\" }").unwrap();
    let tf2c = common.join("Team Fortress 2 Classified/tf2classified");
    std::fs::create_dir_all(&tf2c).unwrap();
    std::fs::create_dir_all(tf2c.join("vpks")).unwrap();
    std::fs::write(tf2c.join("vpks/tf2c_assets_dir.vpk"), b"").unwrap();
    std::fs::write(tf2c.join("gameinfo.txt"), "\"GameInfo\"\n{\n\tgame\t\t\"Team Fortress 2 Classified\"\n\tFileSystem\n\t{\n\t\tSearchPaths\n\t\t{\n\t\t\tgame+mod+custom_mod\t|gameinfo_path|custom/*\n\t\t\tgame+mod+vgui\t|gameinfo_path|vpks/tf2c_assets.vpk\n\t\t\tgame+mod\t|appid_440|tf/tf2_misc.vpk\n\t\t\tmod+mod_write+vgui\t|gameinfo_path|.\n\t\t\tgame+game_write\t|gameinfo_path|.\n\t\t\tgame+download\t|gameinfo_path|download\n\t\t}\n\t}\n}").unwrap();
    std::fs::create_dir_all(tf2c.join("download")).unwrap();
    // Left 4 Dead 2: its DLC folder is one of its search paths, so part of it, not a game of its own
    let l4d2 = common.join("Left 4 Dead 2");
    for d in ["left4dead2", "left4dead2_dlc1"] { std::fs::create_dir_all(l4d2.join(d)).unwrap(); }
    std::fs::write(l4d2.join("left4dead2_dlc1/pak01_dir.vpk"), b"").unwrap();
    // (and the DLC folder's own gameinfo names the main folder back)
    std::fs::write(l4d2.join("left4dead2_dlc1/gameinfo.txt"), "GameInfo { game \"L4D2 DLC\" FileSystem { SearchPaths { Game |gameinfo_path|. Game left4dead2 } } }").unwrap();
    std::fs::write(l4d2.join("left4dead2/gameinfo.txt"), "\"GameInfo\" { game \"Left 4 Dead 2\" FileSystem { SearchPaths { Game left4dead2_dlc1 Game left4dead2 } } }").unwrap();
    let sfm = common.join("SourceFilmmaker/game/tf");
    std::fs::create_dir_all(&sfm).unwrap();
    std::fs::write(sfm.join("gameinfo.txt"), "\"GameInfo\" { game \"SFM\" }").unwrap();
    std::fs::create_dir_all(common.join("Deadlock/game/citadel")).unwrap();
    std::fs::write(common.join("Deadlock/game/citadel/gameinfo.gi"), "").unwrap();
    let mod_dir = root.join("steamapps/sourcemods/mymod");
    std::fs::create_dir_all(&mod_dir).unwrap();
    std::fs::write(mod_dir.join("gameinfo.txt"), "GameInfo { game \"My Mod\" }").unwrap();

    let found = here(&root, &tf);
    let titles: Vec<Option<String>> = found.iter().map(|g| g.title.clone()).collect();
    assert_eq!(titles, [Some("Left 4 Dead 2".to_string()), Some("Team Fortress 2 Classified".to_string()), Some("My Mod".to_string())]);
    let l = &found[0];
    assert_eq!(l.vpks, [l4d2.join("left4dead2_dlc1/pak01_dir.vpk")]);
    assert_eq!(l.loose.len(), 2);
    // Classified's archives are where its search paths say (vpks/), not beside its gameinfo; another game's (|appid_440|) are not its own
    let c = &found[1];
    assert_eq!(c.vpks, [tf2c.join("vpks/tf2c_assets_dir.vpk")]);
    assert_eq!(c.loose, [std::fs::canonicalize(&tf2c).unwrap()]);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn mounts_another_games_archives() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let Some(hl2) = tf.parent().map(|p| p.join("hl2")).filter(|p| p.join("hl2_misc_dir.vpk").exists()) else { return };
    // (Half-Life 2's archives, as if they were another game's)
    let vpk = VpkSet::open_dirs(&[]).unwrap();
    let vpks: Vec<std::path::PathBuf> = ["hl2_misc_dir.vpk", "hl2_textures_dir.vpk"].iter().map(|n| hl2.join(n)).collect();
    let info = vpk.mount_game(&hl2, "Another Game", &vpks, &[]).expect("mounted");
    assert!(info.game && info.models > 100, "{info:?}");
    assert!(vpk.read("models/alyx.mdl").unwrap().starts_with(b"IDST"));
    assert!(vpk.custom_models().iter().any(|(p, name)| p == "models/alyx.mdl" && name == "Another Game"));
    // again: read again, not mounted twice
    vpk.mount_game(&hl2, "Another Game", &vpks, &[]);
    assert_eq!(vpk.custom_mounts().len(), 1);
}

#[test]
fn reads_classifieds_own_gameinfo() {
    // (the real file, when it has been copied here)
    let Ok(text) = std::fs::read_to_string("/mnt/user-data/uploads/Team Fortress 2 Classified/tf2classified/gameinfo.txt") else { return };
    let root = std::env::temp_dir().join(format!("tf2c-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let tf = root.join("steamapps/common/Team Fortress 2/tf");
    std::fs::create_dir_all(&tf).unwrap();
    let tf2c = root.join("steamapps/common/Team Fortress 2 Classified/tf2classified");
    std::fs::create_dir_all(tf2c.join("vpks")).unwrap();
    for v in ["tf2c_assets", "mb2_tf_content", "mb2_shared_content", "tf2c_overrides"] { std::fs::write(tf2c.join(format!("vpks/{v}_dir.vpk")), b"").unwrap(); }
    std::fs::write(tf2c.join("gameinfo.txt"), text).unwrap();
    let found = here(&root, &tf);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].title.as_deref(), Some("Team Fortress 2 Classified"));
    let names: Vec<String> = found[0].vpks.iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
    assert_eq!(names, ["tf2c_assets_dir.vpk", "mb2_tf_content_dir.vpk", "mb2_shared_content_dir.vpk", "tf2c_overrides_dir.vpk"]);
    let _ = std::fs::remove_dir_all(&root);
}
