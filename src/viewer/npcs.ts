/**
 * The game's NPCs as scene objects.
 *
 * Mann vs. Machine robots are characters: a robot plays its class's animations, holds its class's weapons and wears its cosmetics, so
 * its `cls` is a bare key (`bot_soldier`, `bot_soldier_boss`) that stands for a model under models/bots and the class it is
 * (g_szBotModels / g_szBotBossModels in tf_player.cpp). A giant is drawn at the miniboss scale (tf_mvm_miniboss_scale).
 *
 * The bosses are props (a `cls` of a path, like any other model): the Horseless Headless Horsemann, MONOCULUS, Merasmus, the
 * skeletons, the Sentry Buster and the Tank, each with the models the game attaches to it (FollowEntity, a bonemerge) and the
 * animation it stands in.
 */

export interface Robot {
  label: string;
  /** The model's path below models/. */
  model: string;
  /** The class name items_game.txt uses. */
  gameClass: string;
  giant: boolean;
  /**
   * A Zombie Infection zombie (the zi_ maps' VScript): the class's <class>_infected model, which brings the class's animations with its
   * own MELEE ones (arms out: SetCustomModelWithClassAnimations), holding the class's melee unseen (its zombie fists: a tf_weapon_fists of
   * the class's zombie soul's index, drawn at alpha 0). Not a robot: it speaks as its class.
   */
  zombie?: boolean;
  /** The map (in tf/maps) whose packed files have the model. */
  map?: string;
  /**
   * The first-person model its melee is held in, in place of the class's arms and the weapon: a zombie's v_infected_<class> (packed
   * in the zi_ maps), which GiveZombieWeapon puts on the player's viewmodel, played by the script's think as `draw` once, `idle` when a
   * sequence ends and `attack` per swing (its own sequences; the weapon itself is not drawn).
   */
  viewmodel?: { hands: string; sequences: Partial<Record<"idle" | "draw" | "fire" | "fire2", string>> };
  /**
   * A Versus Saxton Hale boss (the vsh_ maps' VScript, bosses/saxton_hale): a Heavy (SetPlayerClass(TF_CLASS_HEAVY)) in his map's
   * model with its own animations, at boss_scale, in skin 0 (m_nForcedSkin), holding Hale's Own Fists (Fists, drawn as nothing:
   * visible_weapon_fix) and nothing else (TF_COND_CANNOT_SWITCH_FROM_MELEE), his class voice silent ("voice pitch scale" 0), saying his
   * own lines instead (`saxton_hale.<line>` of his map's level sounds). (Not the auras he wears in the game: left out.)
   */
  hale?: boolean;
  /** Its size (a Hale's boss_scale, 1.2). */
  scale?: number;
  /** The skin its body is always drawn in (m_nForcedSkin), whatever its team. */
  skin?: number;
  /**
   * Models it wears, bonemerged, besides its items (paths from the game folder): a Hale's auras, which have no meshes (an .mdl and its
   * .phy alone), only their keyvalues' particles; these start on the wearer's bones of the same names (see Viewer.setModelEffects).
   */
  wears?: string[];
  /** The NPC whose lines are its own (BOSSES' key): its voice lines in the Face panel. */
  npc?: string;
}

/** tf_mvm_miniboss_scale. */
export const GIANT_SCALE = 1.75;

const CLASS_NAMES: [dir: string, label: string, gameClass: string][] = [
  ["scout", "Scout", "scout"],
  ["soldier", "Soldier", "soldier"],
  ["pyro", "Pyro", "pyro"],
  ["demo", "Demoman", "demoman"],
  ["heavy", "Heavy", "heavy"],
  ["engineer", "Engineer", "engineer"],
  ["medic", "Medic", "medic"],
  ["sniper", "Sniper", "sniper"],
  ["spy", "Spy", "spy"],
];
/** The classes with a giant model of their own (g_szBotBossModels); a giant Medic is the robot Medic made bigger. */
const BOSS_MODELS = new Set(["scout", "soldier", "pyro", "demo", "heavy"]);
const GIANTS = ["scout", "soldier", "pyro", "demo", "heavy", "medic"];

