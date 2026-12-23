//! Folders of loose files mounted into the file system (an addon, `tf/custom`, the output of the prop compiler).

use source_formats::VpkSet;
use std::{fs, path::PathBuf};

fn temp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("workbench-custom-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn addon(root: &std::path::Path) {
    fs::create_dir_all(root.join("models/zmb/perk")).unwrap();
    fs::create_dir_all(root.join("materials/models/zmb/perk")).unwrap();
    fs::write(root.join("models/zmb/perk/Machine.mdl"), b"IDST-model").unwrap();
    fs::write(root.join("models/zmb/perk/machine.vvd"), b"vvd").unwrap();
    fs::write(root.join("materials/models/zmb/perk/machine.vmt"), b"\"VertexLitGeneric\" {}").unwrap();
}

#[test]
fn a_mounted_folder_serves_its_files_and_lists_its_models() {
    let dir = temp("serve");
    addon(&dir.join("perk_machines"));
    let set = VpkSet::open_dirs(&[]).unwrap();
    assert!(!set.contains("models/zmb/perk/machine.mdl"));
    let added = set.mount_custom(&dir.join("perk_machines"), false).unwrap();
    assert_eq!(added.len(), 1);
    assert_eq!((added[0].name.as_str(), added[0].models, added[0].files), ("perk_machines", 1, 3));
    // the name is looked for by any case and slash
    assert!(set.contains(r"models\ZMB\perk\Machine.mdl"));
    assert_eq!(set.read("models/zmb/perk/machine.vvd").unwrap(), b"vvd");
    assert_eq!(set.size_of("models/zmb/perk/machine.mdl"), Some(10));
    assert!(set.read("models/zmb/perk/missing.mdl").is_err());
    assert_eq!(set.custom_models(), vec![("models/zmb/perk/machine.mdl".to_string(), "perk_machines".to_string())]);
    // mounting it again reads it again (a prop was built into it): the new file is there, and it is still one mount
    fs::write(dir.join("perk_machines/models/zmb/perk/second.mdl"), b"IDST").unwrap();
    assert!(!set.contains("models/zmb/perk/second.mdl"));
    let again = set.mount_custom(&dir.join("perk_machines"), false).unwrap();
    assert_eq!((again.len(), again[0].models), (1, 2));
    assert!(set.contains("models/zmb/perk/second.mdl"));
    assert_eq!(set.custom_mounts().len(), 1);
    // taking it away takes its files
    set.unmount_custom(&dir.join("perk_machines"));
    assert!(!set.contains("models/zmb/perk/machine.mdl"));
    assert!(set.custom_mounts().is_empty());
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn a_folder_of_addons_mounts_each_and_the_models_folder_mounts_its_addon() {
    let dir = temp("many");
    addon(&dir.join("custom/one"));
    addon(&dir.join("custom/two"));
    fs::create_dir_all(dir.join("custom/notes")).unwrap();
    fs::write(dir.join("custom/notes/readme.txt"), b"x").unwrap();
    let set = VpkSet::open_dirs(&[]).unwrap();
    let added = set.mount_custom(&dir.join("custom"), true).unwrap();
    assert_eq!(added.iter().map(|a| a.name.as_str()).collect::<Vec<_>>(), ["one", "two"]);
    // what was found by itself stays when the user asks to take it away
    set.unmount_custom(&dir.join("custom/one"));
    assert_eq!(set.custom_mounts().len(), 2);
    // the same machine in two addons is one model
    assert_eq!(set.custom_models().len(), 2);
    let set2 = VpkSet::open_dirs(&[]).unwrap();
    let added = set2.mount_custom(&dir.join("custom/one/models"), false).unwrap();
    assert_eq!(added[0].name, "one");
    assert!(set2.mount_custom(&dir.join("custom/notes"), false).is_err(), "a folder with neither models nor materials");
    let _ = fs::remove_dir_all(&dir);
}

/// A single-file VPK (version 1) holding `files`, each kept in the tree as preload data.
fn single_vpk(files: &[(&str, &str, &str, &[u8])]) -> Vec<u8> {
    let mut tree = Vec::new();
    for (ext, dir, name, data) in files {
        for s in [*ext, *dir, *name] { tree.extend_from_slice(s.as_bytes()); tree.push(0); }
        tree.extend_from_slice(&0u32.to_le_bytes());
        tree.extend_from_slice(&(data.len() as u16).to_le_bytes());
        tree.extend_from_slice(&0x7fffu16.to_le_bytes());
        tree.extend_from_slice(&0u32.to_le_bytes());
        tree.extend_from_slice(&0u32.to_le_bytes());
        tree.extend_from_slice(&0xffffu16.to_le_bytes());
        tree.extend_from_slice(data);
        tree.extend_from_slice(&[0, 0, 0]);
    }
    let mut out = Vec::new();
    out.extend_from_slice(&0x55aa_1234u32.to_le_bytes());
    out.extend_from_slice(&1u32.to_le_bytes());
    out.extend_from_slice(&(tree.len() as u32).to_le_bytes());
    out.extend_from_slice(&tree);
    out
}

#[test]
fn the_custom_folders_addon_archives_are_mounted_too() {
    let dir = temp("vpks");
    let custom = dir.join("custom");
    fs::create_dir_all(&custom).unwrap();
    fs::write(custom.join("my_hats.vpk"), single_vpk(&[("mdl", "models/workshop/hat", "cap", b"IDST")])).unwrap();
    // (a split one's numbered parts are read through its _dir; an archive of sounds only is not listed)
    fs::write(custom.join("sounds_dir.vpk"), single_vpk(&[("wav", "sound/x", "a", b"RIFF")])).unwrap();
    fs::write(custom.join("pack_000.vpk"), b"junk").unwrap();
    let set = VpkSet::open_dirs(&[]).unwrap();
    let added = set.mount_custom_vpks(&custom);
    assert_eq!(added.iter().map(|a| (a.name.as_str(), a.models)).collect::<Vec<_>>(), vec![("my_hats", 1)]);
    assert_eq!(set.read("models/workshop/hat/cap.mdl").unwrap(), b"IDST");
    assert_eq!(set.custom_models(), vec![("models/workshop/hat/cap.mdl".to_string(), "my_hats".to_string())]);
    // read again, it is still one mount
    assert_eq!(set.mount_custom_vpks(&custom).len(), 1);
    assert_eq!(set.custom_mounts().len(), 1);
}

/// A single-file VPK of several files (each extension and folder once, as the format nests them; their data in the tree).
fn vpk_of(files: &[(&str, &str, &str, &[u8])]) -> Vec<u8> {
    let mut tree = Vec::new();
    let mut exts: Vec<&str> = files.iter().map(|f| f.0).collect(); exts.dedup();
    for ext in exts {
        tree.extend_from_slice(ext.as_bytes()); tree.push(0);
        let mut dirs: Vec<&str> = files.iter().filter(|f| f.0 == ext).map(|f| f.1).collect(); dirs.dedup();
        for dir in dirs {
            tree.extend_from_slice(dir.as_bytes()); tree.push(0);
            for (_, _, name, data) in files.iter().filter(|f| f.0 == ext && f.1 == dir) {
                tree.extend_from_slice(name.as_bytes()); tree.push(0);
                tree.extend_from_slice(&0u32.to_le_bytes());
                tree.extend_from_slice(&(data.len() as u16).to_le_bytes());
                tree.extend_from_slice(&0x7fffu16.to_le_bytes());
                tree.extend_from_slice(&0u32.to_le_bytes());
                tree.extend_from_slice(&0u32.to_le_bytes());
                tree.extend_from_slice(&0xffffu16.to_le_bytes());
                tree.extend_from_slice(data);
            }
            tree.push(0);
        }
        tree.push(0);
    }
    tree.push(0);
    let mut out = Vec::new();
    out.extend_from_slice(&0x55aa_1234u32.to_le_bytes());
    out.extend_from_slice(&1u32.to_le_bytes());
    out.extend_from_slice(&(tree.len() as u32).to_le_bytes());
    out.extend_from_slice(&tree);
    out
}

#[test]
fn the_custom_folder_overrides_the_games_files_only_when_asked() {
    let dir = temp("overrides");
    // the game's archive, with a model, a texture and an animation
    let game = dir.join("tf2_misc_dir.vpk");
    fs::write(&game, vpk_of(&[("mdl", "models/player", "scout", b"game-model"), ("vtf", "materials/models/player/scout", "scout_red", b"game-tex"), ("ani", "models/player", "scout_animations", b"game-anims")])).unwrap();
    let custom = dir.join("custom");
    // my_custom_stuff: a loose replacement of the model and the texture; an addon .vpk: of the animations
    fs::create_dir_all(custom.join("my_custom_stuff/models/player")).unwrap();
    fs::create_dir_all(custom.join("my_custom_stuff/materials/models/player/scout")).unwrap();
    fs::write(custom.join("my_custom_stuff/models/player/scout.mdl"), b"custom-model").unwrap();
    fs::write(custom.join("my_custom_stuff/materials/models/player/scout/scout_red.vtf"), b"custom-tex").unwrap();
    fs::write(custom.join("anims.vpk"), vpk_of(&[("ani", "models/player", "scout_animations", b"custom-anims"), ("vmt", "materials/x", "y", b"m")])).unwrap();
    let set = VpkSet::open_dirs(&[game]).unwrap();
    set.mount_custom(&custom, true).unwrap();
    set.mount_custom_vpks(&custom);
    // off: the game's own files win
    assert_eq!(set.read("models/player/scout.mdl").unwrap(), b"game-model");
    assert_eq!(set.read("models/player/scout_animations.ani").unwrap(), b"game-anims");
    let before = set.archive_stamp();
    // on: tf/custom's, as the game loads them
    set.set_custom_overrides(Some(&custom));
    assert_eq!(set.read("models/player/scout.mdl").unwrap(), b"custom-model");
    assert_eq!(set.read("materials/models/player/scout/scout_red.vtf").unwrap(), b"custom-tex");
    assert_eq!(set.read("models/player/scout_animations.ani").unwrap(), b"custom-anims");
    assert_eq!(set.size_of("models/player/scout.mdl"), Some(12));
    assert_ne!(set.archive_stamp(), before, "pictures kept on disk are made again with the overrides");
    // (an addon mounted from elsewhere does not override)
    set.set_custom_overrides(None);
    assert_eq!(set.read("models/player/scout.mdl").unwrap(), b"game-model");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn of_two_addons_overriding_one_file_the_first_by_name_wins() {
    let dir = temp("override-order");
    let game = dir.join("tf2_misc_dir.vpk");
    fs::write(&game, vpk_of(&[("mdl", "models/weapons/c_models", "c_sniper_animations", b"game")])).unwrap();
    let custom = dir.join("custom");
    fs::create_dir_all(custom.join("aaa_folder/models/weapons/c_models")).unwrap();
    fs::write(custom.join("aaa_folder/models/weapons/c_models/c_sniper_animations.mdl"), b"folder").unwrap();
    fs::write(custom.join("!!first.vpk"), vpk_of(&[("mdl", "models/weapons/c_models", "c_sniper_animations", b"first")])).unwrap();
    fs::write(custom.join("zz_last.vpk"), vpk_of(&[("mdl", "models/weapons/c_models", "c_sniper_animations", b"last")])).unwrap();
    let set = VpkSet::open_dirs(&[game]).unwrap();
    set.mount_custom(&custom, true).unwrap();
    set.mount_custom_vpks(&custom);
    set.set_custom_overrides(Some(&custom));
    assert!(set.custom_overrides_on());
    // (as the game's custom/* takes them: by name, folders and archives together)
    assert_eq!(set.read("models/weapons/c_models/c_sniper_animations.mdl").unwrap(), b"first");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn left_4_dead_2_addons_are_named_by_their_addoninfo_title() {
    let dir = temp("l4d2addons");
    let addons = dir.join("addons");
    fs::create_dir_all(&addons).unwrap();
    let info: &[u8] = b"\"AddonInfo\"\n{\n\taddonSteamAppID\t550\n\t\"addontitle\"\t\"Cool Survivors\"\n}\n";
    fs::write(addons.join("123456.vpk"), vpk_of(&[("mdl", "models/survivors", "x", b"IDST"), ("txt", " ", "addoninfo", info)])).unwrap();
    fs::write(addons.join("untitled.vpk"), single_vpk(&[("mdl", "models/props", "y", b"IDST")])).unwrap();
    let set = VpkSet::open_dirs(&[]).unwrap();
    let mut names: Vec<_> = set.mount_custom_vpks_as(&addons, Some("Left 4 Dead 2 addon")).into_iter().map(|a| a.name).collect();
    names.sort();
    assert_eq!(names, vec!["Left 4 Dead 2 addon · Cool Survivors", "Left 4 Dead 2 addon · untitled"]);
    let _ = fs::remove_dir_all(&dir);
}
