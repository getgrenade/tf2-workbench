/**
 * The map's doors run as the game runs them: its entities' inputs and outputs (a delayed event queue, outputs that fire a number of times),
 * its func_doors (CBaseDoor, doors.cpp), func_movelinears (CFuncMoveLinear), trigger_multiple / trigger_once (CBaseTrigger,
 * CTriggerMultiple, triggers.cpp), logic_relays and logic_auto's map start. No three.js: map units, Source space (z up).
 */
import { boxTouches, playerHull, type V3 } from "./triggerHurt";

export interface IoOutput { output: string; target: string; input: string; param: string; delay: number; times: number }

export interface IoDoorDef {
  name: string;
  /** func_movelinear rather than func_door. */
  linear: boolean;
  dir: V3;
  distance: number;
  speed: number;
  /** Where its closed end is from where it stands (a func_movelinear starts between its ends). */
  closedAt: number;
  /** It spawns open (spawnpos 1, or the obsolete start-open flag). */
  startOpen: boolean;
  wait: number;
  toggle: boolean;
  locked: boolean;
  touch: boolean;
  forceClosed: boolean;
  obsoleteOpen: boolean;
  /** Something the viewer does not run (the round's logic) opens it: it is opened as the map starts. */
  openedElsewhere: boolean;
  /** Its box where it is closed. */
  min: V3;
  max: V3;
  outputs: IoOutput[];
}

export interface IoTriggerDef { name: string; min: V3; max: V3; brushes: [number, number, number, number][][]; outputs: IoOutput[]; teams: [boolean, boolean]; disabled: boolean; wait: number }
export interface IoRelayDef { name: string; outputs: IoOutput[]; disabled: boolean }

/** A player in the map: its feet (map units), its team (2 RED, 3 BLU), ducked or not. */
export interface IoPlayer { id: number; feet: V3; team: 2 | 3; ducked?: boolean }

/** TS_AT_BOTTOM, TS_GOING_UP, TS_AT_TOP, TS_GOING_DOWN. */
export type DoorState = "bottom" | "up" | "top" | "down";

export interface IoDoor {
  def: IoDoorDef;
  pos: number;
  state: DoorState;
  speed: number;
  locked: boolean;
  /** When it closes by itself (DoorHitTop's SetMoveDoneTime(wait)); null: it does not. */
  returnAt: number | null;
  /** Where a func_movelinear is going (null: not moving). */
  goal: number | null;
  /** Its area portals are open: from when it starts opening until half a second after it is shut (CloseAreaPortalsThink). */
  portalOpen: boolean;
  portalCloseAt: number | null;
  /**
   * Its touch is armed (SetTouch(DoorTouch)): from spawn, cleared when a touch sets it moving, armed again when it gets to the bottom (and
   * to the top for a toggle door). While armed, a player touching it sets it going, each step he touches it, as Touch is called each tick.
   */
  touchArmed: boolean;
  /** Blocked last step (StartBlocked / EndBlocked). */
  blocked: boolean;
}

interface IoTrigger { def: IoTriggerDef; disabled: boolean; touching: Set<number>; nextTrigger: number; removed: boolean }
interface IoRelay { def: IoRelayDef; disabled: boolean }
interface Pending { at: number; target: string; input: string; param: string; self: string }

/** What the map's other parts do as the doors and their outputs say: sounds, prop animations. */
export interface IoHooks {
  /** A door starts moving (its moving sound) or arrives (its arrived sound); `closing`: it is going down / arrived at the bottom. */
  sound?(door: IoDoor, what: "start" | "arrive", closing: boolean): void;
  /** A prop's SetAnimation (target name, sequence). */
  animate?(target: string, sequence: string): void;
  /** The map started again (see start): the doors' sounds stop. */
  reset?(): void;
  /** Any input sent to a name (lower case: target, input, parameter), for the map's other entities (a brush entity's Alpha). */
  input?(target: string, input: string, param: string): void;
}

