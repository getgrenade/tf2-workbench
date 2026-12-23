//! AndyO's WAR! update poses come as new sequences of the Soldier and the Demoman, besides every one of the game's, and each of their
//! poses is listed on its own.

use source_formats::{anim::AnimSet, VpkSet};

#[test]
fn pyro_sit_is_bundled_for_the_pyro_user_animations() {
    let extra =
        source_formats::unofficial_poses::for_include("models/player/pyro_user_animations.mdl");
    assert_eq!(extra.len(), 1);
    assert!(extra[0].bytes.starts_with(b"IDST"));
    assert_eq!(extra[0].name, Some("pyro_sit"));

    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else {
        return;
    };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    let set = AnimSet::load(&vpk, "models/player/pyro.mdl").expect("pyro");
    let sit = set
        .sequences()
        .into_iter()
        .find(|s| s.name.eq_ignore_ascii_case("pyro_sit"))
        .expect("pyro_sit");
    assert!(set.is_unofficial(sit.index));
}

#[test]
fn marketing_animations_are_frame_five_poses_with_weapons_and_faces() {
    for (include, class, sequence, name, weapon) in [
        ("models/player/scout_user_animations.mdl", "scout", "Scout_marketing_pose", "Crazy Legs", 200),
        ("models/player/heavy_user_animations.mdl", "heavy", "Heavy_marketing_pose", "WAR! Update Pose", 202),
    ] {
        let extra = source_formats::unofficial_poses::for_include(include);
        let pose = extra.iter().find(|pose| pose.name == Some(sequence)).expect(sequence);
        assert!(pose.bytes.starts_with(b"IDST"));
        let hold = source_formats::unofficial_poses::HOLDS.iter().find(|hold| hold.name == name).expect(name);
        assert_eq!(hold.sequence, sequence);
        assert_eq!(hold.frame, 5.0);
        assert_eq!(hold.weapon, Some(weapon));
        assert_eq!(hold.flex, Some(("happyBig", 1.0)));

        if let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) {
            let vpk = VpkSet::open_folder(&tf).expect("tf");
            let set = AnimSet::load(&vpk, &format!("models/player/{class}.mdl")).expect(class);
            let seq = set.sequences().into_iter().find(|s| s.name == sequence).expect(sequence);
            assert!(set.is_unofficial(seq.index));
            assert!(set.is_held_set(seq.index));
            assert_eq!(seq.frames, 16);
            assert!(set.pose_holds().iter().any(|(h, index)| h.name == name && *index == seq.index && h.frame == 5.0 && h.weapon == Some(weapon)));
        }
    }
}

#[test]
fn sniper_weapon_poses_match_their_names_and_weapons() {
    let expected = [
        (2.0, "Sydney Sleeper pose", 230),
        (3.0, "AWPer Hand pose", 851),
        (4.0, "Classic pose", 1098),
        (5.0, "Bazaar Bargan pose", 402),
    ];
    for (frame, name, weapon) in expected {
        let hold = source_formats::unofficial_poses::HOLDS
            .iter()
            .find(|hold| hold.sequence == "Sniper poses 2 (AndyO)" && hold.frame == frame)
            .expect(name);
        assert_eq!(hold.name, name);
        assert_eq!(hold.weapon, Some(weapon));
    }
}

#[test]
fn meet_the_heavy_is_a_full_length_last_listed_animation() {
    let extra = source_formats::unofficial_poses::for_include("models/player/heavy_user_animations.mdl");
    let meet = extra.iter().find(|pose| pose.name == Some("Meet the Heavy")).expect("Meet the Heavy");
    assert!(meet.bytes.starts_with(b"IDST"));
    assert!(meet.sort_last);
    assert_eq!(meet.weapon, Some(202));

    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    let set = AnimSet::load(&vpk, "models/player/heavy.mdl").expect("heavy");
    let sequence = set.sequences().into_iter().find(|s| s.name == "Meet the Heavy").expect("Meet the Heavy");
    assert!(set.is_unofficial(sequence.index));
    assert!(set.unofficial_sort_last(sequence.index));
    assert_eq!(set.unofficial_weapon(sequence.index), Some(202));
    assert_eq!(sequence.frames, 1446);
    assert_eq!(sequence.fps, 24.0);
    let names = set.bone_names();
    let pelvis = names.iter().position(|name| name == "bip_pelvis").expect("pelvis");
    let clip = set.bake(sequence.index, &set.default_pose_params());
    let stand = set.bake(set.find_sequence("stand_primary").expect("heavy stand"), &set.default_pose_params());
    let start = &clip.pos[pelvis * 3..pelvis * 3 + 3];
    let stand_start = &stand.pos[pelvis * 3..pelvis * 3 + 3];
    let offset = start.iter().zip(stand_start).map(|(a, b)| (a - b).abs()).fold(0.0f32, f32::max);
    assert!(offset < 0.1, "Meet root {start:?} does not match Heavy stand {stand_start:?}");
    for frame in clip.pos.chunks_exact(clip.num_bones * 3) {
        let root = &frame[pelvis * 3..pelvis * 3 + 3];
        assert!(root[0].abs() < 50.0 && root[1].abs() < 50.0 && (0.0..60.0).contains(&root[2]), "root left the scene center: {root:?}");
    }
    assert_eq!(clip.frames, 1446);
}

