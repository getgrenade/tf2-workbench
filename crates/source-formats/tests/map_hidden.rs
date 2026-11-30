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
    let m = source_formats::bsp::map_material(&vpk, "mall/ice_fake_shadows", 64, None).expect("material");
    assert_eq!(m.params.get("$ato").map(|v| v.trim()), Some("0"), "{:?}", m.params);
    assert!(m.proxies.iter().any(|p| p.name == "equals"));
}

/// A prop's material that reflects "the cubemap of the level" (env_cubemap) reflects the map's cubemap nearest the prop, as in the game:
/// pd_galleria's big Christmas baubles. (The map's own faces have patch materials naming theirs; props have none.)
#[test]
fn props_reflect_the_cubemap_nearest_them() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let Ok(file) = std::fs::read(tf.join("maps/pd_galleria.bsp")) else { return };
    let map = source_formats::bsp::read(&file).expect("pd_galleria");
    let vpk = source_formats::VpkSet::open_folder(&tf).expect("tf");
    vpk.mount_map("pd_galleria").expect("mount");
    let bauble = map.props.iter().find(|p| p.model.contains("bauble_less_large")).expect("a bauble");
    let cube = map.cubemaps[source_formats::bsp::nearest_cubemap(&map.cubemaps, bauble.lighting_origin.unwrap_or(bauble.origin)).expect("cubemaps")];
    let model = source_formats::model::load(&vpk, &bauble.model).expect("model");
    let materials: Vec<String> = model.body_parts.iter().flat_map(|b| b.models.iter()).flat_map(|m| m.meshes.iter()).map(|m| m.material.trim_start_matches("materials/").trim_end_matches(".vmt").to_string()).collect();
    let shiny: Vec<&String> = materials.iter().filter(|m| source_formats::bsp::reflects_level_cubemap(&vpk, m)).collect();
    assert!(!shiny.is_empty(), "{materials:?}");
    let level = format!("maps/pd_galleria/c{}_{}_{}", cube[0], cube[1], cube[2]);
    let env = |m: &source_formats::bsp::MapMaterial| m.textures.iter().filter(|(slot, _)| slot.starts_with("env")).count();
    assert_eq!(env(&source_formats::bsp::map_material(&vpk, shiny[0], 64, None).unwrap()), 0);
    assert_eq!(env(&source_formats::bsp::map_material(&vpk, shiny[0], 64, Some(&level)).unwrap()), 6, "{level}");
}
