//! Poses that are not in the game, shipped with the program: the Soldier's and the Demoman's WAR! update poses (Valve's item preview
//! poses, later removed), brought back by AndyO, and AndyO's own pose sets. In the game his mod replaces the class's `<class>_user_animations.mdl`; here each file is
//! read besides the game's, so its sequences come as new ones, and each pose it holds is listed on its own (a hold of one frame).

/// An unofficial animation model: its bytes, and (for one that stands in for a sequence of the game's, `selectionMenu_StartPose` or
/// `item_preview`) the name its sequence is listed by, so it comes as a new sequence besides the game's, with an optional note on its
/// frames.
pub struct Unofficial {
    pub bytes: &'static [u8],
    pub name: Option<&'static str>,
    pub note: &'static str,
    pub sort_last: bool,
    pub weapon: Option<u32>,
    /// For a whole animation file that stands in for the game's (the Spy's smoke taunt, in place of `taunt04` in a full
    /// `spy_animations.mdl`): the only sequences of it that are listed (their names in the file, lowercase), the rest left to the game's.
    pub only: Option<&'static [&'static str]>,
}

/// A whole sequence listed last (after the game's own), like a scene of a Meet the Team film.
const fn scene(bytes: &'static [u8], name: &'static str, note: &'static str) -> Unofficial {
    Unofficial { bytes, name: Some(name), note, sort_last: true, weapon: None, only: None }
}

macro_rules! file {
    ($file:literal) => { include_bytes!(concat!("../assets/unofficial_poses/", $file)) as &[u8] };
}

const fn named(bytes: &'static [u8], name: &'static str, note: &'static str) -> Unofficial {
    Unofficial { bytes, name: Some(name), note, sort_last: false, weapon: None, only: None }
}

const fn named_last(bytes: &'static [u8], name: &'static str, note: &'static str, weapon: u32) -> Unofficial {
    Unofficial { bytes, name: Some(name), note, sort_last: true, weapon: Some(weapon), only: None }
}

