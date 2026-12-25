//! Cosmetics database from `scripts/items/items_game.txt` (+ English names from
//! `resource/tf_english.txt`). Items inherit from prefabs, so each item is resolved by merging its
//! prefab chain (later prefabs override earlier ones, the item's own keys override all).

use std::collections::{BTreeMap, HashMap};

use crate::{
    binary::{fail, ParseError, Result},
    kv::{self, Node, Value},
    vpk::VpkSet,
};

/// A model a style puts up on the wearer's back (see `ItemStyle::banner`), and the sequence it plays.
#[derive(Debug, Clone, Default)]
pub struct StyleBanner {
    pub model: String,
    pub sequence: String,
}

/// One entry of an item's `visuals/styles` block: a variant that can swap the model, the team skin, the
/// inventory icon and the hidden class bodygroups.
#[derive(Debug, Clone, Default)]
pub struct ItemStyle {
    /// Localized style name, or empty when the install has no text for it.
    pub name: String,
    /// Replaces the item's model for every class unless `per_class` has an entry.
    pub model: Option<String>,
    pub per_class: BTreeMap<String, String>,
    /// Skin family used for RED / BLU (`skin_red` / `skin_blu`, or the single `skin`).
    pub skin_red: Option<i32>,
    pub skin_blu: Option<i32>,
    pub image: Option<String>,
    /// `additional_hidden_bodygroups` of the style, on top of the item's own.
    pub bodygroups: BTreeMap<String, i32>,
    /// The model drawn of the item's own first body group (the Neon Annihilator's sign whole or broken, as the game switches it).
    pub held_body: Option<i32>,
    /// The held weapon's own body groups set by name (a Sandvich's or the Dalokohs Bar's `bites` 1: bitten, as CTFLunchBox::SwitchBodyGroups
    /// sets it once it is eaten from).
    pub held_groups: BTreeMap<String, i32>,
    /// The style puts out the item's pipe smoke (`use_smoke_particle_effect` 0: the `drg_pipe_smoke` of its particle effects is not
    /// shown, as CEconEntity::SetParticleSystemsVisible leaves it out).
    pub no_smoke: bool,
    /// The models that go with the item in this style in place of its own `extra_models` (the B.A.S.E. Jumper open: its open pack).
    pub extra_models: Option<Vec<String>>,
    /// A model put up on the wearer's back in this style, as the game's C_TFBuffBanner (AttachEntityToBone at `bip_spine_3`), playing
    /// its sequence on its own clock: a banner's flag (its `idle`), the B.A.S.E. Jumper's parachute (`deploy_idle`).
    pub banner: Option<StyleBanner>,
}

/// A particle effect an item always shows: the `attach particle effect` (`static`) attribute, an id in the game's table of attached
/// particles, or a `visuals/attached_particlesystems` entry, a system by name at an attachment of the item's model.
#[derive(Debug, Clone, PartialEq)]
pub struct ItemParticle {
    pub effect: Option<u32>,
    pub system: Option<String>,
    pub attachment: Option<String>,
}

/// A sound an item plays while its wearer taunts: a taunt's `taunt success sound` (`taunt success sound loop`, played over and over), each with its
/// offset (seconds after the taunt starts), or a cosmetic's `cosmetic taunt sound` (the Boombox, the Infernal Orchestrina). A sound script name.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct ItemSound {
    pub name: String,
    pub offset: f32,
    pub looping: bool,
}

impl Item {
    /// A weapon that is worn, not held (a wearable of a weapon slot: the Demoman's shields, the Razorback, the Gunboats, the Booties).
    pub fn worn_weapon(&self) -> bool {
        (self.item_class.starts_with("tf_wearable") && matches!(self.slot.as_str(), "primary" | "secondary" | "melee")) || self.action_item()
            // (the B.A.S.E. Jumper is never in the hands: CTFParachute::CanBeSelected is false; it is its pack on the back)
            || self.item_class == "tf_weapon_parachute"
    }

    /// An action item that is worn (the MvM canteens, the Secret Diary, the ConTracker, the Duck Badge): listed with the weapons, worn
    /// whatever is held. (The Grappling Hook is held.)
    pub fn action_item(&self) -> bool {
        self.slot == "action" && matches!(self.item_class.as_str(), "tf_powerup_bottle" | "tf_weapon_spellbook" | "tf_wearable_campaign_item" | "tf_wearable")
    }
}

#[derive(Debug, Clone, Default)]
pub struct Item {
    /// Stock loadout item (`baseitem`), including its retained upgradeable equivalent.
    pub base_item: bool,
    pub id: u32,
    /// Internal name, e.g. `Fancy Fedora`.
    pub name: String,
    /// Localized name when available, else `name`.
    pub display_name: String,
    pub item_class: String,
    /// `head` or `misc` for cosmetics.
    pub slot: String,
    /// Lowercase class names as used by the game (`demoman`, not `demo`). Empty = unrestricted.
    pub classes: Vec<String>,
    /// `used_by_classes` entries that name a slot instead of `1` (e.g. the Engineer's shotgun is `primary`): class -> slot.
    pub class_slots: BTreeMap<String, String>,
    /// Model used by every class unless `per_class` has an entry.
    pub model: Option<String>,
    /// The first-person model when it is not the third-person one: model_player for a weapon that has a model_world (the Hot Hand's
    /// c_slapping_glove on the arms, w_slapping_glove on the character).
    pub vm_model: Option<String>,
    pub per_class: BTreeMap<String, String>,
    pub image: Option<String>,
    /// `visuals/player_bodygroups` and `additional_hidden_bodygroups`: class bodygroup -> model index
    /// (1 hides the class's own geometry, e.g. the Soldier's helmet).
    pub bodygroups: BTreeMap<String, i32>,
    /// `visuals/wm_bodygroup_override` and `wm_bodygroup_state_override`: a body part of the wearer's model (by index) put in a state
    /// while the weapon is held (C_TFWeaponBase sets it on its owner): the Short Circuit empties the Engineer's right arm (2, state 2).
    pub wm_bodygroup: Option<[i32; 2]>,
    /// The skin family of the item itself for RED / BLU when its style names none: `visuals_red` / `visuals_blu` `skin`, else
    /// `visuals` `skin` (CEconItemView::GetSkin). The Rust, Blood, Carbonado and Diamond Botkillers are skins 4 to 11 of their weapon's model.
    pub skin_red: Option<i32>,
    pub skin_blu: Option<i32>,
    pub equip_regions: Vec<String>,
    pub paintable: bool,
    /// The item has the `player_skin_override` attribute (the Voodoo-Cursed souls): its wearer is drawn in the zombie skin of the
    /// class model, a skin family the model has for exactly this.
    pub skin_override: bool,
    /// `visuals/material_override`: one material the whole model is drawn with (the Golden Wrench's gold), a path under `materials/`.
    pub material_override: Option<String>,
    /// The particle effects the item always shows (a pipe's smoke, the Earbuds' notes).
    pub particles: Vec<ItemParticle>,
    /// `override footstep sound set` (CTFPlayer::GetOverrideStepSound): 1 the soccer cleats (the Ball-Kicking Boots), 9 the octopus (the
    /// Sprinting Cephalopod); 0 none.
    pub footsteps: i32,
    /// `add jingle to footsteps` (CTFPlayer::OnEmitFootstepSound): 1 `xmas.jingle`, more `xmas.jingle_higher`, with every step; 0 none.
    pub jingle: i32,
    /// `anim_slot`: which animation set the item uses (`PRIMARY`, `MELEE_ALLCLASS`, ...), uppercase. Empty when unset.
    pub anim_slot: String,
    /// `particle_suffix`: what an unusual weapon effect's system is named with on this weapon (`medigun`: the Hot effect is then
    /// `weapon_unusual_hot_medigun`). Empty when unset.
    pub particle_suffix: String,
    /// `visuals/player_poseparam`: pose parameters the item sets on the player while it is held (lowercase name -> value in
    /// the parameter's own units, e.g. `r_hand_grip` 16).
    pub pose_params: BTreeMap<String, f32>,
    /// Extra models shown with the item: its `extra_wearable` (a backpack, e.g. the Buff Banner's) and the
    /// `visuals/attached_models` (e.g. the Degreaser's pilot light). Festivizer models are not included.
    pub extra_models: Vec<String>,
    /// What goes with the weapon on the first-person arms: its `extra_wearable_vm` and its `visuals/attached_models` (an attached
    /// model shows in both views, kAttachedModelDisplayFlag_MaskAll, unless its model_display_flags say otherwise), but not its
    /// `extra_wearable`, which the player wears (the Quick-Fix's and the Vaccinator's backpacks, the Thermal Thruster's tank).
    pub vm_extra_models: Vec<String>,
    /// Its `extra_wearable` when the player wears it whatever weapon is out (CTFWearable::ShouldDraw: only one with an `extra_wearable_vm`
    /// is drawn with its weapon alone): the Buff Banner's pack, the Razorback-like shields, the Thermal Thruster's tank.
    pub stowed_model: Option<String>,
    /// `visuals/attached_models_festive`: what a Festivizer adds to the weapon (its string of lights), for the weapons that can be festivized.
    pub festive_models: Vec<String>,
    /// `weapon_stattrak_module_scale`: the size of the Strange counter (the Stat Clock's StatTrak module, stattrack.mdl) on the weapon, for
    /// the weapons made to take one (CTFWeaponBase::AddStatTrakModel: it is merged to the weapon's `c_weapon_stattrack` bone).
    pub stat_clock_scale: Option<f32>,
    /// A canteen (an MvM Power Up Canteen, or a workshop item with "canteen" in its name): its styles are its looks charged and used up,
    /// and in Play it starts charged and is used with the action key (CTFPowerupBottle::Use).
    pub canteen: bool,
    /// A noise maker's sounds (enable_misc2_noisemaker: its visuals' `custom_sound0`..., the Duck Badge's Duck.Quack): one at random is
    /// played with the action key (CTFPlayer::DoNoiseMaker). Empty for anything else.
    pub noise_sounds: Vec<String>,
    /// How long after its sound a noise maker can be used again (DoNoiseMaker: 5 s for the Duck Badge, its "duck badge level", else 1 s).
    pub noise_delay: f32,
    /// A noise maker's effect (its visuals' `particle_effect`: the Halloween ones' halloween_notes), put out at the wearer's head with
    /// each sound (DoNoiseMaker: TE_TFParticleEffect, PATTACH_POINT_FOLLOW, "head"). None for the others.
    pub noise_particle: Option<String>,
    /// Worn only at Halloween or a full moon (`holiday_restriction` halloween_or_fullmoon).
    pub halloween: bool,
    /// The seasonal events the item belongs to, as the game's data tells (lowercase: `halloween`, `smissmas`, `summer`, `birthday`): its
    /// `holiday_restriction`, and the events' collections (`item_collections`) and cases' loot lists (`client_loot_lists`: their names
    /// say the event, `halloween2019_collection`, `winter2016_cosmetic_case_loot_list_105`) that list it.
    pub events: Vec<String>,
    /// Its grade (`common` Civilian … `ancient` Elite): its definition's `item_rarity`, else the grade a collection lists it under
    /// (`item_collections`: the case and event cosmetic collections). The backpack shows a graded item in its grade's colour.
    pub grade: Option<String>,
    /// It falls off its wearer when he dies (`drop_type` "drop": ITEM_DROP_TYPE_DROP, C_TFPlayer::CreatePlayerGibs' wearable gibs).
    pub drops: bool,
    /// Seen only in Pyroland (`vision_filter_flags` with the Pyro filter: the Rainblower, the Lollichop, Balloonicorn), not the
    /// Pyrovision Goggles that let one see it.
    pub pyroland: bool,
    /// What the item turns into in Pyroland (`model_vision_filtered`: the Jingle Belt's, A Whiff of the Old Brimstone's and the
    /// Captain's Cocktails' baby bottle).
    pub vision_model: Option<String>,
    /// Selectable styles in game order (empty for items without any).
    pub styles: Vec<ItemStyle>,
    /// What the weapon does: its class and the attributes it shows (`name=value`, sorted); weapons alike in this are one weapon in
    /// different looks (see `mark_reskins`). Empty for other items.
    pub stats: String,
    /// A weapon that is another one in a different look: the same class and stats as an older weapon (or a stock one) for the same
    /// class and slot (the Festive Rocket Launcher, the Botkillers, the Big Kill, the Australiums, the war-painted weapons), or an
    /// all-class melee with no stats of its own (the Frying Pan, the Saxxy).
    pub reskin: bool,
    /// `item_quality` of the definition, lowercase (`unique`, `vintage`, `selfmade`, ...); `unique` when unset.
    pub quality: String,
    /// `item_type_name` token (e.g. `#TF_Wearable_CommunityMedal`), lowercased without the `#`.
    pub type_token: String,
    /// The localized item type ("Hat", "Cosmetic Robot") and description, as the backpack shows them; empty when the install has no text.
    pub type_name: String,
    pub description: String,
    /// `min_ilevel` / `max_ilevel`: the levels an item of this definition can have (0 when unset). The backpack shows "Level 28 Hat" when
    /// they are the same.
    pub min_level: u32,
    pub max_level: u32,
    /// `prefab` names the item was declared with (lowercased), before resolution.
    pub prefabs: Vec<String>,
    /// Taunts only: class -> the player's intro scene file name without folder or extension (`taunt_brutalLegend`), which is
    /// also the name of the sequence the scene plays.
    pub taunt_scenes: BTreeMap<String, String>,
    /// Taunts only: class -> every intro scene path of a class that has more than one (the first is `taunt_scene_paths`'); the game
    /// plays one of them at random.
    pub taunt_scene_variants: BTreeMap<String, Vec<String>>,
    /// Taunts only: the sequence each of `taunt_scene_variants` plays, in the same order (filled where the scenes can be read).
    pub taunt_variant_sequences: BTreeMap<String, Vec<String>>,
    /// Taunts only: class -> the prop's own scene file name (the prop plays a sequence of that name on its model).
    pub taunt_prop_scenes: BTreeMap<String, String>,
    /// Taunts only: class -> the player's scene path (`scenes/player/heavy/low/taunt_x.vcd`, lower case, forward slashes): its face.
    pub taunt_scene_paths: BTreeMap<String, String>,
    /// Taunts only: the `taunt attack name` (`TAUNTATK_ALLCLASS_GUITAR_RIFF`), upper case, empty when the taunt has none, and the
    /// `taunt attack time` (seconds after the taunt starts) it happens at.
    pub taunt_attack: String,
    pub taunt_attack_time: f32,
    /// Taunts only: the `taunt force weapon slot` (`primary`, `secondary`, `melee`; lower case, empty when unset): the player takes out
    /// the weapon of that slot for the taunt (CTFPlayer::PlayTauntSceneFromItem switches to it; the Heavy's Russian Rubdown rubs his
    /// minigun).
    pub taunt_weapon_slot: String,
    /// Taunts only: class -> the scene played when the player stops the taunt (`custom_taunt_outro_scene_per_class`), as `taunt_scene_paths`.
    pub taunt_outro_paths: BTreeMap<String, String>,
    /// Taunts only: class -> the scene the attack button plays during the taunt (`custom_taunt_input_remap` / `IN_ATTACK` / `pressed`).
    pub taunt_attack_paths: BTreeMap<String, String>,
    /// Taunts only: how the player moves while taunting (a moving taunt: the Kazotsky Kick, the Rocket Jockey), none for one that holds him still.
    pub taunt_move: Option<TauntMove>,
    /// Taunts only: class -> the scene its prop plays (`custom_taunt_prop_scene_per_class`, the path; its loop is the prop's own).
    pub taunt_prop_scene_paths: BTreeMap<String, String>,
    /// Taunts only: the buttons that play other scenes of it (`custom_taunt_input_remap`, in its order: the Bumper Car's honk on IN_ATTACK,
    /// the Boxtrot's walk on IN_FORWARD pressed and hide on its release).
    pub taunt_remaps: Vec<TauntRemap>,
    /// Taunts only: a long taunt (`taunt is press and hold`: TAUNT_LONG), which goes on until stopped, and the seconds it lasts at the least
    /// once stopped (`min_taunt_time`, 2 when not given: CTFTauntInfo).
    pub taunt_long: bool,
    pub taunt_min_time: f32,
    /// The sounds the item plays while its wearer taunts (see [`ItemSound`]).
    pub taunt_sounds: Vec<ItemSound>,
    /// `visuals/playback_activity`: the activity the item's own model plays while its wearer taunts (`start_taunting`, the Infernal
    /// Orchestrina's `ACT_RUN`), upper case; empty when it has none.
    pub taunt_activity: String,
    /// `visuals/playback_activity` `start_building`: the activity the item's model plays while its wearer holds a building's blueprint or
    /// carries one (the builder deployed, tf_weapon_builder.cpp's WAP_START_BUILDING): the Hotrod's `ACT_RUN`, its mask down. Upper
    /// case; empty when it has none.
    pub build_activity: String,
    /// A cosmetic from the workshop importer's zips (`tf/workshop/import_source`), not from the game's own schema.
    pub workshop: bool,
    /// A workshop item: when its zip was last written (seconds since 1970), its place in a newest-first list. 0 for the game's items.
    pub added: u64,
    /// A workshop item: the file name of its zip, without `.zip` (what manages it: shown, revealed, deleted).
    pub zip: String,
    /// When the game first sold it (its `first_sale_date`, "YYYY/MM/DD"); empty when the schema has none.
    pub released: String,
}

