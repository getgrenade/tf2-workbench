/**
 * Where a wave's loop starts (seconds): its first cue point (the engine loops a wave with a cue chunk from that point to its end, as the
 * Grappling Hook's reel does after its start). Null: no cue, or not a RIFF wave.
 */
export function waveCueSeconds(bytes: ArrayBuffer): number | null {
  const dv = new DataView(bytes);
  if (dv.byteLength < 12 || dv.getUint32(0, false) !== 0x52494646 || dv.getUint32(8, false) !== 0x57415645) return null;
  let rate = 0, cue: number | null = null;
  for (let at = 12; at + 8 <= dv.byteLength;) {
    const id = dv.getUint32(at, false), size = dv.getUint32(at + 4, true);
    if (id === 0x666d7420 && at + 16 <= dv.byteLength) rate = dv.getUint32(at + 12, true);
    // (cue: its count, then each point: id, position, chunk id, chunk start, block start, sample offset)
    if (id === 0x63756520 && size >= 28 && at + 36 <= dv.byteLength && dv.getUint32(at + 8, true) > 0) cue = dv.getUint32(at + 32, true);
    at += 8 + size + (size & 1);
  }
  return cue !== null && rate > 0 ? cue / rate : null;
}
