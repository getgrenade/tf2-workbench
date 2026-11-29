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

/// A map material carries the variables its proxies read, so they can be worked out: pd_galleria's ice placeholder (tools/toolsnodraw)
/// is see-through only by an Equals proxy copying its "$aTo" 0 into $alpha.
#[test]
fn map_material_carries_what_its_proxies_read() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    if !tf.join("maps/pd_galleria.bsp").exists() { return }
    let vpk = source_formats::VpkSet::open_folder(&tf).expect("tf");
    vpk.mount_map("pd_galleria").expect("mount");
    let m = source_formats::bsp::map_material(&vpk, "mall/ice_fake_shadows", 64).expect("material");
    assert_eq!(m.params.get("$ato").map(|v| v.trim()), Some("0"), "{:?}", m.params);
    assert!(m.proxies.iter().any(|p| p.name == "equals"));
}
