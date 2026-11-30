//! A map's baked static prop lighting against the installed game (skipped without one or without itemtest).
use source_formats::{steam, VpkSet};
use workbench_core::{map, state::AppState};

#[test]
fn itemtests_props_have_their_baked_light() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from).or_else(steam::find_tf2) else { return };
    let Ok(bytes) = std::fs::read(tf.join("maps/itemtest.bsp")) else { return };
    let state = AppState::default();
    state.set_vpk(VpkSet::open_folder(&tf).unwrap());
    let parsed = source_formats::bsp::read(&bytes).unwrap();
    let (mut lit, mut total) = (0, 0);
    let mut models: std::collections::HashMap<&str, Vec<u32>> = Default::default();
    for p in &parsed.props {
        if let Some(i) = p.static_index {
            models.entry(&p.model).or_default().push(i);
        }
    }
    let vpk = state.vpk().unwrap();
    // A prop all of whose materials are bumped VertexLitGeneric draws no baked vertex light (as the engine: see load_map_prop_light).
    let bumped = |model: &str| {
        let m = source_formats::model::load(&vpk, &model.to_ascii_lowercase()).unwrap();
        m.body_parts.iter().flat_map(|p| p.models.first()).flat_map(|s| &s.meshes).all(|mesh| {
            source_formats::vmt::load(&vpk, &mesh.material).is_ok_and(|v| v.shader == "vertexlitgeneric" && v.get("$bumpmap").is_some_and(|b| !b.trim().is_empty()))
        })
    };
    let mut unlit = Vec::new();
    for (model, indices) in models {
        let out = map::load_map_prop_light(&state, "itemtest", model, &indices, &[]).unwrap();
        let per = out.len() / indices.len().max(1);
        for (k, index) in indices.iter().enumerate() {
            total += 1;
            if out[k * per..(k + 1) * per].chunks_exact(4).any(|c| c[3] == 255) {
                lit += 1;
                continue;
            }
            // (and a prop the map has no baked light for: the exit signs)
            let baked = vpk.map_file("itemtest", &format!("sp_hdr_{index}.vhv")).or_else(|| vpk.map_file("itemtest", &format!("sp_{index}.vhv"))).is_some();
            if baked && !bumped(model) {
                unlit.push(model);
            }
        }
    }
    assert!(total > 100 && lit > 100, "{lit}/{total} props baked");
    assert!(unlit.is_empty(), "props with baked light in the map drawn without it: {unlit:?}");
}
