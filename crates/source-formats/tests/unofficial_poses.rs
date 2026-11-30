//! AndyO's WAR! update poses come as new sequences of the Soldier and the Demoman, besides every one of the game's, and each of their
//! poses is listed on its own.

use source_formats::{anim::AnimSet, VpkSet};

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
        let holds = set.pose_holds();
        assert_eq!(holds.iter().map(|h| h.0.name.to_string()).collect::<Vec<_>>(), (1..=count).map(|n| format!("{label} {n}")).collect::<Vec<_>>());
        assert!(holds.iter().all(|h| h.1 == war.index));
        let clip = set.bake(war.index, &set.default_pose_params());
        let poses: Vec<Vec<f32>> = holds.iter().map(|h| clip.hold(h.0.frame).quat).collect();
        let apart = |a: &[f32], b: &[f32]| a.iter().zip(b).map(|(x, y)| (x - y).abs()).fold(0.0f32, f32::max);
        for i in 0..poses.len() { for j in i + 1..poses.len() { assert!(apart(&poses[i], &poses[j]) > 0.05, "{class}: poses {} and {} are the same", i + 1, j + 1); } }
        assert_eq!(clip.hold(6).frames, 1);
    }
    // a class without WAR poses has none held on their own
    let scout = AnimSet::load(&vpk, "models/player/scout.mdl").unwrap();
    assert!(scout.pose_holds().is_empty());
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