export const ROBOTS: Record<string, Robot> = Object.fromEntries([
  ...CLASS_NAMES.map(([dir, label, gameClass]) => [`bot_${dir}`, { label: `Robot ${label}`, model: `bots/${dir}/bot_${dir}`, gameClass, giant: false }]),
  ...CLASS_NAMES.filter(([dir]) => GIANTS.includes(dir)).map(([dir, label, gameClass]) => [
    `bot_${dir}_giant`,
    { label: `Giant ${label}`, model: BOSS_MODELS.has(dir) ? `bots/${dir}_boss/bot_${dir}_boss` : `bots/${dir}/bot_${dir}`, gameClass, giant: true },
  ]),
]);

// (the zombies: see Robot.zombie)
for (const [dir, label, gameClass] of CLASS_NAMES) ROBOTS[`zombie_${dir}`] = { label: `Zombie ${label}`, model: `player/${dir}_infected`, gameClass, giant: false, zombie: true, map: "zi_atoll",
  viewmodel: { hands: `models/player/infection/v_models/v_infected_${dir}.mdl`, sequences: { draw: "draw", idle: "idle", fire: "attack", fire2: "attack" } } };

// (the Hales: see Robot.hale; each vsh_ map packs its own, all three with the same script: only the models and the lines differ)
// (without the auras VSH has them wear, vsh_effect_*_aura: left out as asked)
for (const [key, name, label, map, npc] of [["hale_saxton", "saxton", "Saxton Hale", "vsh_nucleus", "saxton"], ["hale_santa", "santa", "Santa Hale", "vsh_maul", "santaHale"], ["hale_hell", "hell", "Hellfire Hale", "vsh_outburst", "hellHale"]] as const) {
  ROBOTS[key] = {
    label, model: `vsh/player/${name}_hale`, gameClass: "heavy", giant: false, hale: true, map, scale: 1.2, skin: 0, npc,
    // (Hale's Own Fists: his map's arms, viewModel and classArms both, played as the Fists are: ACT_FISTS_VM_*)
    viewmodel: { hands: `models/vsh/weapons/c_models/c_${name}_hale_arms.mdl`, sequences: { draw: "f_draw", idle: "f_idle", fire: "f_swing_left", fire2: "f_swing_right" } },
  };
}

export const robotOf = (cls: string): Robot | null => ROBOTS[cls] ?? null;

/**
 * The character of the same kind as `cls` for another class (a robot stays a robot, a giant a giant where that class has one, a zombie a
 * zombie), as switching class in the game keeps what a game mode made the player; `gameClass` itself when `cls` is a merc. A Hale stays
 * himself (a Heavy only). Null when there is none.
 */
export function sameKindAs(cls: string, gameClass: string, mdl: string): string | null {
  const robot = robotOf(cls);
  if (!robot) return mdl;
  if (robot.hale) return null;
  const kind = (r: Robot) => (r.zombie ? "zombie" : r.hale ? "hale" : r.giant ? "giant" : "robot");
  const want = kind(robot);
  const same = Object.entries(ROBOTS).find(([, r]) => r.gameClass === gameClass && kind(r) === want)?.[0];
  // (a class with no giant of its own: its robot)
  return same ?? (want === "giant" ? Object.entries(ROBOTS).find(([, r]) => r.gameClass === gameClass && kind(r) === "robot")?.[0] ?? null : null);
}
/** How a zombie comes into the world (SpawnEffect, UpdateSpawnBodyAnim): see Boss.emerge. */
export const ZOMBIE_EMERGE = { sequence: "Spawn_Infected", rate: 0.55, sounds: ["Halloween.spell_skeleton_horde_rise", "Halloween.spell_lightning_cast", "Halloween.spell_lightning_impact"], particle: "zombie_spawn_parent" };

