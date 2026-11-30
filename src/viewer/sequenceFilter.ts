/**
 * Sequences of the player models that are of no use for showing a character: the aim matrices, the gestures, the reloads, the
 * ragdoll poses, the hand and arm pose layers, everything for swimming, the attacks (standing and crouching), the flinches, and the
 * jump landings, the arm slayer and body layers, placing a sapper, the melee swings, the Passtime ball throws (`PASSTIME_throw_...`, `throw_fire`), the grappling hook and steering layers, every kart sequence, the air-walk attacks, and the sequences that are only there for the game's own testing and reference (`user_ref`, `test...`, and the one called just `all`), the Pyro's `taunt_sit` (broken), and the Yeti Smash's
 * own (`taunt_yeti`, `taunt_yeti_layer`: only of use with that taunt equipped, which plays them itself).
 * `all` is matched as a whole name, since it is part of many good ones (stand_MELEE_ALLCLASS).
 */
const JUNK = /aimmatrix|gesture|reload|ragdoll|attack_?swim|attackstand|attackcrouch|a_flinch|user_ref|placesapper|jumpland|armslayer|bodylayer|melee_(allclass_)?(crouch_)?swing|spell_arm_pose|r_handposes|r_armposes|swim|passtime_throw|throw_fire|a_grapple|a_steer|kart|attackairwalk|(^|_)test|^all$|^taunt_sit$|^taunt_yeti(_layer)?$/i;

/** The Yeti Smash's sequences: never in the list, only played by the taunt (the Heavy is gone until the Yeti's punch, and it has no Yeti). */
export function isTauntOnlySequence(name: string): boolean {
  return /^taunt_yeti(_layer)?$/i.test(name);
}

export function isJunkSequence(name: string): boolean {
  return JUNK.test(name);
}

