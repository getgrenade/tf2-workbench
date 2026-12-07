//! A map's player collision: the world's solid brushes and the solid triangles a player moves against.
#[test]
fn a_map_has_the_brushes_a_player_collides_with() {
    let path = std::path::Path::new("/mnt/user-data/uploads/tf/maps/koth_slime.bsp");
    let Ok(file) = std::fs::read(path) else { return };
    // (with the static props' collision, from the game's files when they are at hand)
    let vpk = source_formats::vpk::VpkSet::open_folder(std::path::Path::new("/mnt/user-data/uploads/tf")).ok();
    let collision = |model: &str, solid: u8| -> Option<Vec<[[f32; 3]; 3]>> {
        if solid == 2 { return None; }
        let phy = vpk.as_ref()?.read(&format!("{}.phy", model.strip_suffix(".mdl")?)).ok()?;
        Some(source_formats::phy::triangles(&phy)).filter(|t| !t.is_empty())
    };
    let map = source_formats::bsp::read_with(&file, &|_| None, &collision).unwrap();
    let blob = map.light.player_collision();
    let u = |i: usize| u32::from_le_bytes(blob[i * 4..i * 4 + 4].try_into().unwrap()) as usize;
    let (planes, brushes, sides, tris) = (u(0), u(1), u(2), u(3));
    eprintln!("planes {planes} brushes {brushes} sides {sides} tris {tris} bytes {}", blob.len());
    assert!(planes > 100 && brushes > 50 && sides > brushes * 4);
    let body = 16 + planes * 16 + brushes * 8 + sides * 4 + tris * 36;
    // (then the sky brushes: a count and their numbers, each one of the world's brushes)
    let sky = u(body / 4);
    assert_eq!(blob.len(), body + 4 + sky * 4);
    assert!(sky > 0, "koth_slime has a skybox");
    assert!((0..sky).all(|k| u(body / 4 + 1 + k) < brushes));
    if let Ok(out) = std::env::var("COLLISION_OUT") { std::fs::write(out, &blob).unwrap(); }
}