impl Item {
    /// Medals and badges (tournament, community update, ...): items worn in the `medal` equip region.
    /// There are thousands of them, so browsers usually hide them.
    pub fn is_medal(&self) -> bool {
        self.equip_regions.iter().any(|r| r == "medal")
    }

    /// Model for the given class (`soldier`, `demoman`, ...).
    pub fn model_for(&self, class: &str) -> Option<&str> {
        self.per_class.get(class).map(String::as_str).or(self.model.as_deref())
    }

    /// The loadout slot of the item for a class: a per-class override, else the item's own slot.
    pub fn slot_for(&self, class: &str) -> &str {
        self.class_slots.get(class).map(String::as_str).unwrap_or(&self.slot)
    }

    pub fn usable_by(&self, class: &str) -> bool {
        if self.classes.is_empty() {
            return self.model.is_some() || self.per_class.contains_key(class);
        }
        self.classes.iter().any(|c| c == class) && (self.model_for(class).is_some() || (self.base_item && self.item_class == "tf_weapon_fists"))
    }
}

/// A paint can: the packed RGB written by the `set item tint RGB` attribute (0xRRGGBB).
#[derive(Debug, Clone)]
pub struct Paint {
    pub id: u32,
    pub name: String,
    pub display_name: String,
    /// Colour for RED (and the only colour of ordinary paints).
    pub rgb: u32,
    /// Colour for BLU, set by team-colour paints (`set item tint RGB 2`).
    pub rgb2: Option<u32>,
}

#[derive(Debug, Default)]
pub struct ItemDb {
    pub items: Vec<Item>,
    /// Weapons that are held in the hand (primary / secondary / melee) with a `models/weapons/c_models` model.
    pub weapons: Vec<Item>,
    /// Taunts that come with a prop model. The prop is the item's per-class `model`, so they behave like held items.
    pub taunts: Vec<Item>,
    pub paints: Vec<Paint>,
    /// Equip region -> regions it conflicts with (both directions are looked up by consumers).
    pub equip_conflicts: BTreeMap<String, Vec<String>>,
    /// The war-painted weapons' entries (15000 and up: the Night Owl Sniper Rifle is 15000) by id, each with the weapon its
    /// `paintkit_weapon_<weapon>` prefab names (`sniperrifle`). A war paint names the weapons it is made for by these ids.
    pub paintkit_weapons: BTreeMap<u32, String>,
    /// The grade of each war paint, from the case and contract collections (`item_collections`): by `"<paint kit>/<weapon>"` for a
    /// war-painted weapon (the Warhawk is Elite on the Rocket Launcher, Assassin on the Flame Thrower) and by `"<paint kit>"` for a war
    /// paint that goes on any weapon; the collection's grade name (`common` Civilian ... `ancient` Elite).
    pub paintkit_grades: BTreeMap<String, String>,
    /// The collection of each war paint (keyed as `paintkit_grades`): its name (the case or contract it came in: `Jungle Jackpot War Paint
    /// Collection`), the update that brought it (`Jungle Inferno`, `Scream Fortress 2018`) and when that came (`update_order`).
    pub paintkit_collections: BTreeMap<String, (String, String, u32)>,
}

/// When an update came, as a number that sorts them (year and month: `Jungle Inferno` 201710), for "date added" orders; 0 unknown.
pub fn update_order(update: &str) -> u32 {
    let year = update.rsplit(' ').next().and_then(|y| y.parse::<u32>().ok()).filter(|y| (2007..2100).contains(y));
    match (update, year) {
        ("Gun Mettle", _) => 201507,
        ("Tough Break", _) => 201512,
        ("Invasion", _) => 201510,
        ("Jungle Inferno", _) => 201710,
        (u, Some(y)) if u.starts_with("Summer") => y * 100 + 7,
        (u, Some(y)) if u.starts_with("Scream Fortress") || u.starts_with("Halloween") => y * 100 + 10,
        (u, Some(y)) if u.starts_with("Smissmas") => y * 100 + 12,
        (_, Some(y)) => y * 100 + 6,
        _ => 0,
    }
}

/// The seasonal event a collection's or loot list's key names (`halloween2019_collection`, `Winter2016_Cosmetics_collection`,
/// `winter2017_cosmetic_loot_list_117`, `Summer2021Cosmetics_collection`).
fn event_of_key(key: &str) -> Option<&'static str> {
    let k = key.to_ascii_lowercase();
    [("halloween", "halloween"), ("smissmas", "smissmas"), ("winter", "smissmas"), ("xmas", "smissmas"), ("christmas", "smissmas"), ("summer", "summer")]
        .into_iter().find(|(word, _)| k.contains(word)).map(|(_, event)| event)
}

/// Adds the events of the collections and cases' loot lists that list an item (by its name) to its `events`.
fn add_event_tags(game: &[Node], items: &mut [Item]) {
    let mut by_name: HashMap<String, Vec<&'static str>> = HashMap::new();
    for block in ["item_collections", "client_loot_lists"] {
        for list in get_block(game, block).unwrap_or(&[]) {
            let (Some(event), Some(b)) = (event_of_key(&list.key), list.block()) else { continue };
            // (a collection lists its items under its grades; a loot list right in it, beside other loot lists' names)
            let mut stack: Vec<&Node> = b.iter().collect();
            while let Some(n) = stack.pop() {
                if let Some(inner) = n.block() { stack.extend(inner.iter()); continue; }
                let names = by_name.entry(n.key.to_ascii_lowercase()).or_default();
                if !names.contains(&event) { names.push(event); }
            }
        }
    }
    for item in items.iter_mut() {
        for event in by_name.get(&item.name.to_ascii_lowercase()).into_iter().flatten() {
            if !item.events.iter().any(|e| e == event) { item.events.push(event.to_string()); }
        }
    }
    // the grades the collections list items under (any collection, not only an event's: Gun Mettle's cosmetics, the cases')
    let mut grades: HashMap<String, String> = HashMap::new();
    for list in get_block(game, "item_collections").unwrap_or(&[]) {
        let Some(items) = list.block().and_then(|b| get_block(b, "items")) else { continue };
        for grade in items {
            let key = grade.key.to_ascii_lowercase();
            let (true, Some(listed)) = (GRADE_KEYS.contains(&key.as_str()), grade.block()) else { continue };
            for n in listed { grades.entry(n.key.to_ascii_lowercase()).or_insert_with(|| key.clone()); }
        }
    }
    for item in items.iter_mut() {
        if item.grade.is_none() { item.grade = grades.get(&item.name.to_ascii_lowercase()).cloned(); }
    }
}

