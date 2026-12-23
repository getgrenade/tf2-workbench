/** A rectangle of the screen (normalized device coordinates: -1..1): x0, y0, x1, y1. */
export type ScreenRect = [number, number, number, number];

/**
 * The areas the eye sees into from its own (`start`), as the engine finds them: through each portal that is open, only as far as the
 * portal's outline shows on the screen within the part of the screen the area itself was seen through (each area reached keeps the
 * union of the rectangles it was seen through, and passes on what of it shows through its own portals). `areas[a]` lists area a's
 * portals as [portal key, the area beyond, its outline's first point, its number of points]; `outline` gives a portal's outline on the
 * screen within a rectangle (null: none of it shows there). `reached` is filled with 1 for each area reached; from no area (0: outside the
 * map, or in a solid) all are.
 */
export function floodAreas(
  start: number,
  areas: [number, number, number, number][][],
  isOpen: (key: number) => boolean,
  reached: Uint8Array,
  outline: ((first: number, count: number, within: ScreenRect) => ScreenRect | null) | null = null,
): void {
  if (start <= 0 || start >= reached.length) {
    reached.fill(1);
    return;
  }
  reached.fill(0);
  const rects = new Float32Array(reached.length * 4);
  const set = (a: number, r: ScreenRect) => rects.set(r, a * 4);
  set(start, [-1, -1, 1, 1]);
  reached[start] = 1;
  const stack = [start];
  for (let guard = 0; stack.length && guard < 100000; guard++) {
    const at = stack.pop()!;
    const within: ScreenRect = [rects[at * 4], rects[at * 4 + 1], rects[at * 4 + 2], rects[at * 4 + 3]];
    for (const [key, other, first, count] of areas[at] ?? []) {
      if (other >= reached.length || other === start || !isOpen(key)) continue;
      const seen = outline ? outline(first, count, within) : within;
      if (!seen) continue;
      if (reached[other]) {
        const o = other * 4;
        // (already seen through all of this: nothing new to pass on)
        if (seen[0] >= rects[o] && seen[1] >= rects[o + 1] && seen[2] <= rects[o + 2] && seen[3] <= rects[o + 3]) continue;
        set(other, [Math.min(seen[0], rects[o]), Math.min(seen[1], rects[o + 1]), Math.max(seen[2], rects[o + 2]), Math.max(seen[3], rects[o + 3])]);
      } else {
        reached[other] = 1;
        set(other, seen);
      }
      stack.push(other);
    }
  }
}

/**
 * A portal's outline (points x, y, z in `verts`, from `first`, `count` of them) on the screen of the matrix `m` (column-major 4x4: the
 * map's units to clip space), within `within`: its bounding rectangle there, or null when none of it is on the screen there. An outline
 * reaching behind the eye (or right at it) is taken as covering all of `within`.
 */
export function portalOutline(verts: Float32Array, first: number, count: number, m: ArrayLike<number>, within: ScreenRect): ScreenRect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = first; i < first + count; i++) {
    const x = verts[i * 3], y = verts[i * 3 + 1], z = verts[i * 3 + 2];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 1) return within;
    const cx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw, cy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw;
    x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
  }
  const r: ScreenRect = [Math.max(x0, within[0]), Math.max(y0, within[1]), Math.min(x1, within[2]), Math.min(y1, within[3])];
  return r[0] < r[2] && r[1] < r[3] ? r : null;
}
