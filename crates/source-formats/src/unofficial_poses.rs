//! Poses that are not in the game, shipped with the program: the Soldier's and the Demoman's WAR! update poses (Valve's item preview
//! poses, later removed), brought back by AndyO. In the game his mod replaces the class's `<class>_user_animations.mdl`; here each file is
//! read besides the game's, so its sequences come as new ones, and each pose it holds is listed on its own (a hold of one frame).

macro_rules! poses {
    ($($class:literal => $file:literal),* $(,)?) => {
        /// The unofficial animation models read besides an animation file the class models include
        /// (`models/player/soldier_user_animations.mdl`).
        pub fn for_include(path: &str) -> Vec<&'static [u8]> {
            let path = path.replace('\\', "/").to_ascii_lowercase();
            let path = path.strip_prefix("models/").unwrap_or(&path);
            match path {
                $(concat!("player/", $class, "_user_animations.mdl") => vec![include_bytes!(concat!("../assets/unofficial_poses/", $file)) as &[u8]],)*
                _ => Vec::new(),
            }
        }
    };
}

poses!(
    "soldier" => "soldier_war.mdl",
    "demo" => "demo_war.mdl",
);

/// The poses listed on their own: a frame of an unofficial sequence held, with the name it is listed by. (The item preview cycle holds
/// its three poses at its start, about frame 6 and about frame 14.)
pub const HOLDS: &[(&str, usize, &str)] = &[
    ("item_preview_soldier", 0, "Soldier WAR pose 1"),
    ("item_preview_soldier", 6, "Soldier WAR pose 2"),
    ("item_preview_soldier", 14, "Soldier WAR pose 3"),
    ("item_preview_demo", 0, "Demoman WAR pose 1"),
    ("item_preview_demo", 6, "Demoman WAR pose 2"),
    ("item_preview_demo", 14, "Demoman WAR pose 3"),
];
