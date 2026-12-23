//! What surfaces are made of, as the game reads it: `scripts/surfaceproperties*.txt` (listed by `surfaceproperties_manifest.txt`) give
//! each surface property (`$surfaceprop` of a material, `$surfaceprop` of a model's QC) its game material (a letter: C concrete, M metal,
//! W wood, D dirt...) and its sounds (the steps, a bullet's impact); `scripts/decals_subrect.txt` gives each game material's impact
//! decals (TranslationData: the letter -> "Impact.Concrete", whose entries are the decal materials, by weight).

use std::collections::BTreeMap;

use crate::kv::{self, Node};

#[derive(Debug, Clone, PartialEq)]
pub struct Surface {
    /// The game material's letter (CHAR_TEX_*): what decal and impact effects a hit leaves, how loud a step is.
    pub game_material: char,
    pub step_left: String,
    pub step_right: String,
    pub bullet_impact: String,
    /** The sounds of a physics object of it striking something (`impacthard`, `impactsoft`). */
    pub impact_hard: String,
    pub impact_soft: String,
    /** How hard it sounds to what strikes it (`audiohardnessfactor`), and what it takes to strike it hard: a surface at least that hard
    (`impactHardThreshold`) and, when given, at least that speed (`audioHardMinVelocity`): vphysics_sound.h's PlayImpactSounds. */
    pub hardness: f32,
    pub hard_threshold: f32,
    pub hard_velocity: f32,
}

/// The surface properties of the files in the manifest's order (a later one's entry replaces an earlier's), each resolved through its
/// `base` (an entry without one is based on "default", as the engine's are), by name in lower case.
pub fn parse_surfaces(texts: &[&str]) -> BTreeMap<String, Surface> {
    let mut raw: BTreeMap<String, Vec<(String, String)>> = BTreeMap::new();
    for text in texts {
        let Ok(nodes) = kv::parse(text) else { continue };
        for entry in &nodes {
            let Some(body) = entry.block() else { continue };
            let fields = body.iter().filter_map(|n| n.as_str().map(|v| (n.key.to_ascii_lowercase(), v.to_owned()))).collect();
            raw.insert(entry.key.to_ascii_lowercase(), fields);
        }
    }
    fn resolve(name: &str, raw: &BTreeMap<String, Vec<(String, String)>>, depth: usize) -> BTreeMap<String, String> {
        let Some(fields) = raw.get(name) else { return BTreeMap::new() };
        let base = fields.iter().find(|(k, _)| k == "base").map(|(_, v)| v.to_ascii_lowercase()).unwrap_or_else(|| "default".into());
        let mut out = if depth < 16 && base != name { resolve(&base, raw, depth + 1) } else { BTreeMap::new() };
        for (k, v) in fields { out.insert(k.clone(), v.clone()); }
        out
    }
    raw.keys()
        .map(|name| {
            let f = resolve(name, &raw, 0);
            let get = |k: &str| f.get(k).cloned().unwrap_or_default();
            let game_material = f.get("gamematerial").and_then(|v| v.chars().next()).unwrap_or('C');
            let num = |k: &str, d: f32| f.get(k).and_then(|v| v.trim().parse().ok()).unwrap_or(d);
            (name.clone(), Surface {
                game_material, step_left: get("stepleft"), step_right: get("stepright"), bullet_impact: get("bulletimpact"),
                impact_hard: get("impacthard"), impact_soft: get("impactsoft"),
                hardness: num("audiohardnessfactor", 1.0), hard_threshold: num("impacthardthreshold", 0.5), hard_velocity: num("audiohardminvelocity", 0.0),
            })
        })
        .collect()
}

/// The files the surface properties manifest lists, in its order.
pub fn manifest_files(text: &str) -> Vec<String> {
    let Ok(nodes) = kv::parse(text) else { return Vec::new() };
    nodes.first().and_then(Node::block).unwrap_or(&[]).iter()
        .filter(|n| n.key.eq_ignore_ascii_case("file"))
        .filter_map(|n| n.as_str().map(|p| p.replace('\\', "/").to_ascii_lowercase()))
        .collect()
}