/// The grades, lowest first, by the game's names for them (Civilian, Freelance, Mercenary, Commando, Assassin, Elite).
const GRADE_KEYS: [&str; 6] = ["common", "uncommon", "rare", "mythical", "legendary", "ancient"];

/// The update a collection of the game came in, by its key in `item_collections` (`Halloween2018Paintkits_collection`: Scream Fortress
/// 2018; `Campaign3Paintkits_case1_collection`: Jungle Inferno, the third campaign).
pub fn collection_update(key: &str) -> String {
    let k = key.to_ascii_lowercase();
    let year = |season: &str| k.split(season).nth(1).and_then(|r| r.get(..4)).filter(|y| y.chars().all(|c| c.is_ascii_digit())).map(str::to_string);
    if ["concealed", "craftsmann", "teufort", "powerhouse", "gunmettle", "gun_mettle"].iter().any(|p| k.contains(p)) { return "Gun Mettle".into() }
    if k.contains("tough_break") || k.contains("toughbreak") { return "Tough Break".into() }
    if k.contains("campaign3") { return "Jungle Inferno".into() }
    if k.contains("invasion") { return "Invasion".into() }
    // (the Saxton Select and the Mann Co. Events collections came with the Jungle Inferno's)
    if k.starts_with("uniqueskins") || k.starts_with("uniquefreeskins") { return "Jungle Inferno".into() }
    if let Some(y) = year("halloween") { return format!("Scream Fortress {y}") }
    if let Some(y) = year("winter") { return format!("Smissmas {y}") }
    if let Some(y) = year("summer") { return format!("Summer {y}") }
    // (the rest: their own name, as the game keys it)
    key.trim_end_matches("_collection").replace('_', " ")
}

fn find<'a>(nodes: &'a [Node], key: &str) -> Option<&'a Node> {
    kv::find(nodes, key)
}

fn get_str<'a>(nodes: &'a [Node], key: &str) -> Option<&'a str> {
    find(nodes, key).and_then(Node::as_str)
}

fn get_block<'a>(nodes: &'a [Node], key: &str) -> Option<&'a [Node]> {
    find(nodes, key).and_then(Node::block)
}

/// Deep-merges `src` into `dst`: blocks merge recursively, scalars replace.
fn merge(dst: &mut Vec<Node>, src: &[Node]) {
    for n in src {
        match dst.iter_mut().find(|d| d.key.eq_ignore_ascii_case(&n.key)) {
            Some(existing) => match (&mut existing.value, &n.value) {
                (Value::Block(d), Value::Block(s)) => merge(d, s),
                _ => existing.value = n.value.clone(),
            },
            None => dst.push(n.clone()),
        }
    }
}

/// Resolves `own` against its `prefab` list. `depth` guards against cyclic prefabs.
fn resolve(own: &[Node], prefabs: &HashMap<String, Vec<Node>>, depth: u32) -> Vec<Node> {
    let mut out = Vec::new();
    if depth < 8 {
        if let Some(list) = get_str(own, "prefab") {
            for name in list.split_whitespace() {
                if let Some(p) = prefabs.get(&name.to_ascii_lowercase()) {
                    let resolved = resolve(p, prefabs, depth + 1);
                    merge(&mut out, &resolved);
                }
            }
        }
    }
    let own_without_prefab: Vec<Node> = own.iter().filter(|n| !n.key.eq_ignore_ascii_case("prefab")).cloned().collect();
    merge(&mut out, &own_without_prefab);
    out
}

/// Resolved weapon schema, including prefab attributes and visual overrides.
pub fn definition(text: &str, id: u32) -> Result<Vec<Node>> {
    definition_in(&kv::parse(text)?, id)
}

/// [`definition`] from `items_game.txt` already parsed (its root nodes).
pub fn definition_in(nodes: &[Node], id: u32) -> Result<Vec<Node>> {
    let root = get_block(nodes, "items_game").ok_or_else(|| ParseError("Missing items_game".into()))?;
    let prefabs = get_block(root, "prefabs").unwrap_or(&[]).iter()
        .filter_map(|n| Some((n.key.to_ascii_lowercase(), n.block()?.to_vec()))).collect();
    let own = get_block(root, "items").and_then(|b| get_block(b, &id.to_string()))
        .ok_or_else(|| ParseError(format!("Missing weapon #{id}")))?;
    Ok(resolve(own, &prefabs, 0))
}

fn string_keys(block: Option<&[Node]>) -> Vec<String> {
    block.map(|b| b.iter().map(|n| n.key.to_ascii_lowercase()).collect()).unwrap_or_default()
}

/// The models that go with an item on the viewmodel: `extra_wearable_vm`, and the attached models shown there (model_display_flags
/// bit 2, the view model; all when not given).
fn vm_extra_models(nodes: &[Node]) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(m) = get_str(nodes, "extra_wearable_vm").filter(|m| !m.is_empty()) {
        out.push(m.replace('\\', "/"));
    }
    if let Some(block) = get_block(nodes, "visuals").and_then(|v| get_block(v, "attached_models")) {
        for n in block {
            let Some(b) = n.block() else { continue };
            let flags = get_str(b, "model_display_flags").and_then(|f| f.trim().parse::<i32>().ok()).unwrap_or(3);
            if flags & 2 == 0 { continue; }
            if let Some(m) = get_str(b, "model").filter(|m| !m.is_empty()) { out.push(m.replace('\\', "/")); }
        }
    }
    out
}

/// Models that accompany an item: `extra_wearable` and the entries of `visuals/attached_models`.
fn extra_models(nodes: &[Node]) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(m) = get_str(nodes, "extra_wearable").filter(|m| !m.is_empty()) {
        out.push(m.replace('\\', "/"));
    }
    if let Some(block) = get_block(nodes, "visuals").and_then(|v| get_block(v, "attached_models")) {
        for n in block {
            if let Some(m) = n.block().and_then(|b| get_str(b, "model")).filter(|m| !m.is_empty()) {
                out.push(m.replace('\\', "/"));
            }
        }
    }
    out
}

/// The models a Festivizer attaches to a weapon (`attached_models_festive` of its `visuals`, or of its team's, `visuals_red` /
/// `visuals_blu`: the weapons festivizable since the December 2026 update, the Atomizer, the C.A.P.P.E.R, keep theirs there; the two
/// teams' are the same models).
fn festive_models(nodes: &[Node]) -> Vec<String> {
    ["visuals", "visuals_red", "visuals_blu"]
        .into_iter()
        .filter_map(|key| get_block(nodes, key).and_then(|v| get_block(v, "attached_models_festive")))
        .map(|block| block.iter().filter_map(|n| n.block().and_then(|b| get_str(b, "model"))).filter(|m| !m.is_empty()).map(|m| m.replace('\\', "/")).collect::<Vec<_>>())
        .find(|models| !models.is_empty())
        .unwrap_or_default()
}

/// `basename` is a pattern for the per-class models: every `%s` becomes the class's model name.
fn expand_basename(per_class: &mut BTreeMap<String, String>) {
    if let Some(pattern) = per_class.remove("basename") {
        for (class, model_name) in [
            ("scout", "scout"),
            ("soldier", "soldier"),
            ("pyro", "pyro"),
            ("demoman", "demo"),
            ("heavy", "heavy"),
            ("engineer", "engineer"),
            ("medic", "medic"),
            ("sniper", "sniper"),
            ("spy", "spy"),
        ] {
            per_class.entry(class.to_string()).or_insert_with(|| pattern.replace("%s", model_name));
        }
    }
}

/// Reads `visuals/styles` (blocks keyed 0, 1, 2, ...), skipping styles marked `selectable 0`.
fn parse_styles(nodes: &[Node], names: &HashMap<String, String>) -> Vec<ItemStyle> {
    let Some(block) = get_block(nodes, "visuals").and_then(|v| get_block(v, "styles")) else { return Vec::new() };
    let mut entries: Vec<(u32, &[Node])> = block.iter().filter_map(|n| Some((n.key.parse().ok()?, n.block()?))).collect();
    entries.sort_by_key(|(i, _)| *i);
    // (styles none of which can be picked in the game, which go by something else (the ConTracker's by its level), are kept)
    let unpickable = |s: &[Node]| get_str(s, "selectable").is_some_and(|v| v.trim() == "0");
    let all_unpickable = entries.iter().all(|(_, s)| unpickable(s));
    entries
        .into_iter()
        .filter(|(_, s)| all_unpickable || !unpickable(s))
        .map(|(_, s)| {
            let mut per_class = BTreeMap::new();
            if let Some(b) = get_block(s, "model_player_per_class") {
                for n in b {
                    if let Some(p) = n.as_str() {
                        per_class.insert(n.key.to_ascii_lowercase(), p.replace('\\', "/"));
                    }
                }
            }
            expand_basename(&mut per_class);
            let int = |k: &str| get_str(s, k).and_then(|v| v.trim().parse::<i32>().ok());
            let single = int("skin");
            let mut bodygroups = BTreeMap::new();
            if let Some(b) = get_block(s, "additional_hidden_bodygroups") {
                for n in b {
                    if let Some(v) = n.as_str().and_then(|v| v.trim().parse::<i32>().ok()) {
                        bodygroups.insert(n.key.to_ascii_lowercase(), v);
                    }
                }
            }
            ItemStyle {
                // a localization token of the game's (`#TF_..._Style0`), or, in the workshop schema file, the name itself
                name: get_str(s, "name")
                    .map(|t| names.get(&t.trim_start_matches('#').to_ascii_lowercase()).cloned().unwrap_or_else(|| if t.starts_with('#') { String::new() } else { t.trim().to_string() }))
                    .unwrap_or_default(),
                model: get_str(s, "model_player").filter(|m| !m.is_empty()).map(|m| m.replace('\\', "/")),
                per_class,
                skin_red: int("skin_red").or(single),
                skin_blu: int("skin_blu").or(single),
                image: get_str(s, "image_inventory").map(str::to_string),
                bodygroups,
                held_body: None,
                held_groups: BTreeMap::new(),
                // (UseSmokeParticleEffect: `use_smoke_particle_effect`, true unless set, read as KeyValues' GetBool reads it)
                no_smoke: get_str(s, "use_smoke_particle_effect").is_some_and(|v| v.trim().parse::<f64>().map(|n| n == 0.0).unwrap_or(false)),
                extra_models: None,
                banner: None,
            }
        })
        .collect()
}