/// The unofficial animation models read besides an animation file the class models include
/// (`models/player/soldier_user_animations.mdl`, `models/player/soldier_animations.mdl`).
///
/// AndyO's pose sets: in the game each replaces the class's `selectionMenu_StartPose` (in `<class>_animations.mdl`) or its
/// `item_preview` (in `<class>_user_animations.mdl`), its frames each a pose for some weapons (from his read-mes).
pub fn for_include(path: &str) -> Vec<Unofficial> {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    let path = path.strip_prefix("models/").unwrap_or(&path);
    let Some(file) = path.strip_prefix("player/") else { return Vec::new() };
    match file {
        "soldier_user_animations.mdl" => vec![
            Unofficial { bytes: file!("soldier_war.mdl"), name: None, note: "", sort_last: false, weapon: None, only: None },
            named(file!("soldier_andy_rocketlauncher.mdl"), "Soldier rocket launcher pose (AndyO)", "Any rocket launcher. Scroll the frames for the pose."),
            named(file!("soldier_andy_shotgun.mdl"), "Soldier shotgun pose (AndyO)", "The shotguns; frame 50 for the Righteous Bison."),
            named(file!("soldier_andy_casual.mdl"), "Soldier casual poses (AndyO)", "Two casual poses, for no weapon in particular."),
        ],
        "demo_user_animations.mdl" => vec![Unofficial { bytes: file!("demo_war.mdl"), name: None, note: "", sort_last: false, weapon: None, only: None }],
        "pyro_user_animations.mdl" => vec![named(file!("pyro_sit.mdl"), "pyro_sit", "")],
        "scout_user_animations.mdl" => vec![
            named(file!("scout_andy_bat.mdl"), "Scout bat pose (AndyO)", "Scroll the frames for a pose that suits the melee. Frames 100, 126, 130, 135 and 148 are for the Sandman's ball or the Wrap Assassin's ornament."),
            named(file!("scout_marketing_pose.mdl"), "Scout_marketing_pose", ""),
            scene(file!("scout_meet_the_scout.mdl"), "Meet the Scout (animation)", ""),
            scene(file!("scout_meet_the_scout_sandvich.mdl"), "Meet the Scout w/ Sandwich (animation)", ""),
        ],
        "medic_user_animations.mdl" => vec![named(file!("medic_andy_casual.mdl"), "Medic casual poses (AndyO)", "Frames 11 and 12 for the melee weapons; the rest for the syringe guns, or a casual stand with no weapon in mind.")],
        "scout_animations.mdl" => vec![
            named(file!("scout_andy.mdl"), "Scout poses (AndyO)", "Frame 0: Scout's melee weapons. 1: all-class melee weapons. 2: the scatterguns. 3: the Force-a-Nature and the Soda Popper. 4: the pistols (the Shortstop too)."),
            named(file!("scout_andy_2.mdl"), "Scout poses 2 (AndyO)", "Frame 0: the lever action primaries. 1: the Force-a-Nature and the Soda Popper."),
        ],
        "soldier_animations.mdl" => vec![
            named(file!("soldier_andy.mdl"), "Soldier poses (AndyO)", "Frame 0: the shotguns. 1: the rocket launchers. 2 to 4: the melee weapons."),
            named(file!("soldier_andy_2.mdl"), "Soldier poses 2 (AndyO)", "Frames 5 to 9 are for beard cosmetics (they can make a coat's collar look odd): 0 to 4 otherwise."),
            named(file!("soldier_andy_3.mdl"), "Soldier poses 3 (AndyO)", "Frames 5 to 9 are for beard cosmetics (they can make a coat's collar look odd): 0 to 4 otherwise."),
            named(file!("soldier_andy_4.mdl"), "Soldier poses 4 (AndyO)", "Frames 9 and 10: the stock Rocket Launcher closer to his shoulder (on 10 his hand goes deeper into his face, for helmets and hats with brims)."),
        ],
        "pyro_animations.mdl" => vec![
            named(file!("pyro_andy.mdl"), "Pyro poses (AndyO)", "Frame 2 holds the flamethrower upside down. 4: the Phlogistinator. 5: Pyro's melee weapons."),
            named(file!("pyro_andy_2.mdl"), "Pyro melee poses (AndyO)", "Taller and shorter melee weapons. Frame 5: the Lollichop. 19: the Postal Pummeler."),
            named(file!("pyro_andy_melee_alt.mdl"), "Pyro melee poses, alt (AndyO)", "Only frames 4, 5, 6, 7 and 10: the others are broken."),
            named(file!("pyro_andy_shotgun.mdl"), "Pyro shotgun poses (AndyO)", "Only frames 4, 5, 6, 7 and 10."),
        ],
        "demo_animations.mdl" => vec![named(file!("demo_andy.mdl"), "Demoman poses (AndyO)", "Frames 0 and 1: the grenade launchers. 2 to 6: the swords and the axe (3: the Persian Persuader; 4: the Eyelander and the Half-Zatoichi; 5: the Claidheamh Mòr; 6: the Scotsman's Skullcutter). 7: the stickybomb launchers.")],
        "heavy_user_animations.mdl" => vec![
            named(file!("heavy_marketing_pose.mdl"), "Heavy_marketing_pose", ""),
            named_last(file!("heavy_meet_the_heavy.mdl"), "Meet the Heavy", "", 202),
            scene(file!("heavy_meet_the_scout.mdl"), "Meet the Scout, Heavy (animation)", ""),
        ],
        "heavy_animations.mdl" => vec![named(file!("heavy_andy.mdl"), "Heavy poses (AndyO)", "Frames 0 and 1: the stock Minigun, Natascha and the Iron Curtain. 2 and 3: the Tomislav. 4: the minigun on the ground.")],
        "engineer_animations.mdl" => vec![
            named(file!("engineer_andy.mdl"), "Engineer poses (AndyO)", "Frames 0 and 1: the wrenches. 2 and 3: the primary weapons (1 and 3 fit the Texas Half-Pants). 4 to 9: the secondary weapons (4: the Pistol; 5: the Lugermorph; 6: the C.A.P.P.E.R)."),
            named(file!("engineer_andy_shotgun.mdl"), "Engineer shotgun poses (AndyO)", "The shotguns."),
        ],
        "medic_animations.mdl" => vec![
            named(file!("medic_andy.mdl"), "Medic poses (AndyO)", "Frame 0: the melee weapons (not the Solemn Vow). 1: the syringe guns and the Crusader's Crossbow."),
            named(file!("medic_andy_2.mdl"), "Medic poses 2 (AndyO)", "One new pose."),
        ],
        "sniper_animations.mdl" => vec![
            named(file!("sniper_andy.mdl"), "Sniper poses (AndyO)", "Frame 0: the primary weapons (not the Shooting Star). 1: the Machina. 2: the Huntsman and the Fortified Compound."),
            named(file!("sniper_andy_2.mdl"), "Sniper poses 2 (AndyO)", "The primary weapons (not the Shooting Star). Frame 7: for the Crocodile Dandy, with the Sydney Sleeper or the Sniper Rifle."),
        ],
        "spy_animations.mdl" => vec![
            named(file!("spy_andy.mdl"), "Spy poses (AndyO)", "Frame 0: the revolvers. 1: the knives."),
            // (a whole spy_animations.mdl whose taunt04 is the unused cigarette taunt: only it and its layer are taken from it)
            Unofficial { only: Some(&["taunt04", "layer_taunt_spy_smoke"]), ..scene(file!("spy_smoke.mdl"), "Unused Spy Cigarette Taunt", "") },
        ],
        _ => Vec::new(),
    }
}

