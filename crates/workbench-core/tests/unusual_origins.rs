//! Every unusual effect a hat or a taunt can have says which update brought it and which case (or crate, or Unusualifier) it comes in.

#[test]
fn every_effect_has_its_update_and_case() {
    let Some(tf) = std::env::var_os("TF2_TF_DIR").map(std::path::PathBuf::from) else { return };
    let vpk = source_formats::VpkSet::open_folder(&tf).expect("tf");
    let effects = workbench_core::game::unusual_effects(&vpk).expect("effects");
    let offered: Vec<_> = effects.iter().filter(|e| e.kind == "hat" || e.kind == "taunt").collect();
    let missing: Vec<_> = offered.iter().filter(|e| e.update.is_none() || e.case.is_none()).map(|e| format!("{} #{}", e.name, e.id)).collect();
    let mut groups = std::collections::BTreeMap::new();
    for e in &offered { let g = groups.entry((e.kind.clone(), e.update.clone().unwrap_or_default(), e.case.clone().unwrap_or_default())).or_insert((u32::MAX, 0)); g.0 = g.0.min(e.id); g.1 += 1; }
    let mut v: Vec<_> = groups.into_iter().collect();
    v.sort_by_key(|(k, (m, _))| (k.0.clone(), *m));
    for ((kind, update, case), (m, n)) in &v { println!("{kind:5} {m:5} {n:3}  {update:30} {case}"); }
    println!("missing: {missing:?}");
    // the Burning Flames is one of the first series'
    let flames = effects.iter().find(|e| e.id == 13).unwrap();
    assert_eq!(flames.update.as_deref(), Some("Series 1 (Mann-Conomy, 2010)"));
    assert!(missing.is_empty(), "{} of {} have no origin: {missing:?}", missing.len(), offered.len());
    // one no case drops: the update of the ones around it (Ardent Antlers, Smissmas 2021)
    let antlers = effects.iter().find(|e| e.id == 222).unwrap();
    assert_eq!((antlers.update.as_deref(), antlers.case.as_deref()), (Some("Smissmas 2021"), Some("Not in a case")));
}