export interface Boss {
  label: string;
  /** The model's path below models/ (the boss's `cls`). */
  model: string;
  /** The sequence it stands in (the idle activity its behaviour starts). */
  sequence?: string;
  scale?: number;
  /** The skin it spawns in (a skeleton spawned by a spell is on the Halloween team: its third skin). */
  skin?: number;
  /** Models the game attaches to it, and the sequence one plays over and over (the tank's tracks). */
  attached?: { model: string; loop?: string }[];
  /** The map (in tf/maps) whose packed files have the model: the game's archives do not. */
  map?: string;
  /** It floats where it is put (MONOCULUS) rather than standing on its origin, which the game keeps on the ground. */
  floats?: boolean;
  /**
   * What it says, for the voice lines: the sound script entries whose names start with `sounds` (less those with `skip` in them), and the
   * sound files under `folders` (from sound/; a map's packed files too).
   */
  voice?: { sounds?: string[]; skip?: string[]; folders?: string[] };
  /** A Half-Life 2 character (from the HL2 content that comes with TF2: hl2/hl2_*.vpk), and which part of the HL2 menu it is in. */
  hl2?: "characters" | "combine" | "citizens" | "creatures";
  /** A Left 4 Dead 2 character (from Left 4 Dead 2's own content, when it is mounted), and which part of its menu it is in. */
  l4d2?: "survivors" | "special" | "common" | "uncommon";
  /**
   * How it comes into the world, played once as it is added before its `sequence`: a sequence at a rate, the sounds it makes, and the
   * effect at its feet (Zombie Infection's rise out of the ground, BeginSpawnEmerge and SpawnEffect).
   */
  emerge?: { sequence: string; rate: number; sounds: string[]; particle?: string };
  /** A Zombie Infection zombie: in the Zombies part of the NPC menu. */
  infected?: boolean;
}

