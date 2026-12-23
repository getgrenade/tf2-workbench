/**
 * The class taunts a weapon plays (the game picks the taunt by the weapon held: scripts/talker/tf.txt's ConceptPlayerTaunt rules, their
 * WeaponIs... criteria from response_rules.txt), by class and the taunt's sequence: the items that play it, the stock one first.
 * Made from those files and items_game.txt (each item of a criterion's item class, name or type, for the classes that use it).
 */
export const TAUNT_WEAPONS: Record<string, Record<string, number[]>> = {
  demoman: {"taunt08": [130], "taunt01": [20, 130, 207, 265, 661, 797, 806, 886, 895, 904, 913, 962, 971, 1150, 15009, 15012, 15024, 15038, 15045, 15048, 15082, 15083, 15084, 15113, 15137, 15138, 15155], "taunt02": [19, 154, 172, 206, 308, 423, 996, 1007, 1151, 15077, 15079, 15091, 15092, 15116, 15117, 15142, 15158], "taunt03": [1, 191, 609], "taunt09": [132, 172, 266, 327, 357, 404, 482, 1082], "taunt04": [307]},
  engineer: {"taunt01": [9, 199, 527, 588, 997, 1141, 1153, 15003, 15016, 15044, 15047, 15085, 15109, 15132, 15133, 15152], "taunt02": [22, 140, 160, 209, 294, 1086, 1202, 15013, 15018, 15035, 15041, 15046, 15056, 15060, 15061, 15100, 15101, 15102, 15126, 15148, 30666, 30668], "taunt03": [7, 155, 169, 197, 329, 528, 589, 662, 795, 804, 884, 893, 902, 911, 960, 969, 15073, 15074, 15075, 15114, 15139, 15140, 15156], "taunt07": [141, 1004], "taunt09": [142]},
  heavy: {"taunt01": [15, 41, 202, 298, 312, 424, 654, 793, 802, 811, 832, 850, 882, 891, 900, 909, 958, 967, 1206, 15004, 15020, 15026, 15031, 15040, 15055, 15086, 15087, 15088, 15098, 15099, 15123, 15124, 15125, 15147], "taunt03": [5, 43, 195, 239, 310, 331, 423, 426, 587, 656, 1084, 1100, 1184], "taunt02": [11, 199, 425, 1141, 1153, 15003, 15016, 15044, 15047, 15085, 15109, 15132, 15133, 15152], "taunt05": [43, 239, 310, 331, 426, 1084, 1100, 1184], "taunt04": [42, 159, 311, 433, 863, 1002, 1190]},
  medic: {"taunt01": [17, 36, 204, 305, 412, 413, 1079], "taunt02": [29, 35, 211, 411, 423, 663, 796, 805, 885, 894, 903, 912, 961, 970, 998, 15008, 15010, 15025, 15039, 15050, 15078, 15097, 15120, 15121, 15122, 15145, 15146], "taunt03": [8, 37, 173, 198, 304, 413, 1003, 1143], "taunt06": [35], "taunt08": [37, 1003]},
  pyro: {"taunt01": [21, 40, 208, 215, 594, 659, 741, 798, 807, 887, 896, 905, 914, 963, 972, 1146, 1178, 15005, 15017, 15030, 15034, 15049, 15054, 15066, 15067, 15068, 15089, 15090, 15115, 15141, 30474], "taunt02": [12, 39, 199, 351, 415, 595, 740, 1081, 1141, 1153, 1180, 1181, 15003, 15016, 15044, 15047, 15085, 15109, 15132, 15133, 15152], "taunt03": [2, 38, 153, 192, 214, 326, 348, 457, 466, 593, 739, 1000], "taunt_bubbles": [741], "taunt_scorch_shot": [740], "taunt_lollichop": [739]},
  scout: {"taunt04": [46, 163, 1145], "taunt01": [13, 45, 200, 669, 799, 808, 888, 897, 906, 915, 964, 973, 1078, 1103, 15002, 15015, 15021, 15029, 15036, 15053, 15065, 15069, 15106, 15107, 15108, 15131, 15151, 15157], "taunt02": [23, 160, 209, 220, 222, 294, 449, 773, 812, 833, 1121, 1202, 15013, 15018, 15035, 15041, 15046, 15056, 15060, 15061, 15100, 15101, 15102, 15126, 15148, 30666], "taunt03": [0, 190, 221, 317, 325, 349, 355, 450, 452, 572, 648, 660, 999, 30667], "taunt05": [44, 450], "taunt01_alt": [45, 448, 772, 1078]},
  sniper: {"taunt01": [14, 201, 230, 402, 526, 664, 752, 792, 801, 851, 881, 890, 899, 908, 957, 966, 1098, 15000, 15007, 15019, 15023, 15033, 15059, 15070, 15071, 15072, 15111, 15112, 15135, 15136, 15154, 30665], "taunt02": [16, 203, 751, 1149, 15001, 15022, 15032, 15037, 15058, 15076, 15110, 15134, 15153], "taunt03": [3, 171, 193, 232, 401, 423], "taunt04": [56, 1005, 1092]},
  soldier: {"taunt01": [18, 205, 228, 237, 414, 513, 658, 730, 800, 809, 889, 898, 907, 916, 965, 974, 1085, 1104, 15006, 15014, 15028, 15043, 15052, 15057, 15081, 15104, 15105, 15129, 15130, 15150], "taunt04": [10, 199, 415, 1141, 1153, 15003, 15016, 15044, 15047, 15085, 15109, 15132, 15133, 15152], "taunt03": [6, 128, 154, 196, 416, 447, 775], "taunt05": [128, 775], "taunt07": [127, 357, 730], "taunt02": [129, 226, 354, 423, 442, 1001], "taunt08": [441]},
  spy: {"taunt01": [24, 61, 161, 210, 224, 460, 525, 649, 1006, 1142, 15011, 15027, 15042, 15051, 15062, 15063, 15064, 15103, 15127, 15128, 15149], "taunt02": [735, 638, 736], "taunt03": [4, 194, 225, 356, 461, 574, 638, 649, 665, 727, 794, 803, 883, 892, 901, 910, 959, 968, 15080, 15094, 15095, 15096, 15118, 15119, 15143, 15144], "taunt04": [27], "taunt05": [27]},
};

/** The items that play a class's taunt sequence (the stock one first), or none for a taunt no weapon plays. */
export function tauntWeaponIds(gameClass: string, sequence: string): number[] {
  return TAUNT_WEAPONS[gameClass]?.[sequence.toLowerCase()] ?? [];
}

/**
 * The taunt a weapon plays of a class's rules (`[sequence, ids]`): of those naming it, the one the game would pick. The response system takes
 * the rule of the highest score, and a weapon's own criterion (its `item_name`, weight 10: WeaponIsRainblower, WeaponIsScorchShot ...) outscores
 * its weapon class's (`playerweapon`, weight 1: WeaponIsFlamethrower): here the rule that names the fewest items, the one made for it.
 */
export function weaponTauntOf(rules: readonly (readonly [string, readonly number[]])[], id: number): string | undefined {
  let best: readonly [string, readonly number[]] | undefined;
  for (const rule of rules) if (rule[1].includes(id) && (!best || rule[1].length < best[1].length)) best = rule;
  return best?.[0];
}

/** CTFShotgun_Revenge::GetWorldModelIndex: the Frontier Justice is a guitar while the Engineer plays its taunt. */
export const FRONTIER_JUSTICE_GUITAR = "models/player/items/engineer/guitar.mdl";
export const FRONTIER_JUSTICES = [141, 1004];
