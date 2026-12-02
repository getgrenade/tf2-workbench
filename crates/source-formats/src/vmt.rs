//! Valve Material (`.vmt`) loader. Flattens the top-level parameters of a
//! material, resolving `patch` materials (`include` + `insert`/`replace`).

use std::collections::HashMap;

use crate::{
    binary::{fail, Result},
    kv::{self, Node, Value},
    vpk::VpkSet,
};

/// One entry of a VMT `Proxies` block, e.g. `ItemTintColor { resultVar "$colortint_tmp" }`.
#[derive(Debug, Clone, Default)]
pub struct Proxy {
    /// Proxy name, lowercased (`itemtintcolor`).
    pub name: String,
    /// Its parameters with lowercased keys (`resultvar`, `srcvar1`, ...).
    pub params: HashMap<String, String>,
}

#[derive(Debug, Clone, Default)]
pub struct Vmt {
    /// Shader name, lowercased (e.g. `vertexlitgeneric`).
    pub shader: String,
    /// Parameters with lowercased keys (e.g. `$basetexture`).
    pub params: HashMap<String, String>,
    /// Material proxies in file order. They are evaluated by the renderer (the engine runs them every frame).
    pub proxies: Vec<Proxy>,
}

impl Vmt {
    pub fn get(&self, key: &str) -> Option<&str> {
        self.params.get(&key.to_ascii_lowercase()).map(String::as_str)
    }

    pub fn flag(&self, key: &str) -> bool {
        self.get(key).is_some_and(|v| v.trim().parse::<f32>().map_or(false, |n| n != 0.0))
    }

    /// The main color texture. Eye materials use `$iris` instead of `$basetexture`.
    pub fn base_texture(&self) -> Option<&str> {
        ["$basetexture", "$iris", "$diffuse", "$texture1"].iter().find_map(|k| self.get(k))
    }
}

pub fn parse(text: &str) -> Result<(String, Vec<Node>)> {
    let nodes = kv::parse(text)?;
    let Some(root) = nodes.into_iter().next() else {
        return fail("empty VMT");
    };
    match root.value {
        Value::Block(b) => Ok((root.key.to_ascii_lowercase(), b)),
        Value::Str(_) => fail("VMT root is not a block"),
    }
}

fn parse_proxies(nodes: &[Node]) -> Vec<Proxy> {
    let Some(block) = kv::find(nodes, "proxies").and_then(Node::block) else { return Vec::new() };
    block
        .iter()
        .filter_map(|n| {
            let b = n.block()?;
            let params = b
                .iter()
                .filter_map(|p| p.as_str().map(|v| (p.key.to_ascii_lowercase(), v.to_string())))
                .collect();
            Some(Proxy { name: n.key.to_ascii_lowercase(), params })
        })
        .collect()
}

/// The DX level hlmv / TF2 run at (`mat_dxlevel 95`): conditional blocks such as `">=DX90" { ... }` are compared with it.
const DX_LEVEL: i32 = 95;

/// Evaluates a conditional block name like `>=DX90`, `<DX90`, `DX80` or `>DX81`. Returns None when the key is not a DX condition.
fn dx_condition(key: &str) -> Option<bool> {
    let k = key.trim().to_ascii_lowercase();
    let (op, rest) = if let Some(r) = k.strip_prefix(">=") {
        (">=", r)
    } else if let Some(r) = k.strip_prefix("<=") {
        ("<=", r)
    } else if let Some(r) = k.strip_prefix('>') {
        (">", r)
    } else if let Some(r) = k.strip_prefix('<') {
        ("<", r)
    } else {
        ("==", k.as_str())
    };
    // (a shader model after the level, as in `>=dx90_20b`, HL2's for pixel shader 2.0b cards: the level is what is compared)
    let digits: String = rest.strip_prefix("dx")?.chars().take_while(char::is_ascii_digit).collect();
    let level: i32 = digits.parse().ok()?;
    Some(match op {
        ">=" => DX_LEVEL >= level,
        "<=" => DX_LEVEL <= level,
        ">" => DX_LEVEL > level,
        "<" => DX_LEVEL < level,
        _ => DX_LEVEL == level,
    })
}

