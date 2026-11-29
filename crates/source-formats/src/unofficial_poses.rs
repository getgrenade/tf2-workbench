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

/// A pose listed on its own: a frame of an unofficial sequence held, the name it is listed by, and what the character holds in it (a
/// weapon's item id) and wears with it (the Demoman's Chargin' Targe, a shield, is worn).
pub struct Hold {
    pub sequence: &'static str,
    pub frame: usize,
    pub name: &'static str,
    pub weapon: Option<u32>,
    pub worn: &'static [u32],
}

const fn hold(sequence: &'static str, frame: usize, name: &'static str, weapon: Option<u32>, worn: &'static [u32]) -> Hold {
    Hold { sequence, frame, name, weapon, worn }
}

/// The poses of the item preview cycles, at the frames they are held (as told by Chickenman), with what they come with: the Rocket
/// Launcher (205), the Buff Banner (129), the Shovel (196); the Eyelander (132) and the Chargin' Targe (131), the Stickybomb Launcher (207).
pub const HOLDS: &[Hold] = &[
    hold("item_preview_soldier", 5, "Soldier WAR pose 1", None, &[]),
    hold("item_preview_soldier", 9, "Soldier WAR pose 2", None, &[]),
    hold("item_preview_soldier", 10, "Soldier WAR pose 3", None, &[]),
    hold("item_preview_soldier", 11, "Soldier WAR pose 4", Some(205), &[]),
    hold("item_preview_soldier", 12, "Soldier WAR pose 5", Some(129), &[]),
    hold("item_preview_soldier", 14, "Soldier WAR pose 6", Some(196), &[]),
    hold("item_preview_demo", 6, "Demoman WAR pose 1", Some(132), &[131]),
    hold("item_preview_demo", 9, "Demoman WAR pose 2", Some(207), &[]),
    hold("item_preview_demo", 10, "Demoman WAR pose 3", None, &[]),
    hold("item_preview_demo", 11, "Demoman WAR pose 4", None, &[]),
];