/// A pose listed on its own: a frame of an unofficial sequence held, the name it is listed by, and what the character holds in it (a
/// weapon's item id) and wears with it (the Demoman's Chargin' Targe, a shield, is worn).
pub struct Hold {
    pub sequence: &'static str,
    /// The frame held; between two (2.5), the pose halfway.
    pub frame: f32,
    pub name: &'static str,
    pub weapon: Option<u32>,
    pub worn: &'static [u32],
    /// The pose has a ball in the other hand (on `weapon_bone_L`): the Sandman's baseball, or the Wrap Assassin's ornament when that is
    /// held in its place.
    pub ball: bool,
    /// What the pose holds in the other hand (on `weapon_bone_L`): the Engineer's toolbox (28) besides his wrench.
    pub left: Option<u32>,
    /// A face flex to set when this pose is selected.
    pub flex: Option<(&'static str, f32)>,
    /// Who comes with the pose, posed too: the class (its model's name, `heavy`) and that class's pose (a hold's name), spawned where the
    /// character stands (Meet the Scout's Scout and Heavy, in one shot).
    pub partner: Option<(&'static str, &'static str)>,
    /// Not in the class's list: only brought by another's pose (Meet the Scout's Heavy, by the Scout's).
    pub hidden: bool,
    /// Bones set apart from the held frame (name, local position, rotation x y z w): the Engineer's toolbox on the floor beside him, its
    /// `weapon_bone_L` where AndyO's fixed pose (engineer_toolboxfix.dmx) puts it, not in his hand.
    pub bones: &'static [(&'static str, [f32; 3], [f32; 4])],
    /// The class whose list it is in (its model's name, `heavy`), for a pose that holds a sequence every class has (`ref`); None: the
    /// classes whose files have its sequence.
    pub class: Option<&'static str>,
    /// Its sequence is the game's (the reference pose, under a whole pose of the program's in `bones`): it is not left out of the list.
    pub game: bool,
    /// The face that comes with it: the HWM model's flex controllers (name, 0 to 1 over the controller's range); the character is drawn
    /// with its HWM model for it.
    pub face: &'static [(&'static str, f32)],
}

