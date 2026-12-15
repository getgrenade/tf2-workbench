import { isUnobtainableItem } from "./robotItems";
import type { ItemInfo } from "./payload";
import { GRADES } from "./warPaints";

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
  /** What else of the item's own data puts it in it (its item type, its equip regions, its restriction); medals too. */
  test?: (item: ItemInfo) => boolean;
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
  {
    label: "Pet",
    words: ["pet", "pets", "companion", "buddy", "mascot"],
    name: words("pet|pocket|companion|buddy|sidekick|plush\\w*|teddy"),
    test: (item) => PET_TYPES.has(typeOf(item)),
  },
  {
    label: "Animal",
    words: ["animal", "critter", "creature"],
    name: words("animals?|bears?|birds?|birdie|cats?|kitty|kitten|dogs?|pugs?|puggy\\w*|puppy|pooch|hound\\w*|mutt|wolf|wolves|fox|owl|hoot\\w*|eagle|hawk|falcon|crow|raven|rooster|chicken|hen|cockatoo|duck\\w*|ducky|quack\\w*|goose|swan|pigeon|dove|seagull|gull|flamingo|peacock|penguin|parrot|polly|toucan|quetzal|ostrich|emu|kiwi|robin|songbird|tweeter|fish\\w*|shark|squid|octopus|cephalopod|crab|lobster|prawn|shrimp|frog|toad|newt|lizard|chameleon|iguana|gecko|snake|serpent|boomslang|python|cobra|crocs?|crocodiles?|gator|alligator|turtle|tortoise|bats?|bee|bees|bumble|bug|beetle|spider|tarantula|scorpion|horse|pony|unicorn|balloonicorn|reindoonicorn|cow|bull|ox|pig|hog|boar|goat|ram|sheep|lamb|rabbit|bunny|hare|mouse|mice|rat|hamster|squirrel|raccoon|racc|skunk|badger|beaver|otter|monkey|ape|gorilla|chimp|capuchin|baboon|tiger|lion|panther|leopard|cheetah|jaguar|cougar|lynx|camel|kangaroo|koala|wallaby|platypus|dingo|deer|reindeer|caribou|moose|elk|antler\\w*|yak|bison|buffalo|rhino|hippo|elephant|giraffe|zebra|walrus|seal|whale|dolphin|crustacean|snail|slug|worm|maggot|larva|grub|yeti|bigfoot|bugfoot|dragon|griffin|phoenix|kraken"),
    test: (item) => /^tf_wearable_(birdhead|spiritanimal)$/.test(typeOf(item)),
  },
  {
    label: "Promotional",
    words: ["promotional", "promo"],
    test: (item) => PROMOTIONAL.has(plain(item.displayName)) || PROMOTIONAL.has(plain(item.name)),
  },
  {
    label: "Restricted",
    words: ["restricted", "full moon"],
    // (worn only at Halloween or a full moon, or seen only in Pyroland: the items the game shows only now and then)
    test: (item) => !!(item.halloween || item.pyroland),
  },
  // (the items no one can have: the robots' own and the hats never given out, marked "!" on their tiles; see isUnobtainableItem)
  {
    label: "Unreleased",
    words: ["unreleased", "unobtainable"],
    test: (item) => isUnobtainableItem(item),
  },
  {
    label: "Unused",
    words: ["unused", "cut"],
    test: (item) => isUnobtainableItem(item),
  },
  {
    label: "Quickswitch",
    words: ["quickswitch", "quick", "switch"],
    // (a hat that covers the whole head: its equip region whole_head, worn in the hat's place)
    test: (item) => item.equipRegions?.includes("whole_head") && (item.slot === "head" || item.equipRegions.includes("hat")),
  },
];

/** A name as the lists below compare them: lower case, letters and digits only, without a leading "The". */
const plain = (name: string) => name.toLowerCase().replace(/^the\s+/, "").normalize("NFD").replace(/[^a-z0-9]/g, "");

/**
 * The promotional items (the Team Fortress Wiki's list: given for buying another game or a soundtrack, for a community event, by a
 * partner), by name: the game's data does not mark them.
 */