/** Whether an entity's name is what an output targets (a name, or the start of names when it ends in `*`; lower case). */
export function ioNameMatches(name: string, target: string): boolean {
  return target.endsWith("*") ? name.startsWith(target.slice(0, -1)) : name === target;
}

export class MapIO {
  readonly doors: IoDoor[];
  private readonly triggers: IoTrigger[];
  private readonly relays: IoRelay[];
  private queue: Pending[] = [];
  /** Times each output has left to fire (by the output object). */
  private readonly fired = new Map<IoOutput, number>();
  private now = 0;
  /** When the doors are held open or shut (the Map panel's Doors): the triggers and outputs are not run. */
  hold: "open" | "closed" | null = null;

  private readonly autos: IoOutput[];
  private readonly hooks: IoHooks;

  constructor(doors: IoDoorDef[], triggers: IoTriggerDef[], relays: IoRelayDef[], autos: IoOutput[], hooks: IoHooks = {}) {
    this.autos = autos;
    this.hooks = hooks;
    this.doors = doors.map((def) => {
      const open = def.startOpen;
      return { def, pos: def.linear ? 0 : open ? def.closedAt + def.distance : def.closedAt, state: open ? "top" : "bottom", speed: def.speed, locked: def.locked, returnAt: null, goal: null, portalOpen: open, portalCloseAt: null, touchArmed: true, blocked: false };
    });
    this.triggers = triggers.map((def) => ({ def, disabled: def.disabled, touching: new Set(), nextTrigger: 0, removed: false }));
    this.relays = relays.map((def) => ({ def, disabled: def.disabled }));
    this.start();
  }

  /** The map starts (again): the doors where they spawn, logic_auto's outputs, and the doors the round's logic opens opened. */
  start() {
    this.hooks.reset?.();
    this.queue = [];
    this.fired.clear();
    this.now = 0;
    for (const d of this.doors) {
      d.pos = d.def.linear ? 0 : d.def.startOpen ? d.def.closedAt + d.def.distance : d.def.closedAt;
      d.state = d.def.startOpen && !d.def.linear ? "top" : "bottom";
      d.speed = d.def.speed;
      d.locked = d.def.locked;
      d.returnAt = null;
      d.goal = null;
      d.portalOpen = d.state === "top";
      d.portalCloseAt = null;
      d.touchArmed = true;
      d.blocked = false;
    }
    for (const t of this.triggers) { t.disabled = t.def.disabled; t.touching.clear(); t.nextTrigger = 0; t.removed = false; }
    for (const r of this.relays) r.disabled = r.def.disabled;
    this.fire(this.autos, "", "");
    // (a gate the round's logic opens: open, as the round has begun; a func_movelinear it sets going, going)
    for (const d of this.doors) if (d.def.openedElsewhere) {
      if (d.def.linear) this.queue.push({ at: 0, target: d.def.name, input: "open", param: "", self: d.def.name });
      else if (d.state === "bottom") { d.state = "top"; d.pos = d.def.closedAt + d.def.distance; d.portalOpen = true; }
    }
  }

  // --- the event queue (the engine's g_EventQueue) ---------------------------------------------------------------------------------

  /** Fires `outputs` named `output` (all of them when empty) of the entity named `self`: each to its targets after its delay. */
  private fire(outputs: IoOutput[], output: string, self: string) {
    for (const o of outputs) {
      if (output && o.output !== output) continue;
      const left = this.fired.get(o) ?? o.times;
      if (left === 0) continue;
      if (left > 0) this.fired.set(o, left - 1);
      this.queue.push({ at: this.now + Math.max(0, o.delay), target: o.target, input: o.input, param: o.param, self });
    }
  }

