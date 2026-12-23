//! Binary DMX (`<!-- dmx encoding binary N format ... -->`, versions 2 to 5), read far enough to tell which bones an animation moves:
//! its elements, each with its type, name and attributes.

use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone)]
pub enum Value {
    Element(i32),
    Int(i32),
    Float(f32),
    Bool(bool),
    Str(String),
    Floats(Vec<f32>),
    Array(Vec<Value>),
    Other,
}

#[derive(Debug, Clone, Default)]
pub struct Element {
    pub kind: String,
    pub name: String,
    pub attrs: HashMap<String, Value>,
}

struct Reader<'a> { d: &'a [u8], p: usize }

impl Reader<'_> {
    fn take(&mut self, n: usize) -> Option<&[u8]> { let s = self.d.get(self.p..self.p + n)?; self.p += n; Some(s) }
    fn i32(&mut self) -> Option<i32> { Some(i32::from_le_bytes(self.take(4)?.try_into().ok()?)) }
    fn i16(&mut self) -> Option<i16> { Some(i16::from_le_bytes(self.take(2)?.try_into().ok()?)) }
    fn f32(&mut self) -> Option<f32> { Some(f32::from_le_bytes(self.take(4)?.try_into().ok()?)) }
    fn byte(&mut self) -> Option<u8> { Some(self.take(1)?[0]) }
    fn cstr(&mut self) -> Option<String> {
        let end = self.d[self.p..].iter().position(|&b| b == 0)? + self.p;
        let s = String::from_utf8_lossy(&self.d[self.p..end]).into_owned();
        self.p = end + 1;
        Some(s)
    }
}

/// The elements of a binary DMX, in file order (the first is the root); None for a text DMX or one that does not read.
pub fn parse(d: &[u8]) -> Option<Vec<Element>> {
    let head_end = d.windows(3).position(|w| w == b"-->")? + 3;
    let head = std::str::from_utf8(&d[..head_end]).ok()?;
    let ver: i32 = head.split("binary").nth(1)?.split_whitespace().next()?.parse().ok()?;
    if !(2..=5).contains(&ver) { return None; }
    let mut r = Reader { d, p: head_end };
    while matches!(r.d.get(r.p), Some(b'\r' | b'\n')) { r.p += 1; }
    r.p += 1; // (the header's terminating NUL)
    let count = if ver >= 3 { r.i32()? } else { r.i16()? as i32 };
    let strings: Vec<String> = (0..count).map(|_| r.cstr()).collect::<Option<_>>()?;
    let sidx = |r: &mut Reader| -> Option<String> {
        let i = if ver >= 3 { r.i32()? } else { r.i16()? as i32 };
        strings.get(i as usize).cloned()
    };
    let n = r.i32()?;
    let mut els = Vec::with_capacity(n.max(0) as usize);
    for _ in 0..n {
        let kind = sidx(&mut r)?;
        let name = if ver >= 4 { sidx(&mut r)? } else { r.cstr()? };
        r.take(16)?;
        els.push(Element { kind, name, attrs: HashMap::new() });
    }
    fn value(r: &mut Reader, t: u8, ver: i32, strings: &[String], in_array: bool) -> Option<Value> {
        Some(match t {
            1 => Value::Element(r.i32()?),
            2 => Value::Int(r.i32()?),
            3 => Value::Float(r.f32()?),
            4 => Value::Bool(r.byte()? != 0),
            // (a string: inline in an array and before version 4, else an index into the table)
            5 => Value::Str(if ver >= 4 && !in_array { let i = if ver >= 3 { r.i32()? } else { r.i16()? as i32 }; strings.get(i as usize)?.clone() } else { r.cstr()? }),
            6 => { let n = r.i32()?; r.take(n.max(0) as usize)?; Value::Other }
            7 => { r.i32()?; Value::Other }
            8 => { r.take(4)?; Value::Other }
            9 | 10 | 11 | 12 | 13 | 14 => {
                let k = [2, 3, 4, 3, 4, 16][(t - 9) as usize];
                Value::Floats((0..k).map(|_| r.f32()).collect::<Option<_>>()?)
            }
            15..=28 => { let n = r.i32()?; Value::Array((0..n).map(|_| value(r, t - 14, ver, strings, true)).collect::<Option<_>>()?) }
            _ => return None,
        })
    }
    for el in els.iter_mut() {
        let na = r.i32()?;
        for _ in 0..na {
            let an = sidx(&mut r)?;
            let t = r.byte()?;
            let v = value(&mut r, t, ver, &strings, false)?;
            el.attrs.insert(an, v);
        }
    }
    Some(els)
}

/// The bones an animation DMX moves: those whose position or orientation channel (`<bone>_p`, `<bone>_o`) takes more than one value
/// over the animation (a bone exported where it rests, its keys all alike, is not among them).
pub fn animated_bones(d: &[u8]) -> Option<HashSet<String>> {
    let els = parse(d)?;
    let get = |v: Option<&Value>| match v { Some(Value::Element(i)) if *i >= 0 => els.get(*i as usize), _ => None };
    let mut out = HashSet::new();
    for el in els.iter().filter(|e| e.kind == "DmeChannel") {
        let Some(bone) = el.name.strip_suffix("_p").or_else(|| el.name.strip_suffix("_o")) else { continue };
        let Some(log) = get(el.attrs.get("log")) else { continue };
        let Some(Value::Array(layers)) = log.attrs.get("layers") else { continue };
        let moves = layers.iter().any(|l| {
            let Some(layer) = get(Some(l)) else { return false };
            let Some(Value::Array(values)) = layer.attrs.get("values") else { return false };
            let first = values.first().and_then(|v| if let Value::Floats(f) = v { Some(f.clone()) } else { None });
            values.iter().any(|v| match (v, &first) {
                (Value::Floats(f), Some(a)) => f.iter().zip(a).any(|(x, y)| (x - y).abs() > 1e-4),
                _ => false,
            })
        });
        if moves { out.insert(bone.to_string()); }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn workshop_taunt_prop_bones() {
        // (the users' own taunt sources, when present: Slurred Sparring's prop bones move, Smouldering Standee's do not)
        for (path, bone, moves) in [
            ("/tmp/slur/x/content/models/workshop/player/animations/demo/slurred_sparring/slurred_sparring.dmx", "prop_bone_5", true),
            ("/tmp/std/s/content/models/workshop/player/animations/pyro/smouldering_standee/smouldering_standee.dmx", "prop_bone", false),
        ] {
            let Ok(bytes) = std::fs::read(path) else { continue };
            let bones = animated_bones(&bytes).expect("reads");
            assert!(bones.contains("bip_pelvis"));
            assert_eq!(bones.contains(bone), moves, "{path}");
        }
    }
}
