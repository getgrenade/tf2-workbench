//! AndyO's competitive idles: a class plays the fixed win and loss idles (both at once, where the game takes one mod per class), and
//! everything else as the game has it.

use source_formats::{anim::AnimSet, VpkSet};

fn clip_of(set: &AnimSet, name: &str, bones: &[source_formats::mdl::Bone]) -> Option<Vec<f32>> {
    let seq = set.sequences().into_iter().find(|s| s.name.eq_ignore_ascii_case(name))?;
    let clip = set.bake_for_bones(seq.index, &set.default_pose_params(), bones);
    Some(clip.pos.iter().chain(clip.quat.iter()).copied().collect())
}

fn differs(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() { return f32::MAX }
    a.iter().zip(b).map(|(x, y)| (x - y).abs()).fold(0.0, f32::max)
}

#[test]
fn classes_play_the_fixed_competitive_idles() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    for (class, fixed) in [
        ("demo", &["competitive_winnerstate_idle", "competitive_loserstate_idle"][..]),
        ("heavy", &["competitive_winnerstate_idle", "competitive_loserstate_idle"]),
        ("medic", &["competitive_loserstate_idle"]),
        ("pyro", &["competitive_winnerstate_idle", "competitive_loserstate_idle"]),
        ("scout", &["competitive_winnerstate_idle", "competitive_loserstate_idle"]),
        ("soldier", &["competitive_loserstate_idle"]),
    ] {
        let path = format!("models/player/{class}.mdl");
        let bones = source_formats::mdl::parse(&vpk.read(&path).unwrap()).unwrap().bones;
        let ours = AnimSet::load(&vpk, &path).expect("class");
        // the game's own animation file alone (a file it includes is where the fixes go, not the root)
        let game = AnimSet::load(&vpk, &format!("models/player/{class}_animations.mdl")).expect("game's animations");
        for name in fixed {
            let (a, b) = (clip_of(&ours, name, &bones).expect(name), clip_of(&game, name, &bones).expect(name));
            assert!(differs(&a, &b) > 0.01, "{class} {name} is the game's");
        }
        // the rest is the game's
        let (a, b) = (clip_of(&ours, "stand_MELEE", &bones).unwrap(), clip_of(&game, "stand_MELEE", &bones).unwrap());
        assert!(differs(&a, &b) < 1e-4, "{class} stand_MELEE changed");
        // (each sequence once: a fixed one takes the game's place, not a second one)
        let names: Vec<String> = ours.sequences().into_iter().map(|s| s.name.to_ascii_lowercase()).collect();
        let unique: std::collections::HashSet<&String> = names.iter().collect();
        assert_eq!(unique.len(), names.len(), "{class}");
    }
}
