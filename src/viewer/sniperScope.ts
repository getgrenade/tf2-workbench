/**
 * The sniper rifle's scope over the view while zoomed, as TF2's HUD draws it (tf_hud_scope.cpp):
 *
 * - CHudScope: the four quarters of the scope (HUD/scope_sniper_ul, _ur, _lr, _ll; the Classic's HUD/scope_sniper_alt_*), each a Refract
 *   material whose tint texture (the upper left's for all four, mirrored) darkens the picture outside the lens, over a 4:3 square in the
 *   middle of the screen, and black beside it.
 *   (The quarters' slight bending of the picture at the lens's edge is left out: the tint is multiplied over the view.)
 * - CHudScopeCharge: the charge meter (HUD/sniperscope_numbers, UnlitTwoTexture, additive), 64 by 128 at 64 right of and 64 above the
 *   middle (hudlayout.res, in the HUD's 480-high units), its base texture slid by the charge (CProxySniperRifleCharge: scaled to a quarter
 *   of its height about the middle and moved by (1 - charge) * 0.8 + 0.6), times its second texture.
 */
import { loadTextureFrames } from "../api";
import { parseTextureFrames } from "./sourceMaterials";

type Picture = HTMLCanvasElement;

const pictures = new Map<string, Promise<Picture | null>>();
/** A texture as a picture: `flat` puts its colour over white by its alpha (a tint), else its colour times its alpha (additive). */
function picture(name: string, flat: boolean): Promise<Picture | null> {
  const key = `${name}|${flat}`;
  let p = pictures.get(key);
  if (!p) {
    p = loadTextureFrames(name, 1)
      .then((buf) => {
        const f = parseTextureFrames(buf)[0];
        if (!f) return null;
        const c = document.createElement("canvas");
        c.width = f.width; c.height = f.height;
        const ctx = c.getContext("2d")!;
        const img = ctx.createImageData(f.width, f.height);
        for (let i = 0; i < f.rgba.length; i += 4) {
          const a = f.rgba[i + 3] / 255;
          for (let k = 0; k < 3; k++) img.data[i + k] = flat ? f.rgba[i + k] * a + 255 * (1 - a) : f.rgba[i + k] * a;
          img.data[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        return c;
      })
      .catch(() => null);
    pictures.set(key, p);
  }
  return p;
}

export class SniperScope {
  /** The scope, multiplied over the view, and the charge meter, added to it. */
  private readonly lens = document.createElement("canvas");
  private readonly meter = document.createElement("canvas");
  private shown = false;
  private alt = false;
  private jar = false;
  private charge = -1;
  private token = 0;

  constructor(private readonly view: HTMLCanvasElement) {
    for (const [c, blend] of [[this.lens, "multiply"], [this.meter, "plus-lighter"]] as const) {
      c.style.position = "absolute";
      c.style.pointerEvents = "none";
      c.style.mixBlendMode = blend;
      c.style.display = "none";
      c.style.zIndex = "5";
    }
  }

  /** Shows the scope (zoomed, in the player's eyes) with the charge (0..1); `alt`: the Classic's; `jar`: the Sydney Sleeper's numbers. */
  update(shown: boolean, charge: number, alt = false, jar = false) {
    if (!shown) {
      if (this.shown) { this.shown = false; this.lens.style.display = this.meter.style.display = "none"; }
      return;
    }
    const parent = this.view.parentElement;
    if (!parent) return;
    if (this.lens.parentElement !== parent) { parent.appendChild(this.lens); parent.appendChild(this.meter); }
    const w = this.view.clientWidth, h = this.view.clientHeight;
    const moved = this.lens.width !== w || this.lens.height !== h || this.lens.style.left !== `${this.view.offsetLeft}px` || this.lens.style.top !== `${this.view.offsetTop}px`;
    if (!this.shown || moved || alt !== this.alt) {
      this.shown = true;
      this.alt = alt;
      for (const c of [this.lens, this.meter]) {
        c.width = w; c.height = h;
        c.style.left = `${this.view.offsetLeft}px`; c.style.top = `${this.view.offsetTop}px`;
        c.style.width = `${w}px`; c.style.height = `${h}px`;
        c.style.display = "block";
      }
      void this.drawLens(w, h, alt);
      this.charge = -1;
    }
    if (Math.abs(charge - this.charge) > 1e-3 || jar !== this.jar) { this.charge = charge; this.jar = jar; void this.drawMeter(w, h, charge, jar); }
  }

  private async drawLens(w: number, h: number, alt: boolean) {
    const token = ++this.token;
    // (the four quarters' materials all tint with the upper left's texture, HUD/scope_sniper_ul (the Classic's _alt_ul), turned over for
    // the others by their $scaleamount: [-1 1] the upper right, [-1 -1] the lower right, [1 -1] the lower left)
    const tint = await picture(`hud/scope_sniper_${alt ? "alt_" : ""}ul`, true);
    if (token !== this.token) return;
    const flips: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    const ctx = this.lens.getContext("2d")!;
    // (CHudScope::Paint: a 4:3 square as tall as the screen in the middle, black either side of it)
    const wide = w > h ? (h * 4) / 3 : w, tall = w > h ? h : (w * 3) / 4;
    const xMid = w / 2, yMid = h / 2, xLeft = xMid - wide / 2, xRight = xMid + wide / 2, yTop = yMid - tall / 2, yBottom = yMid + tall / 2;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    // (the upper right a pixel wider and taller, as CHudScope::Paint draws it, except the Classic's)
    const at: [number, number, number, number][] = [[xLeft, yTop, xMid, yMid], alt ? [xMid, yTop, xRight, yMid] : [xMid - 1, yTop, xRight, yMid + 1], [xMid, yMid, xRight, yBottom], [xLeft, yMid, xMid, yBottom]];
    at.forEach(([x0, y0, x1, y1], i) => {
      if (!tint) { ctx.fillStyle = "#000"; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); return; }
      const [fx, fy] = flips[i];
      ctx.save();
      ctx.translate(fx < 0 ? x1 : x0, fy < 0 ? y1 : y0);
      ctx.scale(fx, fy);
      ctx.drawImage(tint, 0, 0, x1 - x0, y1 - y0);
      ctx.restore();
    });
    ctx.fillStyle = "#000";
    if (xLeft > 0) ctx.fillRect(0, 0, xLeft, h);
    if (w > xRight) ctx.fillRect(xRight, 0, w - xRight, h);
    if (yTop > 0) ctx.fillRect(0, 0, w, yTop);
    if (h > yBottom) ctx.fillRect(0, yBottom, w, h - yBottom);
  }

  private async drawMeter(w: number, h: number, charge: number, jar: boolean) {
    const [base, mask] = await Promise.all([picture(jar ? "hud/sniperscope_numbers_jar" : "hud/sniperscope_numbers", false), picture("hud/sniperscope_numbers2", false)]);
    if (charge !== this.charge) return;
    const ctx = this.meter.getContext("2d")!;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, w, h);
    if (!base) return;
    // (hudlayout.res: xpos c64, ypos c-64, 64 wide and 128 tall, in units of the HUD's 480 lines)
    const unit = h / 480, rw = 64 * unit, rh = 128 * unit, rx = w / 2 + 64 * unit, ry = h / 2 - 64 * unit;
    // the base texture's v at the meter's v: (v - 0.5) * 0.25 + 0.5 + offset, repeating
    const offset = (1 - charge) * 0.8 + 0.6;
    const pattern = ctx.createPattern(base, "repeat");
    if (!pattern) return;
    pattern.setTransform(new DOMMatrix([rw / base.width, 0, 0, (4 * rh) / base.height, rx, ry + rh * 0.5 - (0.5 + offset) * 4 * rh]));
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
    ctx.fillStyle = pattern;
    ctx.fillRect(rx, ry, rw, rh);
    if (mask) { ctx.globalCompositeOperation = "multiply"; ctx.drawImage(mask, rx, ry, rw, rh); }
    ctx.restore();
  }

  dispose() {
    this.token++;
    this.lens.remove();
    this.meter.remove();
  }
}
