//! Choreography scenes: `scenes/scenes.image` (every `.vcd` of the game, compiled to binary VCD and mostly LZMA-compressed) and the
//! binary VCD format itself. A port of the Source SDK 2013's `CChoreoScene::RestoreFromBinaryBuffer` and the event, actor, channel and
//! curve readers it calls (game/shared/choreo*.cpp), and of `SceneImageFile.h`.
//!
//! A scene is a timeline: events on channels of actors. The ones that matter here are the flex animations (the facial keyframes drawn
//! in Faceposer, by flex controller), the speak events (a sound script entry: the voice line, with its lip sync) and the
//! sequences and gestures (the body animation the scene plays).

use std::collections::HashMap;

use crate::binary::{fail, Reader, Result};

const IMAGE_ID: u32 = u32::from_le_bytes(*b"VSIF");
const BVCD_ID: u32 = u32::from_le_bytes(*b"bvcd");
const LZMA_ID: u32 = u32::from_le_bytes(*b"LZMA");
const BVCD_VERSION: u8 = 4;

/// Event types (`CChoreoEvent::EVENTTYPE`).
pub const EVENT_NAMES: [&str; 18] = [
    "unspecified", "section", "expression", "lookat", "moveto", "speak", "gesture", "sequence", "face", "firetrigger", "flexanimation",
    "subscene", "loop", "interrupt", "stoppoint", "permitresponses", "generic", "camera",
];
pub const EXPRESSION: u8 = 2;
pub const SPEAK: u8 = 5;
pub const GESTURE: u8 = 6;
pub const SEQUENCE: u8 = 7;
pub const FLEXANIMATION: u8 = 10;
pub const LOOP: u8 = 12;

/// A sample of a curve: time (seconds from the start of its event), value (0..1) and curve type (`MAKE_CURVE_TYPE(in, out)`; 0 is the
/// event's default).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sample {
    pub time: f32,
    pub value: f32,
    pub curve: u16,
}

/// A flex controller animated over its event: `samples` give the value (0..1 of `min..max`), and a combo (stereo) track has a second
/// curve, `balance`, that shares it between the `left_` and `right_` controllers.
#[derive(Debug, Clone)]
pub struct FlexTrack {
    pub controller: String,
    pub active: bool,
    pub combo: bool,
    pub min: f32,
    pub max: f32,
    pub samples: Vec<Sample>,
    pub balance: Vec<Sample>,
}

#[derive(Debug, Clone)]
pub struct Event {
    pub kind: u8,
    pub name: String,
    pub start: f32,
    /// -1: the event has no end time.
    pub end: f32,
    pub params: String,
    pub params2: String,
    pub params3: String,
    /// The event's intensity over its duration (none: full).
    pub ramp: Vec<Sample>,
    pub active: bool,
    pub tracks: Vec<FlexTrack>,
    /// Speak events: the close caption token (empty: the sound's own name).
    pub caption: String,
    pub loop_count: i32,
}

#[derive(Debug, Clone)]
pub struct Channel {
    pub name: String,
    pub active: bool,
    pub events: Vec<Event>,
}

#[derive(Debug, Clone)]
pub struct Actor {
    pub name: String,
    pub active: bool,
    pub channels: Vec<Channel>,
}

#[derive(Debug, Clone)]
pub struct Scene {
    /// The scene's own events (sections, loops), not on an actor.
    pub events: Vec<Event>,
    pub actors: Vec<Actor>,
    /// The intensity of the whole scene over time (none: full).
    pub ramp: Vec<Sample>,
    pub ignore_phonemes: bool,
}

impl Scene {
    /// Every event of the scene, the actors' and its own.
    pub fn all_events(&self) -> impl Iterator<Item = &Event> {
        self.events.iter().chain(self.actors.iter().flat_map(|a| a.channels.iter().flat_map(|c| c.events.iter())))
    }
}

/// `scenes.image`: the string pool and where each scene is, by the CRC of its path.
pub struct SceneImage {
    data: Vec<u8>,
    strings: Vec<String>,
    entries: HashMap<u32, (usize, usize)>,
}