/// Styles the game shows without the schema listing them: the Neon Annihilator's sign whole or broken (its "broken" body group, switched
/// on a hit), the MvM Power Up Canteen filled with each power-up (CTFPowerupBottle's model for each) and the other canteens' two skins, the ConTracker's styles named
/// (they go by its level: no names).
fn extra_styles(nodes: &[Node], mut styles: Vec<ItemStyle>) -> Vec<ItemStyle> {
    let class = get_str(nodes, "item_class").unwrap_or("");
    let model = get_str(nodes, "model_player").unwrap_or("").replace('\\', "/").to_ascii_lowercase();
    let plain = |name: &str| ItemStyle { name: name.to_string(), model: None, per_class: BTreeMap::new(), skin_red: None, skin_blu: None, image: None, bodygroups: BTreeMap::new(), held_body: None, held_groups: BTreeMap::new(), no_smoke: false, extra_models: None, banner: None };
    if styles.is_empty() && class == "tf_weapon_breakable_sign" {
        styles = vec![ItemStyle { held_body: Some(0), ..plain("Whole") }, ItemStyle { held_body: Some(1), ..plain("Broken") }];
    }
    // a food the Heavy eats: whole, or bitten (its `bites` body group, CTFLunchBox::SwitchBodyGroups once it is eaten from)
    if styles.is_empty() && class == "tf_weapon_lunchbox" {
        styles = vec![plain("Whole"), ItemStyle { held_groups: BTreeMap::from([("bites".to_string(), 1)]), ..plain("Bitten") }];
    }
    // a banner: put away, or its flag up over the Soldier's back as when it is blown (C_TFBuffBanner: the model of its buff type,
    // BannerModels, at bip_spine_3, playing its idle); the B.A.S.E. Jumper: closed, or open (c_paratrooper_pack_open.mdl and the
    // parachute over it, deploy_idle: CTFParachute while TF_COND_PARACHUTE_ACTIVE)
    if styles.is_empty() && class == "tf_weapon_buff_item" {
        let model = match attribute_number(nodes, "mod soldier buff type").map(|v| v as i64) {
            Some(1) => Some("models/weapons/c_models/c_buffbanner/c_buffbanner.mdl"),
            Some(2) => Some("models/workshop/weapons/c_models/c_battalion_buffbanner/c_battalion_buffbanner.mdl"),
            Some(3) => Some("models/workshop_partner/weapons/c_models/c_shogun_warbanner/c_shogun_warbanner.mdl"),
            _ => None,
        };
        if let Some(model) = model {
            styles = vec![plain("Flag down"), ItemStyle { banner: Some(StyleBanner { model: model.to_string(), sequence: "idle".to_string() }), ..plain("Flag up") }];
        }
    }
    if styles.is_empty() && class == "tf_weapon_parachute" {
        let dir = "models/workshop/weapons/c_models/c_paratooper_pack";
        styles = vec![plain("Closed"), ItemStyle {
            extra_models: Some(vec![format!("{dir}/c_paratrooper_pack_open.mdl")]),
            banner: Some(StyleBanner { model: format!("{dir}/c_paratrooper_parachute.mdl"), sequence: "deploy_idle".to_string() }),
            ..plain("Parachute open")
        }];
    }
    // the Ullapool Caber: whole, or once it has gone off (CTFStickBomb's world model then c_caber_exploded.mdl)
    if styles.is_empty() && class == "tf_weapon_stickbomb" {
        styles = vec![plain("Intact"), ItemStyle { model: Some("models/workshop/weapons/c_models/c_caber/c_caber_exploded.mdl".to_string()), ..plain("Detonated") }];
    }
    if styles.is_empty() && model.ends_with("mvm_loot/all_class/mvm_flask_generic.mdl") {
        styles = [("Empty", "generic"), ("Critical Hits", "krit"), ("Ubercharge", "uber"), ("Refill Ammo", "ammo"), ("Building Upgrade", "build"), ("Teleport to Spawn", "tele")]
            .into_iter()
            .map(|(name, kind)| ItemStyle { model: Some(format!("models/player/items/mvm_loot/all_class/mvm_flask_{kind}.mdl")), ..plain(name) })
            .collect();
    }
    // the other canteens: their two skins are two of its looks (an imported item has two skins at most: they stand for its styles)
    if styles.is_empty() && class == "tf_powerup_bottle" && !model.is_empty() {
        styles = canteen_styles();
    }
    if class == "tf_wearable_campaign_item" && styles.len() == 4 && styles.iter().all(|s| s.name.is_empty()) {
        for (s, name) in styles.iter_mut().zip(["Default", "Bronze", "Silver", "Gold"]) { s.name = name.to_string(); }
    }
    styles
}

/// A canteen's two looks: its skin 0 (used up) and its skin 1 (charged), whatever the team.
fn canteen_styles() -> Vec<ItemStyle> {
    ["Default", "Charged"]
        .into_iter()
        .enumerate()
        .map(|(k, name)| ItemStyle { name: name.to_string(), model: None, per_class: BTreeMap::new(), skin_red: Some(k as i32), skin_blu: Some(k as i32), image: None, bodygroups: BTreeMap::new(), held_body: None, held_groups: BTreeMap::new(), no_smoke: false, extra_models: None, banner: None })
        .collect()
}

/// An item's skin for a team (CEconItemView::GetSkin): its `visuals_red` / `visuals_blu` block's `skin`, else its `visuals` one.
fn team_skin(nodes: &[Node], team_block: &str) -> Option<i32> {
    let skin = |b: &str| get_block(nodes, b).and_then(|v| get_str(v, "skin")).and_then(|s| s.trim().parse::<i32>().ok());
    skin(team_block).or_else(|| skin("visuals"))
}

/// `class -> value` of a block like `custom_taunt_prop_per_class`, values mapped by `f`.
fn class_map(block: Option<&[Node]>, f: impl Fn(&str) -> String) -> BTreeMap<String, String> {
    class_lists(block).into_iter().filter_map(|(c, v)| Some((c, f(v.first()?)))).filter(|(_, v)| !v.is_empty()).collect()
}

