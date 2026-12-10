use source_formats::{anim::AnimSet, VpkSet};

#[test]
fn meet_the_heavy_payload_carries_its_weapon_and_last_order() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    let set = AnimSet::load(&vpk, "models/player/heavy.mdl").expect("heavy");
    let info: serde_json::Value = serde_json::from_slice(&workbench_core::payload::encode_anim_info(&set)).expect("animation info");
    let sequence = info["sequences"].as_array().unwrap().iter().find(|s| s["name"] == "Meet the Heavy").expect("Meet the Heavy");
    assert_eq!(sequence["sortLast"], true);
    assert_eq!(sequence["weapon"], 202);
}
