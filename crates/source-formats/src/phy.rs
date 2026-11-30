//! A model's collision (`.phy`): the triangles of its convex pieces, in the model's units and axes, wound counter-clockwise seen from
//! outside. What the engine traces a static prop by.
//!
//! The file: a header (its size, an id, the number of solids, a checksum), then each solid as its size and data. A solid's data is
//! `VPHY` with a version and type and a 20 byte surface header before the compact surface (older files have the surface alone). The
//! compact surface (48 bytes: mass centre, inertia, radius, size, its ledge tree's offset, three more) is followed by its ledges until
//! their points: each ledge is its points' offset (from it), a client value, its flags (the low two bits set for a hull over other
//! ledges, which is skipped) and size, its triangle count and 2 spare bytes,
//! then its triangles (an index word and three edges, each edge's low 16 bits its start point). Points are 16 bytes (x, y, z in metres,
//! the physics engine's axes, and a spare float).

fn u32_at(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(i..i.checked_add(4)?)?.try_into().ok()?))
}
fn i32_at(b: &[u8], i: usize) -> Option<i32> {
    u32_at(b, i).map(|v| v as i32)
}
fn f32_at(b: &[u8], i: usize) -> Option<f32> {
    u32_at(b, i).map(f32::from_bits)
}

const METRES_TO_UNITS: f32 = 1.0 / 0.0254;

/// The triangles of a model's collision, or none when the data is not a collision model.
pub fn triangles(b: &[u8]) -> Vec<[[f32; 3]; 3]> {
    let mut out = Vec::new();
    let (Some(header), Some(solids)) = (i32_at(b, 0), i32_at(b, 8)) else { return out };
    let mut at = header.max(0) as usize;
    for _ in 0..solids.clamp(0, 1024) {
        let Some(size) = i32_at(b, at) else { break };
        let data = at + 4;
        let end = data + size.max(0) as usize;
        let surface = if b.get(data..data + 4) == Some(b"VPHY") { data + 28 } else { data };
        let Some(root) = i32_at(b, surface + 32) else { break };
        // the ledges: one after another, up to the first of their points (or the ledge tree)
        let mut stop = (surface as i64 + root as i64).clamp(0, end as i64) as usize;
        let mut ledge = surface + 48;
        while ledge + 16 <= stop {
            let (Some(points), Some(count)) = (i32_at(b, ledge), b.get(ledge + 12..ledge + 14)) else { break };
            let count = i16::from_le_bytes([count[0], count[1]]);
            if count <= 0 {
                break;
            }
            let points = (ledge as i64 + points as i64).max(0) as usize;
            stop = stop.min(points);
            // (a ledge with children is the convex hull over others, the ledge tree's, for the physics engine's broad tests: not solid)
            let hull = u32_at(b, ledge + 8).is_some_and(|flags| flags & 3 != 0);
            for t in 0..if hull { 0 } else { count as usize } {
                let tri = ledge + 16 + t * 16;
                let mut v = [[0.0f32; 3]; 3];
                let mut ok = true;
                for (e, corner) in v.iter_mut().enumerate() {
                    let index = u32_at(b, tri + 4 + e * 4).map(|w| (w & 0xffff) as usize);
                    let p = index.map(|i| points + i * 16);
                    match p.and_then(|p| Some([f32_at(b, p)?, f32_at(b, p + 4)?, f32_at(b, p + 8)?])) {
                        // (the physics engine's axes: x, -z, y)
                        Some([x, y, z]) if x.is_finite() && y.is_finite() && z.is_finite() => {
                            *corner = [x * METRES_TO_UNITS, z * METRES_TO_UNITS, -y * METRES_TO_UNITS]
                        }
                        _ => ok = false,
                    }
                }
                if ok {
                    out.push(v);
                }
            }
            ledge += 16 + count as usize * 16;
        }
        at = end;
    }
    out
}