const PROMOTIONAL = new Set([
  "Alien Swarm Parasite", "Prinny Machete", "Prinny Hat", "Prinny Pouch", "Faerie Solitaire Pin", "Crosslinker's Coil", "Frying Pan", "Ellis' Cap",
  "Dadliest Catch", "Reissued Iron Curtain", "Reissued Enthusiast's Timepiece", "Reissued Lugermorph", "Reissued License to Maim", "Reissued Dangeresque, Too?",
  "Stahlhelm", "Pilotka", "Fishcake", "SpaceChem Pin", "Spiral Sallet", "Lo-Fi Longwave", "Wiki Cap", "Mann Co. Cap", "World Traveler's Hat",
  "Mann Co. Online Cap", "Professor Speks", "Proof of Purchase", "Horace", "Party Hat", "Spirit of Giving", "Secret Saxton", "Dr. Grordbort's Crest",
  "Dr. Grordbort's Copper Crest", "Dr. Grordbort's Silver Crest", "Black Rose", "Nostromo Napalmer", "Alien Cranium", "Biomech Backpack", "Xeno Suit",
  "MK 50", "Sharp Dresser", "Dashin' Hashshashin", "Russian Rocketeer", "Lone Star", "Awesomenauts Badge", "Arkham Cowl", "Fear Monger", "Firefly",
  "Doe-Boy", "Person in the Iron Mask", "Blind Justice", "Pounding Father", "Vox Diabolus", "Sydney Straw Boat", "Steel Songbird", "Big Daddy",
  "First American", "Mister Bubbles", "Brimstone", "Buck Turner All-Stars", "Anger", "Brütal Bouffant", "Shred Alert", "Grizzled Growth", "Last Straw",
  "Prize Plushy", "Heavy Artillery Officer's Cap", "Combat Medic's Crusher Cap", "Heroic Companion Badge", "AWPer Hand", "Bolt Action Blitzer",
  "Short Circuit", "Widowmaker", "Machina", "Diamondback", "Purity Fist", "Nanobalaclava", "Company Man", "Deus Specs", "Lacking Moral Fiber Mask",
  "Whale Bone Charm", "Ham Shank", "Wilson Weave", "Dragonborn Helmet", "Pip-Boy", "Ball-Kicking Boots", "Merc's Pride Scarf", "Mask of the Shaman",
  "Void Monk Hair", "Tribal Bones", "Grenadier Helm", "Ninja Cowl", "Quäckenbirdt", "Chief Constable", "Siberian Sophisticate", "Deadliest Duckling",
  "That '70s Chapeau", "Hitt Mann Badge", "Hero's Hachimaki", "Battle Bob", "Bushman's Boonie", "Merc Medal", "Foster's Facade", "Stockbroker's Scarf",
  "Bolgan", "Bolgan Family Crest", "Warsworn Helmet", "Jungle Booty", "Crown of the Old Kingdom", "Tomb Readers", "Bill's Hat", "Planeswalker Goggles",
  "Planeswalker Helm", "Conjurer's Cowl", "Essential Accessories", "Superfan", "Athletic Supporter", "Hetman's Headpiece", "Janissary Ketche",
  "Killer Exclusive", "Brain Bucket", "Dead Cone", "Reissued Dealer's Visor", "Dealer's Visor", "Iron Curtain", "Enthusiast's Timepiece", "Lugermorph",
  "Dangeresque, Too?", "License to Maim", "Long Fall Loafers", "Necronomicrown", "Samson Skewer", "Bloodhound", "Dapper Disguise", "Companion Cube Pin",
  "Original", "Quadwrangler", "Professor's Pineapple", "Atomic Accolade", "Wingstick", "Maul", "Sun-on-a-Stick", "Sharpened Volcano Fragment",
  "Apoco-Fists", "Cold War Luchador", "Mark of the Saint", "Big Kill", "Max's Severed Head", "Cockfighter", "Scrap Pack", "Flying Guillotine",
  "Neon Annihilator", "Huo-Long Heater", "Red-Tape Recorder", "Champ Stamp", "Triad Trinket", "Human Cannonball", "Marxman", "Triclops", "Flamingo Kid",
  "Fortified Compound", "Gilded Guard", "Dread Hiding Hood", "Criminal Cloak", "Baronial Badge", "Cross-Comm Express", "Cross-Comm Crash Helmet",
  "Doublecross-Comm", "Tomb Wrapper", "Croft's Crest", "Fortune Hunter", "Fan O'War", "Concheror", "Conniver's Kunai", "Half-Zatoichi", "Samur-Eye",
  "Dread Knot", "Geisha Boy", "Noh Mercy", "Freedom Staff", "King of Scotland Cape", "Stovepipe Sniper Shako", "Foppish Physician", "Distinguished Rogue",
  "Menpo", "K-9 Mane", "Beastly Bonnet", "Cheet Sheet", "Centurion", "Steel Sixpack", "Tartan Shade", "Tartantaloons", "Hardy Laurel", "War Head",
  "Point and Shoot", "El Jefe", "Three-Rune Blade", "Hero's Tail", "Sign of the Wolf's School", "Der Maschinensoldaten-Helm", "Die Regime-Panzerung",
  "Lumbricus Lid", "Area 451", "Crafty Hair", "Vigilant Pin", "Conspiracy Cap", "Public Accessor", "Robot Chicken Hat", "Boiling Point", "B.M.O.C.",
  "Ebenezer", "Holiday Headcase", "Bounty Hat", "Treasure Hat", "Hat of Undeniable Wealth and Respect", "Humanitarian's Hachimaki", "Benefactor's Kanmuri",
  "Magnanimous Monarch", "Archimedes", "Balloonicorn", "Grandmaster", "Spycrab", "Brigade Helm", "Glengarry Bonnet", "Tyrant's Helm", "Stainless Pot",
  "Respectless Rubber Glove", "Scotsman's Stove Pipe", "Officer's Ushanka", "Tough Guy's Toque", "Engineer's Cap", "Texas Ten Gallon",
  "Backbiter's Billycock", "Camera Beard", "Bonk Helm", "Otolaryngologist's Mirror", "Master's Yellow Belt", "TF2VRH", "Aperture Labs Hard Hat",
  "Resurrection Associate Pin", "Earbuds", "Pyrovision Goggles", "Tux", "Randolph the Blood-Nosed Caribou", "Smissmas Caribou", "Sack Fulla Smissmas",
  "War on Smissmas Battle Socks", "War on Smissmas Battle Hood", "Portable Smissmas Spirit Dispenser", "Towering Pillar of Summer Shades", "Summer Shades",
  "Little Bear", "Nabler", "Righteous Bison", "Leviathan", "Ye Olde Baker Boy", "Vintage Tyrolean", "Professional's Panama",
].map(plain));

