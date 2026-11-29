//! The weapon unusual effects (Hot, Isotope, Cool, Energy Orb) are in the catalog, with the file of their systems.
use source_formats::VpkSet;
use std::path::Path;

#[test]
fn weapon_unusual_effects_are_listed() {
    let Ok(dir) = std::env::var("TF2_TF_DIR") else { return };
    let vpk = VpkSet::open_folder(Path::new(&dir)).expect("vpks");
    let effects = workbench_core::game::unusual_effects(&vpk).expect("catalog");
    let mut weapon: Vec<_> = effects.iter().filter(|e| e.kind == "weapon").collect();
    weapon.sort_by_key(|e| e.id);
    assert_eq!(weapon.iter().map(|e| (e.id, e.name.as_str())).collect::<Vec<_>>(), [(701, "Hot"), (702, "Isotope"), (703, "Cool"), (704, "Energy Orb")]);
    assert!(weapon.iter().all(|e| e.file.as_deref().is_some_and(|f| f.starts_with("particles/weapon_unusual_"))));
}
