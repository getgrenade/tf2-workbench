/**
 * Poses a two-character pose brings its other character in that are not sequences of the game's or of the program's files: an SFM
 * session's pose of a whole skeleton (exported as a DMX animation), each bone's local position and rotation, the root's in the frame of
 * the character that brought it (they stand at the same place). See addPosePartner in tab.ts.
 */
import type { PoseData } from "./poseRig";

export interface PartnerPose {
  /** Each bone it poses, by name: its local position (x y z) and rotation (x y z w); the root bone's in the model's Source frame. */
  bones: [string, number, number, number, number, number, number, number][];
}

export const PARTNER_POSES: Record<string, PartnerPose> = {
  // the Heavy lying dead under the Soldier's boot, for the Soldier's WAR pose 1 (the supplied heavydead_pose.dmx, from the SFM session
  // the Soldier's pose was made in: its model's placement is put into the pelvis)
  "Heavy dead (WAR pose 1)": { bones: [
    ["bip_pelvis", -9.3544, 25.1046, 6.9443, -0.58696, 0.80959, 0.0027, 0.00627],
    ["bip_spine_0", 0.1292, -6.0633, 0.1065, -0.05727, 0.02808, 0.0129, 0.99788],
    ["bip_spine_1", 0.0, -7.4462, 0.0, -0.03769, 0.01203, -0.00594, 0.9992],
    ["bip_spine_2", -0.0, -8.167, 0.0, 0.06621, -0.01267, -0.00353, 0.99772],
    ["bip_spine_3", 0.0, -7.059, 0.0, 0.21409, -0.00235, -0.00052, 0.97681],
    ["bip_collar_R", -2.1314, -5.8058, -7.1946, 0.11926, 0.24851, 0.66143, 0.69752],
    ["bip_upperArm_R", -0.0, 14.0619, 0.0, 0.45042, 0.22161, 0.18221, 0.84547],
    ["bip_lowerArm_R", 17.6709, -0.0, -0.0, 0.0003, -0.01769, -0.08964, 0.99582],
    ["bip_hand_R", 15.1755, 0.0, 0.0, -0.03384, -0.11886, -0.6253, 0.77053],
    ["weapon_bone", 4.4985, 6.1562, -2.0194, -0.70711, 0.0, 0.0, 0.70711],
    ["weapon_bone_1", 4.4985, 8.3571, -2.0194, -0.70711, 0.0, 0.0, 0.70711],
    ["weapon_bone_2", 4.4985, 8.3571, -2.0194, -0.70711, 0.0, 0.0, 0.70711],
    ["bip_thumb_0_R", 2.4401, 1.9741, -3.8366, -0.37006, 0.21607, -0.04408, 0.90246],
    ["bip_thumb_1_R", -0.0001, 4.365, 0.0, 0.29223, 0.0, 0.0, 0.95635],
    ["bip_thumb_2_R", -0.0, 1.7933, 0.0, -0.15331, 0.0, 0.0, 0.98818],
    ["bip_index_0_R", 0.7516, 6.8597, -4.6006, 0.03197, 0.778, -0.06926, 0.62362],
    ["bip_index_1_R", -0.0, 3.6007, 0.0, 0.1107, 0.0, 0.0, 0.99385],
    ["bip_index_2_R", 0.0, 2.2628, 0.0001, 0.09427, 0.0, 0.0, 0.99555],
    ["bip_middle_0_R", 0.713, 6.7834, -1.9472, 0.15064, 0.81337, -0.06724, 0.55786],
    ["bip_middle_1_R", -0.0, 4.7298, 0.0001, 0.18457, 0.0, 0.0, 0.98282],
    ["bip_middle_2_R", 0.0, 2.7585, -0.0001, 0.04578, 0.0, 0.0, 0.99895],
    ["bip_ring_0_R", 1.6811, 6.5766, 0.6398, -0.17307, -0.82192, 0.11675, -0.52996],
    ["bip_ring_1_R", 0.0, 3.7811, 0.0, 0.13729, 0.0, 0.0, 0.99053],
    ["bip_ring_2_R", -0.0, 2.3983, 0.0001, 0.14631, 0.0, 0.0, 0.98924],
    ["bip_pinky_0_R", 2.6398, 6.5528, 2.6416, 0.25822, 0.83176, -0.0936, 0.48242],
    ["bip_pinky_1_R", 0.0, 3.015, -0.0, 0.15711, 0.0, 0.0, 0.98758],
    ["bip_pinky_2_R", -0.0, 1.8782, 0.0, 0.17835, 0.0, 0.0, 0.98397],
    ["effect_hand_R", 3.255, 3.3283, -0.7015, 0.0072, 0.12698, -0.02975, 0.99143],
    ["prp_bullet_shoulder", -6.1562, 10.9294, 1.7818, 0.73881, -0.63191, 0.16246, 0.16867],
    ["bip_neck", 0.0, -7.6677, 0.0, -0.04349, 0.00151, -0.01587, 0.99893],
    ["bip_head", -0.0, -3.8807, 0.0, -0.44374, -0.2106, 0.03922, 0.87018],
    ["bip_collar_L", 2.1314, -5.8058, -7.1946, 0.77483, -0.56741, 0.27497, -0.04562],
    ["bip_upperArm_L", -0.0, -14.0619, -0.0, -0.27368, 0.84035, 0.43035, -0.18362],
    ["bip_lowerArm_L", 17.6709, 0.0, -0.0, -0.69969, -0.10993, 0.09557, 0.69944],
    ["bip_hand_L", 15.1755, 0.0, -0.0, -0.31778, 0.55624, 0.68359, 0.34974],
    ["weapon_bone_L", -4.9661, -6.0262, 2.1727, 0.0, 0.0, 0.0, 1.0],
    ["weapon_bone_3", -4.9661, -6.0262, 2.1727, 0.0, 0.0, 0.0, 1.0],
    ["weapon_bone_4", -4.9661, -6.0262, 2.1727, 0.0, 0.0, 0.0, 1.0],
    ["bip_index_0_L", -0.7516, -6.8597, 4.6006, 0.01866, 0.77881, -0.05986, 0.62412],
    ["bip_index_1_L", 0.0, -3.6007, 0.0, 0.18928, 0.0, 0.0, 0.98192],
    ["bip_index_2_L", -0.0, -2.2628, 0.0, 0.01972, 0.0, 0.0, 0.99981],
    ["bip_middle_0_L", -0.713, -6.7834, 1.9472, 0.14504, 0.81449, -0.07637, 0.55653],
    ["bip_middle_1_L", 0.0, -4.7298, -0.0, 0.25836, 0.0, 0.0, 0.96605],
    ["bip_middle_2_L", 0.0, -2.7584, 0.0, 0.04578, 0.0, 0.0, 0.99895],
    ["bip_ring_0_L", -1.6811, -6.5767, -0.6398, -0.17262, -0.82202, 0.11606, -0.53011],
    ["bip_ring_1_L", 0.0, -3.7811, -0.0, 0.32742, 0.0, 0.0, 0.94488],
    ["bip_ring_2_L", 0.0, -2.3984, 0.0, 0.17083, 0.0, 0.0, 0.9853],
    ["bip_pinky_0_L", -2.6397, -6.5528, -2.6417, 0.26417, 0.8637, -0.07516, 0.42259],
    ["bip_pinky_1_L", 0.0, -3.015, 0.0, 0.2693, 0.0, 0.0, 0.96306],
    ["bip_pinky_2_L", 0.0, -1.8782, 0.0, 0.28679, 0.0, 0.0, 0.95799],
    ["bip_thumb_0_L", -2.4401, -1.9742, 3.8366, -0.33479, 0.13829, -0.12916, 0.9231],
    ["bip_thumb_1_L", 0.0, -4.365, 0.0, 0.30141, 0.0, 0.0, 0.95349],
    ["bip_thumb_2_L", 0.0, -1.7932, -0.0, -0.15331, 0.0, 0.0, 0.98818],
    ["effect_hand_L", -3.255, -3.3283, 0.7015, 0.12697, -0.0072, 0.99143, 0.02975],
    ["prp_bullet_backUpper", -5.7418, -2.8611, 7.7005, -0.99838, 0.0, 0.0, 0.0568],
    ["medal_bone", 7.768, -4.3446, -11.7138, 0.96701, 0.01306, 0.14834, 0.20666],
    ["prp_bullet_backLower", 4.93, -0.6893, 7.0434, -0.99219, 0.0, 0.0, 0.1247],
    ["prp_bullet_chestUpper", -7.0364, -6.7749, -15.4514, -0.98003, 0.00714, -0.01048, 0.19846],
    ["prp_bullet_side", 14.5133, -2.2944, -3.7749, -0.98832, 0.022, 0.0031, 0.15079],
    ["prp_bullet_chestLower", 5.8663, -4.1249, -15.9393, -0.99465, 0.0, 0.0, 0.10334],
    ["bip_hip_R", -6.0575, 6.0732, -2.2014, 0.49535, 0.73534, 0.36893, 0.2789],
    ["bip_knee_R", 13.3779, -0.0, 0.0, -0.00053, 0.03796, 0.23686, 0.9708],
    ["bip_foot_R", 16.7924, -0.0, 0.0, 0.64047, 0.26771, 0.67942, -0.23772],
    ["bip_toe_R", -0.0, 7.9412, 0.0, -0.26976, 0.0, 0.0, 0.96293],
    ["bip_hip_L", 6.0574, 6.0732, -2.2014, -0.71727, -0.52569, 0.24806, 0.38423],
    ["bip_knee_L", 13.3779, 0.0, 0.0, -0.69611, 0.13472, -0.11066, 0.69644],
    ["bip_foot_L", 16.7924, -0.0, -0.0, -0.34327, -0.33539, 0.5744, 0.66314],
    ["bip_toe_L", 0.0, -7.9412, -0.0, -0.26976, 0.0, 0.0, 0.96293],
    ["prp_pack", 10.0524, 2.0099, -4.9489, -0.94533, 0.14316, 0.0074, 0.29291],
    ["mvm", -3.6569, -1.7698, 3.5346, -0.09549, 0.0231, 0.99506, 0.01457],
    ["prop_bone", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
    ["prop_bone_1", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
    ["prop_bone_2", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
    ["prop_bone_3", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
    ["prop_bone_4", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
    ["prop_bone_5", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
    ["prop_bone_6", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
    ["viewTarget", 7.3861, 17.1649, 48.5217, 0.61822, 0.01025, 0.78462, 0.04554],
  ] },
};

/**
 * Where a pose's partner stands, from where the character that brought it stands (that character's frame: x across, y up, z toward the
 * camera when he faces it; Source units), and how much more he is turned (degrees about up). Meet the Scout's Heavy lies beside the
 * Scout, not at his feet: placed by hand to sit as in the film (Chickenman).
 */
export const PARTNER_PLACES: Record<string, { at: [number, number, number]; yaw: number }> = {
  "Meet the Scout (Heavy)": { at: [16.5519, 1.462, 20.9811], yaw: 97.0862 },
};

/**
 * A prop a pose stands on (the Soldier's WAR pose 1: his left boot on a sack), added with the pose where the character stands: its model,
 * its root bone's place in the character's Source frame, the bones whose meshes are left out (scaled to nothing), and its name.
 */
export interface PoseProp {
  model: string; root: [number, number, number]; hide: string[]; name: string;
  /** Where it stands from the character (his frame, as PARTNER_PLACES), its rotation (pitch, yaw more than his, roll; degrees) and its
   * scale (times his): placed by hand to sit as in the reference (Chickenman). */
  place?: { at: [number, number, number]; rot: [number, number, number]; scale: number };
}

export const POSE_PROPS: Record<string, PoseProp> = {
  // the coffee sack of the Soldier's coffee taunt (its prop wupass_mug.mdl: the sack on its root, the mug on weapon_bone_L, left out), on
  // the floor under his raised left boot (frame 5 of item_preview_soldier: the boot at 7.8, 10.7, 23.1; the sack 20 units tall)
  "Soldier WAR pose 1": { model: "models/player/items/taunts/wupass_mug/wupass_mug.mdl", root: [6.4, 6.5, 14.1], hide: ["weapon_bone_L"], name: "Coffee sack",
    place: { at: [-3.3231, -1.5575, 6.2698], rot: [-3.7091, 139.6516, 97.233], scale: 1.2836 } },
};

/** A pose prop's pose on its skeleton: `base` with its root moved and the hidden bones scaled to nothing. */
export function posePropPose(prop: PoseProp, boneNames: string[], base: PoseData): PoseData {
  const pos = base.pos.slice(), quat = base.quat.slice();
  const scale = base.scale?.slice() ?? new Float32Array(base.pos.length).fill(1);
  pos.set(prop.root, 0);
  for (const name of prop.hide) {
    const b = boneNames.findIndex((n) => n.toLowerCase() === name.toLowerCase());
    if (b >= 0) scale.set([0, 0, 0], b * 3);
  }
  return { pos, quat, scale };
}

/** A partner pose on a skeleton: `base` (its reference pose) with the pose's bones, matched by name; null when none matches. */
export function partnerPose(entry: PartnerPose, boneNames: string[], base: PoseData): PoseData | null {
  const pos = base.pos.slice();
  const quat = base.quat.slice();
  const index = new Map(boneNames.map((n, i) => [n.toLowerCase(), i]));
  let matched = 0;
  for (const [name, x, y, z, qx, qy, qz, qw] of entry.bones) {
    const b = index.get(name.toLowerCase());
    if (b === undefined) continue;
    pos.set([x, y, z], b * 3);
    quat.set([qx, qy, qz, qw], b * 4);
    matched++;
  }
  return matched ? { pos, quat, ...(base.scale ? { scale: base.scale.slice() } : {}) } : null;
}
