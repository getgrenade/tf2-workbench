// TF2 Workbench: preview in game (written by the app into tf/custom/tf2workbench_preview; see ingame.rs).
// It runs on every map a listen server loads, and does something only on a map the app started (its hostname, put back once read): there it puts the
// player straight on the team and class (no welcome, team or class menu), dresses the player and a bot standing in front of them in the
// loadout (__LOADOUT_SCRIPT__.nut, beside it), and again after every respawn or resupply. The wearables are made as the game makes them
// (tf_wearable, merged onto the player's bones), each with its item's definition, so the game's rules for them (bodygroups, paint, unusual
// effects) apply. Another preview on the same map is put on where the players stand (Redress), not by loading the map again.

if (Convars.GetStr("hostname") != "__HOSTNAME__") return

IncludeScript("__LOADOUT_SCRIPT__")

// No wait for more players as the first round starts (its end restarts the round, and respawns everyone: CTeamplayRoundBasedRules::
// State_Think_STARTGAME waits only for a time above 0). The setting is hidden from the console, not from a script (the game's allow list
// of them), and the game puts it back as the map ends (CGameRules::SaveConvar)
Convars.SetValue("mp_waitingforplayers_time", 0)

::WB <- {
	started = false

	// what the player wears (their own items, the last loadout's): what is on them, not only their list of wearables (the items an
	// inventory brings late are on them, not in it); the first-person ones (tf_wearable_vm) are their weapon's
	function StripWearables(player) {
		// (gathered first: a killed one's handle is gone at once, and the next is found through it)
		local worn = []
		for (local c = player.FirstMoveChild(); c; c = c.NextMovePeer()) {
			local cls = c.GetClassname()
			if (cls.find("tf_wearable") == 0 && cls != "tf_wearable_vm") worn.append(c)
		}
		foreach (w in worn) w.Kill()
	}

	// A wearable equipped as the game equips one (CEconWearable::GiveTo, EquipWearable): in the player's list of wearables, the one the
	// client works their bodygroups out of (C_TFPlayer::RecalcBodygroupsIfDirty: the Soldier's helmet off under a hat). Script can't
	// call it; a weapon's extra wearable is given that way (CTFWeaponBase::UpdateExtraWearables): the BASE Jumper's pack, made the item.
	function GiveWearable(player, item) {
		local BASE_JUMPER = 1101
		local carrier = Entities.CreateByClassname("tf_weapon_parachute")
		NetProps.SetPropInt(carrier, "m_AttributeManager.m_Item.m_iItemDefinitionIndex", BASE_JUMPER)
		NetProps.SetPropBool(carrier, "m_AttributeManager.m_Item.m_bInitialized", true)
		carrier.SetTeam(player.GetTeam())
		Entities.DispatchSpawn(carrier)
		player.Weapon_Equip(carrier)
		local w = NetProps.GetPropEntity(carrier, "m_hExtraWearable")
		// (the weapon goes, and would take its wearable off with it: RemoveExtraWearables)
		NetProps.SetPropEntity(carrier, "m_hExtraWearable", null)
		carrier.Kill()
		if (!w) return
		NetProps.SetPropInt(w, "m_AttributeManager.m_Item.m_iItemDefinitionIndex", item.def)
		NetProps.SetPropBool(w, "m_AttributeManager.m_Item.m_bInitialized", true)
		NetProps.SetPropBool(w, "m_bValidatedAttachedEntity", true)
		NetProps.SetPropEntity(w, "m_hWeaponAssociatedWith", null)
		PrecacheModel(item.model)
		Entities.DispatchSpawn(w)
		// (a wearable made by script has no model of its own: the item's, as the app picked it for the class and style; its skin is its
		// definition's for the team, the entity's own not counted: CEconItemView::GetSkin)
		w.SetModelSimple(item.model)
		if (item.paint) {
			w.AddAttribute("set item tint RGB", item.paint, -1)
			w.AddAttribute("set item tint RGB 2", item.paint2, -1)
		}
		if (item.unusual) w.AddAttribute("attach particle effect", item.unusual, -1)
	}

	// A resupply takes the weapon given here off (not the player's loadout's) and drops it on the floor, as one of another player's
	// (CTFPlayer::ValidateWeapons: its item has no account, the player's own items theirs; a bot's neither). A copy of it is never the
	// player's own: it goes, as it was not dropped.
	function ClearDrops(weapon) {
		if (!weapon) return
		local drop = null
		local drops = []
		while (drop = Entities.FindByClassname(drop, "tf_dropped_weapon")) {
			if (NetProps.GetPropInt(drop, "m_Item.m_iItemDefinitionIndex") == weapon.def) drops.append(drop)
		}
		foreach (d in drops) d.Kill()
	}

	// the weapon held, in place of the one of its slot, and taken out
	function GiveWeapon(player, item) {
		local weapon = Entities.CreateByClassname(item.cls)
		NetProps.SetPropInt(weapon, "m_AttributeManager.m_Item.m_iItemDefinitionIndex", item.def)
		NetProps.SetPropBool(weapon, "m_AttributeManager.m_Item.m_bInitialized", true)
		NetProps.SetPropBool(weapon, "m_bValidatedAttachedEntity", true)
		weapon.SetTeam(player.GetTeam())
		Entities.DispatchSpawn(weapon)
		if (item.australium) {
			weapon.AddAttribute("is australium item", 1, -1)
			weapon.AddAttribute("item style override", 1, -1)
		}
		if (item.model != "") {
			// (a workshop weapon: the stock one wearing its model, in every vision mode)
			local index = PrecacheModel(item.model)
			for (local i = 0; i < NetProps.GetPropArraySize(weapon, "m_nModelIndexOverrides"); i++) NetProps.SetPropIntArray(weapon, "m_nModelIndexOverrides", index, i)
		}
		local n = NetProps.GetPropArraySize(player, "m_hMyWeapons")
		for (local i = 0; i < n; i++) {
			local held = NetProps.GetPropEntityArray(player, "m_hMyWeapons", i)
			if (held && held.GetSlot() == weapon.GetSlot()) {
				held.Destroy()
				NetProps.SetPropEntityArray(player, "m_hMyWeapons", null, i)
			}
		}
		player.Weapon_Equip(weapon)
		player.Weapon_Switch(weapon)
	}

	function Dress(player) {
		StripWearables(player)
		foreach (item in ::WB_LOADOUT.items) GiveWearable(player, item)
		if (::WB_LOADOUT.weapon) GiveWeapon(player, ::WB_LOADOUT.weapon)
		EntFireByHandle(player, "RunScriptCode", "::WB.SetBodygroups(self)", 0.1, null, null)
	}

	// the bodygroups as the app shows them (what the items hide, and what was set by hand)
	function SetBodygroups(player) {
		foreach (group in ::WB_LOADOUT.bodygroups) {
			local index = player.FindBodygroupByName(group[0])
			if (index >= 0) player.SetBodygroup(index, group[1])
		}
	}

	function Join(player) {
		player.SetPlayerClass(::WB_LOADOUT.cls)
		NetProps.SetPropInt(player, "m_Shared.m_iDesiredPlayerClass", ::WB_LOADOUT.cls)
		player.ForceChangeTeam(::WB_LOADOUT.team, true)
		player.ForceRespawn()
	}

	// a new loadout on the map this is (the app's next preview): the class and team (a respawn), else a resupply (CTFPlayer::Regenerate:
	// the player's own items given again, then dressed, as after any other), then said done (the app waits for it, else loads the map)
	function Redress(request) {
		local before = ::WB_LOADOUT.weapon
		IncludeScript("__LOADOUT_SCRIPT__")
		for (local i = 1; i <= MaxClients(); i++) {
			local p = PlayerInstanceFromIndex(i)
			if (!p) continue
			if (p.GetTeam() != ::WB_LOADOUT.team || p.GetPlayerClass() != ::WB_LOADOUT.cls) Join(p)
			else if (p.IsAlive()) p.Regenerate(true) // (one dead is dressed when they spawn)
		}
		ClearDrops(before)
		StringToFile("__DONE__", request)
	}

	function Host() {
		for (local i = 1; i <= MaxClients(); i++) {
			local p = PlayerInstanceFromIndex(i)
			if (p && !p.IsFakeClient()) return p
		}
		return null
	}

	function Start() {
		local host = Host()
		if (!host || started) return
		started = true
		// (the next map of this game is the player's own again, unless the app sends another preview)
		SendToServerConsole("hostname \"Team Fortress\"")
		Join(host)
		// (the menus the game opened for joining: the team and class are picked already)
		SendToConsole("hidepanel info; hidepanel team; hidepanel class_red; hidepanel class_blue; hidepanel mapinfo")
		SendToServerConsole("bot -name Preview")
		::WB_VIEW.Bind()
	}

	// the bot in front of the player, a little to the side, facing them
	function PlaceBot(bot) {
		local host = Host()
		if (!host) return
		local fwd = host.EyeAngles().Forward()
		fwd.z = 0
		fwd.Norm()
		local right = Vector(fwd.y, -fwd.x, 0)
		bot.Teleport(true, host.GetOrigin() + fwd * 200 + right * 70, true, QAngle(0, host.EyeAngles().y + 180, 0), true, Vector(0, 0, 0))
	}

	// every time the game gives the player items (a spawn, a resupply, an inventory that came late: PostInventoryApplication), at once:
	// a delayed call is lost to a round restart between. The class and team (a respawn: not inside the game's own), then the loadout; the
	// bot before the player, the player seen from behind
	function Spawned(player) {
		if (player.GetTeam() != ::WB_LOADOUT.team || player.GetPlayerClass() != ::WB_LOADOUT.cls) {
			if (started) EntFireByHandle(player, "RunScriptCode", "::WB.Join(self)", 0, null, null)
			return
		}
		ClearDrops(::WB_LOADOUT.weapon)
		Dress(player)
		if (player.IsFakeClient()) PlaceBot(player)
		else {
			SendToConsole("thirdperson")
			::WB_VIEW.Spawned(player)
		}
	}

	function OnGameEvent_player_activate(params) {
		local p = GetPlayerFromUserID(params.userid)
		if (p && !p.IsFakeClient()) EntFire("worldspawn", "RunScriptCode", "::WB.Start()", 0.5)
	}

	// the map's round timers stopped as each round starts (no setup's end, no round won by its time: a round's end respawns the players)
	function OnGameEvent_teamplay_round_start(params) {
		EntFire("team_round_timer", "Pause", "", 0.1)
	}

	function OnGameEvent_post_inventory_application(params) {
		local p = GetPlayerFromUserID(params.userid)
		if (p) Spawned(p)
	}
}

