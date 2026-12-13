import type { ItemInfo } from "./payload";

/**
 * A theme an item can be found by ("christmas", "military"): the game's own events it belongs to (`events`, from its holiday
 * restriction and the event collections and cases that list it), else words in its name or description. The game does not tag items
 * by what they look like, so beyond its events a theme is a guess from the words: good for most, not for every item.
 */
interface Theme {
  /** Shown in the tooltip. */
  label: string;
  /** What finds it in the search (one word of the search that starts one of these: "xmas", "spook"). */
  words: string[];
  /** The game's events that put an item in it. */
  events?: string[];
  /** Whole words of the name that put an item in it. */
  name?: RegExp;
  /** Whole words of the description that put an item in it. */
  description?: RegExp;
}

const words = (list: string) => new RegExp(`\\b(?:${list})\\b`, "i");

export const THEMES: Theme[] = [
  {
    label: "Christmas",
    words: ["christmas", "smissmas", "xmas", "holiday", "festive", "winter"],
    events: ["smissmas"],
    name: words("christmas|smissmas|x-?mas|festive|santa\\w*|elf|elves|elfin|reindeer|reindoonicorn|caribou|snowmann?|jingle|mistletoe|wreath|sleigh|yule\\w*|kringle|krampus|nutcracker|tinsel|ornaments?|candy canes?|stocking|gingerbread|noel|holiday|gifts?|giftapult"),
    description: words("christmas|smissmas|holiday season|santa|reindeer|elves|festive|mistletoe"),
  },
  {
    label: "Halloween",
    words: ["halloween", "spooky", "scary", "scream fortress", "horror"],
    events: ["halloween"],
    name: words("halloween|spooky|spook\\w*|ghosts?|ghostly|haunted|witch\\w*|pumpkins?|jack-?o'?-?lantern|zombies?|vampires?|vampiric|mumm(?:y|ies)|werewolf|skeletons?|skull\\w*|undead|cursed|wraith|spectral|phantom|grave\\w*|coffin|creepy|frankenstein|ghoul\\w*|demons?|demonic|candy corn|eyeaduct|merasmus|monoculus|horseless|voodoo|occult|reaper|scarecrow|horror|horrific|nightmare|cauldron|bats?"),
    description: words("halloween|spooky|haunted|ghosts?|witch\\w*|undead|zombies?|monsters?"),
  },
  {
    label: "Summer",
    words: ["summer", "beach", "tropical"],
    events: ["summer"],
    name: words("summer|beach\\w*|surf\\w*|swim\\w*|tropical|hawaiian|aloha|luau|flip-?flops|sun ?hat|snorkel"),
  },
  {
    label: "Military",
    words: ["military", "army", "war", "soldiers"],
    name: words("military|army|sergeant'?s?|colonel'?s?|general'?s?|generalissimo|lieutenant'?s?|corporal|officer'?s?|commander|commandant|admiral|cadet|trooper|infantry|cavalry|artillery|battalion|brigade|regiment\\w*|platoon|legionn?aire|airborne|paratrooper|aviator|flak|gas mask|shako|kepi|pickelhaube|stahlhelm|epaulettes?|bandolier|dog ?tags?|camo|camouflage|fatigues|combat|war|wartime|warfarer|trench|grenadier'?s?|rifleman'?s?|commando|drill|doe-boy|doughboy|tin pot|brodie|hussar|fusilier|dragoon|centurion|samurai|kabuto"),
    description: words("military|army|armed forces|wartime|regiment|war hero|front lines?"),
  },
  {
    label: "Pirate",
    words: ["pirate", "buccaneer"],
    name: words("pirate\\w*|buccaneer'?s?|corsair|cap'n|parrot|eye ?patch|bicorne|plunder\\w*|swashbuckl\\w*|scurvy|landlubber|jolly roger|privateer"),
    description: words("pirates?|buccaneer|plunder|ahoy|matey|seven seas"),
  },
  {
    label: "Western",
    words: ["western", "cowboy", "wild west"],
    name: words("cowboy|stetson|sheriff|wrangler|rodeo|outlaw|bandit|texas|ten-gallon|buckaroos?|frontier|gunslinger|lawman|desperado|ranger"),
    description: words("cowboy|wild west|frontier|outlaw|sheriff"),
  },
  {
    label: "Space",
    words: ["space", "sci-fi", "alien"],
    name: words("space|astro\\w*|cosmic|cosmonaut|aliens?|martian|lunar|galactic|galaxy|planet\\w*|orbit\\w*|nebula|ufo|rocketeer"),
    description: words("outer space|astronaut|cosmonaut|aliens?|galaxy|space ?ship"),
  },
];

const themeCache = new WeakMap<ItemInfo, Theme[]>();

/** The themes an item is in (see Theme); a medal or badge only by its events, not by its words (a cup's "battlefield"). */
export function itemThemes(item: ItemInfo): Theme[] {
  let themes = themeCache.get(item);
  if (!themes) {
    const events = item.events ?? [];
    themes = THEMES.filter((t) => t.events?.some((e) => events.includes(e))
      || (!item.medal && (!!t.name?.test(item.displayName) || !!t.description?.test(item.description ?? ""))));
    themeCache.set(item, themes);
  }
  return themes;
}

/**
 * Whether an item answers a search (lower case): its name, its internal name, its item type ("Cosmetic Robot"), its description, or a
 * theme it is in ("christmas" finds the Smissmas items, "military" the army's hats). Every word of the search has to be found in one of
 * them ("robot pet" finds the RoBro 3000).
 */
export function itemMatches(item: ItemInfo, query: string): boolean {
  const text = [item.displayName, item.name, item.typeName ?? "", item.description ?? ""].join("\n").toLowerCase();
  const themes = () => itemThemes(item);
  return query.split(/\s+/).filter(Boolean).every((word) => text.includes(word) || (word.length >= 3 && themes().some((t) => t.words.some((w) => w.startsWith(word)))));
}
