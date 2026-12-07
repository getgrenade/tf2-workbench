fn main() {
    let vpk = source_formats::vpk::VpkSet::open_folder(std::path::Path::new("/mnt/user-data/uploads/tf")).unwrap();
    let set = source_formats::anim::AnimSet::load(&vpk, "models/weapons/c_models/c_sniper_arms.mdl").unwrap();
    let names = set.bone_names();
    for act in ["ACT_ITEM2_VM_DRAW", "ACT_ITEM2_VM_IDLE", "ACT_ITEM2_VM_CHARGE", "ACT_ITEM2_VM_PRIMARYATTACK"] {
        let Some(q) = set.sequences().into_iter().find(|q| set.activity_name(q.index) == act) else { continue };
        for c in [0.0f32, 0.5, 0.99] {
            let pose = set.evaluate(q.index, c, &set.default_pose_params());
            let w = set.world_positions(&pose);
            let p = |b: &str| names.iter().position(|n| n == b).map(|i| w[i].map(|v| v.round() as i32));
            println!("{act} {c}: L {:?} R {:?} wpn {:?} uparmL {:?} uparmR {:?}", p("bip_hand_L"), p("bip_hand_R"), p("weapon_bone"), p("bip_upperArm_L"), p("bip_upperArm_R"));
        }
    }
}
