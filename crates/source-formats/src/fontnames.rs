//! The family names of the fonts installed on the computer: each TrueType / OpenType file's (or collection's) `name` table, the
//! typographic family (name 16) else the family (name 1), as a program lists them for a font picker.
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

fn u16be(d: &[u8], o: usize) -> Option<u16> { d.get(o..o + 2).map(|b| u16::from_be_bytes([b[0], b[1]])) }
fn u32be(d: &[u8], o: usize) -> Option<u32> { d.get(o..o + 4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]])) }

/// The family of the font whose table directory starts at `at`: the English (or any Windows Unicode) name 16, else name 1.
fn family_at(d: &[u8], at: usize) -> Option<String> {
    let tables = u16be(d, at + 4)? as usize;
    let name = (0..tables).find_map(|i| {
        let rec = at + 12 + i * 16;
        (d.get(rec..rec + 4)? == b"name").then(|| u32be(d, rec + 8).map(|o| o as usize))?
    })?;
    let count = u16be(d, name + 2)? as usize;
    let strings = name + u16be(d, name + 4)? as usize;
    let mut best: Option<(u8, String)> = None;
    for i in 0..count {
        let r = name + 6 + i * 12;
        let (platform, encoding, language, id) = (u16be(d, r)?, u16be(d, r + 2)?, u16be(d, r + 4)?, u16be(d, r + 6)?);
        let (len, off) = (u16be(d, r + 8)? as usize, u16be(d, r + 10)? as usize);
        if id != 1 && id != 16 { continue; }
        let raw = d.get(strings + off..strings + off + len)?;
        let text = match (platform, encoding) {
            (3, 0 | 1 | 10) | (0, _) => String::from_utf16_lossy(&raw.chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect::<Vec<_>>()),
            (1, 0) => raw.iter().map(|&b| b as char).collect(),
            _ => continue,
        };
        let text = text.trim().to_string();
        if text.is_empty() { continue; }
        // the typographic family over the plain one, English over another language, Windows over Mac
        let rank = (if id == 16 { 4 } else { 0 }) + (if platform == 3 && language == 0x409 { 2 } else { 0 }) + u8::from(platform == 3);
        if best.as_ref().is_none_or(|(r, _)| rank > *r) { best = Some((rank, text)); }
    }
    best.map(|(_, t)| t)
}

/// The family names in one font file (a collection holds several).
pub fn families(d: &[u8]) -> Vec<String> {
    if d.get(0..4) == Some(b"ttcf") {
        let n = u32be(d, 8).unwrap_or(0).min(64) as usize;
        return (0..n).filter_map(|i| u32be(d, 12 + i * 4).and_then(|o| family_at(d, o as usize))).collect();
    }
    family_at(d, 0).into_iter().collect()
}

/// The folders fonts are installed in: Windows' own and the user's (`%LOCALAPPDATA%\Microsoft\Windows\Fonts`), and on other systems
/// the usual ones.
pub fn font_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(w) = std::env::var_os("WINDIR") { dirs.push(Path::new(&w).join("Fonts")); }
    if let Some(l) = std::env::var_os("LOCALAPPDATA") { dirs.push(Path::new(&l).join("Microsoft/Windows/Fonts")); }
    if cfg!(not(windows)) {
        dirs.extend(["/usr/share/fonts", "/usr/local/share/fonts", "/Library/Fonts", "/System/Library/Fonts"].map(PathBuf::from));
        if let Some(h) = std::env::var_os("HOME") { dirs.push(Path::new(&h).join(".fonts")); dirs.push(Path::new(&h).join(".local/share/fonts")); dirs.push(Path::new(&h).join("Library/Fonts")); }
    }
    dirs
}

/// Every installed font family, sorted, each once.
pub fn installed_families() -> Vec<String> {
    let mut out = BTreeSet::new();
    let mut stack: Vec<PathBuf> = font_dirs();
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() { stack.push(p); continue; }
            let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
            if !matches!(ext.as_str(), "ttf" | "otf" | "ttc" | "otc") { continue; }
            if let Ok(d) = std::fs::read(&p) { out.extend(families(&d)); }
        }
    }
    out.into_iter().collect()
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_installed_families() {
        // (whatever this machine has: every name read is a name, none empty)
        let names = super::installed_families();
        assert!(names.iter().all(|n| !n.is_empty() && !n.contains('\0')));
        println!("{} families, e.g. {:?}", names.len(), names.iter().take(5).collect::<Vec<_>>());
    }
}
