/** The holidays the game dresses a map for (kHoliday_TFBirthday, kHoliday_HalloweenOrFullMoon, kHoliday_Christmas). */
export type Holiday = "none" | "birthday" | "halloween" | "christmas";

/**
 * The model the game gives a kit of the map (one with the game's own model): in Halloween vision (on at Halloween) a medkit's Halloween
 * one; in Pyrovision, or on the TF2 birthday, the birthday one (CHealthKit / CAmmoPack: GetDefaultPowerupModel, their vision mode model
 * overrides, C_BaseEntity::ValidateModelIndex taking Halloween's first); otherwise its own. Christmas changes no kit.
 */
export function kitModel(kind: string, holiday: Holiday, pyroland: boolean): string {
  if (holiday === "halloween" && kind.startsWith("medkit_")) return `models/props_halloween/halloween_${kind}.mdl`;
  if (pyroland || holiday === "birthday") return `models/items/${kind}_bday.mdl`;
  return `models/items/${kind}.mdl`;
}