  /** Sends an input to the entities a target names. */
  private input(target: string, input: string, param: string, self: string) {
    const name = target === "!self" || target === "!caller" ? self : target;
    if (!name) return;
    for (const d of this.doors) if (ioNameMatches(d.def.name, name)) (d.def.linear ? this.linearInput : this.doorInput).call(this, d, input, param);
    for (const t of this.triggers) if (t.def.name && ioNameMatches(t.def.name, name)) this.triggerInput(t, input);
    for (const r of this.relays) if (r.def.name && ioNameMatches(r.def.name, name)) {
      if (input === "trigger") { if (!r.disabled) this.fire(r.def.outputs, "ontrigger", r.def.name); }
      else if (input === "enable") r.disabled = false;
      else if (input === "disable") r.disabled = true;
      else if (input === "toggle") r.disabled = !r.disabled;
    }
    if (input === "setanimation" && param) this.hooks.animate?.(name, param);
    this.hooks.input?.(name, input, param);
  }

  // --- func_door (CBaseDoor) ----------------------------------------------------------------------------------------------------------

  private doorInput(d: IoDoor, input: string, param: string) {
    switch (input) {
      case "open": if (d.state !== "top" && d.state !== "up" && !d.locked) this.goUp(d); break;
      case "close": if (d.state !== "bottom") this.goDown(d); break;
      case "toggle": if (d.locked) break; if (d.state === "bottom") this.goUp(d); else if (d.state === "top") this.goDown(d); break;
      case "lock": d.locked = true; break;
      case "unlock": d.locked = false; break;
      case "setspeed": { const v = Number(param); if (Number.isFinite(v)) d.speed = v; break; }
    }
  }

  private goUp(d: IoDoor) {
    d.portalOpen = true;
    d.portalCloseAt = null;
    if (d.state !== "up" && d.state !== "down") this.hooks.sound?.(d, "start", false);
    d.state = "up";
    d.returnAt = null;
    this.fire(d.def.outputs, "onopen", d.def.name);
  }

  private hitTop(d: IoDoor) {
    this.hooks.sound?.(d, "arrive", false);
    d.state = "top";
    if (d.def.toggle) d.touchArmed = true;
    // (toggle doors wait for the next input; the others close after their wait, unless it is -1)
    d.returnAt = !d.def.toggle && d.def.wait !== -1 ? this.now + Math.max(0, d.def.wait) : null;
    this.fire(d.def.outputs, d.def.obsoleteOpen ? "onfullyclosed" : "onfullyopen", d.def.name);
  }

  private goDown(d: IoDoor) {
    if (d.state !== "up" && d.state !== "down") this.hooks.sound?.(d, "start", true);
    d.state = "down";
    d.returnAt = null;
    this.fire(d.def.outputs, "onclose", d.def.name);
  }

  private hitBottom(d: IoDoor) {
    this.hooks.sound?.(d, "arrive", true);
    d.state = "bottom";
    d.touchArmed = true;
    this.fire(d.def.outputs, d.def.obsoleteOpen ? "onfullyopen" : "onfullyclosed", d.def.name);
    d.portalCloseAt = this.now + 0.5;
  }

  /** Where a door or func_movelinear is now going (null: it stands). */
  private target(d: IoDoor): number | null {
    if (d.def.linear) return d.goal;
    return d.state === "up" ? d.def.closedAt + d.def.distance : d.state === "down" ? d.def.closedAt : null;
  }

  // --- func_movelinear (CFuncMoveLinear) ----------------------------------------------------------------------------------------------

  private linearInput(d: IoDoor, input: string, param: string) {
    const to = (f: number) => {
      const goal = d.def.closedAt + Math.min(1, Math.max(0, f)) * d.def.distance;
      // (where it already is: no MoveTo, no MoveDone, no outputs; InputOpen / InputClose / SetPosition's 0.001)
      if (Math.abs(goal - d.pos) <= 0.001) return;
      if (d.goal === null) this.hooks.sound?.(d, "start", goal < d.pos);
      d.goal = goal;
      d.portalOpen = true;
    };
    switch (input) {
      case "open": to(1); break;
      case "close": to(0); break;
      case "setposition": { const v = Number(param); if (Number.isFinite(v)) to(v); break; }
      case "setspeed": { const v = Number(param); if (Number.isFinite(v)) d.speed = v; break; }
    }
  }

