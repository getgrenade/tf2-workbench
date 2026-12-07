/**
 * Cues fired once as a scene's clock passes them, as the game fires a scene's speak events and a sequence's sound events: started when the
 * clock crosses their start, then left to play out (stopping the scene does not stop them). When the clock goes back (the scene's loop event,
 * CChoreoScene::LoopToTime), what starts before the time it went back to is not heard again (CChoreoScene::EventThink: a speak event that
 * starts before the loop's start is skipped); what starts after it is, when the clock passes it again.
 */
export class CueClock {
  private last: number | null = null;

  /** The cues (by index into `starts`) whose start the clock passed since the last step, each with the seconds it is already into them. */
  step(time: number, starts: readonly number[]): { i: number; offset: number }[] {
    const last = this.last;
    // (the first look fires what has begun by now; after going back, the cues from the time it went to)
    const from = last === null ? -Infinity : time < last ? time - 1e-6 : last;
    this.last = time;
    if (last !== null && time === last) return [];
    const out: { i: number; offset: number }[] = [];
    starts.forEach((start, i) => { if (start > from && start <= time) out.push({ i, offset: time - start }); });
    return out;
  }
}