export const BOSSES: Record<string, Boss> = {
  // headless_hatman.cpp: the axe follows the Horsemann (the mallet in the Doomsday scenario); headless_hatman_attack.cpp stands in ITEM1
  hatman: { label: "Horseless Headless Horsemann", model: "bots/headless_hatman", sequence: "stand_item1", attached: [{ model: "weapons/c_models/c_bigaxe/c_bigaxe" }], voice: { sounds: ["Halloween.HeadlessBossAlert", "Halloween.HeadlessBossAttack", "Halloween.HeadlessBossBoo", "Halloween.HeadlessBossDeath", "Halloween.HeadlessBossDying", "Halloween.HeadlessBossLaugh", "Halloween.HeadlessBossPain", "Halloween.HeadlessBossSpawn"] } },
  monoculus: { label: "MONOCULUS", model: "props_halloween/halloween_demoeye", sequence: "general_noise", floats: true, voice: { sounds: ["Halloween.EyeballBoss", "Halloween.MonoculusBoss"] } },
  merasmus: { label: "Merasmus", model: "bots/merasmus/merasmus", sequence: "stand_melee", voice: { sounds: ["Halloween.Merasmus", "Merasmus.RoundBegins"], skip: ["merasmus_", "merasmusloop"] } },
  // zombie.cpp: a skeleton on no team wears the third skin; the king is the boss model at twice the size, with a crown on bip_head
  skeleton: { label: "Skeleton", model: "bots/skeleton_sniper/skeleton_sniper", sequence: "stand_melee", skin: 2, voice: { sounds: ["Halloween.skeleton_laugh_small", "Halloween.skeleton_laugh_medium"] } },
  skeletonKing: { label: "Skeleton King", model: "bots/skeleton_sniper_boss/skeleton_sniper_boss", sequence: "stand_melee", skin: 2, scale: 2, attached: [{ model: "player/items/demo/crown" }], voice: { sounds: ["Halloween.skeleton_laugh_giant"] } },
  buster: { label: "Sentry Buster", model: "bots/demo/bot_sentry_buster", sequence: "stand_item1", voice: { sounds: ["MVM.SentryBuster"] } },
  // tf_tank_boss.cpp: the tracks (playing "forward") and the bomb follow the tank, which plays "movement"
  tank: {
    label: "Tank",
    model: "bots/boss_bot/boss_tank",
    sequence: "movement",
    voice: { sounds: ["MVM.TankStart", "MVM.TankDeploy", "MVM.TankPing", "MVM.TankSmash", "MVM.TankExplodes", "MVM.TankEnd", "MVM.TankEngineLoop"] },
    attached: [{ model: "bots/boss_bot/tank_track_l", loop: "forward" }, { model: "bots/boss_bot/tank_track_r", loop: "forward" }, { model: "bots/boss_bot/bomb_mechanism" }],
  },
  // Versus Saxton Hale: the VScript game mode gives its Hale a model the maps pack (with its animations), not the game's archives; the
  // holiday maps have their own Hales
  saxton: { label: "Saxton Hale", model: "vsh/player/saxton_hale", sequence: "stand_MELEE", map: "vsh_nucleus", voice: { folders: ["mvm/saxton_hale_ns_2025_1/"] } },
  santaHale: { label: "Santa Hale", model: "vsh/player/santa_hale", sequence: "stand_MELEE", map: "vsh_maul", voice: { folders: ["mvm/saxton_hale_ml_2025_1/"] } },
  hellHale: { label: "Hellfire Hale", model: "vsh/player/hell_hale", sequence: "stand_MELEE", map: "vsh_outburst", voice: { folders: ["mvm/hellfire_hale_ob_2025_1/", "mvm/hellfire_hale_new_ob_2025_1/"] } },
  // the Smissmas boss of koth_krampus, which packs his model
  krampus: { label: "Krampus", model: "bots/krampus", sequence: "krampus_idle", map: "koth_krampus", voice: { folders: ["mvm/krampus"] } },
  // ghost.cpp: the Halloween ghost floats where it haunts, moaning and booing (without the hat too; the "red" model is the same one)
  ghost: { label: "Ghost", model: "props_halloween/ghost", sequence: "idle", floats: true, voice: { sounds: ["Halloween.GhostMoan", "Halloween.GhostBoo", "Halloween.Haunted"] } },
  ghostNoHat: { label: "Ghost (no hat)", model: "props_halloween/ghost_no_hat", sequence: "idle", floats: true, voice: { sounds: ["Halloween.GhostMoan", "Halloween.GhostBoo", "Halloween.Haunted"] } },
  // Salmann, the gillman of koth_slime, which packs his model and his gurgles and spews
  salmann: { label: "Salmann", model: "props_brine/salmann", sequence: "stand_MELEE", map: "koth_slime", voice: { folders: ["slime/salmann_"] } },
  // the Toastmaster of koth_synthetic_event (in its own skin), which packs his model and spawn lines
  toastmaster: { label: "Toastmaster", model: "bots/hwn_botler/hwn_botler_boss", sequence: "stand_MELEE", skin: 3, map: "koth_synthetic_event", voice: { folders: ["synthetic_event/toastmaster_"] } },
  // the Botler of pl_embargo, the little robot butler, which packs its model and its lines (the one with a medkit too)
  botler: { label: "Botler", model: "bots/bot_worker/robot_butler_worker", sequence: "idle", map: "pl_embargo", voice: { folders: ["mvm/botler/"] } },
  botlerMedkit: { label: "Botler (medkit)", model: "bots/bot_worker/robot_butler_worker3", sequence: "idle", map: "pl_embargo", voice: { folders: ["mvm/botler/"] } },
  // the seals of pd_selbyen, which packs their model and barks (napping, the small one too)
  seal: { label: "Selbyen seal", model: "props_selbyen/seal", sequence: "idlesleepy", map: "pd_selbyen", voice: { folders: ["selbyen/"] } },
  sealSmall: { label: "Selbyen seal (small)", model: "props_selbyen/seal_small", sequence: "idlesleepy", map: "pd_selbyen", voice: { folders: ["selbyen/"] } },
  // Davy Jones, the Flying Dutchman's captain who announces pd_cursed_cove_event, which packs his model (idling, pointing, stomping) and lines
  davyJones: { label: "Davy Jones", model: "props_pirate/pirate_character/pirate_character", sequence: "idle", map: "pd_cursed_cove_event", voice: { folders: ["vo/pirate_"] } },
  // the reindeer robot of pd_snowville_event, which packs its model: a grey Pyro bot that only stands and runs like a loser (or is stunned)
  // the Pumpkin Buster of cp_freaky_fair (its potion makes a player one), which packs its model: the Sentry Buster as a jack-o'-lantern
  // (red, and blue in its second skin), standing as the Sentry Buster does, with the Sentry Buster's sounds as the map's script plays them
  pumpkinBuster: { label: "Pumpkin Buster", model: "bots/demo/bot_sentry_buster_pumpkin", sequence: "stand_item1", map: "cp_freaky_fair", voice: { sounds: ["MVM.SentryBuster"] } },
  deerPyro: { label: "Deer Pyro", model: "bots/pyro/deer_pyro", sequence: "Stand_LOSER", map: "pd_snowville_event" },
  // the farm's chickens of ctf_applejack, which packs their model (standing, sitting, pecking, walking and running; five feathers)
  chicken: { label: "Chicken", model: "applejack/applejack_chicken", sequence: "stand_a", map: "ctf_applejack" },
};