  // --- triggers (CBaseTrigger, CTriggerMultiple) ----------------------------------------------------------------------------------------

  private triggerInput(t: IoTrigger, input: string) {
    if (input === "enable") t.disabled = false;
    else if (input === "disable") t.disabled = true;
    else if (input === "toggle") t.disabled = !t.disabled;
    else if (input === "disableandendtouch") { for (const id of [...t.touching]) this.endTouch(t, id); t.disabled = true; }
  }

  private endTouch(t: IoTrigger, id: number) {
    if (!t.touching.delete(id)) return;
    this.fire(t.def.outputs, "onendtouch", t.def.name);
    if (!t.touching.size) this.fire(t.def.outputs, "onendtouchall", t.def.name);
  }

  // --- a step ---------------------------------------------------------------------------------------------------------------------

  /**
   * Moves the map on by `dt` seconds with `players` in it: who touches which trigger (its brushes, its filter's team), the events due,
   * the doors and func_movelinears moving (a door turning back on a player in its way, as CBaseDoor::Blocked has it, unless it is forced
   * closed or never returns), a door opened by a player's touch. Returns whether a door moved.
   */
  step(dt: number, players: IoPlayer[]): boolean {
    this.now += dt;
    const hulls = players.map((p) => ({ id: p.id, team: p.team, ...playerHull(p.feet, !!p.ducked) }));
    if (this.hold) {
      for (const d of this.doors) if (!d.def.linear) {
        if (this.hold === "open" && d.state !== "top" && d.state !== "up") { d.locked = false; this.goUp(d); }
        else if (this.hold === "closed" && d.state !== "bottom" && d.state !== "down") this.goDown(d);
      }
    } else {
      for (const t of this.triggers) {
        if (t.removed) continue;
        const now = new Set(t.disabled ? [] : hulls.filter((h) => t.def.teams[h.team - 2] && boxTouches(h.min, h.max, t.def)).map((h) => h.id));
        for (const id of [...t.touching]) if (!now.has(id)) this.endTouch(t, id);
        for (const id of now) {
          if (!t.touching.has(id)) {
            t.touching.add(id);
            this.fire(t.def.outputs, "onstarttouch", t.def.name);
            if (t.touching.size === 1) this.fire(t.def.outputs, "onstarttouchall", t.def.name);
          }
        }
        // (OnTrigger while touched, again each wait; trigger_once's, once: it is removed)
        if (now.size && this.now >= t.nextTrigger) {
          this.fire(t.def.outputs, "ontrigger", t.def.name);
          if (t.def.wait > 0) t.nextTrigger = this.now + t.def.wait;
          else t.removed = true;
        }
      }
    }
    // the events that are due, in order (one may queue more: those due now too)
    for (let guard = 0; guard < 1000; guard++) {
      const due = this.queue.filter((e) => e.at <= this.now + 1e-9).sort((a, b) => a.at - b.at);
      if (!due.length) break;
      this.queue = this.queue.filter((e) => !due.includes(e));
      for (const e of due) this.input(e.target, e.input, e.param, e.self);
    }
    let moved = false;
    for (const d of this.doors) {
      if (d.portalCloseAt !== null && this.now >= d.portalCloseAt) { d.portalOpen = false; d.portalCloseAt = null; }
      if (!d.def.linear && d.state === "top" && d.returnAt !== null && this.now >= d.returnAt) { d.returnAt = null; this.goDown(d); }
      // a player touching a door that opens on touch (DoorTouch: SF_DOOR_PTOUCH; not while it is locked; its touch put away until it
      // arrives, see touchArmed)
      if (!d.def.linear && d.def.touch && d.touchArmed && !d.locked && !this.hold && hulls.some((h) => this.overlaps(d, h, 1))) {
        // (DoorActivate)
        if (d.def.toggle && d.state === "top") this.goDown(d);
        else if (d.state !== "top" && d.state !== "up") this.goUp(d);
        d.touchArmed = false;
      }
      const target = this.target(d);
      if (target === null) continue;
      if (target === d.pos) {
        // (nothing to go: LinearMove's MoveDone at once)
        if (d.def.linear) { if (d.goal !== null) this.linearDone(d); }
        else if (d.state === "up") this.hitTop(d);
        else if (d.state === "down") this.hitBottom(d);
        continue;
      }
      const step = d.speed * dt;
      const next = d.pos < target ? Math.min(target, d.pos + step) : Math.max(target, d.pos - step);
      // (a player in its way: the push fails, it does not move this step, and CBaseDoor::Blocked turns it back, unless it is forced
      // closed, and drives every door of its name; one that never returns, wait -1, waits for him to go)
      d.blocked = !d.def.linear && hulls.some((h) => this.overlaps(d, h, 0, next)) && !hulls.some((h) => this.overlaps(d, h, 0, d.pos));
      if (d.blocked) {
        if (!d.def.forceClosed) this.blocked(d);
        continue;
      }
      d.pos = next;
      moved = true;
      if (d.pos === target) {
        if (d.def.linear) this.linearDone(d);
        else if (d.state === "up") this.hitTop(d);
        else if (d.state === "down") this.hitBottom(d);
      }
    }
    return moved;
  }