/// The Wrench and Toolbox pose's toolbox: on the floor beside the Engineer (AndyO's fix of frame 0 of his Engineer poses).
const TOOLBOX_ON_FLOOR: &[(&str, [f32; 3], [f32; 4])] = &[("weapon_bone_L", [-34.586758, -31.708881, -3.38708], [0.871599, 0.076076, 0.19827, 0.441833])];
/// The Shotgun and Toolbox pose's: the same place on the floor (where the fix puts it), from his left hand in that pose (frame 2).
const TOOLBOX_ON_FLOOR_SHOTGUN: &[(&str, [f32; 3], [f32; 4])] = &[("weapon_bone_L", [-33.965998, -32.449025, -2.708653], [0.875294, 0.092868, 0.193466, 0.43337])];

const fn hold(sequence: &'static str, frame: usize, name: &'static str, weapon: Option<u32>, worn: &'static [u32]) -> Hold {
    Hold { sequence, frame: frame as f32, name, weapon, worn, ball: false, left: None, flex: None, partner: None, hidden: false, bones: &[], class: None, game: false, face: &[] }
}

const fn hold_with_flex(sequence: &'static str, frame: usize, name: &'static str, weapon: Option<u32>, flex: (&'static str, f32)) -> Hold {
    Hold { sequence, frame: frame as f32, name, weapon, worn: &[], ball: false, left: None, flex: Some(flex), partner: None, hidden: false, bones: &[], class: None, game: false, face: &[] }
}

/// A pose of a two-character scene (Meet the Scout's): a frame of its sequence, held, with the weapon and the other character it comes with.
const fn duo(sequence: &'static str, frame: usize, name: &'static str, weapon: Option<u32>, partner: (&'static str, &'static str)) -> Hold {
    Hold { sequence, frame: frame as f32, name, weapon, worn: &[], ball: false, left: None, flex: None, partner: Some(partner), hidden: false, bones: &[], class: None, game: false, face: &[] }
}

/// A pose of one of AndyO's sets, for a weapon (as told by Chickenman), listed by the weapon's name (numbered where a class has several).
const fn andy(sequence: &'static str, frame: f32, name: &'static str, weapon: Option<u32>) -> Hold {
    Hold { sequence, frame, name, weapon, worn: &[], ball: false, left: None, flex: None, partner: None, hidden: false, bones: &[], class: None, game: false, face: &[] }
}

/// A pose of one of AndyO's sets with something in the other hand too (the Engineer's toolbox).
const fn andy_with(sequence: &'static str, frame: f32, name: &'static str, weapon: Option<u32>, left: u32) -> Hold {
    Hold { sequence, frame, name, weapon, worn: &[], ball: false, left: Some(left), flex: None, partner: None, hidden: false, bones: &[], class: None, game: false, face: &[] }
}

/// A pose of the Scout's bat set with the Sandman's ball in his other hand.
const fn ball(frame: f32, name: &'static str) -> Hold {
    Hold { sequence: "Scout bat pose (AndyO)", frame, name, weapon: Some(44), worn: &[], ball: true, left: None, flex: None, partner: None, hidden: false, bones: &[], class: None, game: false, face: &[] }
}

/// A Meet the Team pose (see `meet_the_team`): the class's reference pose with the whole session pose on it, its weapon (and the
/// Engineer's toolbox in his other hand), and its face.
const fn team(class: &'static str, bones: &'static [(&'static str, [f32; 3], [f32; 4])], face: &'static [(&'static str, f32)], weapon: u32, left: Option<u32>) -> Hold {
    Hold { sequence: "ref", frame: 0.0, name: "Meet the Team", weapon: Some(weapon), worn: &[], ball: false, left, flex: None, partner: None, hidden: false, bones, class: Some(class), game: true, face }
}

/// The poses of the item preview cycles, at the frames they are held (as told by Chickenman), with what they come with: the Rocket
/// Launcher (205), the Buff Banner (129), the Shovel (196); the Eyelander (132) and the Chargin' Targe (131), the Stickybomb Launcher (207).
pub const HOLDS: &[Hold] = &[
    // the Meet the Team line-up (accurate_class_lineup.dmx), each merc's on its own: the Flame Thrower (208), the Wrench (197) and the
    // toolbox (28), the Minigun (202), the Sniper Rifle (201), the Bat (190), the Grenade Launcher (206), the Rocket Launcher (205), the
    // Revolver (210), the Bonesaw (198); together from Add → Meet the Team
    team("scout", crate::meet_the_team::SCOUT_BONES, crate::meet_the_team::SCOUT_FACE, 190, None),
    team("soldier", crate::meet_the_team::SOLDIER_BONES, crate::meet_the_team::SOLDIER_FACE, 205, None),
    team("pyro", crate::meet_the_team::PYRO_BONES, crate::meet_the_team::PYRO_FACE, 208, None),
    team("demo", crate::meet_the_team::DEMO_BONES, crate::meet_the_team::DEMO_FACE, 206, None),
    team("heavy", crate::meet_the_team::HEAVY_BONES, crate::meet_the_team::HEAVY_FACE, 202, None),
    team("engineer", crate::meet_the_team::ENGINEER_BONES, crate::meet_the_team::ENGINEER_FACE, 197, Some(28)),
    team("medic", crate::meet_the_team::MEDIC_BONES, crate::meet_the_team::MEDIC_FACE, 198, None),
    team("sniper", crate::meet_the_team::SNIPER_BONES, crate::meet_the_team::SNIPER_FACE, 201, None),
    team("spy", crate::meet_the_team::SPY_BONES, crate::meet_the_team::SPY_FACE, 210, None),
    // Meet the Scout's poses, at frame 5: the Scout with his Bat (190), or eating the Sandvich (42), and the Heavy beside him, the same in both;
    // the Scout's bring the Heavy
    duo("Meet the Scout (animation)", 5, "Meet the Scout", Some(190), ("heavy", "Meet the Scout (Heavy)")),
    duo("Meet the Scout w/ Sandwich (animation)", 5, "Meet the Scout w/ Sandwich", Some(42), ("heavy", "Meet the Scout (Heavy)")),
    // (the Heavy's is not in his list: he comes with the Scout's)
    Hold { hidden: true, ..duo("Meet the Scout, Heavy (animation)", 5, "Meet the Scout (Heavy)", None, ("scout", "Meet the Scout")) },
    hold("item_preview_soldier", 5, "Soldier WAR pose 1", None, &[]),
    // (and the same with the Heavy lying dead under his boot, posed as in the SFM session the pose was made in: the program's
    // partner pose "Heavy dead (WAR pose 1)", not a sequence)
    duo("item_preview_soldier", 5, "Soldier WAR pose 1 (Heavy)", None, ("heavy", "Heavy dead (WAR pose 1)")),
    hold("item_preview_soldier", 9, "Soldier WAR pose 2", None, &[]),
    hold("item_preview_soldier", 10, "Soldier WAR pose 3", None, &[]),
    hold("item_preview_soldier", 11, "Soldier WAR pose 4", Some(205), &[]),
    hold("item_preview_soldier", 12, "Soldier WAR pose 5", Some(129), &[]),
    hold("item_preview_soldier", 14, "Soldier WAR pose 6", Some(196), &[]),
    hold("item_preview_demo", 6, "Demoman WAR pose 1", Some(132), &[131]),
    hold("item_preview_demo", 9, "Demoman WAR pose 2", Some(207), &[]),
    hold("item_preview_demo", 10, "Demoman WAR pose 3", None, &[]),
    hold("item_preview_demo", 11, "Demoman WAR pose 4", None, &[]),
    hold_with_flex("Scout_marketing_pose", 5, "Crazy Legs", Some(200), ("happyBig", 1.0)),
    hold_with_flex("Heavy_marketing_pose", 5, "WAR! Update Pose", Some(202), ("happyBig", 1.0)),
    // AndyO's sets: the frames that are a weapon's pose (item ids: the stock weapons' upgradeable ones)
    andy("Scout poses (AndyO)", 0.0, "Bat pose 1", Some(190)),
    andy("Scout poses (AndyO)", 2.0, "Scattergun pose 1", Some(200)),
    andy("Scout poses (AndyO)", 3.0, "Force-a-Nature pose 1", Some(45)),
    andy("Scout poses (AndyO)", 4.0, "Pistol pose", Some(209)),
    andy("Scout poses 2 (AndyO)", 0.0, "Scattergun pose 2", Some(200)),
    andy("Scout poses 2 (AndyO)", 2.0, "Force-a-Nature pose 2", Some(45)),
    andy("Scout bat pose (AndyO)", 6.0, "Bat pose 2", Some(190)),
    andy("Scout bat pose (AndyO)", 15.0, "Candy Cane pose", Some(317)),
    andy("Scout bat pose (AndyO)", 23.0, "Batsaber pose", Some(30667)),
    andy("Scout bat pose (AndyO)", 30.0, "Three-Rune Blade pose", Some(452)),
    andy("Scout bat pose (AndyO)", 35.0, "Conscientious Objector pose", Some(474)),
    andy("Scout bat pose (AndyO)", 40.0, "Unarmed Combat pose", Some(572)),
    andy("Scout bat pose (AndyO)", 45.0, "Fan O'War pose", Some(355)),
    andy("Scout bat pose (AndyO)", 50.0, "Holy Mackerel pose", Some(221)),
    andy("Scout bat pose (AndyO)", 60.0, "Freedom Staff pose", Some(880)),
    andy("Scout bat pose (AndyO)", 70.0, "Sun-on-a-Stick pose", Some(349)),
    andy("Scout bat pose (AndyO)", 90.0, "Ham Shank pose", Some(1013)),
    ball(100.0, "Sandman pose 1"),
    ball(126.0, "Sandman pose 2"),
    ball(130.0, "Sandman pose 3"),
    ball(135.0, "Sandman pose 4"),
    ball(148.0, "Sandman pose 5"),
    andy("Pyro poses (AndyO)", 0.0, "Flamethrower pose 1", Some(208)),
    andy("Pyro poses (AndyO)", 2.0, "Flamethrower pose 2", Some(208)),
    andy("Pyro poses (AndyO)", 5.0, "Fire Axe pose 1", Some(192)),
    andy("Pyro melee poses (AndyO)", 0.0, "Conscientious Objector pose", Some(474)),
    andy("Pyro melee poses (AndyO)", 2.0, "Powerjack pose", Some(214)),
    andy("Pyro melee poses (AndyO)", 5.0, "Lollichop pose 1", Some(739)),
    andy("Pyro melee poses (AndyO)", 6.0, "Lollichop pose 2", Some(739)),
    andy("Pyro melee poses (AndyO)", 8.0, "Maul pose", Some(466)),
    andy("Pyro melee poses (AndyO)", 10.0, "Back Scratcher pose", Some(326)),
    andy("Pyro melee poses (AndyO)", 12.0, "Neon Annihilator pose", Some(813)),
    andy("Pyro melee poses (AndyO)", 13.0, "Fire Axe pose 2", Some(192)),
    andy("Pyro melee poses (AndyO)", 14.0, "Homewrecker pose", Some(153)),
    andy("Pyro melee poses (AndyO)", 15.0, "Axtinguisher pose", Some(38)),
    andy("Pyro melee poses (AndyO)", 16.0, "Postal Pummeler pose", Some(457)),
    andy("Pyro melee poses (AndyO)", 17.0, "Third Degree pose", Some(593)),
    andy("Pyro melee poses (AndyO)", 18.0, "Sharpened Volcano Fragment pose", Some(348)),
    andy("Pyro melee poses, alt (AndyO)", 4.0, "Fire Axe pose 3", Some(192)),
    andy("Pyro melee poses, alt (AndyO)", 6.0, "Fire Axe pose 4", Some(192)),
    andy("Pyro shotgun poses (AndyO)", 6.0, "Shotgun pose", Some(199)),
    andy("Demoman poses (AndyO)", 0.0, "Grenade Launcher pose 1", Some(206)),
    andy("Demoman poses (AndyO)", 1.0, "Grenade Launcher pose 2", Some(206)),
    andy("Demoman poses (AndyO)", 2.0, "Eyelander pose 1", Some(132)),
    andy("Demoman poses (AndyO)", 3.0, "Persian Persuader pose", Some(404)),
    andy("Demoman poses (AndyO)", 4.0, "Eyelander pose 2", Some(132)),
    andy("Demoman poses (AndyO)", 5.0, "Claidheamh Mòr pose", Some(327)),
    andy("Demoman poses (AndyO)", 6.0, "Scotsman's Skullcutter pose", Some(172)),
    andy("Demoman poses (AndyO)", 7.0, "Stickybomb Launcher pose", Some(207)),
    andy("Heavy poses (AndyO)", 0.0, "Minigun pose 1", Some(202)),
    andy("Heavy poses (AndyO)", 1.0, "Minigun pose 2", Some(202)),
    andy("Heavy poses (AndyO)", 2.0, "Tomislav pose 1", Some(424)),
    andy("Heavy poses (AndyO)", 3.0, "Tomislav pose 2", Some(424)),
    andy("Heavy poses (AndyO)", 4.0, "Minigun pose 3", Some(202)),
    Hold { bones: TOOLBOX_ON_FLOOR, ..andy_with("Engineer poses (AndyO)", 0.0, "Wrench and Toolbox pose", Some(197), 28) },
    Hold { bones: TOOLBOX_ON_FLOOR_SHOTGUN, ..andy_with("Engineer poses (AndyO)", 2.0, "Shotgun and Toolbox pose", Some(199), 28) },
    andy("Engineer poses (AndyO)", 9.0, "Pistol pose", Some(209)),
    andy("Engineer shotgun poses (AndyO)", 0.0, "Shotgun pose", Some(199)),
    andy("Engineer shotgun poses (AndyO)", 1.0, "Widowmaker pose", Some(527)),
    andy_with("Medic casual poses (AndyO)", 10.0, "Bonesaw and Medi Gun pose", Some(198), 211),
    andy_with("Medic casual poses (AndyO)", 20.0, "Syringe Gun and Medi Gun pose", Some(204), 211),
    andy("Medic casual poses (AndyO)", 30.0, "Syringe Gun pose 1", Some(204)),
    andy("Medic casual poses (AndyO)", 40.0, "Bonesaw pose 1", Some(198)),
    andy("Medic poses (AndyO)", 0.0, "Bonesaw pose 2", Some(198)),
    andy("Medic poses (AndyO)", 1.0, "Syringe Gun pose 2", Some(204)),
    andy("Medic poses 2 (AndyO)", 0.0, "Casual pose", None),
    andy("Sniper poses (AndyO)", 0.0, "Sniper Rifle pose 1", Some(201)),
    andy("Sniper poses (AndyO)", 1.0, "Machina pose 1", Some(526)),
    andy("Sniper poses (AndyO)", 2.0, "Huntsman pose", Some(56)),
    andy("Sniper poses 2 (AndyO)", 0.0, "Sniper Rifle pose 2", Some(201)),
    andy("Sniper poses 2 (AndyO)", 1.0, "Machina pose 2", Some(526)),
    andy("Sniper poses 2 (AndyO)", 2.0, "Sydney Sleeper pose", Some(230)),
    andy("Sniper poses 2 (AndyO)", 3.0, "AWPer Hand pose", Some(851)),
    andy("Sniper poses 2 (AndyO)", 4.0, "Classic pose", Some(1098)),
    andy("Sniper poses 2 (AndyO)", 5.0, "Bazaar Bargan pose", Some(402)),
    andy("Sniper poses 2 (AndyO)", 6.0, "Sniper Rifle pose 3", Some(201)),
    andy("Sniper poses 2 (AndyO)", 7.0, "Sniper Rifle pose 4", Some(201)),
    andy("Spy poses (AndyO)", 0.0, "Revolver pose", Some(210)),
    andy("Spy poses (AndyO)", 1.0, "Knife pose", Some(194)),
    andy("Soldier rocket launcher pose (AndyO)", 15.0, "Rocket Launcher pose 1", Some(205)),
    andy("Soldier shotgun pose (AndyO)", 15.0, "Shotgun pose 1", Some(199)),
    andy("Soldier shotgun pose (AndyO)", 50.0, "Righteous Bison pose", Some(442)),
    andy("Soldier casual poses (AndyO)", 15.0, "Casual pose 1", None),
    andy("Soldier casual poses (AndyO)", 40.0, "Casual pose 2", None),
    andy("Soldier casual poses (AndyO)", 55.0, "Casual pose 3", None),
    andy("Soldier poses (AndyO)", 0.0, "Shotgun pose 2", Some(199)),
    andy("Soldier poses (AndyO)", 2.5, "Buff Banner pose", Some(129)),
    andy("Soldier poses (AndyO)", 3.5, "Shovel pose", Some(196)),
    andy("Soldier poses 2 (AndyO)", 0.0, "Rocket Launcher pose 2", Some(205)),
    andy("Soldier poses 2 (AndyO)", 1.0, "Black Box pose 1", Some(228)),
    andy("Soldier poses 2 (AndyO)", 3.0, "Rocket Jumper pose 1", Some(237)),
    andy("Soldier poses 2 (AndyO)", 4.0, "Cow Mangler 5000 pose 1", Some(441)),
    andy("Soldier poses 2 (AndyO)", 5.0, "Air Strike pose 1", Some(1104)),
    andy("Soldier poses 2 (AndyO)", 6.0, "Liberty Launcher pose 1", Some(414)),
    andy("Soldier poses 2 (AndyO)", 7.0, "Beggar's Bazooka pose 1", Some(730)),
    andy("Soldier poses 2 (AndyO)", 8.0, "Original pose 1", Some(513)),
    andy("Soldier poses 3 (AndyO)", 1.0, "Rocket Launcher pose 3", Some(205)),
    andy("Soldier poses 3 (AndyO)", 2.0, "Beggar's Bazooka pose 2", Some(730)),
    andy("Soldier poses 3 (AndyO)", 4.0, "Air Strike pose 2", Some(1104)),
    andy("Soldier poses 3 (AndyO)", 5.0, "Rocket Jumper pose 2", Some(237)),
    andy("Soldier poses 3 (AndyO)", 6.0, "Liberty Launcher pose 2", Some(414)),
    andy("Soldier poses 3 (AndyO)", 8.0, "Cow Mangler 5000 pose 2", Some(441)),
    andy("Soldier poses 4 (AndyO)", 0.0, "Rocket Launcher pose 4", Some(205)),
    andy("Soldier poses 4 (AndyO)", 1.0, "Liberty Launcher pose 3", Some(414)),
    andy("Soldier poses 4 (AndyO)", 2.0, "Cow Mangler 5000 pose 3", Some(441)),
    andy("Soldier poses 4 (AndyO)", 3.0, "Direct Hit pose", Some(127)),
    andy("Soldier poses 4 (AndyO)", 4.0, "Black Box pose 2", Some(228)),
    andy("Soldier poses 4 (AndyO)", 5.0, "Air Strike pose 3", Some(1104)),
    andy("Soldier poses 4 (AndyO)", 6.0, "Beggar's Bazooka pose 3", Some(730)),
    andy("Soldier poses 4 (AndyO)", 7.0, "Original pose 2", Some(513)),
];
