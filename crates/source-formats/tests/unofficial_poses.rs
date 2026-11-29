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
    // a class without any keeps to the game's
    let scout = AnimSet::load(&vpk, "models/player/scout.mdl").unwrap();
    assert!(scout.pose_holds().is_empty() && scout.sequences().iter().all(|s| !scout.is_unofficial(s.index)));
}