/// The CRC a scene is filed under: of its path in lower case with backslashes (`scenes\player\heavy\low\taunt01.vcd`).
pub fn scene_crc(path: &str) -> u32 {
    let mut p = path.trim().to_ascii_lowercase().replace('/', "\\");
    if !p.starts_with("scenes\\") {
        p = format!("scenes\\{p}");
    }
    if !p.ends_with(".vcd") {
        p.push_str(".vcd");
    }
    crc32fast::hash(p.as_bytes())
}

impl SceneImage {
    pub fn parse(data: Vec<u8>) -> Result<Self> {
        let mut r = Reader::new(&data);
        if r.u32()? != IMAGE_ID {
            return fail("not a scenes.image (no VSIF id)");
        }
        let version = r.u32()?;
        if version != 2 && version != 3 {
            return fail(format!("scenes.image version {version} is not supported"));
        }
        let scenes = r.u32()? as usize;
        let strings = r.u32()? as usize;
        let entry_offset = r.u32()? as usize;
        let mut pool = Vec::with_capacity(strings);
        for _ in 0..strings {
            let at = r.u32()? as usize;
            pool.push(crate::binary::cstr_at(&data, at)?);
        }
        let mut entries = HashMap::with_capacity(scenes);
        let mut e = Reader::at(&data, entry_offset);
        for _ in 0..scenes {
            let crc = e.u32()?;
            let offset = e.u32()? as usize;
            let length = e.u32()? as usize;
            let _summary = e.u32()?;
            entries.insert(crc, (offset, length));
        }
        Ok(Self { data, strings: pool, entries })
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// The scene at `path` (`scenes/player/heavy/low/taunt01.vcd`), or None when the image does not have it.
    pub fn scene(&self, path: &str) -> Result<Option<Scene>> {
        let Some(&(offset, length)) = self.entries.get(&scene_crc(path)) else { return Ok(None) };
        let Some(raw) = self.data.get(offset..offset + length) else { return fail("scene entry out of range") };
        let bytes = decompress(raw)?;
        parse_bvcd(&bytes, &self.strings).map(Some)
    }
}

/// A scene's bytes as stored: binary VCD, or Valve's LZMA wrapper around it (`LZMA`, real size, packed size, the 5 property bytes).
pub fn decompress(raw: &[u8]) -> Result<Vec<u8>> {
    let mut r = Reader::new(raw);
    if r.u32()? != LZMA_ID {
        return Ok(raw.to_vec());
    }
    let actual = r.u32()? as u64;
    let packed = r.u32()? as usize;
    let props = r.bytes(5)?;
    let body = r.bytes(packed.min(raw.len().saturating_sub(17)))?;
    // the .lzma ("alone") stream lzma-rs reads: the properties, then the unpacked size, then the data
    let mut stream = Vec::with_capacity(13 + body.len());
    stream.extend_from_slice(props);
    stream.extend_from_slice(&actual.to_le_bytes());
    stream.extend_from_slice(body);
    let mut out = Vec::with_capacity(actual as usize);
    lzma_rs::lzma_decompress(&mut std::io::Cursor::new(stream), &mut out).map_err(|e| crate::binary::ParseError(format!("LZMA: {e}")))?;
    Ok(out)
}

struct Bvcd<'a, 'b> {
    r: Reader<'a>,
    strings: &'b [String],
}

impl Bvcd<'_, '_> {
    fn string(&mut self) -> Result<String> {
        let i = self.r.i16()?;
        Ok(if i < 0 { String::new() } else { self.strings.get(i as usize).cloned().unwrap_or_default() })
    }

    fn curve(&mut self) -> Result<Vec<Sample>> {
        let n = self.r.u8()?;
        (0..n).map(|_| Ok(Sample { time: self.r.f32()?, value: self.r.u8()? as f32 / 255.0, curve: 0 })).collect()
    }