/// A per-class block whose class can name several (InitPerClassStringVectorArray: the Pyro's two Director's Vision scenes, under
/// "1" and "2"), each class's in order.
fn class_lists(block: Option<&[Node]>) -> BTreeMap<String, Vec<String>> {
    block
        .map(|b| {
            b.iter()
                .filter_map(|n| {
                    let values: Vec<String> = match n.block() {
                        Some(list) => list.iter().filter_map(|v| v.as_str()).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).collect(),
                        None => n.as_str().map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).into_iter().collect(),
                    };
                    (!values.is_empty()).then(|| (n.key.to_ascii_lowercase(), values))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// A scene path (`scenes/player/sniper/low/taunt_x.vcd`) reduced to its file name without extension.
fn scene_name(path: &str) -> String {
    let file = path.rsplit(['/', '\\']).next().unwrap_or(path);
    file.strip_suffix(".vcd").unwrap_or(file).to_string()
}

/// A taunt: its per-class scenes (the animations) and, when it has one, its prop: `taunt/custom_taunt_prop_per_class` models become the
/// item's per-class models. Taunts without a prop (most of them) are only an animation, usable by the classes the scenes name.
fn taunt_item(item: &mut Item, nodes: &[Node]) -> bool {
    let Some(taunt) = get_block(nodes, "taunt") else { return false };
    let props = class_map(get_block(taunt, "custom_taunt_prop_per_class"), |p| p.replace('\\', "/"));
    let scenes = class_map(get_block(taunt, "custom_taunt_scene_per_class"), scene_name);
    if props.is_empty() && scenes.is_empty() {
        return false;
    }
    item.taunt_scenes = scenes;
    item.taunt_scene_paths = class_map(get_block(taunt, "custom_taunt_scene_per_class"), |p| p.replace('\\', "/").to_ascii_lowercase());
    // (a class with more than one: the game plays one of them at random each time, CTFPlayer::PlayTauntSceneFromItem)
    item.taunt_scene_variants = class_lists(get_block(taunt, "custom_taunt_scene_per_class"))
        .into_iter()
        .filter(|(_, v)| v.len() > 1)
        .map(|(c, v)| (c, v.iter().map(|p| p.replace('\\', "/").to_ascii_lowercase()).collect()))
        .collect();
    item.taunt_prop_scenes = class_map(get_block(taunt, "custom_taunt_prop_scene_per_class"), scene_name);
    let path = |p: &str| p.replace('\\', "/").to_ascii_lowercase();
    item.taunt_outro_paths = class_map(get_block(taunt, "custom_taunt_outro_scene_per_class"), path);
    let attack = get_block(taunt, "custom_taunt_input_remap").and_then(|b| get_block(b, "IN_ATTACK")).and_then(|b| get_block(b, "pressed"));
    item.taunt_attack_paths = class_map(attack, path);
    item.taunt_move = taunt_move(nodes);
    item.taunt_remaps = get_block(taunt, "custom_taunt_input_remap")
        .map(|b| {
            b.iter()
                .filter_map(|n| {
                    let block = n.block()?;
                    Some(TauntRemap { button: n.key.to_ascii_uppercase(), pressed: class_map(get_block(block, "pressed"), path), released: class_map(get_block(block, "released"), path) })
                })
                .collect()
        })
        .unwrap_or_default();
    item.taunt_prop_scene_paths = class_map(get_block(taunt, "custom_taunt_prop_scene_per_class"), path);
    item.taunt_long = attribute_text(nodes, "enable_misc2_holdtaunt").and_then(|v| v.parse::<f32>().ok()).is_some_and(|v| v != 0.0);
    item.taunt_min_time = get_str(taunt, "min_taunt_time").and_then(|v| v.parse().ok()).unwrap_or(2.0);
    if item.classes.is_empty() {
        item.classes = item.taunt_scenes.keys().chain(props.keys()).cloned().collect();
        item.classes.sort();
        item.classes.dedup();
    }
    if !props.is_empty() {
        item.per_class = props;
        item.model = None;
    }
    true
}

/// A button a taunt remaps (`IN_ATTACK`, `IN_ATTACK2`, `IN_FORWARD`): class -> the scene it plays pressed (and held), and released.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct TauntRemap {
    pub button: String,
    pub pressed: BTreeMap<String, String>,
    pub released: BTreeMap<String, String>,
}

/// The movement of a moving taunt (its `taunt move speed` and the attributes that go with it; CTFGameMovement while taunting).
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct TauntMove {
    /// Units per second forward (or back).
    pub speed: f32,
    /// Degrees per second the player turns (the strafe keys turn him).
    pub turn: f32,
    /// Seconds to reach full speed, and full turning speed (0: at once).
    pub move_accel: f32,
    pub turn_accel: f32,
    /// The player always moves forward (the Rocket Jockey): the keys only turn him.
    pub forward: bool,
}

/// The [`TauntMove`] of a taunt's attributes: none without a move or a turn speed.
fn taunt_move(nodes: &[Node]) -> Option<TauntMove> {
    let num = |c: &str| attribute_text(nodes, c).and_then(|v| v.parse::<f32>().ok()).unwrap_or(0.0);
    let m = TauntMove {
        speed: num("taunt_move_speed"),
        turn: num("taunt_turn_speed"),
        move_accel: num("taunt_move_acceleration_time"),
        turn_accel: num("taunt_turn_acceleration_time"),
        forward: num("taunt_force_move_forward") != 0.0,
    };
    (m.speed > 0.0 || m.turn > 0.0).then_some(m)
}

fn build_item(id: u32, nodes: &[Node], names: &HashMap<String, String>) -> Item {
    let name = get_str(nodes, "name").unwrap_or("").to_string();
    let display_name = get_str(nodes, "item_name")
        .and_then(|t| names.get(&t.trim_start_matches('#').to_ascii_lowercase()))
        .cloned()
        .unwrap_or_else(|| name.clone());

    let mut per_class = BTreeMap::new();
    if let Some(b) = get_block(nodes, "model_player_per_class") {
        for n in b {
            if let Some(p) = n.as_str() {
                per_class.insert(n.key.to_ascii_lowercase(), p.replace('\\', "/"));
            }
        }
    }

    expand_basename(&mut per_class);

    let mut bodygroups = BTreeMap::new();
    if let Some(visuals) = get_block(nodes, "visuals") {
        for section in ["player_bodygroups", "additional_hidden_bodygroups"] {
            if let Some(b) = get_block(visuals, section) {
                for n in b {
                    if let Some(v) = n.as_str().and_then(|v| v.trim().parse::<i32>().ok()) {
                        bodygroups.insert(n.key.to_ascii_lowercase(), v);
                    }
                }
            }
        }
    }

    // the Hot Hand (tf_weapon_slap) takes the Pyro's own right glove off: his model's righthand bodygroup, state 1 being empty
    if get_str(nodes, "item_class").is_some_and(|c| c.trim().eq_ignore_ascii_case("tf_weapon_slap")) {
        bodygroups.entry("righthand".to_string()).or_insert(1);
    }

    let mut equip_regions = Vec::new();
    if let Some(r) = get_str(nodes, "equip_region") {
        equip_regions.push(r.to_ascii_lowercase());
    }
    equip_regions.extend(string_keys(get_block(nodes, "equip_regions")));

    Item {
        id,
        name,
        display_name,
        item_class: get_str(nodes, "item_class").unwrap_or("").to_string(),
        slot: get_str(nodes, "item_slot").unwrap_or("").to_string(),
        classes: string_keys(get_block(nodes, "used_by_classes")),
        class_slots: get_block(nodes, "used_by_classes")
            .map(|b| b.iter().filter_map(|n| n.as_str().map(|v| (n.key.to_ascii_lowercase(), v.trim().to_ascii_lowercase()))).filter(|(_, v)| !v.is_empty() && v != "1").collect())
            .unwrap_or_default(),
        // CTFWeaponBase::GetWorldModel: a weapon's model_world is what is seen in third person (the Hot Hand's w_slapping_glove: its
        // model_player, c_slapping_glove, is the first-person rig), else model_player
        model: get_str(nodes, "model_world")
            .or_else(|| get_str(nodes, "model_player"))
            .map(str::trim)
            .filter(|m| !m.is_empty())
            .map(|m| m.replace('\\', "/")),
        vm_model: get_str(nodes, "model_world").filter(|w| !w.trim().is_empty()).and_then(|_| get_str(nodes, "model_player")).map(str::trim).filter(|m| !m.is_empty()).map(|m| m.replace('\\', "/")),
        per_class,
        image: get_str(nodes, "image_inventory").map(str::to_string),
        bodygroups,
        wm_bodygroup: get_block(nodes, "visuals").and_then(|v| {
            let part = get_str(v, "wm_bodygroup_override")?.trim().parse::<i32>().ok()?;
            let state = get_str(v, "wm_bodygroup_state_override")?.trim().parse::<i32>().ok()?;
            (part >= 0 && state >= 0).then_some([part, state])
        }),
        skin_red: team_skin(nodes, "visuals_red"),
        skin_blu: team_skin(nodes, "visuals_blu"),
        equip_regions,
        type_token: get_str(nodes, "item_type_name").unwrap_or("").trim_start_matches('#').to_ascii_lowercase(),
        type_name: localized(nodes, "item_type_name", names),
        description: localized(nodes, "item_description", names),
        min_level: get_str(nodes, "min_ilevel").and_then(|v| v.trim().parse().ok()).unwrap_or(0),
        max_level: get_str(nodes, "max_ilevel").and_then(|v| v.trim().parse().ok()).unwrap_or(0),
        prefabs: Vec::new(),
        taunt_scenes: BTreeMap::new(),
        taunt_scene_variants: BTreeMap::new(),
        taunt_variant_sequences: BTreeMap::new(),
        taunt_prop_scenes: BTreeMap::new(),
        taunt_scene_paths: BTreeMap::new(),
        taunt_attack: attribute_text(nodes, "taunt_attack_name").map(|a| a.to_ascii_uppercase()).unwrap_or_default(),
        taunt_attack_time: attribute_text(nodes, "taunt_attack_time").and_then(|t| t.parse().ok()).unwrap_or(0.0),
        taunt_weapon_slot: attribute_text(nodes, "taunt_force_weapon_slot").map(|s| s.to_ascii_lowercase()).unwrap_or_default(),
        taunt_outro_paths: BTreeMap::new(),
        taunt_attack_paths: BTreeMap::new(),
        taunt_move: None,
        taunt_prop_scene_paths: BTreeMap::new(),
        taunt_remaps: Vec::new(),
        taunt_long: false,
        taunt_min_time: 2.0,
        taunt_sounds: item_sounds(nodes),
        taunt_activity: get_block(nodes, "visuals")
            .and_then(|v| get_block(v, "playback_activity"))
            .and_then(|b| get_str(b, "start_taunting"))
            .map(|a| a.trim().to_ascii_uppercase())
            .unwrap_or_default(),
        build_activity: get_block(nodes, "visuals")
            .and_then(|v| get_block(v, "playback_activity"))
            .and_then(|b| get_str(b, "start_building"))
            .map(|a| a.trim().to_ascii_uppercase())
            .unwrap_or_default(),
        workshop: false,
        added: 0,
        zip: String::new(),
        released: get_str(nodes, "first_sale_date").map(|d| d.trim().to_string()).unwrap_or_default(),
        extra_models: extra_models(nodes),
        vm_extra_models: vm_extra_models(nodes),
        stowed_model: get_str(nodes, "extra_wearable").filter(|m| !m.is_empty() && get_str(nodes, "extra_wearable_vm").is_none_or(|v| v.trim().is_empty())).map(|m| m.trim().replace('\\', "/")),
        festive_models: festive_models(nodes),
        stat_clock_scale: attribute_number(nodes, "weapon_stattrak_module_scale").map(|s| s as f32).filter(|s| *s > 0.0),
        canteen: get_str(nodes, "item_class") == Some("tf_powerup_bottle"),
        noise_sounds: noise_sounds(nodes),
        noise_particle: if noise_sounds(nodes).is_empty() { None } else { get_block(nodes, "visuals").and_then(|v| get_str(v, "particle_effect")).map(str::trim).filter(|p| !p.is_empty()).map(str::to_string) },
        // (a badge's level is on each one owned, not its definition: a duck-upgradable item is a badge that has one)
        noise_delay: if attribute_number(nodes, "duck badge level").is_some() || get_block(nodes, "capabilities").and_then(|c| get_str(c, "duck_upgradable")).is_some_and(|v| v.trim() == "1") { 5.0 } else { 1.0 },
        vision_model: get_str(nodes, "model_vision_filtered").map(|m| m.trim().replace('\\', "/")).filter(|m| !m.is_empty()),
        halloween: get_str(nodes, "holiday_restriction").is_some_and(|h| h.trim().to_ascii_lowercase().starts_with("halloween")),
        events: match get_str(nodes, "holiday_restriction").map(|h| h.trim().to_ascii_lowercase()).as_deref() {
            Some(h) if h.starts_with("halloween") => vec!["halloween".to_string()],
            Some("christmas") => vec!["smissmas".to_string()],
            Some("birthday") => vec!["birthday".to_string()],
            _ => Vec::new(),
        },
        drops: get_str(nodes, "drop_type").is_some_and(|d| d.trim().eq_ignore_ascii_case("drop")),
        grade: get_str(nodes, "item_rarity").map(|r| r.trim().to_ascii_lowercase()).filter(|r| GRADE_KEYS.contains(&r.as_str())),
        pyroland: get_str(nodes, "vision_filter_flags").and_then(|v| v.trim().parse::<i64>().ok()).is_some_and(|f| f & 1 != 0)
            // (or the attribute that says so: "pyrovision only", the Rainblower's; the goggles' is "pyrovision opt in")
            || ["attributes", "static_attrs"].iter().filter_map(|b| get_block(nodes, b)).flatten().any(|n| {
                n.key.eq_ignore_ascii_case("pyrovision only DISPLAY ONLY") || n.block().and_then(|b| get_str(b, "attribute_class")).is_some_and(|c| c.eq_ignore_ascii_case("pyrovision_only_display"))
            }),
        pose_params: get_block(nodes, "visuals")
            .and_then(|v| get_block(v, "player_poseparam"))
            .map(|b| b.iter().filter_map(|n| Some((n.key.to_ascii_lowercase(), n.as_str()?.trim().parse::<f32>().ok()?))).collect())
            .unwrap_or_default(),
        anim_slot: get_str(nodes, "anim_slot").map(|s| s.trim().to_ascii_uppercase()).unwrap_or_default(),
        particle_suffix: get_str(nodes, "particle_suffix").map(|s| s.trim().to_ascii_lowercase()).unwrap_or_default(),
        base_item: get_str(nodes, "baseitem").is_some_and(|s| s.trim() == "1"),
        styles: extra_styles(nodes, parse_styles(nodes, names)),
        stats: String::new(),
        reskin: false,
        quality: get_str(nodes, "item_quality").map(str::to_ascii_lowercase).unwrap_or_else(|| "unique".to_string()),
        skin_override: has_attribute_class(nodes, "player_skin_override"),
        material_override: get_block(nodes, "visuals")
            .and_then(|v| get_str(v, "material_override"))
            .map(|m| m.trim().replace('\\', "/"))
            .filter(|m| !m.is_empty()),
        particles: item_particles(nodes),
        footsteps: attribute_number(nodes, "override footstep sound set").map_or(0, |v| v as i32),
        jingle: attribute_number(nodes, "add jingle to footsteps").map_or(0, |v| v as i32),
        paintable: get_block(nodes, "capabilities").and_then(|c| get_str(c, "paintable")).is_some_and(|v| v.trim() != "0"),
    }
}

/// The particle effects an item always shows (see [`ItemParticle`]).
fn item_particles(nodes: &[Node]) -> Vec<ItemParticle> {
    let mut out = Vec::new();
    for attribute in ["attach particle effect static", "attach particle effect"] {
        if let Some(id) = attribute_number(nodes, attribute).map(|v| v as u32).filter(|v| *v > 0) {
            out.push(ItemParticle { effect: Some(id), system: None, attachment: None });
        }
    }
    if let Some(systems) = get_block(nodes, "visuals").and_then(|v| get_block(v, "attached_particlesystems")) {
        for n in systems {
            let Some(b) = n.block() else { continue };
            let Some(system) = get_str(b, "system").map(|s| s.trim()).filter(|s| !s.is_empty()) else { continue };
            out.push(ItemParticle { effect: None, system: Some(system.to_string()), attachment: get_str(b, "attachment").map(|a| a.trim().to_string()).filter(|a| !a.is_empty()) });
        }
    }
    out
}

/// The value of an attribute of an item's `attributes` / `static_attrs` block, found by its `attribute_class`, trimmed (none when empty).
fn attribute_text(nodes: &[Node], class: &str) -> Option<String> {
    // (every such block: an item can have two `attributes` blocks, the Russian Rubdown's hold-taunt one and its forced weapon slot's)
    nodes
        .iter()
        .filter(|n| n.key.eq_ignore_ascii_case("attributes") || n.key.eq_ignore_ascii_case("static_attrs"))
        .filter_map(Node::block)
        .flatten()
        .find_map(|n| match &n.value {
        Value::Block(b) if get_str(b, "attribute_class").is_some_and(|c| c.trim().eq_ignore_ascii_case(class)) => {
            get_str(b, "value").map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
        }
        _ => None,
    })
}

/// The sounds an item plays while its wearer taunts (see [`ItemSound`]).
fn item_sounds(nodes: &[Node]) -> Vec<ItemSound> {
    let offset = |class: &str| attribute_text(nodes, class).and_then(|t| t.parse::<f32>().ok()).unwrap_or(0.0);
    let mut out = Vec::new();
    if let Some(name) = attribute_text(nodes, "taunt_success_sound") {
        out.push(ItemSound { name, offset: offset("taunt_success_sound_offset"), looping: false });
    }
    if let Some(name) = attribute_text(nodes, "taunt_success_sound_loop") {
        out.push(ItemSound { name, offset: offset("taunt_success_sound_loop_offset"), looping: true });
    }
    if let Some(name) = attribute_text(nodes, "cosmetic_taunt_sound") {
        out.push(ItemSound { name, offset: 0.0, looping: false });
    }
    out
}

/// The text of a localized field (`item_type_name`, `item_description`): the install's text for its `#token`, or the field itself when it is
/// not a token; empty when neither.
fn localized(nodes: &[Node], field: &str, names: &HashMap<String, String>) -> String {
    let Some(t) = get_str(nodes, field).map(str::trim).filter(|t| !t.is_empty()) else { return String::new() };
    match t.strip_prefix('#') {
        Some(key) => names.get(&key.to_ascii_lowercase()).cloned().unwrap_or_default(),
        None => t.to_string(),
    }
}

/// A noise maker's sounds: its visuals' `custom_sound0`, `custom_sound1`, ... (only when it is one: enable_misc2_noisemaker).
fn noise_sounds(nodes: &[Node]) -> Vec<String> {
    if !has_attribute_class(nodes, "enable_misc2_noisemaker") { return Vec::new(); }
    let Some(visuals) = get_block(nodes, "visuals") else { return Vec::new() };
    (0..10).filter_map(|i| get_str(visuals, &format!("custom_sound{i}")).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)).collect()
}

/// Whether an item's `attributes` / `static_attrs` block has an attribute of this class that is not zero.
fn has_attribute_class(nodes: &[Node], class: &str) -> bool {
    ["attributes", "static_attrs"].iter().filter_map(|block| get_block(nodes, block)).flatten().any(|n| match &n.value {
        Value::Block(b) => get_str(b, "attribute_class").is_some_and(|c| c.eq_ignore_ascii_case(class)) && get_str(b, "value").map_or(true, |v| v.trim() != "0"),
        Value::Str(_) => false,
    })
}

/// Reads a numeric attribute from an item's `attributes` / `static_attrs` block (written as a value, or a block with a `value`).
fn attribute_number(nodes: &[Node], attribute: &str) -> Option<f64> {
    for block in ["attributes", "static_attrs"] {
        let Some(node) = get_block(nodes, block).and_then(|b| find(b, attribute)) else { continue };
        let text = match &node.value {
            Value::Str(v) => Some(v.as_str()),
            Value::Block(b) => get_str(b, "value"),
        };
        if let Some(v) = text.and_then(|t| t.trim().parse::<f64>().ok()) {
            return Some(v);
        }
    }
    None
}

/// Reads the packed RGB of a tint attribute from an item's `attributes` / `static_attrs` block.
fn tint_value(nodes: &[Node], attribute: &str) -> Option<u32> {
    attribute_number(nodes, attribute).map(|v| v as u32 & 0x00ff_ffff)
}

fn build_paint(id: u32, nodes: &[Node], names: &HashMap<String, String>) -> Option<Paint> {
    let is_paint_can = get_block(nodes, "tool").and_then(|t| get_str(t, "type")).is_some_and(|t| t == "paint_can");
    if !is_paint_can {
        return None;
    }
    let rgb = tint_value(nodes, "set item tint RGB")?;
    let name = get_str(nodes, "name").unwrap_or("").to_string();
    let display_name = get_str(nodes, "item_name")
        .and_then(|t| names.get(&t.trim_start_matches('#').to_ascii_lowercase()))
        .cloned()
        .unwrap_or_else(|| name.clone());
    Some(Paint { id, name, display_name, rgb, rgb2: tint_value(nodes, "set item tint RGB 2") })
}

/// Decodes a Source text resource: UTF-16LE with BOM (the localization files) or UTF-8.
pub fn decode_text(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xff, 0xfe]) {
        let units: Vec<u16> = bytes[2..].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes)).into_owned()
    }
}

