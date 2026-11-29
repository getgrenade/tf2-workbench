//! Other Source games in the Steam libraries: found by their gameinfo.txt (TF2 itself and Source Filmmaker left out), titled by it,
//! and their archives mounted so their models are listed and read.

use source_formats::VpkSet;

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
    std::fs::write(tf2c.join("gameinfo.txt"), "\"GameInfo\"\n{\n\tgame\t\t\"Team Fortress 2 Classified\"\n\ttitle \"x\"\n}").unwrap();
    let sfm = common.join("SourceFilmmaker/game/tf");
    std::fs::create_dir_all(&sfm).unwrap();
    std::fs::write(sfm.join("gameinfo.txt"), "\"GameInfo\" { game \"SFM\" }").unwrap();
    std::fs::create_dir_all(common.join("Deadlock/game/citadel")).unwrap();
    std::fs::write(common.join("Deadlock/game/citadel/gameinfo.gi"), "").unwrap();
    let mod_dir = root.join("steamapps/sourcemods/mymod");
    std::fs::create_dir_all(&mod_dir).unwrap();
    std::fs::write(mod_dir.join("gameinfo.txt"), "GameInfo { game \"My Mod\" }").unwrap();

    let found = source_formats::steam::source_games(&tf);
    let titles: Vec<Option<String>> = found.iter().map(|(_, t)| t.clone()).collect();
    assert_eq!(titles, [Some("Team Fortress 2 Classified".to_string()), Some("My Mod".to_string())]);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn mounts_another_games_archives() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let Some(hl2) = tf.parent().map(|p| p.join("hl2")).filter(|p| p.join("hl2_misc_dir.vpk").exists()) else { return };
    // (Half-Life 2's archives, as if they were another game's)
    let vpk = VpkSet::open_dirs(&[]).unwrap();
    let info = vpk.mount_game(&hl2, Some("Another Game")).expect("mounted");
    assert!(info.game && info.models > 100, "{info:?}");
    assert!(vpk.read("models/alyx.mdl").unwrap().starts_with(b"IDST"));
    assert!(vpk.custom_models().iter().any(|(p, name)| p == "models/alyx.mdl" && name == "Another Game"));
    // again: read again, not mounted twice
    vpk.mount_game(&hl2, Some("Another Game"));
    assert_eq!(vpk.custom_mounts().len(), 1);
}
