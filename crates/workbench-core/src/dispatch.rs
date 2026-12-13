//! The animation questions of the backend: baking a sequence and posing live (play mode).
use crate::{payload, state::AppState};

/// The class model of a compiled Workshop taunt's animation (`models/workshop/workbench/<key>/<class folder>/animation.mdl`).
fn workshop_taunt_class(path: &str) -> Option<String> {
    let lower = path.to_ascii_lowercase().replace('\\', "/");
    let rest = lower.strip_prefix("models/workshop/workbench/")?;
    let mut parts = rest.split('/');
    let (_key, folder) = (parts.next()?, parts.next()?);
    // (the Demoman's class model is models/player/demo.mdl: his folder is `demo`, his class `demoman`)
    Some(format!("models/player/{}.mdl", if folder == "demoman" { "demo" } else { folder }))
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_workshop_taunts_class_model_is_the_classs_own() {
        assert_eq!(super::workshop_taunt_class("models/workshop/workbench/abc/demo/animation.mdl").as_deref(), Some("models/player/demo.mdl"));
        assert_eq!(super::workshop_taunt_class("models/workshop/workbench/abc/demoman/animation.mdl").as_deref(), Some("models/player/demo.mdl"));
        assert_eq!(super::workshop_taunt_class(r"models\workshop\workbench\abc\Heavy\animation.mdl").as_deref(), Some("models/player/heavy.mdl"));
        assert_eq!(super::workshop_taunt_class("models/player/demo.mdl"), None);
    }
}

/// Bakes a sequence at its native frame rate with the given encoded (0..1) pose parameters. `blend` (default on) plays a taunt over the
/// class's stand pose as the game does; off, it is sampled alone, as the animation file holds it. `on_clock` samples one loop of a sequence
/// the game runs on its own clock (a worn item's autoplay or real-time idle, see `AnimSet::bake_on_clock`).
pub fn bake_sequence(state: &AppState, path: &str, sequence: usize, params: &[f32], target_path: Option<&str>, blend: Option<bool>, on_clock: Option<bool>) -> Result<Vec<u8>, String> {
    let blend = blend.unwrap_or(true);
    let set = state.anim_set(path)?;
    // an unofficial pose listed on its own (after the sequences): a frame of its sequence, held
    if sequence >= set.num_sequences() {
        let holds = set.pose_holds();
        let Some(&(hold, seq)) = holds.get(sequence - set.num_sequences()) else {
            return Err(format!("sequence {sequence} out of range ({})", set.num_sequences() + holds.len()));
        };
        let (clip, names): (_, Vec<String>) = match target_path {
            Some(target) => { let model = state.model(target)?; (set.bake_for_bones_with(seq, params, &model.bones, None, blend), model.bones.iter().map(|b| b.name.clone()).collect()) }
            None => (set.bake_with(seq, params, None, blend), set.bone_names()),
        };
        let mut held = clip.hold(hold.frame);
        // (and the bones the pose sets apart from its frame: the toolbox put down)
        for (name, pos, quat) in hold.bones {
            if let Some(b) = names.iter().position(|n| n.eq_ignore_ascii_case(name)) {
                if b < held.num_bones { held.pos[b * 3..b * 3 + 3].copy_from_slice(pos); held.quat[b * 4..b * 4 + 4].copy_from_slice(quat); }
            }
        }
        return Ok(payload::encode_clip(&held));
    }
    if on_clock.unwrap_or(false) {
        return Ok(payload::encode_clip(&set.bake_on_clock(sequence, params)));
    }
    // A Workshop taunt is compiled on its own, with no stand pose: it is layered over its class's, as the game layers a taunt over the player
    let class = workshop_taunt_class(path).map(|c| state.anim_set(&c)).transpose()?;
    let clip = if let Some(target) = target_path {
        let model = state.model(target)?;
        set.bake_for_bones_with(sequence, params, &model.bones, class.as_deref(), blend)
    } else {
        set.bake_with(sequence, params, class.as_deref(), blend)
    };
    Ok(payload::encode_clip(&clip))
}

/// One request of [`eval_poses`]: sequence, cycle and the layers accumulated over it (sequence, cycle, weight).
pub type PoseRequest = (i64, f32, Vec<(i64, f32, f32)>);

/// Poses evaluated live (play mode): the reply is, per request, the local bone positions (`bones * 3` f32) followed by the rotations
/// (`bones * 4` f32, x y z w), all little endian. `params` are the encoded (0..1) pose parameters.
pub fn eval_poses(state: &AppState, path: &str, requests: Vec<PoseRequest>, params: &[f32]) -> Result<Vec<u8>, String> {
    let set = state.anim_set(path)?;
    let nb = set.num_bones();
    let mut out: Vec<u8> = Vec::with_capacity(requests.len() * nb * 7 * 4);
    for (seq, cycle, layers) in requests {
        if seq < 0 || seq as usize >= set.num_sequences() {
            return Err(format!("sequence {seq} out of range ({})", set.num_sequences()));
        }
        let seq = seq as usize;
        let layers: Vec<(usize, f32, f32)> =
            layers.into_iter().filter(|(s, _, _)| *s >= 0 && (*s as usize) < set.num_sequences()).map(|(s, c, w)| (s as usize, c, w)).collect();
        let pose = set.evaluate_layered(seq, cycle, &layers, params);
        for p in &pose.pos {
            for v in p {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        for q in &pose.quat {
            for v in q {
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
    }
    Ok(out)
}