#[test]
fn war_poses_are_new_sequences_and_held_poses() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    for (class, seq, label, count) in [("soldier", "item_preview_soldier", "Soldier WAR pose", 6), ("demo", "item_preview_demo", "Demoman WAR pose", 4)] {
        let set = AnimSet::load(&vpk, &format!("models/player/{class}.mdl")).expect("class");
        let seqs = set.sequences();
        // the game's sequences are all there, in their places, and none of them is unofficial
        let game = AnimSet::load(&vpk, &format!("models/player/{class}_animations.mdl")).unwrap();
        assert!(seqs.iter().any(|s| s.name.eq_ignore_ascii_case("user_ref")), "{class}: the game's user_ref is kept");
        assert!(game.sequences().iter().all(|g| seqs.iter().any(|s| s.name.eq_ignore_ascii_case(&g.name) && !set.is_unofficial(s.index))));
        // Andy's is new, unofficial, after the game's
        let war = seqs.iter().find(|s| s.name.eq_ignore_ascii_case(seq)).expect(seq);
        assert!(set.is_unofficial(war.index));
        assert!(seqs.iter().filter(|s| !set.is_unofficial(s.index)).all(|s| s.index < war.index));
        // its poses, each its own and different from the others
        let holds: Vec<_> = set.pose_holds().into_iter().filter(|h| !h.0.sequence.contains("AndyO") && !h.0.game && h.0.partner.is_none()).collect();
        assert_eq!(holds.iter().map(|h| h.0.name.to_string()).collect::<Vec<_>>(), (1..=count).map(|n| format!("{label} {n}")).collect::<Vec<_>>());
        assert!(holds.iter().all(|h| h.1 == war.index));
        let clip = set.bake(war.index, &set.default_pose_params());
        let poses: Vec<Vec<f32>> = holds.iter().map(|h| clip.hold(h.0.frame).quat).collect();
        let apart = |a: &[f32], b: &[f32]| a.iter().zip(b).map(|(x, y)| (x - y).abs()).fold(0.0f32, f32::max);
        for i in 0..poses.len() { for j in i + 1..poses.len() { assert!(apart(&poses[i], &poses[j]) > 0.05, "{class}: poses {} and {} are the same", i + 1, j + 1); } }
        assert_eq!(clip.hold(6.0).frames, 1);
    }
    // a class without WAR poses has none of them
    let scout = AnimSet::load(&vpk, "models/player/scout.mdl").unwrap();
    assert!(scout.pose_holds().iter().all(|h| !h.0.sequence.starts_with("item_preview_")));
}