/// Localization tokens (lowercased keys) from `resource/tf_english.txt`.
pub fn load_english(vpk: &VpkSet) -> HashMap<String, String> {
    let Ok(bytes) = vpk.read("resource/tf_english.txt") else { return HashMap::new() };
    let Ok(nodes) = kv::parse(&decode_text(&bytes)) else { return HashMap::new() };
    let tokens = nodes
        .iter()
        .find(|n| n.key.eq_ignore_ascii_case("lang"))
        .and_then(Node::block)
        .and_then(|b| get_block(b, "Tokens"));
    tokens
        .map(|t| t.iter().filter_map(|n| n.as_str().map(|v| (n.key.to_ascii_lowercase(), v.to_string()))).collect())
        .unwrap_or_default()
}

/// Things the viewer can put in a hand: primary / secondary / melee items (not wearables) whose model is a
/// `models/weapons/c_models` one (the bonemerged third-person models), and the utility items (PDAs, sappers, the
/// toolbox, the disguise kit: slots `pda`, `pda2` and `building`), whose third-person model may also be a
/// `w_models` one. Both kinds have a `weapon_bone` root; viewmodel-only items (`v_models`) are skipped.
fn is_held_weapon(item: &Item) -> bool {
    // Stock fists use the Heavy's own hands, without a separate world model.
    if item.base_item && item.item_class == "tf_weapon_fists" { return true; }
    // The Gunslinger is the Engineer's own arm (its player_bodygroups rightarm), with no model of its own either.
    if item.item_class == "tf_weapon_robot_arm" { return true; }
    if item.item_class.starts_with("tf_wearable") {
        return false;
    }
    // (the B.A.S.E. Jumper is no model of its own: its pack, its extra_wearable, is all there is of it)
    if item.item_class == "tf_weapon_parachute" { return !item.extra_models.is_empty(); }
    let has = |needle: &str| item.model.iter().chain(item.per_class.values()).any(|m| m.to_ascii_lowercase().contains(needle));
    match item.slot.as_str() {
        "primary" | "secondary" | "melee" => has("weapons/c_models/"),
        // the action items that are held: the Grappling Hook, the PASS Time JACK
        "action" => (item.item_class == "tf_weapon_grapplinghook" && has("weapons/c_models/")) || (item.item_class == "tf_weapon_passtime_gun" && has("passtime/")),
        "pda" | "pda2" | "building" => has("weapons/c_models/") || has("weapons/w_models/"),
        _ => false,
    }
}

/// The action items listed: the canteens, the Secret Diary, the ConTracker and the Duck Badge (not the noise makers, the gifts, the
/// packages, which are action items with no model).
fn is_action_kept(item: &Item) -> bool {
    match item.item_class.as_str() {
        "tf_powerup_bottle" | "tf_wearable_campaign_item" => true,
        "tf_weapon_spellbook" => item.name == "Secret Diary",
        // (and every noise maker: the Halloween ones, the charity bells, the Vuvuzela... used with the action key, CTFPlayer::DoNoiseMaker)
        _ => item.name == "Duck Badge" || !item.noise_sounds.is_empty(),
    }
}

/// The second listing of a cosmetic the schema keeps under another number to give it away (`Promo Fear Monger`, `Promo The Firefly`,
/// `Autogrant Pyrovision Goggles`): the same item, left out when the one it copies is listed (the same model, for the same classes).
fn is_promo_copy(item: &Item) -> bool {
    item.name.starts_with("Promo ") || item.name.starts_with("Autogrant ")
}

fn drop_promo_copies(items: &mut Vec<Item>) {
    let copies: Vec<bool> = items
        .iter()
        .map(|w| is_promo_copy(w) && items.iter().any(|v| v.id != w.id && !is_promo_copy(v) && v.model == w.model && v.per_class == w.per_class && v.classes == w.classes))
        .collect();
    let mut i = 0;
    items.retain(|_| {
        i += 1;
        !copies[i - 1]
    });
}

/// The Poker Night items listed once: the game has them again as their reissues ("Poker Visor 2026", "Iron Curtain 2026", ...) and
/// the Lugermorph three times (TTG Max Pistol, its Poker Night copy, that copy's 2026 one), each the same model under the same name:
/// one of their `ttg_*` / `iron_curtain` prefabs that an earlier item of the same model is the start of the name of goes.
fn drop_poker_night_copies(items: &mut Vec<Item>) {
    let poker = |w: &Item| w.prefabs.iter().any(|p| p.starts_with("ttg_") || p == "iron_curtain");
    let copies: Vec<bool> = items
        .iter()
        .map(|w| poker(w) && items.iter().any(|v| v.id < w.id && v.model == w.model && w.name.starts_with(&v.name)))
        .collect();
    let mut i = 0;
    items.retain(|_| {
        i += 1;
        !copies[i - 1]
    });
}

/// An item picture shipped with the program (the frontend's `src/assets/<name>.png`) in place of one of the game's.
pub const BUILTIN_ICON: &str = "builtin:";

/// The number added to a cosmetic's own for its Pyroland look listed besides it (see `add_pyroland_looks`).
pub const PYROLAND_LOOK: u32 = 0x4000_0000;

/// The cosmetics that turn into something else in Pyroland (the Jingle Belt, A Whiff of the Old Brimstone, the Captain's Cocktails: a
/// baby bottle) get that look listed besides them as an item of its own ("Jingle Belt (Pyroland)"), marked as seen only in Pyroland.
fn add_pyroland_looks(items: &mut Vec<Item>) {
    let looks: Vec<Item> = items
        .iter()
        .filter_map(|i| {
            let model = i.vision_model.clone()?;
            Some(Item {
                id: i.id + PYROLAND_LOOK,
                name: format!("{} (Pyroland)", i.name),
                display_name: format!("{} (Pyroland)", i.display_name),
                model: Some(model),
                per_class: BTreeMap::new(),
                styles: Vec::new(),
                pyroland: true,
                vision_model: None,
                // (its own picture, the baby bottles, shipped with the program: the game has none)
                image: Some(format!("{}baby_bottles", crate::items::BUILTIN_ICON)),
                ..i.clone()
            })
        })
        .collect();
    items.extend(looks);
}

/// A weapon's class and the attributes it shows, `name=value` sorted (`Item::stats`).
fn weapon_stats(item_class: &str, nodes: &[Node], hidden: &std::collections::HashSet<String>) -> String {
    let mut stats: Vec<String> = Vec::new();
    for block in ["attributes", "static_attrs"] {
        for n in get_block(nodes, block).unwrap_or(&[]) {
            let name = n.key.to_ascii_lowercase();
            // (and what only changes a look: the gold of the Golden Wrench and the Saxxy's kills, a Festive weapon's projectile model, the
            // Apoco-Fists' gibs, Pyroland's own weapons)
            if hidden.contains(&name) || matches!(name.as_str(), "turn to gold" | "override projectile type" | "crit kill will gib"
                | "pyrovision only display only" | "pyrovision opt in display only" | "vision opt in flags") { continue; }
            let value = n.as_str().map(str::to_string).or_else(|| n.block().and_then(|b| get_str(b, "value")).map(str::to_string)).unwrap_or_default();
            let mut value = value.trim().to_string();
            // (a lunchbox's kind: the Fishcake is the Dalokohs Bar, but for the plate it drops; the Festive and Robo Sandviches the Sandvich
            // (tf_weapon_lunchbox.cpp, lunchbox_weapontypes_t))
            if name == "lunchbox adds maxhealth bonus" || name == "set_weapon_mode" && item_class == "tf_weapon_lunchbox" {
                value = match value.as_str() { "7" => "1", "3" | "4" => "0", v => v }.to_string();
            }
            stats.push(format!("{name}={value}"));
        }
    }
    stats.sort();
    // (the Spy's sappers: the stock one is listed as the builder he carries it in)
    let item_class = if item_class == "tf_weapon_sapper" { "tf_weapon_builder" } else { item_class };
    format!("{item_class}|{}", stats.join(";"))
}

