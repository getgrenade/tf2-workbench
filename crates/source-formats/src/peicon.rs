//! The icon of a Windows program (`.exe`): its first icon group (`RT_GROUP_ICON`) and the images it names (`RT_ICON`), put together as
//! an `.ico` file. Source Filmmaker and Garry's Mod keep their app icons only in their executables.

fn u16at(d: &[u8], o: usize) -> Option<u16> {
    Some(u16::from_le_bytes(d.get(o..o + 2)?.try_into().ok()?))
}

fn u32at(d: &[u8], o: usize) -> Option<u32> {
    Some(u32::from_le_bytes(d.get(o..o + 4)?.try_into().ok()?))
}

const RT_ICON: u32 = 3;
const RT_GROUP_ICON: u32 = 14;

struct Pe<'a> {
    d: &'a [u8],
    /// (virtual address, virtual size, raw offset) of each section
    sections: Vec<(u32, u32, u32)>,
    res_rva: u32,
}

impl<'a> Pe<'a> {
    fn parse(d: &'a [u8]) -> Option<Self> {
        if d.get(..2)? != b"MZ" { return None; }
        let pe = u32at(d, 0x3c)? as usize;
        if d.get(pe..pe + 4)? != b"PE\0\0" { return None; }
        let coff = pe + 4;
        let nsections = u16at(d, coff + 2)? as usize;
        let opt_size = u16at(d, coff + 16)? as usize;
        let opt = coff + 20;
        let dirs = match u16at(d, opt)? {
            0x10b => opt + 96,
            0x20b => opt + 112,
            _ => return None,
        };
        let res_rva = u32at(d, dirs + 2 * 8)?;
        if res_rva == 0 { return None; }
        let table = opt + opt_size;
        let sections = (0..nsections)
            .filter_map(|i| {
                let s = table + i * 40;
                Some((u32at(d, s + 12)?, u32at(d, s + 8)?.max(u32at(d, s + 16)?), u32at(d, s + 20)?))
            })
            .collect();
        Some(Self { d, sections, res_rva })
    }

    fn offset(&self, rva: u32) -> Option<usize> {
        self.sections.iter().find(|(va, size, _)| rva >= *va && rva < va + size).map(|(va, _, raw)| (rva - va + raw) as usize)
    }

    /// The entries of a resource directory (at `dir`, relative to the resource root): (id or name offset, is a directory, offset).
    fn entries(&self, dir: u32) -> Vec<(u32, bool, u32)> {
        let Some(at) = self.offset(self.res_rva + dir) else { return Vec::new() };
        let named = u16at(self.d, at + 12).unwrap_or(0) as usize;
        let ids = u16at(self.d, at + 14).unwrap_or(0) as usize;
        (0..(named + ids).min(4096))
            .filter_map(|i| {
                let e = at + 16 + i * 8;
                let name = u32at(self.d, e)?;
                let data = u32at(self.d, e + 4)?;
                Some((name, data & 0x8000_0000 != 0, data & 0x7fff_ffff))
            })
            .collect()
    }

    /// The bytes of the first language of a resource (`dir`: its name's directory).
    fn leaf(&self, mut dir: u32) -> Option<&'a [u8]> {
        // (down through the language level to the data entry)
        for _ in 0..2 {
            let (_, is_dir, next) = *self.entries(dir).first()?;
            if !is_dir {
                let e = self.offset(self.res_rva + next)?;
                let (rva, size) = (u32at(self.d, e)?, u32at(self.d, e + 4)? as usize);
                let at = self.offset(rva)?;
                return self.d.get(at..at + size);
            }
            dir = next;
        }
        None
    }

    /// The directory of a resource type's entries.
    fn type_dir(&self, kind: u32) -> Option<u32> {
        self.entries(0).into_iter().find(|(id, is_dir, _)| *is_dir && *id == kind).map(|(_, _, off)| off)
    }
}

