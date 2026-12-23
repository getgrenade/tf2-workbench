use std::collections::HashMap;
use source_formats::items;

#[test]
fn importer_taunts_are_not_cosmetics_and_do_not_require_a_prop() {
    let schema = r#""items_game" { "prefabs" { "taunt" { "item_slot" "taunt" } } "items" {} }"#;
    let with_prop = r#""asset" { "ImportSession" {
        "prefab" "taunt" "name" "custom_taunt"
        "ItemSchema" { "prefab" "no_craft taunt" "import_name" "custom_taunt"
            "used_by_classes" { "heavy" "1" "scout" "1" }
            "taunt" {
                "custom_taunt_scene_per_class" { "heavy" "scenes/workshop/heavy/custom.vcd" "scout" "scenes/workshop/scout/custom.vcd" }
                "custom_taunt_prop_per_class" { "heavy" "models/workshop/custom.mdl" }
            }
        }
    } }"#;
    let without_prop = r#""asset" { "ImportSession" {
        "name" "solo_taunt" "classes" { "demo" { "animation" { "source_file" "content/solo.dmx" } } }
        "ItemSchema" { "prefab" "taunt" "taunt" { "custom_taunt_scene_per_class" { "demoman" "scenes/solo.vcd" } } }
    } }"#;
    let manifests = vec![("custom".into(), with_prop.into(), 0), ("solo".into(), without_prop.into(), 0), ("duplicate".into(), with_prop.into(), 0)];
    let db = items::parse_with(schema, &HashMap::new(), &manifests).unwrap();
    assert!(db.items.is_empty() && db.weapons.is_empty());
    assert_eq!(db.taunts.len(), 2);
    let custom = &db.taunts[0];
    assert!(custom.workshop);
    assert_eq!(custom.quality, "community");
    assert_eq!(custom.id & 0x80000000, 0x80000000);
    assert!(custom.classes.iter().any(|c| c == "scout"));
    assert_eq!(custom.model_for("heavy"), Some("models/workshop/custom.mdl"));
    assert_eq!(custom.taunt_scenes["heavy"], "custom");
    assert!(db.taunts[1].model_for("demoman").is_none());
    assert_eq!(db.taunts[1].classes, vec!["demoman"]);
    let again = items::parse_with(schema, &HashMap::new(), &manifests).unwrap();
    assert_eq!(again.taunts[0].id, custom.id);
}

/// A Workshop taunt is compiled on its own, with no stand pose: its first and last frames are all-zero bones (flat on the ground) unless it is
/// layered over the class's stand pose, as the game plays a taunt.
#[test]
fn a_workshop_taunt_is_baked_over_its_class_stand_pose() {
    use source_formats::{anim::AnimSet, steam, workshop, VpkSet};
    let Some(root) = steam::find_tf2() else { return };
    let vpk = VpkSet::open_folder(&root).unwrap();
    let Ok(db) = items::load(&vpk) else { return };
    let Some(item) = db.taunts.iter().find(|i| i.workshop && !i.classes.is_empty()) else { return };
    let class = item.classes[0].clone();
    let cache = std::env::temp_dir().join("workbench-taunt-test");
    let Ok(prepared) = workshop::prepare(&vpk, item.id, &class, &cache) else { return };
    let set = AnimSet::load(&vpk, &prepared.animation).unwrap();
    let player = AnimSet::load(&vpk, &format!("models/player/{class}.mdl")).unwrap();
    let seq = set.find_sequence(&prepared.sequence).unwrap();
    let params = set.default_pose_params();
    let alone = set.bake(seq, &params);
    let over = set.bake_over(seq, &params, Some(&player));
    let stand = player.evaluate(player.find_sequence("stand_primary").unwrap(), 0.0, &player.default_pose_params());
    let names = player.bone_names();
    let root_bone = set.bone_names().iter().position(|n| n.eq_ignore_ascii_case(&names[0])).unwrap();
    let last = over.frames - 1;
    let q = |clip: &source_formats::anim::Clip, f: usize| -> [f32; 4] { clip.quat[(f * clip.num_bones + root_bone) * 4..][..4].try_into().unwrap() };
    let dot = |a: [f32; 4], b: [f32; 4]| (0..4).map(|k| a[k] * b[k]).sum::<f32>().abs();
    assert!(dot(q(&over, 0), stand.quat[0]) > 0.999, "starts in the stand pose");
    assert!(dot(q(&over, last), stand.quat[0]) > 0.99, "ends in the stand pose");
    assert!(dot(q(&alone, 0), stand.quat[0]) < 0.99, "alone, its first frame is not the stand pose");
}