    fn samples(&mut self, n: usize) -> Result<Vec<Sample>> {
        (0..n).map(|_| Ok(Sample { time: self.r.f32()?, value: self.r.u8()? as f32 / 255.0, curve: self.r.u16()? })).collect()
    }

    fn event(&mut self) -> Result<Event> {
        let kind = self.r.u8()?;
        let name = self.string()?;
        let start = self.r.f32()?;
        let end = self.r.f32()?;
        let params = self.string()?;
        let params2 = self.string()?;
        let params3 = self.string()?;
        let ramp = self.curve()?;
        let flags = self.r.u8()?;
        let _distance = self.r.f32()?;
        // relative tags and timing tags (name, u0.8), then the two kinds of absolute tags (name, u4.12): not needed for playback
        for _ in 0..self.r.u8()? {
            self.r.skip(3);
        }
        for _ in 0..self.r.u8()? {
            self.r.skip(3);
        }
        for _ in 0..2 {
            for _ in 0..self.r.u8()? {
                self.r.skip(4);
            }
        }
        if kind == GESTURE {
            let _duration = self.r.f32()?;
        }
        if self.r.u8()? == 1 {
            self.r.skip(4); // relative tag: its name and its wave's
        }
        let mut tracks = Vec::new();
        for _ in 0..self.r.u8()? {
            let controller = self.string()?;
            let tf = self.r.u8()?;
            let min = self.r.f32()?;
            let max = self.r.f32()?;
            let n = self.r.u16()? as usize;
            let samples = self.samples(n)?;
            let combo = tf & 2 != 0;
            let balance = if combo {
                let n = self.r.u16()? as usize;
                self.samples(n)?
            } else {
                Vec::new()
            };
            tracks.push(FlexTrack { controller, active: tf & 1 != 0, combo, min, max, samples, balance });
        }
        let loop_count = if kind == LOOP { self.r.u8()? as i8 as i32 } else { 0 };
        let mut caption = String::new();
        if kind == SPEAK {
            let _cc_type = self.r.u8()?;
            caption = self.string()?;
            let _cc_flags = self.r.u8()?;
        }
        Ok(Event { kind, name, start, end, params, params2, params3, ramp, active: flags & 8 != 0, tracks, caption, loop_count })
    }
}

/// Reads a binary VCD; `strings` is the pool of the scenes.image it came from.
pub fn parse_bvcd(bytes: &[u8], strings: &[String]) -> Result<Scene> {
    let mut b = Bvcd { r: Reader::new(bytes), strings };
    if b.r.u32()? != BVCD_ID {
        return fail("not a binary VCD");
    }
    let version = b.r.u8()?;
    if version != BVCD_VERSION {
        return fail(format!("binary VCD version {version} is not supported"));
    }
    b.r.skip(4); // the CRC of the text version
    let events = (0..b.r.u8()?).map(|_| b.event()).collect::<Result<Vec<_>>>()?;
    let mut actors = Vec::new();
    for _ in 0..b.r.u8()? {
        let name = b.string()?;
        let mut channels = Vec::new();
        for _ in 0..b.r.u8()? {
            let cname = b.string()?;
            let events = (0..b.r.u8()?).map(|_| b.event()).collect::<Result<Vec<_>>>()?;
            channels.push(Channel { name: cname, events, active: b.r.u8()? == 1 });
        }
        actors.push(Actor { name, channels, active: b.r.u8()? == 1 });
    }
    let ramp = b.curve()?;
    let ignore_phonemes = b.r.u8().map(|v| v != 0).unwrap_or(false);
    Ok(Scene { events, actors, ramp, ignore_phonemes })
}

/// Interpolator names (`g_InterpolatorNameMap`, interpolatortypes.cpp), in their order: their index is the interpolator.
const INTERPOLATORS: [&str; 16] = [
    "default", "catmullrom_normalize_x", "easein", "easeout", "easeinout", "bspline", "linear_interp", "kochanek", "kochanek_early",
    "kochanek_late", "simple_cubic", "catmullrom", "catmullrom_normalize", "catmullrom_tangent", "exponential_decay", "hold",
];

/// `Interpolator_CurveTypeForName`: `curve_<left>_to_curve_<right>` as `MAKE_CURVE_TYPE(left, right)`; anything else is 0.
fn curve_type(name: &str) -> u16 {
    let lower = name.to_ascii_lowercase();
    let Some(rest) = lower.strip_prefix("curve_") else { return 0 };
    let Some((left, right)) = rest.split_once("_to_curve_") else { return 0 };
    let index = |n: &str| INTERPOLATORS.iter().position(|x| *x == n).unwrap_or(0) as u16;
    (index(right) & 0xff) | ((index(left) & 0xff) << 8)
}

/// The text VCD's tokens (the engine's script tokenizer: whitespace apart, quoted strings, `//` comments, braces on their own), each with
/// the line it is on, which `TokenAvailable` asks about.
struct TextTokens {
    tokens: Vec<(String, usize)>,
    at: usize,
}

impl TextTokens {
    fn new(text: &str) -> Self {
        let mut tokens = Vec::new();
        for (line, raw) in text.lines().enumerate() {
            let mut chars = raw.chars().peekable();
            while let Some(&c) = chars.peek() {
                if c.is_whitespace() { chars.next(); continue; }
                if c == '/' {
                    let mut ahead = chars.clone();
                    ahead.next();
                    if ahead.peek() == Some(&'/') { break; }
                }
                if c == '"' {
                    chars.next();
                    let mut s = String::new();
                    for c in chars.by_ref() { if c == '"' { break; } s.push(c); }
                    tokens.push((s, line));
                } else if c == '{' || c == '}' {
                    chars.next();
                    tokens.push((c.to_string(), line));
                } else {
                    let mut s = String::new();
                    while let Some(&c) = chars.peek() {
                        if c.is_whitespace() || c == '"' || c == '{' || c == '}' { break; }
                        s.push(c);
                        chars.next();
                    }
                    tokens.push((s, line));
                }
            }
        }
        Self { tokens, at: 0 }
    }
    fn next(&mut self) -> Option<String> {
        let t = self.tokens.get(self.at).map(|t| t.0.clone());
        if t.is_some() { self.at += 1; }
        t
    }
    /// A token on the same line as the last one (`TokenAvailable`).
    fn on_line(&self) -> bool {
        self.at > 0 && self.tokens.get(self.at).is_some_and(|t| t.1 == self.tokens[self.at - 1].1)
    }
    fn float(&mut self) -> f32 { self.next().and_then(|t| t.parse().ok()).unwrap_or(0.0) }
    fn expect_open(&mut self) -> Result<()> {
        match self.next().as_deref() { Some("{") => Ok(()), other => fail(format!("text VCD: expecting {{, got {other:?}")) }
    }
    /// Skips a `{ ... }` block (nested ones too) whose `{` is next.
    fn skip_block(&mut self) -> Result<()> {
        self.expect_open()?;
        let mut depth = 1;
        while depth > 0 {
            match self.next().as_deref() { Some("{") => depth += 1, Some("}") => depth -= 1, Some(_) => {}, None => return fail("text VCD: unclosed block") }
        }
        Ok(())
    }
}

/// `CCurveData::Parse`: optional `leftedge` / `rightedge` (skipped), then `{ time value [curve] ... }`.
fn text_curve(t: &mut TextTokens) -> Result<Vec<Sample>> {
    let mut tok = t.next().unwrap_or_default();
    for edge in ["leftedge", "rightedge"] {
        if tok.eq_ignore_ascii_case(edge) { t.next(); t.next(); tok = t.next().unwrap_or_default(); }
    }
    if tok != "{" { return fail("text VCD: expecting { of a curve"); }
    let mut out = Vec::new();
    loop {
        let Some(tok) = t.next() else { return fail("text VCD: expecting ramp data") };
        if tok == "}" { break; }
        let time = tok.parse().unwrap_or(0.0);
        let value = t.float();
        let curve = if t.on_line() { curve_type(&t.next().unwrap_or_default()) } else { 0 };
        out.push(Sample { time, value, curve });
    }
    out.sort_by(|a, b| a.time.total_cmp(&b.time));
    Ok(out)
}

/// `CChoreoScene::ParseFlexAnimations`.
fn text_flex(t: &mut TextTokens, start: f32, end: f32) -> Result<Vec<FlexTrack>> {
    let mut real_time = false;
    let mut tok = t.next().unwrap_or_default();
    if tok.eq_ignore_ascii_case("samples_use_time") { real_time = true; tok = t.next().unwrap_or_default(); }
    let mut default_curve = 0;
    if tok.to_ascii_lowercase().starts_with("defaultcurvetype") {
        // `defaultcurvetype=name`, its `=` and name as tokens of their own or not
        let mut rest = tok[16..].to_string();
        if rest.is_empty() { rest = t.next().unwrap_or_default(); }
        let mut rest = rest.strip_prefix('=').unwrap_or(&rest).to_string();
        if rest.is_empty() { rest = t.next().unwrap_or_default(); }
        default_curve = curve_type(&rest);
        tok = t.next().unwrap_or_default();
    }
    if tok != "{" { return fail("text VCD: expecting { of the flex animations"); }
    let length = end - start;
    let mut tracks = Vec::new();
    loop {
        let Some(controller) = t.next() else { return fail("text VCD: expecting flex animation data") };
        if controller == "}" { break; }
        let (mut active, mut combo, mut min, mut max) = (true, false, 0.0f32, 1.0f32);
        let mut tok = t.next().unwrap_or_default();
        if tok.eq_ignore_ascii_case("disabled") { active = false; tok = t.next().unwrap_or_default(); }
        if tok.eq_ignore_ascii_case("combo") { combo = true; tok = t.next().unwrap_or_default(); }
        if tok.eq_ignore_ascii_case("range") { min = t.float(); max = t.float(); tok = t.next().unwrap_or_default(); }
        for edge in ["leftedge", "rightedge"] {
            if tok.eq_ignore_ascii_case(edge) { t.next(); t.next(); tok = t.next().unwrap_or_default(); }
        }
        let mut curves: [Vec<Sample>; 2] = [Vec::new(), Vec::new()];
        for (n, curve) in curves.iter_mut().enumerate().take(if combo { 2 } else { 1 }) {
            if tok != "{" { return fail("text VCD: expecting { of a flex track"); }
            loop {
                let Some(v) = t.next() else { return fail("text VCD: expecting flex samples") };
                if v == "}" { break; }
                let time: f32 = v.parse().unwrap_or(0.0);
                let value = t.float();
                let kind = if t.on_line() { curve_type(&t.next().unwrap_or_default()) } else { default_curve };
                curve.push(Sample { time: if real_time { time } else { time * length }, value, curve: kind });
            }
            curve.sort_by(|a, b| a.time.total_cmp(&b.time));
            if combo && n == 0 { tok = t.next().unwrap_or_default(); }
        }
        if active || !curves[0].is_empty() {
            let [samples, balance] = curves;
            tracks.push(FlexTrack { controller, active, combo, min, max, samples, balance });
        }
    }
    Ok(tracks)
}

/// `CChoreoScene::ParseEvent`: `event <type> "<name>" { ... }`, the `event` already read.
fn text_event(t: &mut TextTokens) -> Result<Event> {
    let kind_name = t.next().unwrap_or_default();
    let kind = EVENT_NAMES.iter().position(|n| n.eq_ignore_ascii_case(&kind_name)).unwrap_or(0) as u8;
    let name = t.next().unwrap_or_default();
    t.expect_open()?;
    let mut e = Event { kind, name, start: 0.0, end: -1.0, params: String::new(), params2: String::new(), params3: String::new(), ramp: Vec::new(), active: true, tracks: Vec::new(), caption: String::new(), loop_count: -1 };
    let (mut had_ramp, mut attack, mut sustain, mut decay) = (false, 1.0f32, 1.0f32, 1.0f32);
    loop {
        let Some(tok) = t.next() else { return fail("text VCD: expecting more tokens") };
        if tok == "}" { break; }
        match tok.to_ascii_lowercase().as_str() {
            "time" => { e.start = t.float(); e.end = if t.on_line() { t.float() } else { 1.0 }; }
            "ramp" => {
                had_ramp = true;
                attack = t.float();
                if t.on_line() { sustain = t.float(); }
                if t.on_line() { decay = t.float(); }
            }
            "param" => e.params = t.next().unwrap_or_default(),
            "param2" => e.params2 = t.next().unwrap_or_default(),
            "param3" => e.params3 = t.next().unwrap_or_default(),
            "pitch" | "yaw" | "distancetotarget" | "sequenceduration" | "cctype" => { t.next(); }
            "loopcount" => e.loop_count = t.next().and_then(|v| v.parse().ok()).unwrap_or(-1),
            "active" => e.active = t.next().and_then(|v| v.parse::<i32>().ok()).unwrap_or(1) != 0,
            "cctoken" => e.caption = t.next().unwrap_or_default(),
            "relativetag" => { t.next(); t.next(); }
            "tags" | "flextimingtags" => t.skip_block()?,
            "absolutetags" => { t.next(); t.skip_block()?; }
            "flexanimations" => e.tracks = text_flex(t, e.start, e.end)?,
            "event_ramp" => e.ramp = text_curve(t)?,
            // (flags with no value: resumecondition, fixedlength, lockbodyfacing, forceshortmovement, synctofollowinggesture,
            // playoverscript, cc_usingcombinedfile, cc_combinedusesgender, cc_noattenuate)
            _ => {}
        }
    }
    // an old style attack / sustain / decay ramp, as the game converts it
    if had_ramp && e.ramp.is_empty() && (attack != 1.0 || sustain != 1.0 || decay != 1.0) {
        let length = e.end - e.start;
        let (a, d) = ((1.0 - attack) * length, decay * length);
        e.ramp = vec![Sample { time: a, value: sustain, curve: 0 }, Sample { time: (a + d) * 0.5, value: sustain, curve: 0 }, Sample { time: d, value: sustain, curve: 0 }];
    }
    Ok(e)
}

/// A text VCD (`CChoreoScene::ParseFromBuffer`): the scene's own events, its actors with their channels and events, and its ramp. What the
/// workshop importer packs into a taunt's zip (`scenes/workshop/player/<class>/low/<taunt>.vcd`), which no scenes.image has.
pub fn parse_text_vcd(text: &str) -> Result<Scene> {
    let mut t = TextTokens::new(text);
    let mut scene = Scene { events: Vec::new(), actors: Vec::new(), ramp: Vec::new(), ignore_phonemes: false };
    while let Some(tok) = t.next() {
        match tok.to_ascii_lowercase().as_str() {
            "event" => scene.events.push(text_event(&mut t)?),
            "actor" => {
                let name = t.next().unwrap_or_default();
                t.expect_open()?;
                let mut actor = Actor { name, active: true, channels: Vec::new() };
                loop {
                    let Some(tok) = t.next() else { return fail("text VCD: unclosed actor") };
                    match tok.to_ascii_lowercase().as_str() {
                        "}" => break,
                        "channel" => {
                            let name = t.next().unwrap_or_default();
                            t.expect_open()?;
                            let mut channel = Channel { name, active: true, events: Vec::new() };
                            loop {
                                let Some(tok) = t.next() else { return fail("text VCD: unclosed channel") };
                                match tok.to_ascii_lowercase().as_str() {
                                    "}" => break,
                                    "event" => channel.events.push(text_event(&mut t)?),
                                    "active" => channel.active = t.next().and_then(|v| v.parse::<i32>().ok()).unwrap_or(1) != 0,
                                    // (the game's tokenizer only warns, CSceneTokenProcessor::Error, and reads on: a channel left open
                                    // before the next one, as the importer's own VCDs can have it, takes that one's events)
                                    _ => {}
                                }
                            }
                            actor.channels.push(channel);
                        }
                        "faceposermodel" => { t.next(); }
                        "active" => actor.active = t.next().and_then(|v| v.parse::<i32>().ok()).unwrap_or(1) != 0,
                        _ => {} // (warned of and read past, as above)
                    }
                }
                scene.actors.push(actor);
            }
            "mapname" | "fps" | "snap" => { t.next(); }
            "ignorephonemes" => scene.ignore_phonemes = t.next().is_some_and(|v| v.eq_ignore_ascii_case("on")),
            "scene_ramp" => scene.ramp = text_curve(&mut t)?,
            "scalesettings" => t.skip_block()?,
            // (ParseFromBuffer stops at what it does not know: what came before stands)
            _ => break,
        }
    }
    Ok(scene)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A workshop taunt's scene as the importer writes it: its sequence on the actor's channel, a sound, and the loop of a loopable taunt.
    #[test]
    fn a_text_scene_reads() {
        let text = r#"// Choreo version 1
actor "!Target1"
{
  channel "Animation"
  {
    event sequence "my_taunt"
    {
      time 0.000000 4.500000
      param "my_taunt"
      fixedlength
    }
  }
  channel "audio"
  {
    event speak "Taunt.MySound"
    {
      time 1.250000 2.000000
      param "Taunt.MySound"
      cctype "cc_master"
      cctoken ""
    }
  }
  channel "face"
  {
    event flexanimation "smile"
    {
      time 0.5 1.5
      flexanimations samples_use_time defaultcurvetype=curve_easein_to_curve_easeout
      {
        "smile" range 0 1
        {
          0.1 0.5
          0.6 1 "curve_linear_interp_to_curve_linear_interp"
        }
      }
    }
  }
  faceposermodel "models\player\heavy.mdl"
}
event loop "loop"
{
  time 4.480000 -1.000000
  param "1.500000"
  loopcount "-1"
}
scalesettings
{
  "CChoreoView" "100"
}
fps 60
snap off
"#;
        let s = parse_text_vcd(text).unwrap();
        let seq = s.all_events().find(|e| e.kind == SEQUENCE).unwrap();
        assert_eq!((seq.params.as_str(), seq.start, seq.end), ("my_taunt", 0.0, 4.5));
        let lp = s.events.iter().find(|e| e.kind == LOOP).unwrap();
        assert_eq!((lp.start, lp.params.as_str(), lp.loop_count), (4.48, "1.500000", -1));
        let speak = s.all_events().find(|e| e.kind == SPEAK).unwrap();
        assert_eq!((speak.params.as_str(), speak.start), ("Taunt.MySound", 1.25));
        let flex = s.all_events().find(|e| e.kind == FLEXANIMATION).unwrap();
        let track = &flex.tracks[0];
        assert_eq!(track.samples.len(), 2);
        assert_eq!(track.samples[0].curve, curve_type("curve_easein_to_curve_easeout"));
        assert_eq!(track.samples[1].curve, (6 << 8) | 6);
        assert!((track.samples[1].time - 0.6).abs() < 1e-6);
    }

    /// The importer's VCDs can leave a channel open before the next one (Bolshevik Bender's face channel runs into its sounds one): the game
    /// only warns and reads on, the next channel's events going to the open one.
    #[test]
    fn a_text_scene_with_a_channel_left_open_reads_as_the_game_reads_it() {
        let text = "actor \"heavy\"\n{\n  channel \"heavy\"\n  {\n    event sequence bolshevik_bender\n    {\n      time 0.000000 5.433333\n      param bolshevik_bender\n    }\n  }\n  channel \"Face\"\n  {\n    event expression \"DS\"\n    {\n      time 0 5.4\n      param \"player\\heavy\\emotion\\emotion\"\n      param2 \"DS\"\n    }\n    channel \"sounds\"\n    {\n      event speak \"x\"\n      {\n        time 0.55 5.43\n        param \"x\"        fixedlength\n        cctpe \"cc_master\"\n      }\n    }\n  }\n}\nfps 60\n";
        let s = parse_text_vcd(text).unwrap();
        assert_eq!(s.all_events().find(|e| e.kind == SEQUENCE).unwrap().params, "bolshevik_bender");
        assert_eq!(s.all_events().find(|e| e.kind == SPEAK).unwrap().start, 0.55);
    }

    #[test]
    fn the_crc_is_of_the_backslashed_lower_case_path() {
        assert_eq!(scene_crc("scenes/Player/Heavy/low/taunt01.vcd"), crc32fast::hash(b"scenes\\player\\heavy\\low\\taunt01.vcd"));
        assert_eq!(scene_crc("player/heavy/low/taunt01"), scene_crc("scenes\\player\\heavy\\low\\taunt01.vcd"));
    }

    /// A hand-built scene: one actor, one channel, a flex animation with a stereo track and a speak event.
    #[test]
    fn a_binary_scene_reads_back() {
        let strings: Vec<String> = ["heavy", "face", "anim", "smile", "speak", "Heavy.Taunts05", ""].iter().map(|s| s.to_string()).collect();
        let mut b: Vec<u8> = Vec::new();
        let s16 = |b: &mut Vec<u8>, i: i16| b.extend_from_slice(&i.to_le_bytes());
        let f = |b: &mut Vec<u8>, v: f32| b.extend_from_slice(&v.to_le_bytes());
        b.extend_from_slice(b"bvcd");
        b.push(4);
        b.extend_from_slice(&[0; 4]);
        b.push(0); // no scene events
        b.push(1); // one actor
        s16(&mut b, 0);
        b.push(1); // one channel
        s16(&mut b, 1);
        b.push(2); // two events
        let head = |b: &mut Vec<u8>, kind: u8, name: i16, start: f32, end: f32, p1: i16| {
            b.push(kind);
            s16(b, name);
            f(b, start);
            f(b, end);
            s16(b, p1);
            s16(b, 6);
            s16(b, 6);
            b.push(0); // ramp
            b.push(8); // active
            f(b, 0.0);
            b.extend_from_slice(&[0, 0, 0, 0]); // no tags
            b.push(0); // no relative tag
        };
        head(&mut b, FLEXANIMATION, 2, 0.5, 2.0, 6);
        b.push(1); // one track
        s16(&mut b, 3);
        b.push(3); // active, combo
        f(&mut b, 0.0);
        f(&mut b, 1.0);
        b.extend_from_slice(&2u16.to_le_bytes());
        for (t, v) in [(0.1f32, 0u8), (1.0, 255)] {
            f(&mut b, t);
            b.push(v);
            b.extend_from_slice(&0u16.to_le_bytes());
        }
        b.extend_from_slice(&1u16.to_le_bytes());
        f(&mut b, 0.5);
        b.push(128);
        b.extend_from_slice(&0u16.to_le_bytes());
        head(&mut b, SPEAK, 4, 0.0, 3.0, 5);
        b.push(0); // no tracks
        b.push(1); // cc type
        s16(&mut b, 6);
        b.push(0);
        b.push(1); // channel active
        b.push(1); // actor active
        b.push(0); // scene ramp
        b.push(0);
        let scene = parse_bvcd(&b, &strings).unwrap();
        let events: Vec<_> = scene.all_events().collect();
        assert_eq!(events.len(), 2);
        let anim = events[0];
        assert_eq!((anim.kind, anim.start, anim.end), (FLEXANIMATION, 0.5, 2.0));
        let track = &anim.tracks[0];
        assert_eq!(track.controller, "smile");
        assert!(track.combo && track.active);
        assert_eq!(track.samples[1], Sample { time: 1.0, value: 1.0, curve: 0 });
        assert_eq!(track.balance.len(), 1);
        assert_eq!(events[1].params, "Heavy.Taunts05");
        assert_eq!(events[1].kind, SPEAK);
    }
}
