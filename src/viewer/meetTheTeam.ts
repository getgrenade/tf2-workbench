/**
 * Where each merc stands in the Meet the Team line-up (the supplied SFM session accurate_class_lineup.dmx): Source units from the middle of
 * the nine, in the view's frame as the line-up faces the camera (the session's turned a quarter so its front looks at it): across to
 * the right (x) and toward the camera (z), and how each is turned from facing it (degrees). Their poses, weapons and faces are the
 * classes' own "Meet the Team" poses (crates/source-formats/src/meet_the_team.rs).
 */
export const MEET_THE_TEAM: { cls: string; across: number; toward: number; yaw: number }[] = [
  { cls: "pyro", across: -90.37, toward: -18.59, yaw: -9.99 },
  { cls: "engineer", across: -68.28, toward: -34.06, yaw: 9.05 },
  { cls: "spy", across: -41.6, toward: -15.37, yaw: -32.12 },
  { cls: "heavy", across: -12.37, toward: 12.3, yaw: -18.11 },
  { cls: "sniper", across: 15.73, toward: -1.03, yaw: -0.01 },
  { cls: "scout", across: 19.46, toward: 35.54, yaw: 2.91 },
  { cls: "soldier", across: 33.99, toward: 6.73, yaw: -3.98 },
  { cls: "demo", across: 62.75, toward: 17.74, yaw: -36.66 },
  { cls: "medic", across: 80.69, toward: -3.26, yaw: 0.27 },
];