/// Marks the reskins (`Item::reskin`): a weapon that is not stock whose stats a stock weapon or an older one has for a class and slot it is
/// for too, and the all-class melees with no stats of their own (`saxxy`, every class's stock melee).
fn mark_reskins(weapons: &mut [Item]) {
    let shares = |a: &Item, b: &Item| {
        let classes: Vec<&String> = if a.classes.is_empty() { b.classes.iter().collect() } else { a.classes.iter().collect() };
        classes.iter().any(|c| b.usable_by(c) && a.usable_by(c) && a.slot_for(c) == b.slot_for(c))
    };
    let marks: Vec<bool> = weapons.iter().map(|w| {
        if w.base_item { return false; }
        if w.id >= AUSTRALIUM && w.id < PYROLAND_LOOK { return true; }
        if w.item_class == "saxxy" && w.stats == "saxxy|" { return true; }
        weapons.iter().any(|o| o.id != w.id && o.stats == w.stats && (o.base_item || o.id < w.id) && o.id < AUSTRALIUM && shares(w, o))
    }).collect();
    for (w, m) in weapons.iter_mut().zip(marks) { w.reskin = m; }
}

/// The number added to a weapon's own for its Australium listed besides it (see `split_australiums`).
pub const AUSTRALIUM: u32 = 0x2000_0000;

/// The number added to the PASS Time JACK's own for its Halloween ball listed besides it (see `add_halloween_jack`).
pub const HALLOWEEN_LOOK: u32 = 0x1000_0000;

/// The definition an item listed here stands for in the schema: an Australium's, a Pyroland look's or a Halloween look's weapon or cosmetic.
pub fn schema_id(id: u32) -> u32 {
    if id >= PYROLAND_LOOK { id - PYROLAND_LOOK } else if id >= AUSTRALIUM { id - AUSTRALIUM } else if id >= HALLOWEEN_LOOK { id - HALLOWEEN_LOOK } else { id }
}

/// The PASS Time JACK as it is during Halloween (CPasstimeGun::GetWorldModel: `passtime_ball_halloween.mdl` while the holiday is on),
/// listed besides it as an item of its own ("PASS Time JACK (Halloween)"), marked Halloween-restricted, with its own picture.
fn add_halloween_jack(weapons: &mut Vec<Item>) {
    let Some(jack) = weapons.iter().find(|w| w.item_class == "tf_weapon_passtime_gun" && w.id < HALLOWEEN_LOOK) else { return };
    weapons.push(Item {
        id: jack.id + HALLOWEEN_LOOK,
        name: format!("{} (Halloween)", jack.name),
        display_name: format!("{} (Halloween)", jack.display_name),
        model: Some("models/passtime/ball/passtime_ball_halloween.mdl".to_string()),
        per_class: BTreeMap::new(),
        styles: Vec::new(),
        halloween: true,
        image: Some(format!("{BUILTIN_ICON}passtime_jack_halloween")),
        ..jack.clone()
    });
}

/// An Australium weapon is its weapon with the style the `make_australium` recipe gives it (`item style override` 1: the gold skins,
/// `backpack/weapons/w_models/w_stickybomb_launcher_gold`), not a look of it to pick (its style is `selectable 0`): it is listed as an
/// item of its own ("Australium Stickybomb Launcher") and the style is taken off the weapon.
fn split_australiums(weapons: &mut Vec<Item>) {
    // (the gold picture of the weapon's own model: the Headtaker, the Nine Iron and the Festive weapons have the Eyelander's, the
    // SMG's from the prefab they share, and have no Australium in the game)
    let stem = |p: &str| { let p = p.to_ascii_lowercase(); let n = p.rsplit('/').next().unwrap_or("").trim_end_matches(".mdl").to_string(); n.strip_prefix("c_").or(n.strip_prefix("w_")).unwrap_or(&n).to_string() };
    let mut extra = Vec::new();
    for w in weapons.iter_mut() {
        if w.name.to_ascii_lowercase().contains("festive") { continue; }
        let Some(own) = w.model.as_deref().map(stem) else { continue };
        let gold = |s: &ItemStyle| s.image.as_deref().is_some_and(|i| i.to_ascii_lowercase().contains("/weapons/") && stem(i) == format!("{own}_gold"));
        let Some(k) = w.styles.iter().position(gold) else { continue };
        let style = w.styles.remove(k);
        // (the weapon's other styles stay its own; one left alone is no choice)
        if w.styles.len() == 1 { w.styles.clear(); }
        let mut bodygroups = w.bodygroups.clone();
        bodygroups.extend(style.bodygroups.clone());
        extra.push(Item {
            id: w.id + AUSTRALIUM,
            base_item: false,
            name: format!("Australium {}", w.name),
            // ("Australium Blutsauger", as the game names it: without the definition's "The")
            display_name: format!("Australium {}", w.display_name.strip_prefix("The ").unwrap_or(&w.display_name)),
            model: style.model.clone().or_else(|| w.model.clone()),
            per_class: if style.per_class.is_empty() { w.per_class.clone() } else { style.per_class.clone() },
            skin_red: style.skin_red.or(w.skin_red),
            skin_blu: style.skin_blu.or(w.skin_blu),
            image: style.image.clone(),
            bodygroups,
            styles: Vec::new(),
            quality: "strange".to_string(),
            ..w.clone()
        });
    }
    weapons.extend(extra);
}

/// Removes the duplicate entries from the weapon list. The schema carries a stock "template" entry for every basic weapon
/// (`TF_WEAPON_BAT`, quality `normal`) next to the real one (`Upgradeable TF_WEAPON_BAT`), and the weapon-skin entries
/// (`pyroland_knife_bluemew`, quality `normal`) reuse the base model. A `normal` entry is dropped when a non-`normal`
/// one has the same model and covers every class (in the same slot) it is for. Paint-kit skin entries go too when a
/// non-skin entry has the same model and icon. Entries with no such twin, like the
/// Spy's disguise kit or the Engineer's destruction PDA, stay.
fn drop_duplicate_weapons(weapons: &mut Vec<Item>) {
    let covered = |w: &Item, v: &Item| {
        v.id != w.id
            && v.quality != "normal"
            && v.model == w.model
            && v.per_class == w.per_class
            && w.classes.iter().all(|c| v.classes.is_empty() || v.classes.contains(c))
            && w.classes.iter().all(|c| v.slot_for(c) == w.slot_for(c))
    };
    // Paint-kit weapon skins (`paintkit_weapon_*` prefabs, ids 15000+, quality unique) reuse the base weapon's model AND its
    // inventory icon, and only differ by a texture that is applied at run time, so here they are copies of the real weapon.
    let is_skin = |w: &Item| w.prefabs.iter().any(|p| p.starts_with("paintkit_weapon"));
    let skin_copy = |w: &Item, v: &Item| {
        is_skin(w)
            && !is_skin(v)
            && v.id != w.id
            && v.model == w.model
            && v.per_class == w.per_class
            && v.image == w.image
            && v.slot == w.slot
            && w.classes.iter().all(|c| v.classes.is_empty() || v.classes.contains(c))
    };
    // Stock schema entries are often removed in favour of upgradeable copies. Keep their
    // default-loadout designation on the surviving equivalent for Play mode slot selection.
    let stock: Vec<Item> = weapons.iter().filter(|w| w.base_item).cloned().collect();
    for weapon in weapons.iter_mut() {
        // Other unlocks can share the stock model (Kritzkrieg, Golden Wrench). Only the
        // schema's explicitly named upgradeable stock definitions inherit this marker.
        if weapon.name.starts_with("Upgradeable ") && stock.iter().any(|base| covered(base, weapon)) { weapon.base_item = true; }
    }
    let drop: Vec<bool> = weapons
        .iter()
        // (and the promotional copies of a weapon, `Promo Neon Annihilator`: the same model under another number)
        .map(|w| (w.quality == "normal" && weapons.iter().any(|v| covered(w, v))) || weapons.iter().any(|v| skin_copy(w, v))
            || (is_promo_copy(w) && weapons.iter().any(|v| v.id != w.id && !is_promo_copy(v) && v.model == w.model && v.per_class == w.per_class)))
        .collect();
    let mut i = 0;
    weapons.retain(|_| {
        i += 1;
        !drop[i - 1]
    });
}

/// A cosmetic from the importer's manifest (`ItemSchema` is written like an items_game entry, `ImportSession` has the classes it was made
/// for). It has no id of its own: a stable one comes from a hash of its import name (high bit set, so it never meets a game id).
fn workshop_item(zip_name: &str, manifest: &str, prefabs: &HashMap<String, Vec<Node>>, names: &HashMap<String, String>) -> Option<Item> {
    let root = kv::parse(manifest).ok()?;
    // the importer's own copy is `data { ImportSession }`, the one packed in the zip is `asset { ImportSession ... }`
    let session = root.iter().filter_map(Node::block).find_map(|b| get_block(b, "ImportSession"))?;
    let schema = get_block(session, "ItemSchema")?;
    let import = get_str(schema, "import_name").or_else(|| get_str(session, "name")).unwrap_or(zip_name).to_string();
    let resolved = resolve(schema, prefabs, 0);
    let mut item = build_item(0, &resolved, names);
    item.prefabs = get_str(schema, "prefab").map(|p| p.split_whitespace().map(str::to_ascii_lowercase).collect()).unwrap_or_default();
    let is_taunt = item.slot == "taunt" || item.prefabs.iter().any(|p| p == "taunt");
    if is_taunt {
        item.slot = "taunt".to_string();
        if !taunt_item(&mut item, &resolved) { return None; }
    } else if item.model.is_none() && item.per_class.is_empty() {
        return None;
    }
    if item.slot.is_empty() {
        item.slot = if item.prefabs.iter().any(|p| p == "hat") { "head" } else { "misc" }.to_string();
    }
    if item.item_class.is_empty() {
        item.item_class = "tf_wearable".to_string();
    }
    // the classes: the schema's own, else the ones the importer session was filled in for ("demo" is the game's "demoman")
    if item.classes.is_empty() {
        item.classes = string_keys(get_block(session, "classes")).into_iter().map(|c| if c == "demo" { "demoman".to_string() } else { c }).collect();
    }
    item.name = import.clone();
    // the schema's name token is a localization key the game does not have: the import name, tidied, is the title
    item.display_name = import
        .trim_start_matches("a_")
        .split(['_', ' '])
        .filter(|w| !w.is_empty())
        .map(|w| {
            let mut c = w.chars();
            c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
        })
        .collect::<Vec<_>>()
        .join(" ");
    item.quality = "community".to_string();
    item.workshop = true;
    // a workshop item named a canteen is one: its two team skins are its looks, its RED one used up and its BLU one charged (as the game's
    // canteens show their charge by their skin, CTFPowerupBottle::GetSkin), styles as the other canteens have them
    if import.to_ascii_lowercase().contains("canteen") || item.display_name.to_ascii_lowercase().contains("canteen") {
        item.canteen = true;
        if item.styles.is_empty() { item.styles = canteen_styles(); }
    }
    // FNV-1a of the import name
    let mut h: u32 = 0x811c9dc5;
    for b in import.to_ascii_lowercase().bytes() {
        h = (h ^ b as u32).wrapping_mul(0x01000193);
    }
    item.id = 0x8000_0000 | (h & 0x7fff_ffff);
    Some(item)
}