  /** CBaseDoor::Blocked past its damage (none here) and m_bForceClosed: it turns back (wait >= 0), and so does each door of its name. */
  private blocked(d: IoDoor) {
    const turn = (g: IoDoor) => { if (g.state === "down") this.goUp(g); else this.goDown(g); };
    if (d.def.wait >= 0) turn(d);
    if (!d.def.name) return;
    for (const g of this.doors) if (g !== d && !g.def.linear && g.def.name === d.def.name && g.def.wait >= 0) turn(g);
  }

  /** A func_movelinear arrives (MoveDone): its stop sound, OnFullyOpen at its far end, OnFullyClosed at its near one. */
  private linearDone(d: IoDoor) {
    d.goal = null;
    this.hooks.sound?.(d, "arrive", d.pos <= d.def.closedAt);
    if (Math.abs(d.pos - (d.def.closedAt + d.def.distance)) < 1e-3) this.fire(d.def.outputs, "onfullyopen", d.def.name);
    else if (Math.abs(d.pos - d.def.closedAt) < 1e-3) { this.fire(d.def.outputs, "onfullyclosed", d.def.name); d.portalCloseAt = this.now + 0.5; }
  }

  /** Whether a player's hull reaches into a door's box where it is (or would be at `pos`), grown by `grow`. */
  private overlaps(d: IoDoor, h: { min: V3; max: V3 }, grow: number, pos = d.pos): boolean {
    const off = [d.def.dir[0] * pos, d.def.dir[1] * pos, d.def.dir[2] * pos];
    for (let i = 0; i < 3; i++) {
      if (h.max[i] <= d.def.min[i] + off[i] - grow || h.min[i] >= d.def.max[i] + off[i] + grow) return false;
    }
    return true;
  }

  /**
   * The Map panel's Doors: held open or shut (the triggers and outputs not run), or back to the map's own logic, which then starts again
   * (the doors where they spawn). Returns whether it changed.
   */
  setHold(mode: "auto" | "open" | "closed"): boolean {
    const next = mode === "auto" ? null : mode;
    if (next === this.hold) return false;
    this.hold = next;
    if (!next) this.start();
    return true;
  }

  /** Whether a door (by its place in the list) is open or opening, for the doors' areaportals. */
  isOpen(i: number): boolean {
    return this.doors[i]?.portalOpen ?? false;
  }
}
