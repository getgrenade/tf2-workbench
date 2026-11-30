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
    assert_eq!((by(28).display_name.as_str(), by(28).slot.as_str()), ("Toolbox", "building"));
    assert!(db.weapons.iter().all(|w| w.id != 834), "the Promo Neon Annihilator is the Neon Annihilator");
    for id in [30015, 30535] { assert_eq!(by(id).styles.iter().map(|s| (s.name.as_str(), s.skin_red, s.skin_blu)).collect::<Vec<_>>(), [("Default", Some(0), Some(0)), ("Charged", Some(1), Some(1))]); }
    // the promotional copies of cosmetics are left out: one Fear Monger, one Firefly, one Pyrovision Goggles
    for name in ["Fear Monger", "The Firefly", "Pyrovision Goggles"] {
        assert_eq!(db.items.iter().filter(|i| i.name.ends_with(name) && (i.name == name || i.name.starts_with("Promo ") || i.name.starts_with("Autogrant "))).count(), 1, "{name}");
    }
}

/// The restricted items: worn only at Halloween (the Horseless Headless Horsemann's Head), seen only in Pyroland (the Rainblower, the
/// Lollichop; not the Pyrovision Goggles that let one see them).
#[test]
fn restricted_items() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = VpkSet::open_folder(&tf).expect("tf");
    let db = source_formats::items::load(&vpk).expect("items");
    let all: Vec<_> = db.items.iter().chain(db.weapons.iter()).collect();
    let by = |name: &str| all.iter().find(|i| i.name == name).unwrap_or_else(|| panic!("{name}"));
    println!("{:?}", all.iter().filter(|i| i.halloween).take(5).map(|i| i.name.as_str()).collect::<Vec<_>>());
    assert!(by("The Rainblower").pyroland && by("The Lollichop").pyroland);
    assert!(!by("Pyrovision Goggles").pyroland && !by("Pyrovision Goggles").halloween);
    // the cosmetics that turn into a baby bottle in Pyroland have that look listed besides them
    for name in ["Jingle Belt", "A Whiff of the Old Brimstone", "Captain's Cocktails"] {
        let look = db.items.iter().find(|i| i.display_name == format!("{name} (Pyroland)")).unwrap_or_else(|| panic!("{name} (Pyroland)"));
        assert!(look.pyroland && look.model.as_deref().is_some_and(|m| m.contains("mtp_bottle")), "{name}");
    }
    let (h, p) = (all.iter().filter(|i| i.halloween).count(), all.iter().filter(|i| i.pyroland).count());
    println!("halloween {h}, pyroland {p}");
    assert!(h > 100 && p > 5 && p < 60);
}
