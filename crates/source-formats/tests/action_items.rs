//! The action items listed with the weapons (worn, the Grappling Hook held), the styles the game shows without the schema listing them,
//! and the promotional copies of a weapon left out.
use source_formats::VpkSet;

#[test]
fn action_items_and_their_styles() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    let db = source_formats::items::load(&vpk).expect("items");
    let action: Vec<(u32, String, bool)> = {
        let mut v: Vec<_> = db.weapons.iter().filter(|w| w.slot == "action").map(|w| (w.id, w.name.clone(), w.worn_weapon())).collect();
        v.sort();
        v
    };
    println!("{action:?}");
    for (id, worn) in [(489, true), (30015, true), (30535, true), (5605, true), (5869, true), (1126, true), (1152, false)] {
        assert!(action.iter().any(|a| a.0 == id && a.2 == worn), "{id}");
    }
    assert!(action.len() <= 8, "no noise makers, gifts or packages");
    let by = |id: u32| db.weapons.iter().find(|w| w.id == id).unwrap();
    assert_eq!(by(489).styles.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Empty", "Critical Hits", "Ubercharge", "Refill Ammo", "Building Upgrade", "Teleport to Spawn"]);
    assert_eq!(by(5869).styles.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Default", "Bronze", "Silver", "Gold"]);
    assert_eq!(by(813).styles.iter().map(|s| s.held_body).collect::<Vec<_>>(), [Some(0), Some(1)]);
    assert!(db.weapons.iter().all(|w| w.id != 834), "the Promo Neon Annihilator is the Neon Annihilator");
}