// The view's keys, for the preview: [ and ] the field of view in 5 degree steps (the player's FOV override, m_iFOV, as a zoom sets it),
// O the game's Maya-like third-person camera (thirdperson_mayamode: Alt and the left button turn it, Alt and the right zoom it), and the
// middle button held a pan, which that camera has not (its own +/- alias: the button's bind may be anything, +attack3 or not): the mouse's turn is read while it is held, the view put back, and the camera's
// offset to the side and up moved by it (cam_idealdistright / cam_idealdistup, read by the thirdperson command again: CAM_ToThirdPerson).
// The Maya camera's turn and zoom are kept in the game's settings (cam_idealyaw / cam_idealpitch / cam_idealdist, archived: CInput::CAM_Think
// sets them), which the plain third-person camera goes on using (the camera behind and away from the player as the Maya one left it): they
// are kept when it is turned on and put back when it is turned off, and the camera's own at the preview's start (the game's defaults).
// The Maya camera's zoom sets the distance (cam_idealdist, CInput::CAM_Think) but the view keeps the one the thirdperson command read
// (the third-person manager's desired offset, ClientModeShared::OverrideView): the command is run again when the distance changes (the
// client's variable read here: a listen server shares the game's variables).
// H the HUD (cl_drawhud), and the keys listed in a corner of it (a game_text, to the host alone: a HUD message, hidden with the HUD).
// The Maya camera's state is the client's own (a static in in_camera.cpp, kept from map to map, unreadable here): the O key toggles it and
// keeps the state in an alias too (an alias lasts as long as the game runs, as the camera's state does; the server ignores a client's
// own user-info variables), which tells it to the script of every map after (and is unknown, the camera off, in a game started anew).
// The keys are bound to aliases of this game only (a game started otherwise has no such commands: the keys do nothing there).
::WB_VIEW <- {
	fov = 0 // the field of view set (0: the player's own)
	right = 0.0 // the pan
	up = 0.0
	maya = false // the Maya camera on
	panning = false // the middle button held
	held = null // the view's angles when it went down
	ticker = null // the entity the pan's tick runs on
	hint = null // the game_text listing the keys
	shown = null // the text it shows
	distance = null // the camera's distance last applied
	taunting = false // the player taunting (as last seen)
	retake = 0.0 // until when the third-person camera is taken again after a taunt
	framing = [0.0, 0.0, 150.0] // the plain camera's turn and distance (cam_idealyaw, cam_idealpitch, cam_idealdist: the game's defaults)

	PAN_PER_DEGREE = 2.0

	function Bind() {
		SendToConsole("alias wb_fov_narrower \"script ::WB_VIEW.Fov(-5)\"; alias wb_fov_wider \"script ::WB_VIEW.Fov(5)\"; alias wb_maya \"script ::WB_VIEW.Maya()\"")
		SendToConsole("alias +wb_pan \"script ::WB_VIEW.panning = true\"; alias -wb_pan \"script ::WB_VIEW.panning = false\"")
		SendToConsole("__BINDS__") // (the keys of ingame.rs's BINDS, which the clean-up gives back)
		// (the camera's offset and turn are kept in the game's settings: a pan or a Maya camera's turn from a preview before is undone)
		Frame()
		SendToConsole("wb_maya_state")
	}

	function Fov(step) {
		local host = ::WB.Host()
		if (!host) return
		local from = fov ? fov : NetProps.GetPropInt(host, "m_iDefaultFOV")
		fov = from + step < 20 ? 20 : from + step > 130 ? 130 : from + step
		ApplyFov(host)
	}

	function ApplyFov(host) {
		if (!fov) return
		// (at once: the change eased from the same value it ends at, CBasePlayer::GetFOV)
		NetProps.SetPropInt(host, "m_iFOVStart", fov)
		NetProps.SetPropFloat(host, "m_flFOVTime", Time())
		NetProps.SetPropInt(host, "m_iFOV", fov)
	}

	function Maya() {
		maya = !maya
		if (maya) framing = ["cam_idealyaw", "cam_idealpitch", "cam_idealdist"].map(@(v) Convars.GetFloat(v))
		SendToConsole("thirdperson_mayamode; alias wb_maya_state \"script ::WB_VIEW.maya = " + maya + "\"")
		if (maya) Recentre()
		else Frame()
	}

	// the plain camera's framing put back, and the pan undone. The Maya camera's zoom (Alt and the right button) is ended too: it leaves the
	// camera moving its distance with the mouse (m_fCameraDistanceMove, which only its turn clears), which the plain camera goes on doing,
	// the mouse put back to the middle of the screen every frame, the view not turning (CInput::CAM_Think): -camdistance ends it
	// (CAM_EndDistance)
	function Frame() {
		SendToConsole(format("-camdistance; cam_idealyaw %.1f; cam_idealpitch %.1f; cam_idealdist %.1f", framing[0], framing[1], framing[2]))
		Recentre()
	}

	// the pan undone (the camera's own toggled: it starts where the player is)
	function Recentre() {
		right = 0.0
		up = 0.0
		Offset()
	}

	function Offset() {
		SendToConsole(format("cam_idealdistright %.1f; cam_idealdistup %.1f; thirdperson", right, up))
	}

	function Turn(d) {
		while (d > 180) d -= 360
		while (d < -180) d += 360
		return d
	}

	function Hint(host) {
		local text = format("[ ]  FOV %d\nO  Maya camera: %s\n%sMiddle mouse  pan\nH  HUD", fov ? fov : NetProps.GetPropInt(host, "m_iDefaultFOV"),
			maya ? "on" : "off", maya ? "Alt + left mouse  orbit\nAlt + right mouse  zoom\n" : "")
		if (text == shown && hint && hint.IsValid()) return
		shown = text
		if (!hint || !hint.IsValid())
			hint = SpawnEntityFromTable("game_text", { x = 0.01, y = 0.02, channel = 3, color = "255 255 255 200", holdtime = 100000, fadein = 0, fadeout = 0 })
		hint.KeyValueFromString("message", text)
		EntFireByHandle(hint, "Display", "", 0, host, host)
	}

	function Tick() {
		local host = ::WB.Host()
		if (host) Hint(host)
		local d = Convars.GetFloat("cam_idealdist")
		if (d != distance) {
			if (distance != null) Offset()
			distance = d
		}
		// a taunt's end: the game's taunt camera goes back into the head and then to the first person (C_TFPlayer::TurnOffTauntCam_Finish:
		// the game's own third person, cl_thirdperson, is not one a player sets), the time its distance takes to close (tf_tauntcam_speed,
		// a taunt's camera distance). The third-person camera is taken again every tick until it surely has: one taken before is left at
		// once (the taunt camera sets the camera's offset every frame until it ends)
		local now = host != null && host.InCond(Constants.ETFCond.TF_COND_TAUNTING)
		if (taunting && !now) retake = Time() + 2.0
		taunting = now
		if (!now && Time() < retake) Offset()
		if (!host || !host.IsAlive() || !panning) {
			held = null
			return
		}
		local eye = host.EyeAngles()
		if (!held) {
			held = eye
			return
		}
		local yaw = Turn(eye.y - held.y)
		local pitch = Turn(eye.x - held.x)
		if (yaw == 0 && pitch == 0) return
		// (the scene follows the mouse, as it is dragged)
		right += yaw * PAN_PER_DEGREE
		up += pitch * PAN_PER_DEGREE
		host.SnapEyeAngles(held)
		Offset()
	}

	// a spawn of the player: the FOV again, once the spawn is done (CTFPlayer::Spawn puts the player's own back after giving the items,
	// which is when this is called), and the pan's tick (on an entity of its own: the player's script scope does not outlast their
	// spawning; a round restart removes it, and spawns them)
	function Spawned(player) {
		if (fov) EntFireByHandle(player, "RunScriptCode", "::WB_VIEW.ApplyFov(self)", 0, null, null)
		shown = null // (a spawn clears the HUD's messages)
		if (ticker && ticker.IsValid()) return
		ticker = SpawnEntityFromTable("info_target", {})
		ticker.ValidateScriptScope()
		ticker.GetScriptScope().Tick <- function() {
			::WB_VIEW.Tick()
			return -1
		}
		AddThinkToEnt(ticker, "Tick")
	}
}

__CollectGameEventCallbacks(::WB)