/**
 * The Half-Life 2 characters that come with TF2 (its hl2 folder, which the game mounts): each standing in its idle, saying its own lines
 * (from HL2's sounds, which come with it too). The flying and hanging ones float where they are put.
 */
const HL2: Record<string, Boss> = {
  alyx: { label: "Alyx Vance", model: "alyx", sequence: "Idle_subtle", hl2: "characters", voice: { folders: ["vo/npc/alyx/", "vo/citadel/al_"] } },
  barney: { label: "Barney Calhoun", model: "barney", sequence: "idle_subtle", hl2: "characters", voice: { folders: ["vo/npc/barney/"] } },
  breen: { label: "Dr. Breen", model: "breen", sequence: "idle_subtle", hl2: "characters", voice: { folders: ["vo/breencast/", "vo/citadel/br_"] } },
  eli: { label: "Eli Vance", model: "eli", sequence: "idle_subtle", hl2: "characters", voice: { folders: ["vo/eli_lab/eli_"] } },
  gman: { label: "G-Man", model: "gman", sequence: "idle_subtle", hl2: "characters", voice: { folders: ["vo/gman_misc/"] } },
  kleiner: { label: "Dr. Kleiner", model: "kleiner", sequence: "idle_subtle", hl2: "characters", voice: { folders: ["vo/k_lab/kl_", "vo/k_lab2/kl_"] } },
  mossman: { label: "Dr. Mossman", model: "mossman", sequence: "m_idle01", hl2: "characters", voice: { folders: ["vo/eli_lab/mo_", "vo/novaprospekt/mo_"] } },
  odessa: { label: "Odessa Cubbage", model: "odessa", sequence: "idle_subtle", hl2: "characters", voice: { folders: ["vo/coast/odessa/"] } },
  grigori: { label: "Father Grigori", model: "monk", sequence: "Idle01", hl2: "characters", voice: { folders: ["vo/ravenholm/monk_"] } },
  dog: { label: "Dog", model: "dog", sequence: "idle01", hl2: "characters", voice: { folders: ["npc/dog/"] } },
  lamarr: { label: "Lamarr", model: "lamarr", sequence: "Idle01", hl2: "characters", voice: { folders: ["npc/headcrab/"] } },
  vortigaunt: { label: "Vortigaunt", model: "vortigaunt", sequence: "Idle01", hl2: "characters", voice: { folders: ["vo/npc/vortigaunt/"] } },
  combineSoldier: { label: "Combine Soldier", model: "combine_soldier", sequence: "Idle1", hl2: "combine", voice: { folders: ["npc/combine_soldier/vo/"] } },
  combineGuard: { label: "Combine Prison Guard", model: "combine_soldier_prisonguard", sequence: "Idle1", hl2: "combine", voice: { folders: ["npc/combine_soldier/vo/"] } },
  combineElite: { label: "Combine Elite", model: "combine_super_soldier", sequence: "Idle1", hl2: "combine", voice: { folders: ["npc/combine_soldier/vo/"] } },
  metrocop: { label: "Metrocop", model: "police", sequence: "batonidle1", hl2: "combine", voice: { folders: ["npc/metropolice/vo/"] } },
  stalker: { label: "Stalker", model: "stalker", sequence: "idle1", hl2: "combine", voice: { folders: ["npc/stalker/"] } },
  advisor: { label: "Advisor", model: "advisor", sequence: "Idle01", floats: true, hl2: "combine" },
  scanner: { label: "City Scanner", model: "combine_scanner", sequence: "idle", floats: true, hl2: "combine", voice: { folders: ["npc/scanner/"] } },
  clawScanner: { label: "Claw Scanner", model: "shield_scanner", sequence: "Hover1", floats: true, hl2: "combine", voice: { folders: ["npc/scanner/"] } },
  manhack: { label: "Manhack", model: "manhack", sequence: "fly", floats: true, hl2: "combine", voice: { folders: ["npc/manhack/"] } },
  turret: { label: "Floor Turret", model: "combine_turrets/floor_turret", sequence: "idlealert", hl2: "combine", voice: { folders: ["npc/turret_floor/"] } },
  strider: { label: "Strider", model: "combine_strider", sequence: "Idle01", hl2: "combine", voice: { folders: ["npc/strider/"] } },
  gunship: { label: "Gunship", model: "gunship", sequence: "prop_turn", floats: true, hl2: "combine", voice: { folders: ["npc/combine_gunship/"] } },
  helicopter: { label: "Hunter-Chopper", model: "combine_helicopter", sequence: "idle", floats: true, hl2: "combine", voice: { folders: ["npc/attack_helicopter/"] } },
  dropship: { label: "Dropship", model: "combine_dropship", sequence: "idle", floats: true, hl2: "combine" },
  zombie: { label: "Zombie", model: "zombie/classic", sequence: "Idle01", hl2: "creatures", voice: { folders: ["npc/zombie/"] } },
  fastZombie: { label: "Fast Zombie", model: "zombie/fast", sequence: "idle", hl2: "creatures", voice: { folders: ["npc/fast_zombie/"] } },
  poisonZombie: { label: "Poison Zombie", model: "zombie/poison", sequence: "Idle01", hl2: "creatures", voice: { folders: ["npc/zombie_poison/"] } },
  headcrab: { label: "Headcrab", model: "headcrabclassic", sequence: "Idle01", hl2: "creatures", voice: { folders: ["npc/headcrab/"] } },
  fastHeadcrab: { label: "Fast Headcrab", model: "headcrab", sequence: "Idle01", hl2: "creatures", voice: { folders: ["npc/headcrab_fast/"] } },
  poisonHeadcrab: { label: "Poison Headcrab", model: "headcrabblack", sequence: "Idle01", hl2: "creatures", voice: { folders: ["npc/headcrab_poison/"] } },
  antlion: { label: "Antlion", model: "antlion", sequence: "Idle", hl2: "creatures", voice: { folders: ["npc/antlion/"] } },
  antlionGuard: { label: "Antlion Guard", model: "antlion_guard", sequence: "idle", hl2: "creatures", voice: { folders: ["npc/antlion_guard/"] } },
  barnacle: { label: "Barnacle", model: "barnacle", sequence: "idle01", floats: true, hl2: "creatures", voice: { folders: ["npc/barnacle/"] } },
  ichthyosaur: { label: "Ichthyosaur", model: "ichthyosaur", sequence: "swimslow", floats: true, hl2: "creatures", voice: { folders: ["npc/ichthyosaur/"] } },
  crow: { label: "Crow", model: "crow", sequence: "Idle01", hl2: "creatures", voice: { folders: ["npc/crow/"] } },
  pigeon: { label: "Pigeon", model: "pigeon", sequence: "Idle01", hl2: "creatures", voice: { folders: ["ambient/creatures/pigeon"] } },
  seagull: { label: "Seagull", model: "seagull", sequence: "Idle01", hl2: "creatures", voice: { folders: ["ambient/creatures/seagull"] } },
};
// Zombie Infection (the zi_ maps' VScript game mode, scripts/vscripts/infection): a zombie is its class's <class>_infected model with the
// class's animations (szArrZombiePlayerModels, SetCustomModelWithClassAnimations), on BLU, standing in Stand_MELEE; it rises out of the
// ground in Spawn_Infected at 0.55 (szArrSpawnBodyRiseSeq, SPAWN_BODY_RISE_RATE) to Halloween.spell_skeleton_horde_rise, with a
// lightning strike (SpawnEffect: Halloween.spell_lightning_cast and _impact, zombie_spawn_parent). The maps pack the models.
for (const [dir, label] of CLASS_NAMES) {
  BOSSES[`zombie_${dir}`] = {
    label: `Zombie ${label}`,
    model: `player/${dir}_infected`,
    sequence: "Stand_MELEE",
    skin: 1,
    map: "zi_atoll",
    infected: true,
    emerge: { sequence: "Spawn_Infected", rate: 0.55, sounds: ["Halloween.spell_skeleton_horde_rise", "Halloween.spell_lightning_cast", "Halloween.spell_lightning_impact"], particle: "zombie_spawn_parent" },
  };
}

