//! Garry's Mod content: workshop downloads (`.gma`, and older LZMA `.bin`) and addon folders are mounted, and their models listed and read.

use source_formats::VpkSet;

fn gma(title: &str, files: &[(&str, &[u8])]) -> Vec<u8> {
    let mut v = b"GMAD".to_vec();
    v.push(3);
    v.extend(0u64.to_le_bytes());
    v.extend(0u64.to_le_bytes());
    v.push(0);
    v.extend(format!("{title}\0{{}}\0me\0").as_bytes());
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
fn mounts_garrys_mod_workshop_downloads_and_addons() {
    let root = std::env::temp_dir().join(format!("gmod-mount-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let workshop = root.join("content/4000");
    std::fs::create_dir_all(workshop.join("111")).unwrap();
    std::fs::create_dir_all(workshop.join("222")).unwrap();
    std::fs::write(workshop.join("111/buff_pyro.gma"), gma("Buff Pyro", &[("models/player/buffpyro.mdl", b"IDST-buff"), ("materials/models/buffpyro/body.vmt", b"vmt")])).unwrap();
    let mut packed = Vec::new();
    lzma_rs::lzma_compress(&mut &gma("Old Hat", &[("models/oldhat.mdl", b"IDST-old")])[..], &mut packed).unwrap();
    std::fs::write(workshop.join("222/222_legacy.bin"), packed).unwrap();
    let addons = root.join("addons");
    std::fs::create_dir_all(addons.join("my_props/models")).unwrap();
    std::fs::write(addons.join("my_props/models/crate.mdl"), b"IDST-crate").unwrap();
    std::fs::write(addons.join("lua_only.gma"), gma("Lua only", &[("lua/autorun/x.lua", b"print()")])).unwrap();

    let vpk = VpkSet::open_dirs(&[]).unwrap();
    let cache = root.join("cache");
    let w = vpk.mount_gmod(&workshop, "Garry's Mod", &cache);
    let a = vpk.mount_gmod(&addons, "Garry's Mod", &cache);
    let mut names: Vec<String> = w.iter().chain(&a).map(|m| m.name.clone()).collect();
    names.sort();
    assert_eq!(names, ["Garry's Mod · Buff Pyro", "Garry's Mod · Old Hat", "Garry's Mod · my_props"]);
    assert_eq!(vpk.read("models/player/buffpyro.mdl").unwrap(), b"IDST-buff");
    assert_eq!(vpk.read("Materials/Models/BuffPyro/body.vmt").unwrap(), b"vmt");
    assert_eq!(vpk.read("models/oldhat.mdl").unwrap(), b"IDST-old");
    assert_eq!(vpk.read("models/crate.mdl").unwrap(), b"IDST-crate");
    assert_eq!(vpk.size_of("models/player/buffpyro.mdl"), Some(9));
    let models: Vec<String> = vpk.custom_models().into_iter().map(|(p, _)| p).collect();
    assert_eq!(models, ["models/crate.mdl", "models/oldhat.mdl", "models/player/buffpyro.mdl"]);
    // mounting again (a refresh) finds the same addons, not copies of them
    vpk.mount_gmod(&workshop, "Garry's Mod", &cache);
    assert_eq!(vpk.custom_mounts().len(), 3);
    let _ = std::fs::remove_dir_all(&root);
}