/// The schema file beside the zips says what a zip cannot: in items_game's words, laid over the zip's item by import name.
#[test]
fn the_workshop_schema_file_lays_over_a_zip_s_item() {
    let game = r#""items_game" { "prefabs" { "hat" { "item_slot" "head" "item_class" "tf_wearable" } } "items" {} }"#;
    let manifest = r#""asset" { "ImportSession" { "name" "cighat"
        "ItemSchema" { "prefab" "hat" "import_name" "cighat" "model_player" "models/workshop/player/items/pyro/cighat/cighat.mdl" "used_by_classes" { "pyro" "1" } }
    } }"#;
    let style = r#""asset" { "ImportSession" { "name" "cighat_style"
        "ItemSchema" { "prefab" "hat" "import_name" "cighat_style" "model_player" "models/workshop/player/items/pyro/cighat_style/cighat_style.mdl" "used_by_classes" { "pyro" "1" } }
    } }"#;
    let schema = r#""items" {
        "cighat" {
            "item_name" "The Cigarette Hat"
            "equip_region" "hat"
            "capabilities" { "paintable" "1" }
            "attributes" { "attach particle effect static" { "attribute_class" "set_attached_particle_static" "value" "28" } }
            "visuals" {
                "player_bodygroups" { "hat" "1" }
                "styles" { "0" { "name" "Lit" } "1" { "name" "Unlit" "model_player" "models/workshop/player/items/pyro/cighat_style/cighat_style.mdl" } }
                "attached_particlesystems" { "0" { "system" "headphone_notes" "attachment" "ear_L" } }
            }
        }
        "nobody" { "equip_region" "hat" }
    }"#;
    let manifests = vec![("cighat".into(), manifest.into(), 0), ("cighat_style".into(), style.into(), 0)];
    let db = items::parse_with_schema(game, &HashMap::new(), &manifests, Some(schema)).unwrap();
    let hat = db.items.iter().find(|i| i.name == "cighat").unwrap();
    assert_eq!(hat.display_name, "The Cigarette Hat");
    assert_eq!(hat.equip_regions, vec!["hat"]);
    assert!(hat.paintable);
    assert_eq!(hat.bodygroups["hat"], 1);
    assert_eq!(hat.styles.len(), 2);
    assert_eq!(hat.styles[1].name, "Unlit");
    assert_eq!(hat.styles[1].model.as_deref(), Some("models/workshop/player/items/pyro/cighat_style/cighat_style.mdl"));
    assert_eq!(hat.particles.len(), 2);
    assert_eq!(hat.particles[0].effect, Some(28));
    assert_eq!(hat.particles[1].system.as_deref(), Some("headphone_notes"));
    assert_eq!(hat.particles[1].attachment.as_deref(), Some("ear_L"));
    // what the schema does not say stays as the zip had it
    assert_eq!(hat.model.as_deref(), Some("models/workshop/player/items/pyro/cighat/cighat.mdl"));
    assert_eq!(hat.classes, vec!["pyro"]);
    // the style zip is still an item of the catalog here (the interface takes it out as a style of the hat)
    assert!(db.items.iter().any(|i| i.name == "cighat_style"));
    // without the file, nothing changes
    let plain = items::parse_with(game, &HashMap::new(), &manifests).unwrap();
    assert!(plain.items.iter().find(|i| i.name == "cighat").unwrap().styles.is_empty());
}

/// A workshop item named a canteen is one: its skins (RED used up, BLU charged) become its two looks, as the game's canteens have them.
#[test]
fn a_workshop_canteen_is_a_canteen() {
    let game = r#""items_game" { "prefabs" { "misc" { "item_slot" "misc" "item_class" "tf_wearable" } } "items" {} }"#;
    let manifest = r#""asset" { "ImportSession" { "name" "my_canteen"
        "ItemSchema" { "prefab" "misc" "import_name" "my_canteen" "model_player" "models/workshop/player/items/all_class/my_canteen/my_canteen.mdl" "used_by_classes" { "pyro" "1" } }
    } }"#;
    let other = r#""asset" { "ImportSession" { "name" "a_hat"
        "ItemSchema" { "prefab" "misc" "import_name" "a_hat" "model_player" "models/workshop/player/items/pyro/a_hat/a_hat.mdl" "used_by_classes" { "pyro" "1" } }
    } }"#;
    let manifests = vec![("my_canteen".into(), manifest.into(), 0), ("a_hat".into(), other.into(), 0)];
    let db = items::parse_with_schema(game, &HashMap::new(), &manifests, None).unwrap();
    let canteen = db.items.iter().find(|i| i.name == "my_canteen").unwrap();
    assert!(canteen.canteen);
    assert_eq!(canteen.styles.iter().map(|s| (s.name.as_str(), s.skin_red, s.skin_blu)).collect::<Vec<_>>(), vec![("Default", Some(0), Some(0)), ("Charged", Some(1), Some(1))]);
    let hat = db.items.iter().find(|i| i.name == "a_hat").unwrap();
    assert!(!hat.canteen && hat.styles.is_empty());
}