/** The citizens of HL2: the townspeople (group01), the refugees (02), the rebels (03, some bloody) and the medics (03m), men and women. */
export const HL2_CITIZEN_GROUPS: { group: string; label: string; bloody?: boolean }[] = [
  { group: "group01", label: "Citizens" },
  { group: "group02", label: "Refugees" },
  { group: "group03", label: "Rebels", bloody: true },
  { group: "group03m", label: "Medics" },
];
const CITIZEN_FACES = [...["01", "02", "03", "04", "06", "07"].map((n) => `female_${n}`), ...["01", "02", "03", "04", "05", "06", "07", "08", "09"].map((n) => `male_${n}`)];
for (const { group, label, bloody } of HL2_CITIZEN_GROUPS) {
  for (const face of CITIZEN_FACES) {
    for (const blood of bloody ? ["", "_bloody"] : [""]) {
      const female = face.startsWith("female");
      HL2[`${group}_${face}${blood}`] = {
        label: `${label.replace(/s$/, "")} ${female ? "woman" : "man"} ${face.slice(-2)}${blood ? " (bloody)" : ""}`,
        model: `humans/${group}/${face}${blood}`,
        sequence: "idle_subtle",
        hl2: "citizens",
        voice: { folders: [female ? "vo/npc/female01/" : "vo/npc/male01/"] },
      };
    }
  }
}
Object.assign(BOSSES, HL2);

