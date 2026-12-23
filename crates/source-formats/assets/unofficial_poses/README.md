# Unofficial poses

Poses that are not in the game, shipped with the program and marked unofficial in its sequence lists.

- `soldier_war.mdl`, `demo_war.mdl`: the Soldier's and the Demoman's WAR! update poses, which Valve made for the loadout's item preview
  and later removed, brought back by AndyO (his mod's `<class>_user_animations.mdl`) and donated to TF2 Workbench. Each holds one
  cycle through three poses (`item_preview_soldier`, `item_preview_demo`); the program lists each pose on its own too
  ("Soldier WAR pose 1" to 3, "Demoman WAR pose 1" to 3). See `src/unofficial_poses.rs`.
- `<class>_andy*.mdl`: AndyO's own pose sets, donated to TF2 Workbench. In the game each replaces the class's `selectionMenu_StartPose`
  (his mods' `<class>_animations.mdl`) or `item_preview` (`<class>_user_animations.mdl`: the bat, rocket launcher, shotgun and casual
  poses); each frame is a pose for some weapons. Here each comes as a new sequence named after the set ("Pyro melee poses (AndyO)"),
  with a note on what its frames are for (from his read-mes). See `src/unofficial_poses.rs`.
- `pyro_sit.mdl`: the supplied Pyro sit animation, added as an unofficial sequence named `pyro_sit`.
- `scout_marketing_pose.mdl`, `heavy_marketing_pose.mdl`: the supplied marketing animations, listed as frame-5 poses "Crazy Legs" and
  "WAR! Update Pose" with their Scattergun and Minigun equipped and the `happyBig` face flex set to 1.
- `heavy_meet_the_heavy.mdl`: the supplied four-part Meet the Heavy animation combined in order as one 24-fps, 1446-frame sequence,
  recentered on Heavy's standard root and with his Minigun equipped automatically.
- `scout_meet_the_scout.mdl`, `scout_meet_the_scout_sandvich.mdl`, `heavy_meet_the_scout.mdl`: the supplied Meet the Scout poses
  (each a `<class>_user_animations.mdl` whose `item_preview` holds them), listed last as "Meet the Scout", "Meet the Scout w/ Sandwich"
  and the Heavy's "Meet the Scout (Heavy)".
- `spy_smoke.mdl`: the supplied unused Spy cigarette taunt, a whole `spy_animations.mdl` whose `taunt04` is the taunt: only that
  sequence and its layer (`layer_taunt_spy_smoke`) are taken from it, listed last as "Unused Spy Cigarette Taunt".
