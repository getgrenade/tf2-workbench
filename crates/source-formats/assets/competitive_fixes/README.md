# Competitive animation fixes

By AndyO, donated to TF2 Workbench. Each file is the `<class>_animations.mdl` of one of his custom-folder mods, holding the one
sequence it fixes (`competitive_winnerstate_idle` or `competitive_loserstate_idle`); the program loads it ahead of the game's own
animation file (see `src/competitive_fixes.rs`).

- Pyro: winner (grenades, pouch, torso no longer squashes, posture) and loser (grenades, pouch, feet, torso)
- Soldier: loser (grenades, coat clipping, shoulders)
- Demoman: loser (grenades) and winner (actually holds the Grenade Launcher)
- Heavy: loser (pouch, bandolier, arms and hands) and winner (bandolier, pouch, shoulders and hands)
- Scout: winner (hand, shoulders, posture) and loser (dog tags back)
- Medic: loser