fn apply(params: &mut HashMap<String, String>, nodes: &[Node]) {
    for n in nodes {
        if let Some(v) = n.as_str() {
            params.insert(n.key.to_ascii_lowercase(), v.to_string());
        } else if let (Some(block), Some(true)) = (n.block(), dx_condition(&n.key)) {
            // A satisfied conditional block overrides the parameters declared before it.
            apply(params, block);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dx_blocks_with_a_shader_model_apply() {
        // HL2's Combine soldier keeps its base texture in such a block
        let (_, nodes) = parse("\"VertexLitGeneric\" { \"$bumpmap\" \"n\" \">=dx90_20b\" { \"$baseTexture\" \"a\" } \"<dx90_20b\" { \"$baseTexture\" \"b\" } }").unwrap();
        let mut params = HashMap::new();
        apply(&mut params, &nodes);
        assert_eq!(params.get("$basetexture").map(String::as_str), Some("a"));
        assert_eq!(dx_condition(">=DX90"), Some(true));
        assert_eq!(dx_condition("<dx90_20b"), Some(false));
    }
}

/// Loads and flattens a material by its VPK path (e.g. `materials/models/.../x.vmt`).
pub fn load(vpk: &VpkSet, path: &str) -> Result<Vmt> {
    load_depth(vpk, path, 0)
}

/// Flattens a material from its text (one being edited), as `load` does a file: a `patch` material still reads what it includes from the VPKs.
pub fn load_text(vpk: &VpkSet, text: &str) -> Result<Vmt> {
    from_text(vpk, text, 0)
}

fn load_depth(vpk: &VpkSet, path: &str, depth: u32) -> Result<Vmt> {
    let bytes = vpk.read(path).map_err(|e| crate::binary::ParseError(e.to_string()))?;
    from_text(vpk, &String::from_utf8_lossy(&bytes), depth)
}

fn from_text(vpk: &VpkSet, text: &str, depth: u32) -> Result<Vmt> {
    let (shader, nodes) = parse(text)?;

    if shader != "patch" {
        let mut vmt = Vmt { shader, params: HashMap::new(), proxies: parse_proxies(&nodes) };
        apply(&mut vmt.params, &nodes);
        return Ok(vmt);
    }
    if depth > 4 {
        return fail("VMT patch chain too deep");
    }
    let Some(include) = kv::find(&nodes, "include").and_then(Node::as_str) else {
        return fail("patch VMT has no include");
    };
    let mut vmt = load_depth(vpk, &include.replace('\\', "/"), depth + 1)?;
    for section in ["insert", "replace"] {
        if let Some(block) = kv::find(&nodes, section).and_then(Node::block) {
            apply(&mut vmt.params, block);
        }
    }
    Ok(vmt)
}

/// The `replacements.vmt` of a folder (Pyrovision): its templates (name -> the source shader's block of the replacement) and its patterns
/// (the start of a material's name -> a template), in file order.
struct Replacements { templates: Vec<(String, Vec<Node>)>, patterns: Vec<(String, String)> }

static REPLACEMENTS: std::sync::OnceLock<std::sync::Mutex<HashMap<String, Option<std::sync::Arc<Replacements>>>>> = std::sync::OnceLock::new();

fn replacements_in(vpk: &VpkSet, folder: &str) -> Option<std::sync::Arc<Replacements>> {
    let cache = REPLACEMENTS.get_or_init(Default::default);
    // (by the game files it was read from too: another set of them has its own)
    let key = format!("{:p}|{folder}", vpk);
    if let Some(r) = cache.lock().unwrap().get(&key) { return r.clone(); }
    let found = vpk.read(&format!("{folder}/replacements.vmt")).ok().and_then(|b| {
        let nodes = kv::parse(&String::from_utf8_lossy(&b)).ok()?;
        let root = nodes.iter().find(|n| n.key.eq_ignore_ascii_case("replacements")).and_then(Node::block)?;
        let templates = root.iter().find(|n| n.key.eq_ignore_ascii_case("templates")).and_then(Node::block).unwrap_or(&[])
            .iter().filter_map(|t| Some((t.key.to_ascii_lowercase(), t.block()?.to_vec()))).collect();
        let patterns = root.iter().find(|n| n.key.eq_ignore_ascii_case("patterns")).and_then(Node::block).unwrap_or(&[])
            .iter().filter_map(|p| Some((p.key.to_ascii_lowercase(), p.block()?.iter().find(|n| n.key.eq_ignore_ascii_case("template")).and_then(Node::as_str)?.to_ascii_lowercase()))).collect();
        Some(std::sync::Arc::new(Replacements { templates, patterns }))
    });
    cache.lock().unwrap().insert(key, found.clone());
    found
}

/// What a material is in Pyroland (the material system's replacements, as TF2's Pyrovision swaps them): the `replacements.vmt` of its
/// folder, or of the nearest folder above it up to `materials/`; its first pattern that starts the material's name names a template, whose
/// block for the material's shader (`LightmappedGeneric`, `VertexLitGeneric`, `sky`...) holds the shader it becomes and its parameters
/// (a value that is a `$parameter` takes the material's own; `$copyall` takes all of them first). None: it stays as it is.
pub fn pyroland(vpk: &VpkSet, path: &str, vmt: &Vmt) -> Option<Vmt> {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    let path = path.trim_end_matches(".vmt");
    let mut folder = path.rsplit_once('/').map(|(f, _)| f.to_string())?;
    loop {
        if let Some(r) = replacements_in(vpk, &folder) {
            let rel = path.strip_prefix(&format!("{folder}/")).unwrap_or(path);
            let file = rel.rsplit('/').next().unwrap_or(rel);
            if let Some((_, template)) = r.patterns.iter().find(|(p, _)| rel.starts_with(p.as_str()) || file.starts_with(p.as_str())) {
                let blocks = &r.templates.iter().find(|(name, _)| name == template)?.1;
                let source = blocks.iter().find(|b| b.key.eq_ignore_ascii_case(&vmt.shader))?.block()?;
                let replaced = source.iter().find(|n| n.block().is_some())?;
                let params_in = replaced.block()?;
                let copy_all = params_in.iter().any(|n| n.key.eq_ignore_ascii_case("$copyall") && n.as_str().is_some_and(|v| v.trim() != "0"));
                let mut params = if copy_all { vmt.params.clone() } else { HashMap::new() };
                for n in params_in {
                    let Some(v) = n.as_str() else { continue };
                    let key = n.key.to_ascii_lowercase();
                    if key == "$copyall" { continue; }
                    let v = v.trim();
                    if v.starts_with('$') { if let Some(own) = vmt.get(v) { params.insert(key, own.to_string()); } } else { params.insert(key, v.to_string()); }
                }
                return Some(Vmt { shader: replaced.key.to_ascii_lowercase(), params, proxies: if copy_all { vmt.proxies.clone() } else { Vec::new() } });
            }
            // (a folder with replacements of its own is where the material's are looked for: no pattern, no replacement)
            return None;
        }
        if folder == "materials" { return None; }
        folder = folder.rsplit_once('/')?.0.to_string();
    }
}