/// The program's first icon as the bytes of an `.ico` file, or None when it has none (or is no Windows program).
pub fn exe_icon(exe: &[u8]) -> Option<Vec<u8>> {
    let pe = Pe::parse(exe)?;
    let groups = pe.type_dir(RT_GROUP_ICON)?;
    let icons = pe.type_dir(RT_ICON)?;
    let (_, _, first) = *pe.entries(groups).iter().find(|(_, is_dir, _)| *is_dir)?;
    let group = pe.leaf(first)?;
    let count = u16at(group, 4)? as usize;
    let icon_dirs = pe.entries(icons);
    let mut images: Vec<(&[u8], &[u8])> = Vec::new();
    for i in 0..count {
        let e = group.get(6 + i * 14..6 + i * 14 + 14)?;
        let id = u16at(e, 12)? as u32;
        let Some((_, _, dir)) = icon_dirs.iter().find(|(n, is_dir, _)| *is_dir && *n == id) else { continue };
        if let Some(data) = pe.leaf(*dir) {
            images.push((&e[..12], data));
        }
    }
    if images.is_empty() { return None; }
    let mut out = Vec::new();
    out.extend_from_slice(&[0, 0, 1, 0]);
    out.extend_from_slice(&(images.len() as u16).to_le_bytes());
    let mut offset = 6 + images.len() * 16;
    for (head, data) in &images {
        // (the group's entry, with the image's size and where it is in this file in place of its resource number)
        out.extend_from_slice(&head[..8]);
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(&(offset as u32).to_le_bytes());
        offset += data.len();
    }
    for (_, data) in images {
        out.extend_from_slice(data);
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A tiny PE32+ with one section holding a resource tree: one icon group naming one icon.
    fn exe_with_icon(image: &[u8]) -> Vec<u8> {
        let mut d = vec![0u8; 0x400];
        d[0..2].copy_from_slice(b"MZ");
        d[0x3c..0x40].copy_from_slice(&0x80u32.to_le_bytes());
        d[0x80..0x84].copy_from_slice(b"PE\0\0");
        let coff = 0x84;
        d[coff + 2..coff + 4].copy_from_slice(&1u16.to_le_bytes());
        let opt_size = 240u16;
        d[coff + 16..coff + 18].copy_from_slice(&opt_size.to_le_bytes());
        let opt = coff + 20;
        d[opt..opt + 2].copy_from_slice(&0x20bu16.to_le_bytes());
        let res_rva = 0x1000u32;
        d[opt + 112 + 16..opt + 112 + 20].copy_from_slice(&res_rva.to_le_bytes());
        let sec = opt + opt_size as usize;
        let raw = 0x200u32;
        d[sec + 8..sec + 12].copy_from_slice(&0x1000u32.to_le_bytes());
        d[sec + 12..sec + 16].copy_from_slice(&res_rva.to_le_bytes());
        d[sec + 16..sec + 20].copy_from_slice(&0x1000u32.to_le_bytes());
        d[sec + 20..sec + 24].copy_from_slice(&raw.to_le_bytes());
        // the resource section, built at offsets relative to its root
        let mut r = vec![0u8; 0x200];
        let dir = |r: &mut Vec<u8>, at: usize, entries: &[(u32, u32)]| {
            r[at + 14..at + 16].copy_from_slice(&(entries.len() as u16).to_le_bytes());
            for (i, (id, off)) in entries.iter().enumerate() {
                r[at + 16 + i * 8..at + 20 + i * 8].copy_from_slice(&id.to_le_bytes());
                r[at + 20 + i * 8..at + 24 + i * 8].copy_from_slice(&off.to_le_bytes());
            }
        };
        const D: u32 = 0x8000_0000;
        dir(&mut r, 0x00, &[(RT_ICON, D | 0x20), (RT_GROUP_ICON, D | 0x40)]);
        dir(&mut r, 0x20, &[(7, D | 0x60)]); // icon number 7
        dir(&mut r, 0x40, &[(1, D | 0x80)]);
        dir(&mut r, 0x60, &[(0x409, 0xa0)]);
        dir(&mut r, 0x80, &[(0x409, 0xb0)]);
        let group: Vec<u8> = [&[0u8, 0, 1, 0, 1, 0][..], &[16, 16, 0, 0, 1, 0, 32, 0], &(image.len() as u32).to_le_bytes(), &7u16.to_le_bytes()].concat();
        let (icon_at, group_at) = (0x100usize, 0x180usize);
        r[0xa0..0xa4].copy_from_slice(&(res_rva + icon_at as u32).to_le_bytes());
        r[0xa4..0xa8].copy_from_slice(&(image.len() as u32).to_le_bytes());
        r[0xb0..0xb4].copy_from_slice(&(res_rva + group_at as u32).to_le_bytes());
        r[0xb4..0xb8].copy_from_slice(&(group.len() as u32).to_le_bytes());
        r[icon_at..icon_at + image.len()].copy_from_slice(image);
        r[group_at..group_at + group.len()].copy_from_slice(&group);
        d[raw as usize..raw as usize + r.len()].copy_from_slice(&r);
        d
    }

    #[test]
    fn makes_an_ico_of_the_programs_icon() {
        let image = b"\x89PNG fake image";
        let ico = exe_icon(&exe_with_icon(image)).unwrap();
        assert_eq!(&ico[..6], &[0, 0, 1, 0, 1, 0]);
        assert_eq!(&ico[6..10], &[16, 16, 0, 0]);
        assert_eq!(u32at(&ico, 6 + 8), Some(image.len() as u32));
        assert_eq!(u32at(&ico, 6 + 12), Some(22));
        assert_eq!(&ico[22..], image);
        assert!(exe_icon(b"not a program").is_none());
    }
}