/// AndyO's pose sets come as new sequences besides the game's (the game's selectionMenu_StartPose and item_preview stay its own), each
/// with its frames and a note, and each different from the game's.
#[test]
fn andy_pose_sets_are_new_sequences() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    for (class, sets) in [
        ("scout", &["Scout poses (AndyO)", "Scout poses 2 (AndyO)", "Scout bat pose (AndyO)"][..]),
        ("soldier", &["Soldier poses (AndyO)", "Soldier poses 2 (AndyO)", "Soldier poses 3 (AndyO)", "Soldier poses 4 (AndyO)", "Soldier rocket launcher pose (AndyO)", "Soldier shotgun pose (AndyO)", "Soldier casual poses (AndyO)"]),
        ("pyro", &["Pyro poses (AndyO)", "Pyro melee poses (AndyO)", "Pyro melee poses, alt (AndyO)", "Pyro shotgun poses (AndyO)"]),
        ("demo", &["Demoman poses (AndyO)"]),
        ("heavy", &["Heavy poses (AndyO)"]),
        ("engineer", &["Engineer poses (AndyO)", "Engineer shotgun poses (AndyO)"]),
        ("medic", &["Medic poses (AndyO)", "Medic poses 2 (AndyO)", "Medic casual poses (AndyO)"]),
        ("sniper", &["Sniper poses (AndyO)", "Sniper poses 2 (AndyO)"]),
        ("spy", &["Spy poses (AndyO)"]),
    ] {
        let set = AnimSet::load(&vpk, &format!("models/player/{class}.mdl")).expect("class");
        let seqs = set.sequences();
        let game_start = seqs.iter().find(|s| s.name.eq_ignore_ascii_case("selectionmenu_startpose")).expect("the game's start pose");
        assert!(!set.is_unofficial(game_start.index), "{class}: the game's start pose stays the game's");
        let game_clip = set.bake(game_start.index, &set.default_pose_params());
        for name in sets {
            let s = seqs.iter().find(|s| s.name == *name).unwrap_or_else(|| panic!("{class}: {name}"));
            assert!(set.is_unofficial(s.index) && !set.unofficial_note(s.index).is_empty(), "{name}");
            let clip = set.bake(s.index, &set.default_pose_params());
            assert!(clip.frames >= 2, "{name}: {} frames", clip.frames);
            let apart = clip.quat[..clip.num_bones * 4].iter().zip(&game_clip.quat[..game_clip.num_bones * 4]).map(|(a, b)| (a - b).abs()).fold(0f32, f32::max);
            assert!(apart > 0.05, "{name} is its own pose, not the game's");
        }
    }
}

/// Every pose of AndyO's sets listed for a weapon is found (its set loads for the class), its frame is in the set, and its weapon is an
/// item of the game's; a frame between two (2.5) is the pose halfway.
#[test]
fn andy_weapon_poses_resolve() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    let items = source_formats::items::load(&vpk).expect("items");
    let known: std::collections::HashSet<u32> = items.weapons.iter().chain(items.items.iter()).map(|i| i.id).collect();
    let mut seen = 0;
    for class in ["scout", "soldier", "pyro", "demo", "heavy", "engineer", "medic", "sniper", "spy"] {
        let set = AnimSet::load(&vpk, &format!("models/player/{class}.mdl")).unwrap();
        for (hold, seq) in set.pose_holds() {
            if !hold.sequence.contains("AndyO") { continue; }
            seen += 1;
            assert!(set.is_held_set(seq), "{}: its whole set is left out of the list", hold.name);
            let clip = set.bake(seq, &set.default_pose_params());
            assert!(hold.frame <= (clip.frames - 1) as f32, "{}: frame {} of {}", hold.name, hold.frame, clip.frames);
            if let Some(w) = hold.weapon { assert!(known.contains(&w), "{}: item {w}", hold.name); }
            if let Some(w) = hold.left { assert!(known.contains(&w), "{}: item {w} in the other hand", hold.name); }
            if hold.frame.fract() != 0.0 {
                let (a, b, mid) = (clip.hold(hold.frame.floor()), clip.hold(hold.frame.ceil()), clip.hold(hold.frame));
                let halfway = mid.pos.iter().zip(a.pos.iter().zip(&b.pos)).all(|(m, (x, y))| (m - (x + y) / 2.0).abs() < 1e-3);
                assert!(halfway, "{}", hold.name);
            }
        }
    }
    assert_eq!(seen, 110);
}

#[test]
fn meet_the_team_is_each_class_own_pose_on_its_reference_pose() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    for class in ["scout", "soldier", "pyro", "demo", "heavy", "engineer", "medic", "sniper", "spy"] {
        let set = AnimSet::load(&vpk, &format!("models/player/{class}.mdl")).unwrap();
        let team: Vec<_> = set.pose_holds().into_iter().filter(|(h, _)| h.name == "Meet the Team").collect();
        assert_eq!(team.len(), 1, "{class}: its own, not another class's");
        let (hold, seq) = team[0];
        assert_eq!(hold.class, Some(class));
        assert!(set.sequences()[seq].name.eq_ignore_ascii_case("ref"));
        assert!(!set.is_held_set(seq), "{class}: the reference pose stays in the list");
        assert!(hold.bones.len() > 50 && hold.bones[0].0 == "bip_pelvis");
        if class != "pyro" { assert!(hold.face.len() > 40, "{class}: a face"); }
    }
}
