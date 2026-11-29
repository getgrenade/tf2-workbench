//! What the game never draws on a map is not drawn: the pictures area portal windows fade in only from far away (pd_galleria's shop
//! fronts), besides the tool and trigger faces.

#[test]
fn area_portal_window_pictures_are_not_drawn() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let Ok(file) = std::fs::read(tf.join("maps/pd_galleria.bsp")) else { return };
    let map = source_formats::bsp::read(&file).expect("pd_galleria");
    let materials: Vec<&str> = map.meshes.iter().map(|m| m.material.as_str()).collect();
    assert!(!materials.iter().any(|m| m.ends_with("_areaportal")), "{:?}", materials.iter().filter(|m| m.ends_with("_areaportal")).collect::<Vec<_>>());
    assert!(!materials.iter().any(|m| m.starts_with("tools/")));
    // (the rest of the shop fronts, their glass, is still there)
    assert!(materials.iter().any(|m| m.contains("glasschrome001")));
}
