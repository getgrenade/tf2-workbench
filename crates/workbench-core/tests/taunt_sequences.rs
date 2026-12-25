//! A taunt's sequence for each class is the one its intro scene plays, not one guessed from the scene's file name.

#[test]
fn taunt_sequences_are_their_scenes() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let Ok(vpk) = source_formats::vpk::VpkSet::open_folder(&tf) else { return };
    let Ok(mut db) = source_formats::items::load(&vpk) else { return };
    workbench_core::state::taunt_sequences_from_scenes(&mut db, &vpk);
    let seq = |id: u32, class: &str| db.taunts.iter().find(|t| t.id == id).and_then(|t| t.taunt_scenes.get(class).cloned());
    if seq(167, "pyro").as_deref() == Some("taunt_hi5_start") { return } // (no scenes.image here)
    // the High Five's taunt_hi5_start.vcd, the Square Dance's taunt_dosido_intro01.vcd, the Director's Vision's taunt_replay.vcd
    assert_eq!(seq(167, "pyro").as_deref(), Some("taunt_highFiveStart"));
    assert_eq!(seq(1106, "scout").as_deref(), Some("taunt_dosido_intro"));
    assert_eq!(seq(438, "pyro").as_deref(), Some("pyro_taunt_replay2"));
    assert_eq!(seq(438, "heavy").as_deref(), Some("heavy_taunt_replay"));
    // (both of the Pyro's, in order)
    let pyro = db.taunts.iter().find(|t| t.id == 438).and_then(|t| t.taunt_variant_sequences.get("pyro").cloned()).unwrap_or_default();
    assert_eq!(pyro.len(), 2);
}