/**
 * Left 4 Dead 2's characters (its own content, mounted as a game): the survivors, the special infected, the common infected and the
 * uncommon ones, each standing in its idle (its first looping idle activity: see idleSequence), saying its own lines where it has them.
 */
const L4D2: Record<string, Boss> = {
  coach: { label: "Coach", model: "survivors/survivor_coach", l4d2: "survivors", voice: { folders: ["player/survivor/voice/coach/"] } },
  ellis: { label: "Ellis", model: "survivors/survivor_mechanic", l4d2: "survivors", voice: { folders: ["player/survivor/voice/mechanic/"] } },
  nick: { label: "Nick", model: "survivors/survivor_gambler", l4d2: "survivors", voice: { folders: ["player/survivor/voice/gambler/"] } },
  rochelle: { label: "Rochelle", model: "survivors/survivor_producer", l4d2: "survivors", voice: { folders: ["player/survivor/voice/producer/"] } },
  boomer: { label: "Boomer", model: "infected/boomer", l4d2: "special", voice: { folders: ["player/boomer/"] } },
  boomette: { label: "Boomer (female)", model: "infected/boomette", l4d2: "special", voice: { folders: ["player/boomer/"] } },
  charger: { label: "Charger", model: "infected/charger", l4d2: "special", voice: { folders: ["player/charger/"] } },
  hunter: { label: "Hunter", model: "infected/hunter", l4d2: "special", voice: { folders: ["player/hunter/"] } },
  jockey: { label: "Jockey", model: "infected/jockey", l4d2: "special", voice: { folders: ["player/jockey/"] } },
  smoker: { label: "Smoker", model: "infected/smoker", l4d2: "special", voice: { folders: ["player/smoker/"] } },
  spitter: { label: "Spitter", model: "infected/spitter", l4d2: "special", voice: { folders: ["player/spitter/"] } },
  tankL4d: { label: "Tank", model: "infected/hulk", l4d2: "special", voice: { folders: ["player/tank/"] } },
  witch: { label: "Witch", model: "infected/witch", l4d2: "special", voice: { folders: ["npc/witch/"] } },
  ...Object.fromEntries(([
    ["male_tshirt_cargos", "Man (T-shirt, cargos)"], ["male_tanktop_jeans", "Man (tank top, jeans)"], ["male_dressshirt_jeans", "Man (dress shirt)"],
    ["male_polo_jeans", "Man (polo)"], ["male_tanktop_overalls", "Man (overalls)"], ["female_tanktop_jeans", "Woman (tank top)"], ["female_tshirt_skirt", "Woman (skirt)"],
  ] as const).map(([k, label]) => [`common_${k}`, { label, model: `infected/common_${k}`, l4d2: "common" as const, voice: { folders: ["npc/infected/"] } }])),
  ...Object.fromEntries(([
    ["male_ceda", "CEDA worker"], ["male_clown", "Clown"], ["male_mud", "Mudman"], ["male_roadcrew", "Road worker"], ["male_riot", "Riot officer"],
    ["male_fallen_survivor", "Fallen survivor"], ["male_jimmy", "Jimmy Gibbs Jr."],
  ] as const).map(([k, label]) => [`common_${k}`, { label, model: `infected/common_${k}`, l4d2: "uncommon" as const, voice: { folders: ["npc/infected/"] } }])),
};
Object.assign(BOSSES, L4D2);
/** The Left 4 Dead 2 characters of a part of its menu, by key. */
export const l4d2Keys = (part: NonNullable<Boss["l4d2"]>) => Object.keys(BOSSES).filter((k) => BOSSES[k].l4d2 === part);
/** The HL2 characters of a part of the HL2 menu, by key. */
export const hl2Keys = (part: NonNullable<Boss["hl2"]>, group?: string) =>
  Object.keys(BOSSES).filter((k) => BOSSES[k].hl2 === part && (!group || BOSSES[k].model.startsWith(`humans/${group}/`)));

/** The boss a prop's `cls` is, if it is one. */
export const bossOf = (cls: string): Boss | null => Object.values(BOSSES).find((b) => b.model === cls.split("#")[0].toLowerCase()) ?? null;
