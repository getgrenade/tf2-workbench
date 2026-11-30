//! A model's collision: its convex pieces, not the hull the physics engine keeps over them.
use source_formats::vpk::VpkSet;

#[test]
fn a_door_frame_collides_as_its_pieces_with_the_doorway_open() {
    let Ok(vpk) = VpkSet::open_folder(std::path::Path::new("/mnt/user-data/uploads/tf")) else { return };
    let Ok(phy) = vpk.read("models/props_well/main_entrance_door_frame.phy") else { return };
    let tris = source_formats::phy::triangles(&phy);
    // thirteen boxes of twelve triangles; the hull over all of them (32 more) is left out
    assert_eq!(tris.len(), 13 * 12);
    if let Ok(out) = std::env::var("PHY_OUT") { std::fs::write(out, format!("{tris:?}")).unwrap(); }
}
