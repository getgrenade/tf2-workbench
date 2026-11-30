//! AndyO's fixes to the classes' competitive win and loss idles (`competitive_winnerstate_idle`, `competitive_loserstate_idle`), donated
//! to the program: floating grenades and pouches put back, cosmetics clipping less, the Demoman's winner holding his Grenade Launcher,
//! the Scout's dog tags back, and some posture. In the game each is a mod for the custom folder that recompiles a class's
//! `<class>_animations.mdl` with the one sequence, including the game's own file (renamed `<class>_animations2.mdl`) for the rest, so
//! only one of a class's two can be in use; here each is its fixed sequence alone, put ahead of the game's file, so both are.

macro_rules! fixes {
    ($($class:literal: [$($kind:literal),*]),* $(,)?) => {
        /// The fixed sequences' animation models for an animation file the class models include (`models/player/demo_animations.mdl`).
        pub fn for_include(path: &str) -> Vec<&'static [u8]> {
            let path = path.replace('\\', "/").to_ascii_lowercase();
            let path = path.strip_prefix("models/").unwrap_or(&path);
            match path {
                $(concat!("player/", $class, "_animations.mdl") => vec![$(include_bytes!(concat!("../assets/competitive_fixes/", $class, "_", $kind, ".mdl")) as &[u8]),*],)*
                _ => Vec::new(),
            }
        }
    };
}

fixes!(
    "demo": ["win", "lose"],
    "heavy": ["win", "lose"],
    "medic": ["lose"],
    "pyro": ["win", "lose"],
    "scout": ["win", "lose"],
    "soldier": ["lose"],
);
