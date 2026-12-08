/**
 * The sniper rifle's scope over the view while zoomed, as TF2's HUD draws it (tf_hud_scope.cpp), in the view's last pass (see setScope in
 * screenOverlay.ts):
 *
 * - CHudScope: the four quarters of the scope (HUD/scope_sniper_ul, _ur, _lr, _ll; the Classic's HUD/scope_sniper_alt_*), each a Refract
 *   material that bends the picture by its normal map and darkens it by its tint texture (the upper left's for all four, turned over), over
 *   a 4:3 square in the middle of the screen, and black beside it.
 * - CHudScopeCharge: the charge meter (HUD/sniperscope_numbers, UnlitTwoTexture, additive; the Sydney Sleeper's _jar), 64 by 128 at 64
 *   right of and 64 above the middle (hudlayout.res, in the HUD's 480-high units), its base texture slid by the charge.
 */
import { setScope } from "./screenOverlay";

export class SniperScope {
  private shown = false;

  constructor(private readonly view: HTMLCanvasElement) {}

  /** Shows the scope (zoomed, in the player's eyes) with the charge (0..1); `alt`: the Classic's; `jar`: the Sydney Sleeper's numbers. */
  update(shown: boolean, charge: number, alt = false, jar = false) {
    if (!shown) {
      if (this.shown) { this.shown = false; setScope(null, 1); }
      return;
    }
    this.shown = true;
    setScope({ alt, charge, jar }, this.view.clientWidth / Math.max(1, this.view.clientHeight));
  }

  dispose() { setScope(null, 1); }
}
