//! Pyrovision's material replacements (replacements.vmt), as TF2's material system makes them.
use source_formats::{vmt, VpkSet};

#[test]
fn a_material_takes_the_replacement_its_folder_names() {
    let dir = std::env::temp_dir().join(format!("pyroland_test_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("materials/brick/sub")).unwrap();
    std::fs::write(dir.join("materials/brick/replacements.vmt"), r#"replacements
{
	templates
	{
		brickwall
		{
			"LightmappedGeneric"
			{
				pyro_vision
				{
					$basetexture			$basetexture
					$EFFECT					1
					$COLORBAR				"rj/colorbar_wood01"
					$GRAY_STEP				"[ 0.0 1.0 ]"
				}
			}
		}
	}
	patterns
	{
		brickwall
		{
			template	"brickwall"
		}
	}
}"#).unwrap();
    std::fs::write(dir.join("materials/brick/brickwall001.vmt"), "\"LightmappedGeneric\"\n{\n\t\"$basetexture\" \"brick/brickwall001\"\n\t\"$surfaceprop\" \"brick\"\n}\n").unwrap();
    std::fs::write(dir.join("materials/brick/sub/brickwall002.vmt"), "\"LightmappedGeneric\"\n{\n\t\"$basetexture\" \"brick/brickwall002\"\n}\n").unwrap();
    std::fs::write(dir.join("materials/brick/stone001.vmt"), "\"LightmappedGeneric\"\n{\n\t\"$basetexture\" \"brick/stone001\"\n}\n").unwrap();
    std::fs::write(dir.join("materials/brick/brickwall003.vmt"), "\"VertexLitGeneric\"\n{\n\t\"$basetexture\" \"brick/brickwall003\"\n}\n").unwrap();
    let vpk = VpkSet::open_folder(&dir).unwrap();
    let load = |p: &str| vmt::load(&vpk, p).unwrap();

    let p = "materials/brick/brickwall001.vmt";
    let r = vmt::pyroland(&vpk, p, &load(p)).expect("its pattern starts its name");
    assert_eq!(r.shader, "pyro_vision");
    assert_eq!(r.get("$basetexture"), Some("brick/brickwall001"), "a $parameter value takes the material's own");
    assert_eq!(r.get("$colorbar"), Some("rj/colorbar_wood01"));
    assert_eq!(r.get("$surfaceprop"), None, "only what the template names (no $copyall)");
    // (a folder below takes the replacements of the nearest one above)
    let p = "materials/brick/sub/brickwall002.vmt";
    assert_eq!(vmt::pyroland(&vpk, p, &load(p)).map(|r| r.shader), Some("pyro_vision".into()));
    // (no pattern for it, or none for its shader: it stays as it is)
    let p = "materials/brick/stone001.vmt";
    assert!(vmt::pyroland(&vpk, p, &load(p)).is_none());
    let p = "materials/brick/brickwall003.vmt";
    assert!(vmt::pyroland(&vpk, p, &load(p)).is_none());
    let _ = std::fs::remove_dir_all(&dir);
}
