//! Garry's Mod addon archives (`.gma`): a header naming the addon, a table of the files it packs, then their bytes one after another.
//! Workshop downloads of Garry's Mod are `.gma` files (steamapps/workshop/content/4000/<id>/), or, for older ones, the same archive
//! compressed with LZMA (`<id>_legacy.bin`), which is unpacked once into a cache folder.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};

/// A file inside a `.gma`: where its bytes start in the archive and how many there are.
#[derive(Debug, Clone, Copy)]
pub struct GmaEntry {
    pub offset: u64,
    pub size: u64,
}

/// The table of a `.gma`: the addon's title and its files by their lowercase path (with `/`).
#[derive(Debug, Clone)]
pub struct Gma {
    pub title: String,
    pub files: HashMap<String, GmaEntry>,
}

fn bad(msg: &str) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::InvalidData, msg.to_string())
}

fn read_cstr(r: &mut impl BufRead, total: &mut u64) -> std::io::Result<String> {
    let mut buf = Vec::new();
    let n = r.read_until(0, &mut buf)?;
    if n == 0 || buf.last() != Some(&0) {
        return Err(bad("unexpected end of the gma header"));
    }
    *total += n as u64;
    buf.pop();
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

fn read_n<const N: usize>(r: &mut impl Read, total: &mut u64) -> std::io::Result<[u8; N]> {
    let mut b = [0u8; N];
    r.read_exact(&mut b)?;
    *total += N as u64;
    Ok(b)
}

impl Gma {
    /// Reads the table of a `.gma` (not the files' bytes).
    pub fn open(path: &Path) -> std::io::Result<Self> {
        Self::parse(BufReader::new(File::open(path)?))
    }

    /// Reads a `.gma` table from the start of an archive.
    pub fn parse(mut r: impl BufRead) -> std::io::Result<Self> {
        let mut at = 0u64;
        if &read_n::<4>(&mut r, &mut at)? != b"GMAD" {
            return Err(bad("not a Garry's Mod addon (no GMAD header)"));
        }
        let version = read_n::<1>(&mut r, &mut at)?[0];
        read_n::<8>(&mut r, &mut at)?; // the author's Steam ID
        read_n::<8>(&mut r, &mut at)?; // when it was made
        if version > 1 {
            // the content it needs, ended by an empty name
            while !read_cstr(&mut r, &mut at)?.is_empty() {}
        }
        let title = read_cstr(&mut r, &mut at)?;
        read_cstr(&mut r, &mut at)?; // description (JSON)
        read_cstr(&mut r, &mut at)?; // author
        read_n::<4>(&mut r, &mut at)?; // the addon's version
        let mut table: Vec<(String, u64)> = Vec::new();
        loop {
            let number = u32::from_le_bytes(read_n::<4>(&mut r, &mut at)?);
            if number == 0 {
                break;
            }
            let name = read_cstr(&mut r, &mut at)?;
            let size = i64::from_le_bytes(read_n::<8>(&mut r, &mut at)?);
            read_n::<4>(&mut r, &mut at)?; // CRC
            if size < 0 || table.len() > 1_000_000 {
                return Err(bad("a gma file table that makes no sense"));
            }
            table.push((name.replace('\\', "/").to_ascii_lowercase(), size as u64));
        }
        let mut files = HashMap::with_capacity(table.len());
        let mut offset = at;
        for (name, size) in table {
            files.entry(name).or_insert(GmaEntry { offset, size });
            offset += size;
        }
        Ok(Self { title, files })
    }
}

/// Reads up to `max` bytes of a file packed in a `.gma`.
pub fn read_entry(archive: &Path, entry: GmaEntry, max: usize) -> std::io::Result<Vec<u8>> {
    use std::io::{Seek, SeekFrom};
    let mut f = File::open(archive)?;
    f.seek(SeekFrom::Start(entry.offset))?;
    let take = entry.size.min(max as u64);
    let mut out = Vec::with_capacity(take as usize);
    f.take(take).read_to_end(&mut out)?;
    Ok(out)
}

/// The `.gma` an older workshop download (`*.bin`, LZMA) unpacks to, in `cache`: unpacked once, and again when the download changes.
pub fn unpack_legacy(bin: &Path, cache: &Path) -> std::io::Result<PathBuf> {
    let meta = std::fs::metadata(bin)?;
    let stamp = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
    let mut h: u64 = 0xcbf29ce484222325;
    for b in bin.to_string_lossy().as_bytes() {
        h = (h ^ *b as u64).wrapping_mul(0x100000001b3);
    }
    let stem = bin.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let out = cache.join(format!("{stem}-{h:016x}-{stamp}-{}.gma", meta.len()));
    if out.is_file() {
        return Ok(out);
    }
    std::fs::create_dir_all(cache)?;
    let tmp = out.with_extension("part");
    {
        let mut input = BufReader::new(File::open(bin)?);
        let mut output = std::io::BufWriter::new(File::create(&tmp)?);
        lzma_rs::lzma_decompress(&mut input, &mut output).map_err(|e| bad(&format!("{}: {e:?}", bin.display())))?;
    }
    std::fs::rename(&tmp, &out)?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut v = b"GMAD".to_vec();
        v.push(3);
        v.extend(0u64.to_le_bytes());
        v.extend(0u64.to_le_bytes());
        v.extend(b"\0"); // no required content
        v.extend(b"Buff Pyro\0{}\0someone\0");
        v.extend(1i32.to_le_bytes());
        for (i, (name, data)) in files.iter().enumerate() {
            v.extend((i as u32 + 1).to_le_bytes());
            v.extend(name.as_bytes());
            v.push(0);
            v.extend((data.len() as i64).to_le_bytes());
            v.extend(0u32.to_le_bytes());
        }
        v.extend(0u32.to_le_bytes());
        for (_, data) in files {
            v.extend(*data);
        }
        v
    }

    #[test]
    fn reads_a_gma_table_and_its_files() {
        let bytes = build(&[("Models/Player/BuffPyro.mdl", b"IDST"), ("materials/a.vmt", b"\"VertexLitGeneric\" {}")]);
        let dir = std::env::temp_dir().join(format!("gma-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("a.gma");
        std::fs::write(&path, &bytes).unwrap();
        let gma = Gma::open(&path).unwrap();
        assert_eq!(gma.title, "Buff Pyro");
        let mdl = gma.files["models/player/buffpyro.mdl"];
        assert_eq!(read_entry(&path, mdl, usize::MAX).unwrap(), b"IDST");
        let vmt = gma.files["materials/a.vmt"];
        assert_eq!(read_entry(&path, vmt, 3).unwrap(), b"\"Ve");
        // an older download: the same archive packed with LZMA
        let mut packed = Vec::new();
        lzma_rs::lzma_compress(&mut &bytes[..], &mut packed).unwrap();
        let bin = dir.join("123_legacy.bin");
        std::fs::write(&bin, &packed).unwrap();
        let unpacked = unpack_legacy(&bin, &dir.join("cache")).unwrap();
        assert_eq!(std::fs::read(&unpacked).unwrap(), bytes);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