/** The item types of pets: the pocket buddies, mascots, spooky companions, undead pets and spirit animals. */
const PET_TYPES = new Set(["pocketbuddy", "mascot", "spookycompanion", "undeadpet", "spiritanimal"].map((t) => `tf_wearable_${t}`));
const typeOf = (item: ItemInfo) => item.typeToken ?? "";

const themeCache = new WeakMap<ItemInfo, Theme[]>();

/** The themes an item is in (see Theme); a medal or badge only by its events and data, not by its words (a cup's "battlefield"). */
export function itemThemes(item: ItemInfo): Theme[] {
  let themes = themeCache.get(item);
  if (!themes) {
    const events = item.events ?? [];
    themes = THEMES.filter((t) => t.events?.some((e) => events.includes(e)) || !!t.test?.(item)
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
  // (its grade as the game names it: "elite", "mercenary grade")
  const grade = item.grade ? GRADES[item.grade]?.name : undefined;
  const text = [item.displayName, item.name, item.typeName ?? "", item.description ?? "", grade ? `${grade} grade` : ""].join("\n").toLowerCase();
  const themes = () => itemThemes(item);
  return query.split(/\s+/).filter(Boolean).every((word) => text.includes(word) || (word.length >= 3 && themes().some((t) => t.words.some((w) => w.startsWith(word)))));
}