/// Lays a block of the workshop schema file over a workshop item: each part the block has (the regions, the styles, the particles,
/// the bodygroups, the classes, the models, the title, ...) takes the place of what the zip gave, written as items_game writes it.
fn overlay_item(item: &mut Item, own: &[Node], prefabs: &HashMap<String, Vec<Node>>, names: &HashMap<String, String>) {
    let resolved = resolve(own, prefabs, 0);
    let o = build_item(item.id, &resolved, names);
    let has = |key: &str| find(&resolved, key).is_some();
    let visuals = get_block(&resolved, "visuals");
    if let Some(t) = get_str(&resolved, "item_name") {
        // a localization token of the game's, or the title itself
        let key = t.trim_start_matches('#');
        item.display_name = names.get(&key.to_ascii_lowercase()).cloned().unwrap_or_else(|| key.to_string());
    }
    if has("item_slot") { item.slot = o.slot; }
    if has("used_by_classes") { item.classes = o.classes; item.class_slots = o.class_slots; }
    if has("model_player") || has("model_world") { item.model = o.model; item.vm_model = o.vm_model; }
    if has("model_player_per_class") { item.per_class = o.per_class; }
    if has("equip_region") || has("equip_regions") { item.equip_regions = o.equip_regions; }
    if has("image_inventory") { item.image = o.image; }
    if get_block(&resolved, "capabilities").is_some_and(|c| get_str(c, "paintable").is_some()) { item.paintable = o.paintable; }
    if visuals.is_some_and(|v| get_block(v, "player_bodygroups").is_some() || get_block(v, "additional_hidden_bodygroups").is_some()) { item.bodygroups = o.bodygroups; }
    if visuals.is_some_and(|v| get_block(v, "styles").is_some()) { item.styles = o.styles; }
    if !o.particles.is_empty() { item.particles = o.particles; }
    if has("attributes") || has("static_attrs") { item.skin_override = o.skin_override; }
    if !o.extra_models.is_empty() { item.extra_models = o.extra_models; item.vm_extra_models = o.vm_extra_models; }
    if !o.pose_params.is_empty() { item.pose_params = o.pose_params; }
}

/// The item blocks of a workshop schema file, by import name: at the top, or under `items`, or under `items_game` / `items` as the
/// game's own file has them.
fn schema_blocks(nodes: &[Node]) -> Vec<(String, Vec<Node>)> {
    let mut out = Vec::new();
    for n in nodes {
        let Some(b) = n.block() else { continue };
        if n.key.eq_ignore_ascii_case("items") || n.key.eq_ignore_ascii_case("items_game") { out.extend(schema_blocks(b)); }
        else if !n.key.eq_ignore_ascii_case("prefabs") { out.push((n.key.to_ascii_lowercase(), b.to_vec())); }
    }
    out
}

/// Parses `items_game.txt` text. Only wearable cosmetics (head/misc slot with a player model) are kept.
pub fn parse(text: &str, names: &HashMap<String, String>) -> Result<ItemDb> {
    parse_with(text, names, &[])
}

/// [`parse`], plus the cosmetics of workshop import manifests (`(zip name, manifest text)`).
pub fn parse_with(text: &str, names: &HashMap<String, String>, workshop: &[(String, String, u64)]) -> Result<ItemDb> {
    parse_with_schema(text, names, workshop, None)
}

/// [`parse_with`], plus the workshop schema file (`items_game.txt` beside the zips): what the zips cannot say about their items, in
/// items_game's own words, laid over them by import name (see [`overlay_item`]). Its own `prefabs` block adds to the game's.
pub fn parse_with_schema(text: &str, names: &HashMap<String, String>, workshop: &[(String, String, u64)], schema: Option<&str>) -> Result<ItemDb> {
    let root = kv::parse(text)?;
    let Some(game) = root.iter().find(|n| n.key.eq_ignore_ascii_case("items_game")).and_then(Node::block) else {
        return fail("items_game.txt has no items_game block");
    };

    let prefabs: HashMap<String, Vec<Node>> = get_block(game, "prefabs")
        .map(|b| b.iter().filter_map(|n| n.block().map(|v| (n.key.to_ascii_lowercase(), v.to_vec()))).collect())
        .unwrap_or_default();

    // the attributes the game does not show (a Strange's counters, a war paint's kit, an Australium's mark): not what a weapon does
    let hidden_attributes: std::collections::HashSet<String> = get_block(game, "attributes").unwrap_or(&[]).iter().filter_map(Node::block)
        .filter(|a| get_str(a, "hidden").is_some_and(|h| h.trim() == "1"))
        .filter_map(|a| get_str(a, "name").map(str::to_ascii_lowercase)).collect();
    let mut items = Vec::new();
    let mut weapons = Vec::new();
    let mut taunts = Vec::new();
    let mut paints = Vec::new();
    let mut paintkit_weapons = BTreeMap::new();
    // the war paints by item name (what the collections list): their paint kit, and the weapon a war-painted weapon is (none: any weapon)
    let mut paintkit_items: HashMap<String, (String, Option<String>)> = HashMap::new();
    if let Some(block) = get_block(game, "items") {
        for n in block {
            let (Ok(id), Some(own)) = (n.key.parse::<u32>(), n.block()) else { continue };
            if let (Some(name), Some(kit)) = (get_str(own, "name"), get_block(own, "static_attrs").and_then(|a| get_str(a, "paintkit_proto_def_index"))) {
                let prefabs = get_str(own, "prefab").unwrap_or("").to_ascii_lowercase();
                let weapon = prefabs.split_whitespace().find_map(|x| x.strip_prefix("paintkit_weapon_").map(str::to_string));
                if weapon.is_some() || prefabs.split_whitespace().any(|x| x == "paintkit_tool") {
                    paintkit_items.insert(name.to_ascii_lowercase(), (kit.trim().to_string(), weapon));
                }
            }
            if let Some(weapon) = get_str(own, "prefab").and_then(|p| p.split_whitespace().find_map(|x| x.to_ascii_lowercase().strip_prefix("paintkit_weapon_").map(str::to_string))) {
                paintkit_weapons.insert(id, weapon);
            }
            let resolved = resolve(own, &prefabs, 0);
            if let Some(paint) = build_paint(id, &resolved, names) {
                paints.push(paint);
                continue;
            }
            let mut item = build_item(id, &resolved, names);
            // the PASS Time JACK: held as the game holds it (the "passtime gun", given with the ball), listed among the action items; its
            // inventory picture is the game's placeholder (a wrench), so it has the program's own of the ball
            if item.item_class == "tf_weapon_passtime_gun" {
                item.slot = "action".to_string();
                item.image = Some("builtin:passtime_jack".to_string());
                // (its name is not in the game's English text)
                if item.display_name.starts_with("TF_") || item.display_name.starts_with('#') { item.display_name = "PASS Time JACK".to_string(); }
            }
            item.prefabs = get_str(own, "prefab").map(|p| p.split_whitespace().map(str::to_ascii_lowercase).collect()).unwrap_or_default();
            let wearable = item.item_class.starts_with("tf_wearable") && !item.item_class.contains("_vm");
            let cosmetic_slot = matches!(item.slot.as_str(), "head" | "misc");
            // (an item can have its models only in its styles: the Tin Pot's two helmets)
            let has_model = item.model.is_some() || !item.per_class.is_empty() || item.styles.iter().any(|s| s.model.is_some() || !s.per_class.is_empty());
            if wearable && cosmetic_slot && has_model {
                items.push(item);
            } else if is_held_weapon(&item) || (wearable && has_model && matches!(item.slot.as_str(), "primary" | "secondary" | "melee")) || (item.action_item() && (has_model || !item.extra_models.is_empty() || !item.noise_sounds.is_empty()) && is_action_kept(&item)) {
                // (and the weapons that are worn: the Demoman's shields, the Razorback, the Gunboats, the Booties, the Darwin's Danger
                // Shield: a weapon of their slot, worn whatever is held; see `Item::worn_weapon`)
                item.stats = weapon_stats(&item.item_class, &resolved, &hidden_attributes);
                weapons.push(item);
            } else if item.slot == "taunt" && taunt_item(&mut item, &resolved) {
                taunts.push(item);
            }
        }
    }

    let mut seen = std::collections::HashSet::new();
    let mut from_zips: Vec<Item> = Vec::new();
    for (zip_name, manifest, modified) in workshop {
        if let Some(mut item) = workshop_item(zip_name, manifest, &prefabs, names) {
            item.added = *modified;
            item.zip = zip_name.clone();
            if seen.insert(item.id) { from_zips.push(item); }
        }
    }
    if let Some(schema) = schema.and_then(|t| kv::parse(t).ok()) {
        let mut prefabs = prefabs.clone();
        for n in &schema {
            if n.key.eq_ignore_ascii_case("prefabs") {
                if let Some(b) = n.block() { prefabs.extend(b.iter().filter_map(|p| p.block().map(|v| (p.key.to_ascii_lowercase(), v.to_vec())))); }
            }
        }
        for (name, block) in schema_blocks(&schema) {
            for item in from_zips.iter_mut().filter(|i| i.name.eq_ignore_ascii_case(&name)) {
                overlay_item(item, &block, &prefabs, names);
            }
        }
    }
    for item in from_zips {
        if item.slot == "taunt" { taunts.push(item); } else { items.push(item); }
    }

    drop_duplicate_weapons(&mut weapons);
    split_australiums(&mut weapons);
    mark_reskins(&mut weapons);
    add_halloween_jack(&mut weapons);
    // (the Engineer's toolbox, the builder he carries a building in, is named "PDA" by the game: it is listed by what it is)
    for w in weapons.iter_mut().filter(|w| w.item_class == "tf_weapon_builder" && w.model.as_deref().is_some_and(|m| m.contains("c_toolbox"))) {
        w.display_name = "Toolbox".to_string();
        // (and a picture of its own, shipped with the program: the game has none)
        w.image = Some(format!("{BUILTIN_ICON}toolbox"));
    }
    drop_promo_copies(&mut items);
    drop_poker_night_copies(&mut weapons);
    drop_poker_night_copies(&mut items);
    add_pyroland_looks(&mut items);
    add_event_tags(game, &mut items);

    let mut equip_conflicts = BTreeMap::new();
    if let Some(block) = get_block(game, "equip_conflicts") {
        for n in block {
            if let Some(b) = n.block() {
                equip_conflicts.insert(n.key.to_ascii_lowercase(), b.iter().map(|c| c.key.to_ascii_lowercase()).collect());
            }
        }
    }
    let mut paintkit_grades = BTreeMap::new();
    let mut paintkit_collections = BTreeMap::new();
    if let Some(collections) = get_block(game, "item_collections") {
        for node in collections {
            let Some(c) = node.block() else { continue };
            let title = get_str(c, "name").map(|n| names.get(&n.trim_start_matches('#').to_ascii_lowercase()).cloned().unwrap_or_else(|| n.trim_start_matches('#').to_string())).unwrap_or_else(|| node.key.clone());
            for grade in get_block(c, "items").unwrap_or(&[]) {
                let Some(listed) = grade.block() else { continue };
                for entry in listed {
                    let Some((kit, weapon)) = paintkit_items.get(&entry.key.to_ascii_lowercase()) else { continue };
                    let key = match weapon { Some(w) => format!("{kit}/{w}"), None => kit.clone() };
                    paintkit_grades.entry(key.clone()).or_insert_with(|| grade.key.to_ascii_lowercase());
                    paintkit_collections.entry(key).or_insert_with(|| { let update = collection_update(&node.key); let order = update_order(&update); (title.clone(), update, order) });
                }
            }
        }
    }
    Ok(ItemDb { items, weapons, taunts, paints, equip_conflicts, paintkit_weapons, paintkit_grades, paintkit_collections })
}

/// Loads the cosmetics database from the TF2 install (loose files, falling back to VPK contents).
pub fn load(vpk: &VpkSet) -> Result<ItemDb> {
    let bytes = vpk.read("scripts/items/items_game.txt").map_err(|e| ParseError(e.to_string()))?;
    parse_with_schema(&decode_text(&bytes), &load_english(vpk), &vpk.workshop_manifests(), vpk.workshop_schema().as_deref())
}