/// Each game material's impact decals (decals_subrect.txt): the letter -> its group's decal materials (a "Subrect" each), in order.
pub fn impact_decals(text: &str) -> BTreeMap<char, Vec<String>> {
    let Ok(nodes) = kv::parse(text) else { return BTreeMap::new() };
    let groups: BTreeMap<String, Vec<String>> = nodes.iter()
        .filter_map(|n| n.block().map(|b| (n.key.to_ascii_lowercase(), b.iter().map(|m| m.key.replace('\\', "/").to_ascii_lowercase()).collect())))
        .collect();
    let Some(table) = kv::find(&nodes, "TranslationData").and_then(Node::block) else { return BTreeMap::new() };
    table.iter()
        .filter_map(|n| {
            let letter = n.key.chars().next()?;
            let group = groups.get(&n.as_str()?.to_ascii_lowercase())?;
            (!group.is_empty()).then(|| (letter, group.clone()))
        })
        .collect()
}

/// The decal groups of decals_subrect.txt by name (lower case): what the game's code puts by name, UTIL_DecalTrace's "Scorch" say.
pub fn decal_groups(text: &str) -> BTreeMap<String, Vec<String>> {
    let Ok(nodes) = kv::parse(text) else { return BTreeMap::new() };
    nodes.iter()
        .filter(|n| !n.key.eq_ignore_ascii_case("TranslationData"))
        .filter_map(|n| n.block().map(|b| (n.key.to_ascii_lowercase(), b.iter().map(|m| m.key.replace('\\', "/").to_ascii_lowercase()).collect::<Vec<_>>())))
        .filter(|(_, v)| !v.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn surfaces_inherit_from_their_base_and_from_default() {
        let s = parse_surfaces(&[
            r#""default" { "stepleft" "Default.StepLeft" "stepright" "Default.StepRight" "bulletimpact" "Default.BulletImpact" "gamematerial" "C" }
               "metal" { "stepleft" "SolidMetal.StepLeft" "gamematerial" "M" }
               "metalgrate" { "base" "metal" "gamematerial" "G" }"#,
            r#""dirt" { "stepleft" "Dirt.StepLeft" "gamematerial" "D" }"#,
        ]);
        assert_eq!(s["metal"].step_left, "SolidMetal.StepLeft");
        assert_eq!(s["metal"].step_right, "Default.StepRight");
        assert_eq!(s["metalgrate"].game_material, 'G');
        assert_eq!(s["metalgrate"].step_left, "SolidMetal.StepLeft");
        assert_eq!((s["dirt"].game_material, s["dirt"].bullet_impact.as_str()), ('D', "Default.BulletImpact"));
    }

    #[test]
    fn decals_by_game_material() {
        let d = impact_decals(
            r#""TranslationData" { "-" "" "C" "Impact.Concrete" "V" "Impact.Metal" "M" "Impact.Metal" }
               "Impact.Concrete" { "decals/concrete/shot1_subrect" "1" "decals/concrete/shot2_subrect" "1" }
               "Impact.Metal" { "decals/metal/shot1_subrect" "1" }"#,
        );
        assert_eq!(d[&'C'], vec!["decals/concrete/shot1_subrect", "decals/concrete/shot2_subrect"]);
        assert_eq!(d[&'V'], d[&'M']);
        assert!(!d.contains_key(&'-'));
    }

    #[test]
    fn decal_groups_by_name() {
        let g = decal_groups(
            r#""TranslationData" { "C" "Impact.Concrete" }
               "Scorch" { "decals/scorch1_subrect" "1" "decals/scorch2_subrect" "1" }"#,
        );
        assert_eq!(g["scorch"], vec!["decals/scorch1_subrect", "decals/scorch2_subrect"]);
        assert!(!g.contains_key("translationdata"));
    }
}
