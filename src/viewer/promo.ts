/**
 * Promo images for a set of cosmetics (one or more): the window that picks the set, and how a promo picture is put together. A picture is a
 * backdrop (a gradient with a soft light), its layers (transparent shots of the characters and items, each fitted into a box, then
 * moved and scaled as the board says) and captions, then a light stroke around the border. The board (promoBoard.ts) shows and edits
 * them; the shots themselves are taken by the host (see tab.ts).
 */
import { ensureOverlayFont, overlayFontFamily } from "./overlayFonts";
import { sampleStops, sortedStops, unitGradientLine, type GradientStop } from "./gradientStops";
import type { ItemInfo } from "./payload";
import type { StudioLight } from "./studioLight";
import { maskedImage, partsOf, type LayerMask } from "./promoMask";

/** A backdrop: a linear gradient between two colours at an angle, a soft light behind the middle and darker corners. */
export interface Backdrop {
  /** "#rrggbb". */
  from: string;
  to: string;
  /** Degrees: the direction the gradient runs (0: left to right, 90: top to bottom). */
  angle: number;
  glow: string;
  /** 0..1. */
  glowAmount: number;
  /** 0..1: how much darker the corners are. */
  vignette: number;
  /**
   * What it is: a gradient (absent: as the backdrops of before), one colour (`from`), or a picture (`image`, with `from` and `to` behind it
   * until it has loaded).
   */
  kind?: "gradient" | "colour" | "picture";
  /** The preset it was picked from (see backdropPresets.ts); absent: a custom one. */
  preset?: string;
  /**
   * A gradient of colour stops, as Photoshop's: with them `from`, `to`, `glow` and `vignette` are not what is painted (`from` and `to` are the first
   * and last stop, for a border that takes the backdrop's colours). Without them it is the two-colour gradient with a light of before.
   */
  stops?: GradientStop[];
  /** With stops: a gradient running along `angle` (down, 90, as made here), or an oval out from the centre. */
  shape?: "linear" | "radial";
  /** With stops: 0..1, how much each blend eases in and out of its stops (0: straight, as Photoshop's). */
  softness?: number;
  /** With a radial one: its centre, as shares of the picture (the middle, a little above it). */
  cx?: number;
  cy?: number;
  /** A step of a fade: this one painted over `from` with `t` as its opacity (never saved: the end of a fade is this one alone). */
  crossfade?: { from: Backdrop; t: number };
  /** A picture: a data URL (a JPEG scaled down to at most {@link BACKDROP_PICTURE_SIDE} on its long side). */
  image?: string;
}

/** The longest side a backdrop picture is kept at. */
export const BACKDROP_PICTURE_SIDE = 2048;

const backdropPictures = new Map<string, HTMLImageElement>();
/** Loads a backdrop's picture (so that it can be painted); null when it cannot be read. */
export function loadBackdropPicture(src: string): Promise<HTMLImageElement | null> {
  const known = backdropPictures.get(src);
  if (known) return Promise.resolve(known);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { backdropPictures.set(src, img); resolve(img); };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
/** The pictures of some backdrops, loaded (a board or a scene that was opened has to load them before it paints them). */
export async function loadBackdropPictures(list: (Backdrop | null | undefined)[]): Promise<void> {
  await Promise.all(list.map((b) => (b?.kind === "picture" && b.image ? loadBackdropPicture(b.image) : null)));
}
/** Whether a backdrop's picture is loaded, or it has none. */
export const backdropReady = (b: Backdrop) => b.kind !== "picture" || !b.image || backdropPictures.has(b.image);

/**
 * The stroke around the border; sizes are pixels of a 1080-high picture (scaled with the picture). Its colour is the backdrop's own,
 * mixed toward white by `lighten` (a brighter band of the same gradient), or one colour of its own.
 */
export interface Stroke {
  on: boolean;
  width: number;
  inset: number;
  mode: "backdrop" | "colour";
  /** 0..1: how far the backdrop's colours are mixed toward white. */
  lighten: number;
  color: string;
  opacity: number;
  /** How round its corners are: their radius, in pixels of a 1080 high picture (0: square). */
  radius: number;
  /** With round corners: the picture is cut round them too (transparent outside the border's outer edge), not square behind them. */
  cut: boolean;
}

export const DEFAULT_STROKE: Stroke = { on: true, width: 10, inset: 0, mode: "backdrop", lighten: 0.6, color: "#ffffff", opacity: 1, radius: 0, cut: true };

/** The outline of the border's outer edge (its corners as round as it has them), in a picture of w × h; `grow` moves it in (positive) or out. */
function borderPath(ctx: CanvasRenderingContext2D, w: number, h: number, s: Stroke, grow = 0) {
  const k = h / 1080, inset = s.inset * k + grow;
  const bw = Math.max(0, w - 2 * inset), bh = Math.max(0, h - 2 * inset);
  ctx.beginPath();
  ctx.roundRect(inset, inset, bw, bh, Math.max(0, Math.min(s.radius * k - grow, bw / 2, bh / 2)));
}

/** Cuts a picture round its border's corners (transparent outside its outer edge), when they are round and cut (see `Stroke.cut`). */
export function cutCorners(ctx: CanvasRenderingContext2D, w: number, h: number, s: Stroke) {
  if (!s.cut || s.radius <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  borderPath(ctx, w, h, s);
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.restore();
}

/** A "#rrggbb" mixed toward white by `t` (0..1), as "#rrggbb". */
export function lighter(color: string, t: number): string {
  const n = parseInt(color.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, "0");
  return `#${mix((n >> 16) & 255)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

/** How the camera looks at a shot: turned about the vertical (degrees, 0 from the front, either way round), tilted down onto it
 * (degrees), and how much of its slot the subject fills (0..1). */
export interface ShotAim {
  yaw: number;
  pitch: number;
  fill: number;
  /** The framing slid sideways and up (shares of half the frame's width and height; 0, 0 is centred on the subject). */
  panX?: number;
  panY?: number;
  /**
   * Where the directional light comes from while the shot is taken (degrees, as the light panel has them; the light follows the camera,
   * so it is relative to the shot's own view). Absent: the view's light as it is.
   */
  light?: { azimuth: number; elevation: number };
  /**
   * The particle effects in the shot (a hat's unusual effect, an item's own smoke) as they are `time` seconds in, started from `seed`:
   * the shot comes out the same each time it is taken. Absent: as they happen to be.
   */
  particles?: { seed: number; time: number };
  /** The unusual effects it was given (in 3D): its hat's and its taunt's, and its weapons' by weapon id. Absent: none. */
  unusuals?: Record<string, unknown>;
  weaponUnusuals?: Record<string, number>;
  /**
   * Auto framing off: the camera keeps this framing (where it looks, from how far, at what zoom) and only goes round it as it is turned,
   * not fitted to the subject again each time the shot is taken. Absent: fitted every time.
   */
  frame?: { distance: number; target: [number, number, number]; fill: number };
  /** Auto framing is off (the framing is `frame`, taken the next time the shot is when it has none yet). */
  holdFrame?: boolean;
  /** The camera leans about the way it looks (degrees; a shot through a scene camera that leans). Absent: upright. */
  roll?: number;
}

/** The field of view of a promo shot or chart unless it says otherwise (`ShotSpec.fov`): degrees, vertical. */
export const PROMO_FOV = 30;

/** How far apart the characters of a line-up stand, middle to middle, unless it says otherwise (`ShotSpec.spacing`). */
export const LINEUP_SPACING = 37;

/** The direction a shot is taken from, for its aim. */
export function aimDirection(a: { yaw: number; pitch: number }): [number, number, number] {
  const y = (a.yaw * Math.PI) / 180, p = (a.pitch * Math.PI) / 180;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
}

/** How a shot of a character was taken, kept so it can be taken again with changes (on the promo scene's character `role`). */
export interface ShotSpec extends ShotAim {
  role: number;
  /** The class (its model name, as `scout`); absent: the board's. */
  cls?: string;
  /** What it wears: item ids, paint ids (null: unpainted), styles; `name` and `paintable` for the board. */
  loadout: { item: number; name: string; paintable: boolean; paint: number | null; style: number; /** kept on it but not drawn (the layer's Models) */ hidden?: boolean; /** in its building pose (the Hotrod's mask down) */ pose?: "down" }[];
  weapon: number | null;
  /** The weapon is held (its pose stays) but not drawn (the layer's Models). */
  weaponHidden?: boolean;
  /** The war paint of the weapon it held when it was sent (see warPaints.ts): on it while it holds that weapon. */
  warPaint?: { weapon: number; kit: number; wear: number; seed: string };
  /** The weapon it held when it was sent was festivized (a Festivizer's lights on it): on it while it holds that weapon. */
  festive?: number;
  /** The character itself is not drawn, only what it wears and holds (the layer's Models). */
  hidePlayer?: boolean;
  /** The team it is on (0 RED, 1 BLU); absent: RED, or BLU for the BLU role. */
  team?: number;
  /** The parts of the character shown (an item on its own); null: the whole character. */
  regions: string[] | null;
  /** The size of the shot's slot in pixels. */
  w: number;
  h: number;
  /** How many times the slot's size the shot is rendered at (a shot sized up is taken again larger, to stay sharp); 1 when absent. */
  resolution?: number;
  /** A loadout that can be rolled again: it keeps this item and draws the others anew. */
  reroll?: { item: number };
  /** The pose the character holds (every bone's local transform), when it is not its weapon's idle: a random one, or one set in 3D. */
  pose?: { pos: number[]; quat: number[]; scale?: number[] };
  /** The pose can be rolled again (a random taunt or animation, stopped on a comfortable frame). */
  randomPose?: boolean;
  /** Camera, light, effects and scale kept the same as the picture's other shots of this item in its other styles; true when absent. */
  sync?: boolean;
  /**
   * A composition: its characters pictured together in one scene, each a spec of its own (its loadout, weapon, pose and face; `turn`).
   * This spec is then the picture's: its camera, its size and its effects.
   */
  group?: ShotSpec[];
  /** The camera's lens (vertical field of view, degrees); absent: the promo's 30. */
  fov?: number;
  /** A composition: how far apart its characters stand, middle to middle (absent: LINEUP_SPACING). */
  spacing?: number;
  /** In a group: how far the character is turned from facing the camera, in degrees. */
  turn?: number;
  /** In a group: where the character stands (viewer space; yaw in radians) when it was placed by hand in 3D; absent: the row sets it. */
  place?: { x: number; y: number; z: number; yaw: number };
  /** The 3D view's effects in the shot (the board's, kept on each shot so that it is taken again with them). */
  effects?: ShotEffects;
  /**
   * The lights and effects of its scene this shot has (set when they were changed while it was edited in 3D): taken again, its scene has
   * them, whatever another shot of that scene did to it. Absent: its scene as it was made, with the board's look.
   */
  env?: ShotEnv;
  /**
   * A thumbnail on the character: the whole character is in the picture, framed on this worn item (and, for one worn on the head, the
   * head), in a pose that shows it. Absent: the shot frames the character (or the item alone, with `regions`).
   */
  focus?: number;
  /**
   * With `focus`: where on the body the item is worn, and framed with it (a hat on its own would cut the face off, a collar on its own
   * would fill the picture): the head, the body from the hips to the neck, or the legs from the knees down.
   */
  focusZone?: "head" | "body" | "legs";
  /** A thumbnail's body parts for its Item alone framing (kept while it is on the character, so that it can go back to it). */
  aloneRegions?: string[];
  /** Taken without its ground shadow, whatever the board's shadows are (a shot that fades out has none under it). */
  noShadow?: boolean;
  /** Taken with a parts picture too (see `partsOf`): its layer's mask keeps parts of the character whole. */
  parts?: boolean;
  /**
   * The point of its picture its shadows fan out from or converge to, in its image (shares of its width and height, from its top left;
   * the board sets it as the shot is taken): one point for the whole picture, so that every shot of it, whatever its camera, fans out or
   * converges toward the same place on it, as the characters of one scene do.
   */
  spreadPoint?: [number, number];
  /** A thumbnail's studio light (three-point lighting and ambient occlusion) in place of the scene's light, when it is on. */
  studio?: StudioLight;
  /** A thumbnail's studio light is its own; absent, it is the board's, the same as every other thumbnail's (a copy of it, kept in step). */
  studioOwn?: boolean;
  /** What the pose is taken from: a taunt ("t<id>") or an animation ("s<name>"), and where in it (0..1). */
  poseOf?: { id: string; at: number; /** the pose parameters a random animation was rolled with (by lower case name, real values) */ params?: Record<string, number> };
  /** The eyes look into the camera (set in 3D, the Flex panel's Eyes follow camera); absent: they do. */
  eyesFollow?: boolean;
  /** The flex controllers of the face it makes (a random one, or the scene's of a taunt), by lower case name. */
  flex?: Record<string, number>;
  /** The class's bodygroups set by hand in this shot (name -> model; 1 hides a part that has two), over what the cosmetics set. */
  bodygroups?: Record<string, number>;
  /** The parts of the body hidden by hand in this shot (unticked in 3D, the Bodygroups panel's right column), of those it would show. */
  hiddenRegions?: string[];
  /** The triangles hidden by hand (box, lasso, brush in 3D): the character's own, and its worn items' (as a scene file keeps them). */
  bodyTris?: Record<string, string>;
  itemTris?: Record<string, string>;
  /** A Spy's cigarette smoke, as set in 3D; absent: he smokes unless what he wears covers his head. */
  cig?: boolean;
  /**
   * Shots with the same value show their characters at the same size (RED and BLU, the styles, the line-up start out so): the camera
   * stands this far over `fill` away, not as near as the frame allows. Each is its own after that: its zoom and turn change it alone.
   */
  scaleDistance?: number;
}

/** How a paint chart was taken (the item on the promo scene's character `role`, in a style). */
/** The parts of a shot's character that are drawn: none with the player hidden, else its regions (null: all of it). */
export const shotRegions = (s: ShotSpec): string[] | null => (s.hidePlayer ? [] : s.regions);

export interface ChartSpec extends ShotAim {
  /** The parts of the wearer's body hidden by hand (Edit in 3D), and the triangles hidden (box, lasso, brush): its own, and its items'. */
  hiddenRegions?: string[];
  bodyTris?: ShotSpec["bodyTris"];
  itemTris?: ShotSpec["itemTris"];
  role: number;
  /** The class wearing the item (a model name); absent: the board's. */
  cls?: string;
  item: number;
  style: number;
  /** How many times 1920 × 1080 the chart is rendered at (sized up, it is taken again larger, to stay sharp); 1 when absent. */
  resolution?: number;
  /** The paint chart's own settings, as the live chart editor has them. */
  options: ChartOptions;
  /** Framed on the item (its camera turns about the item's middle); absent on a chart made before, framed on the whole character. */
  framed?: "item";
  /** Kept the same as the board's other charts of this item (its other styles): camera, paints and layout; true when absent. */
  sync?: boolean;
}

/** What a paint chart shows and how it is laid out (the live chart editor's controls; sizes are pixels of 1920 × 1080). */
export interface ChartOptions {
  /** The item unpainted first: not at all, in RED, or in RED and in BLU (true from a board made before: RED). */
  unpainted: "none" | "red" | "both" | boolean;
  teams: "both" | "own";
  cosmeticOnly: boolean;
  /** 0: as many as fit best. */
  cols: number;
  gapX: number;
  gapY: number;
  padding: number;
  align: "center" | "left";
  cellAspect: number;
  /** The paints taken out (their labels). */
  removed: string[];
  /** How far in from its edges each picture fades out, as a share of its size (absent: none). */
  fade?: number;
}

export const DEFAULT_CHART: ChartOptions = { unpainted: "red", teams: "both", cosmeticOnly: false, cols: 0, gapX: 10, gapY: 10, padding: 46, align: "center", cellAspect: 1, removed: [] };

/** A picture of a paint chart: where each paint is in it, as shares of the picture (for the board to point at). */
export interface ChartCellRect {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A shot in a picture: fitted into its box (`alignY` 0 against the top, 1 against the bottom), then scaled by `scale` about the point it
 * is aligned on (the bottom middle of a character standing on the bottom) and moved by `dx`, `dy`.
 */
export interface PromoLayer {
  name: string;
  image: HTMLCanvasElement;
  box: { x: number; y: number; w: number; h: number };
  alignY: number;
  scale: number;
  dx: number;
  dy: number;
  hidden: boolean;
  /** Locked (as in Photoshop): the picture's handles and clicks leave it alone; picked and changed in the layers only. */
  locked?: boolean;
  /** How it was taken, when it can be taken again. */
  shot?: ShotSpec;
  chart?: ChartSpec;
  /**
   * The shot this is an instance of, in several pictures (RED on every main picture): the layers of a link that are `shared` have one
   * spec and one image, so taking it again changes them all; where each sits stays its own.
   */
  link?: string;
  shared?: boolean;
  /**
   * Kept in the middle of its box by what is visible in it (`content`: the middle of its opaque pixels, from the image's middle, in its
   * pixels), not by the middle of the 3D bounds it was framed on: an item framed alone has the head it sits on below it.
   */
  centre?: boolean;
  content?: { x: number; y: number };
  /** Where its visible pixels are in its image (the box the board outlines and grabs it by), measured with `content`. */
  opaque?: { x0: number; y0: number; x1: number; y1: number };
  /** A paint chart's paints, where they are in its image. */
  cells?: ChartCellRect[];
  /** A text layer: what it says and how (its image is drawn from it). */
  text?: TextSpec;
  /** Turned (degrees, clockwise) about the middle of what is visible of it. */
  rotation?: number;
  /** A gradient that fades it out (see promoMask.ts). */
  /** A shot's glow (see layerGlow): on or off whatever the board's Glow says; absent, the board's. */
  glow?: boolean;
  /** A shot or chart made a plain image (Rasterize): its pixels stay as they are, whatever changes, and it keeps its glow. */
  raster?: boolean;
  mask?: LayerMask;
  /** How much of it shows (0..1); absent: all of it. */
  opacity?: number;
  /** How it is laid over what is under it (a canvas blend); absent: normally. */
  blend?: LayerBlend;
  /** A background overlay: a game texture tiled over the whole picture (its image is the tiling, made from this; see promoOverlay.ts). */
  overlay?: OverlaySpec;
}

/** The blends a layer can be laid over the others with (canvas names; the PSD's are mapped from them). */
export const LAYER_BLENDS = [
  ["source-over", "Normal"], ["multiply", "Multiply"], ["screen", "Screen"], ["overlay", "Overlay"], ["soft-light", "Soft light"], ["hard-light", "Hard light"], ["color-dodge", "Colour dodge"], ["color-burn", "Colour burn"], ["luminosity", "Luminosity"],
] as const;
export type LayerBlend = (typeof LAYER_BLENDS)[number][0];

/** A background overlay: which texture (a path under materials/, without .vtf), how large its tiles are (1: its own pixels), grey or not. */
export interface OverlaySpec {
  texture: string;
  tile: number;
  grey: boolean;
  /** Where its tiles start (pixels of the picture): dragged on the board, the texture slides under its edges. */
  ox?: number;
  oy?: number;
  /** Turned (degrees). */
  rot?: number;
  /**
   * A ground instead of a tiling over the whole picture: a floor under the characters, an ellipse that fades out at its edge, in a colour
   * of its own with the texture (when it has one: `texture` "" is none) laid on it as a floor seen from the side.
   */
  ground?: GroundSpec;
  /** A skybox of the game instead of a texture: the view into it a camera would have, filling the picture (`texture` is ""). */
  sky?: SkySpec;
}

/** A skybox layer of the board (see OverlaySpec.sky). */
export interface SkySpec {
  /** The skybox (`sky_dustbowl_01`). */
  name: string;
  /** Where the view looks: turned about the vertical, tilted up (degrees), and how wide it sees (horizontal degrees). */
  turn: number;
  tilt: number;
  fov: number;
  /** A factor on its colours. */
  brightness: number;
  /** How much of the picture's height fades out at its top and at its bottom (0: none), so the backdrop shows through there. */
  fadeTop: number;
  fadeBottom: number;
}

export const DEFAULT_SKY_SPEC: Omit<SkySpec, "name"> = { turn: 0, tilt: 8, fov: 75, brightness: 1, fadeTop: 0, fadeBottom: 0.45 };

/** A ground of the board (see OverlaySpec.ground); its place and size are fractions of the picture. */
export interface GroundSpec {
  /** Its middle. */
  cx: number;
  cy: number;
  /** How wide (of the picture's width), and how deep as a part of that (a floor seen from high up is deeper). */
  width: number;
  depth: number;
  /** How much of it fades out towards its edge (0: a hard edge, 1: from the middle). */
  softness: number;
  /** Its colour (`#rrggbb`), and how strongly the texture shows over it (0..1). */
  color: string;
  texStrength: number;
}

export const DEFAULT_GROUND_SPEC: GroundSpec = { cx: 0.5, cy: 0.93, width: 2, depth: 0.1, softness: 0.4, color: "#907863", texStrength: 0.8 };

/** A text of a picture: its font (an overlay font's path, "" for the system font, or "sys:<family>"), weight, colour and look. */
export interface TextSpec {
  text: string;
  font: string;
  weight: number;
  /** Pixels of the picture, at the layer's scale 1. */
  size: number;
  color: string;
  /** A dark outline round the letters. */
  outline: boolean;
  /** A soft shadow under them. */
  shadow: boolean;
  align: "left" | "center" | "right";
}

export const DEFAULT_TEXT: TextSpec = { text: "Text", font: "resource/tf2build.ttf", weight: 400, size: 110, color: "#ffffff", outline: false, shadow: true, align: "center" };

/** The fonts a text can have: the overlay fonts (TF2's own among them), then a few of the system's. */
export const TEXT_FONTS: [string, string][] = [
  ["resource/tf2build.ttf", "TF2 Build"], ["resource/tf2secondary.ttf", "TF2 Secondary"], ["resource/tf2professor.ttf", "TF2 Professor"],
  ["resource/tf2.ttf", "TF2"], ["", "Segoe UI"], ["sys:Arial", "Arial"], ["sys:Georgia", "Georgia"], ["sys:Impact", "Impact"],
  ["sys:Consolas", "Consolas"], ["sys:Trebuchet MS", "Trebuchet MS"],
];

const fontFamily = (font: string) => (font.startsWith("sys:") ? `"${font.slice(4)}", sans-serif` : overlayFontFamily(font));

/** The pixels a text is drawn at, per pixel of the picture (sharper than the picture, to be sized up). */
const TEXT_RES = 2;

/** A text drawn on a transparent canvas just its size (at `res` pixels a picture pixel), once its font is loaded. */
export async function renderText(t: TextSpec, res = TEXT_RES): Promise<HTMLCanvasElement> {
  if (t.font && !t.font.startsWith("sys:")) await ensureOverlayFont(t.font).catch(() => {});
  const lines = (t.text || " ").split("\n");
  const probe = document.createElement("canvas").getContext("2d")!;
  const font = `${t.weight} ${t.size * res}px ${fontFamily(t.font)}`;
  probe.font = font;
  const lh = t.size * 1.18 * res, pad = Math.ceil(t.size * 0.3 * res);
  const widths = lines.map((l) => probe.measureText(l).width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(Math.max(...widths) + pad * 2));
  canvas.height = Math.max(1, Math.ceil(lh * lines.length + pad * 2));
  const ctx = canvas.getContext("2d")!;
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  lines.forEach((line, i) => {
    const x = t.align === "left" ? pad : t.align === "right" ? canvas.width - pad - widths[i] : (canvas.width - widths[i]) / 2;
    const y = pad + lh * (i + 0.5);
    if (t.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = t.size * 0.18 * res;
      ctx.shadowOffsetY = t.size * 0.06 * res;
    }
    if (t.outline) {
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.lineWidth = t.size * 0.14 * res;
      ctx.strokeText(line, x, y);
      ctx.shadowColor = "transparent";
    }
    ctx.fillStyle = t.color;
    ctx.fillText(line, x, y);
    ctx.shadowColor = "transparent";
  });
  return canvas;
}

/** A text layer whose middle is at (cx, cy); with `maxWidth`, the text is set smaller (down to 20 px) when it would be wider than that. */
export async function textLayer(name: string, t: TextSpec, cx: number, cy: number, maxWidth?: number): Promise<PromoLayer> {
  let image = await renderText(t);
  let w = image.width / TEXT_RES, h = image.height / TEXT_RES;
  if (maxWidth !== undefined && w > maxWidth) {
    t = { ...t, size: Math.max(20, Math.floor((t.size * maxWidth) / w)) };
    image = await renderText(t);
    w = image.width / TEXT_RES;
    h = image.height / TEXT_RES;
  }
  return { ...layer(name, image, cx - w / 2, cy - h / 2, w, h), text: t };
}

/**
 * Draws a text layer again after its text changed (its middle stays where it is), at a resolution for its size: sized up, it is drawn
 * larger, to stay sharp.
 */
export async function refreshText(l: PromoLayer) {
  if (!l.text) return;
  const res = TEXT_RES * Math.max(1, l.scale);
  const image = await renderText(l.text, res);
  const cx = l.box.x + l.box.w / 2, cy = l.box.y + l.box.h / 2;
  const w = image.width / res, h = image.height / res;
  l.box = { x: cx - w / 2, y: cy - h / 2, w, h };
  l.image = image;
}

export interface PromoText {
  text: string;
  x: number;
  y: number;
  /** Pixels. */
  size: number;
  hidden: boolean;
}

export interface PromoPicture {
  /** The file name, without `.png`. */
  name: string;
  /** The item it is of (its display name): the board groups the pictures by it. */
  item?: string;
  /** What it is ("Main", "Paint chart", ...), for the board. */
  kind: string;
  w: number;
  h: number;
  layers: PromoLayer[];
  texts: PromoText[];
  /** How many of its layers are under the border (the others are over it); all of them when absent. */
  strokeAt?: number;
  /** Its own backdrop; none: the board's. */
  backdrop: Backdrop | null;
}

export interface BoardLook {
  backdrop: Backdrop;
  stroke: Stroke;
  /** A soft dark glow round the shots (the characters and items; not the texts or the paint charts). */
  glow?: Glow;
  /** The 3D view's effects in every shot. */
  effects?: ShotEffects;
  /** The studio light every thumbnail has (each but one unlinked from it: see `ShotSpec.studioOwn`). */
  studio?: StudioLight;
}

/** A scene's lights (as a scene file has them) and its effects (rim lights, fog, the look…; see ShotEffects.post). */
export interface ShotEnv {
  light: unknown;
  pointLight: unknown;
  post: Record<string, unknown>;
}

/** The 3D view's effects in a shot: the character's ground shadow, and the view's look (its post-processing). */
export interface ShotEffects {
  /** The ground shadow (see ShadowParams): spread fans the shadows out or makes them converge, taper lightens them with height. */
  shadow: { on: boolean; azimuth: number; length: number; blur: number; opacity: number; spread?: number; taper?: number; /** the board's tint of them ("#rrggbb"; absent: black) */ color?: string; /** how the board lays them on the backdrop (see SHADOW_BLENDS; absent: normal) */ blend?: ShadowBlend };
  look: boolean;
  /**
   * The 3D view's effects the look is (its rim lights, fog, colour grade…, as a scene file has them), taken when the look was turned on:
   * every shot taken again has them, whatever its scene has meanwhile (absent: the effects its scene has, as boards made before had it).
   */
  post?: Record<string, unknown>;
}

/** How the shadows are laid on the backdrop: as a canvas composite operation, with its name for the panel. */
export const SHADOW_BLENDS = [
  ["source-over", "Normal"],
  ["multiply", "Multiply"],
  ["color-burn", "Colour burn"],
  ["darken", "Darken"],
  ["soft-light", "Soft light"],
  ["overlay", "Overlay"],
] as const;
export type ShadowBlend = (typeof SHADOW_BLENDS)[number][0];

export const DEFAULT_SHOT_EFFECTS: ShotEffects = { shadow: { on: true, azimuth: 0, length: 1, blur: 0.2, opacity: 0.5, spread: -1, taper: 1, color: "#000000" }, look: false };

/**
 * The effects a shot is taken with, from the board's: its shadow at full strength, the board drawing it at its opacity, colour and blend
 * (so that those change nothing in the 3D view, and are not a reason to take a shot again), with the view's look or without it.
 */
export const shotEffectsOf = (fx: ShotEffects): ShotEffects => {
  // (the colour is the board's too: not part of how a shot is taken)
  const { color: _color, blend: _blend, ...shadow } = fx.shadow;
  return { ...fx, shadow: { ...shadow, opacity: 1 } };
};

/**
 * A shot's pixels without its effects (no shadow, no glow of the look), when it has any: what is the character, for its bounds and for
 * clicks; the shadow and the glow are not part of it.
 */
export const solidOf = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/**
 * A shot with particle effects (a hat's unusual effect, smoke) taken again without them: the character alone, for its bounds and clicks.
 * (Not what is drawn: `solidOf` keeps the effects, so a shot drawn over its shadow still has them.)
 */
export const boundsOf = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/** What of a shot counts as the character for its bounds and clicks: without its shadow, its glow and its particle effects. */
export const solidForBounds = (image: HTMLCanvasElement) => boundsOf.get(image) ?? solidOf.get(image) ?? image;

/**
 * A shot's ground shadow on its own (black, with the shadow's alpha), for a shot made with a shadow and no look: the picture draws the
 * shadows of all its shots together first, so that where they overlap they are as dark as one (and not darker, as drawing each shot with
 * its shadow in its pixels would make them), and the characters over them from `solidOf`.
 */
export const shadowOf = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/**
 * Shots whose own pixels have no shadow, though it is in `shadowOf`: those taken with the view's look (its glow and bloom are in the
 * shot, which is drawn as it is; its shadow was taken apart, without the look).
 */
export const shadowApart = new WeakSet<HTMLCanvasElement>();

/** The shadow of a shot: what `shot` has over `plain` (the same shot without the shadow), as black with that alpha. */
export function shadowLayer(shot: HTMLCanvasElement, plain: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = shot;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const a = shot.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h);
  const b = plain.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const o = out.getContext("2d")!.createImageData(w, h);
  for (let i = 3; i < a.data.length; i += 4) {
    // the shot is the character over the shadow: its alpha is c + s (1 - c)
    const c = b[i] / 255;
    const s = c >= 0.999 ? 0 : Math.max(0, (a.data[i] / 255 - c) / (1 - c));
    o.data[i] = Math.round(Math.min(1, s) * 255);
  }
  out.getContext("2d")!.putImageData(o, 0, 0);
  return out;
}

export interface Glow {
  on: boolean;
  /** Pixels of a 1080-high picture. */
  size: number;
  /** 0..1. */
  strength: number;
}

export const DEFAULT_GLOW: Glow = { on: false, size: 22, strength: 0.55 };

/**
 * The glow a layer is drawn with: a shot's, by its own choice (on or off, at the board's size and strength) else the board's; none on
 * the texts, the paint charts and the overlays.
 */
export function layerGlow(l: PromoLayer, look: { glow?: Glow }): Glow | null {
  if (!l.shot && !l.raster) return null;
  if (l.glow === false) return null;
  if (l.glow === true) return look.glow ?? DEFAULT_GLOW;
  return look.glow?.on ? look.glow : null;
}

/** HSL (degrees, percent) as "#rrggbb". */
function hex(h: number, s: number, l: number): string {
  const S = s / 100, L = l / 100, a = S * Math.min(L, 1 - L);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
const rgba = (color: string, alpha: number) => {
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

/**
 * The families of neutral a backdrop is drawn from: slate and steel blues, muted violet-greys and warm stone greys ([hue, hue spread]).
 * No greens or yellows: they fight with paints and team colours.
 */
const NEUTRALS: [number, number][] = [[210, 25], [265, 20], [25, 15]];

/**
 * A random backdrop that stays out of the item's way: a near-grey of one neutral family (barely tinted), running from dark at the
 * bottom to a mid tone at the top, so the item is the most colourful and brightest thing in the picture. No light or dark corners
 * (they can be added on the board).
 */
export function randomBackdrop(rand: () => number = Math.random): Backdrop {
  const [base, spread] = NEUTRALS[Math.floor(rand() * NEUTRALS.length)];
  const hue = (base + (rand() - 0.5) * spread + 360) % 360;
  const sat = 6 + rand() * 10;
  return {
    from: hex(hue, sat, 12 + rand() * 6),
    to: hex((hue + (rand() - 0.5) * 10 + 360) % 360, sat + 4, 34 + rand() * 10),
    angle: 270,
    glow: hex(hue, sat, 70),
    glowAmount: 0,
    vignette: 0,
  };
}

/** Paints the backdrop over a picture of w × h. */
export function paintBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, b: Backdrop) {
  if (b.crossfade) {
    // the one it is fading from, and this one over it: any two backdrops fade, whatever their kind, angle or shape
    paintBackdrop(ctx, w, h, b.crossfade.from);
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, b.crossfade.t));
    paintBackdrop(ctx, w, h, { ...b, crossfade: undefined });
    ctx.restore();
    return;
  }
  if (b.kind === "colour") {
    ctx.fillStyle = b.from;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const picture = b.kind === "picture" && b.image ? backdropPictures.get(b.image) : undefined;
  if (picture) {
    // covers the whole picture, centred (the part that does not fit is cut off)
    const k = Math.max(w / picture.naturalWidth, h / picture.naturalHeight);
    const dw = picture.naturalWidth * k, dh = picture.naturalHeight * k;
    ctx.drawImage(picture, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return;
  }
  if (b.stops && b.stops.length >= 2) {
    paintStops(ctx, w, h, b);
    return;
  }
  const g = ctx.createLinearGradient(...gradientEnds(w, h, b.angle));
  g.addColorStop(0, b.from);
  g.addColorStop(1, b.to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // the light and the dark corners are ovals that fade out smoothly (stops that ease, in one colour each: no ring where one ends)
  if (b.glowAmount > 0) {
    ctx.save();
    ctx.translate(w / 2, h * 0.46);
    ctx.scale(w * 0.7, h * 0.78);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, k] of [[0, 1], [0.2, 0.82], [0.4, 0.52], [0.6, 0.25], [0.8, 0.07], [1, 0]]) g.addColorStop(at, rgba(b.glow, b.glowAmount * k));
    ctx.fillStyle = g;
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }
  if (b.vignette > 0) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(w * Math.SQRT1_2, h * Math.SQRT1_2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, k] of [[0, 0], [0.5, 0], [0.7, 0.15], [0.85, 0.5], [1, 1]]) g.addColorStop(at, `rgba(0,0,0,${b.vignette * k})`);
    ctx.fillStyle = g;
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }
}

/** A gradient of stops: along a direction, or an oval out from a centre that reaches the farthest corner at its end. */
function paintStops(ctx: CanvasRenderingContext2D, w: number, h: number, b: Backdrop) {
  const stops = sortedStops(b.stops!), soft = b.softness ?? 0;
  const samples = sampleStops(stops, soft, 48);
  ctx.save();
  let g: CanvasGradient;
  if (b.shape === "radial") {
    const cx = (b.cx ?? 0.5) * w, cy = (b.cy ?? 0.46) * h;
    ctx.translate(cx, cy);
    // an oval of the picture's own shape (not a circle), as far as the farthest corner
    ctx.scale(Math.max(cx, w - cx) * Math.SQRT2, Math.max(cy, h - cy) * Math.SQRT2);
    g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const s of samples) g.addColorStop(s.at, s.color);
    ctx.fillStyle = g;
    ctx.fillRect(-4, -4, 8, 8);
  } else {
    // drawn on a picture of 1 × 1 and stretched, so that a gradient looks the same on a square picture and on a wide one
    ctx.scale(w, h);
    g = ctx.createLinearGradient(...unitGradientLine(b.angle));
    for (const s of samples) g.addColorStop(s.at, s.color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1, 1);
  }
  ctx.restore();
}

/** The direction of a backdrop's gradient over a picture of w × h, as its two ends. */
function gradientEnds(w: number, h: number, angle: number): [number, number, number, number] {
  const cx = w / 2, cy = h / 2, r = Math.hypot(w, h) / 2, t = (angle * Math.PI) / 180;
  return [cx - Math.cos(t) * r, cy - Math.sin(t) * r, cx + Math.cos(t) * r, cy + Math.sin(t) * r];
}

/** The stroke around the border of a picture of w × h (`backdrop`: the one the picture is on, for a stroke of its colours). */
export function paintStroke(ctx: CanvasRenderingContext2D, w: number, h: number, s: Stroke, backdrop?: Backdrop) {
  if (!s.on || s.width <= 0) return;
  const k = h / 1080;
  const line = s.width * k;
  ctx.save();
  ctx.globalAlpha = s.opacity;
  if (s.mode === "backdrop" && backdrop) {
    const g = ctx.createLinearGradient(...gradientEnds(w, h, backdrop.angle));
    g.addColorStop(0, lighter(backdrop.from, s.lighten));
    g.addColorStop(1, lighter(backdrop.to, s.lighten));
    ctx.strokeStyle = g;
  } else ctx.strokeStyle = s.color;
  ctx.lineWidth = line;
  // (the line's middle, half its width in from the outer edge, its corners as much less round)
  borderPath(ctx, w, h, s, line / 2);
  ctx.stroke();
  ctx.restore();
}

/** Where a layer is drawn, in the picture's pixels. */
export function layerRect(l: PromoLayer): { x: number; y: number; w: number; h: number } {
  const fit = Math.min(l.box.w / l.image.width, l.box.h / l.image.height);
  const fw = l.image.width * fit, fh = l.image.height * fit;
  // the fitted picture, and the point it is aligned on, which stays put as it is scaled
  const fx = l.box.x + (l.box.w - fw) / 2, fy = l.box.y + (l.box.h - fh) * l.alignY;
  const w = fw * l.scale, h = fh * l.scale;
  // what is visible in it in the middle of the box
  const k = fit * l.scale;
  const cx = l.centre && l.content ? l.content.x * k : 0, cy = l.centre && l.content ? l.content.y * k : 0;
  return { x: fx + (fw - w) / 2 + l.dx - cx, y: fy + (fh - h) * l.alignY + l.dy - cy, w, h };
}

/** Measures where a layer's visible pixels are (and, for a centred one, their middle), after its image was taken. */
export function measureContent(l: PromoLayer) {
  // (a shot's shadow and the glow of its look are not what is measured)
  const solid = solidForBounds(l.image);
  const { width: w, height: h } = solid;
  const data = solid.getContext("2d", { willReadFrequently: true })?.getImageData(0, 0, w, h).data;
  if (!data) return;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const step = 2;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  // (a shot framed on the character, a thumbnail's, fills its slot as its camera framed it: what is seen of it is not moved to the middle)
  l.content = x1 < 0 || !l.centre || l.shot?.focus !== undefined ? undefined : { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2 };
  l.opaque = x1 < 0 ? undefined : { x0, y0, x1: x1 + step, y1: y1 + step };
}

/** Where a layer's visible pixels are drawn, in the picture's pixels (all of it when they were not measured). */
export function opaqueRect(l: PromoLayer): { x: number; y: number; w: number; h: number } {
  const r = layerRect(l);
  if (!l.opaque) return r;
  const sx = r.w / l.image.width, sy = r.h / l.image.height;
  return { x: r.x + l.opaque.x0 * sx, y: r.y + l.opaque.y0 * sy, w: (l.opaque.x1 - l.opaque.x0) * sx, h: (l.opaque.y1 - l.opaque.y0) * sy };
}

/** The point a layer turns about: the middle of what is visible of it. */
export function layerPivot(l: PromoLayer): [number, number] {
  const o = opaqueRect(l);
  return [o.x + o.w / 2, o.y + o.h / 2];
}

/** A point turned by `degrees` about `pivot`. */
export function turnPoint(x: number, y: number, pivot: readonly [number, number], degrees: number): [number, number] {
  const t = (degrees * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const dx = x - pivot[0], dy = y - pivot[1];
  return [pivot[0] + dx * c - dy * s, pivot[1] + dx * s + dy * c];
}

/** Draws a picture into `canvas` at `scale` of its size (the board's cards are small; an export is at full size). */
/** What the shadows of a picture last came to, by what they were made of (a drag of a mask does not work them out again). */
const shadowCache = new WeakMap<PromoPicture, Map<string, { key: string; canvas: HTMLCanvasElement }>>();

/** A layer's own shadow is off: its shot is taken without one (or it has one apart, which is left out). */
export const shadowOff = (l: PromoLayer) => !!l.shot?.noShadow;

export function renderPicture(canvas: HTMLCanvasElement, p: PromoPicture, look: BoardLook, scale = 1) {
  canvas.width = Math.max(1, Math.round(p.w * scale));
  canvas.height = Math.max(1, Math.round(p.h * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = "high";
  const backdrop = p.backdrop ?? look.backdrop;
  paintBackdrop(ctx, p.w, p.h, backdrop);
  // the border sits in the stack: the layers from `strokeAt` on are drawn over it
  const strokeAt = Math.min(p.strokeAt ?? p.layers.length, p.layers.length);
  const turn = (c: CanvasRenderingContext2D, l: PromoLayer) => {
    if (!l.rotation) return;
    const [px, py] = layerPivot(l);
    c.translate(px, py);
    c.rotate((l.rotation * Math.PI) / 180);
    c.translate(-px, -py);
  };
  // the shadows of the shots on the ground, together: the darkest of them where they overlap, under every character; drawn just under
  // the lowest of the characters, so over what lies under them (a sky, a ground, a background overlay)
  const shadowed = p.layers.filter((l) => !l.hidden && shadowOf.has(l.image) && !shadowOff(l));
  const shadowAt = shadowed.length ? p.layers.indexOf(shadowed[0]) : -1;
  const paintShadows = () => {
    const half = scale < 1 ? 0.5 : 1;
    const shadowKey = shadowed.length ? JSON.stringify([canvas.width, canvas.height, look.effects?.shadow.color, shadowed.map((l) => [idOfImage(l.image), layerRect(l), l.rotation ?? 0])]) : "";
    const sizeKey = `${canvas.width}x${canvas.height}`;
    const cachedShadow = shadowCache.get(p)?.get(sizeKey);
    if (shadowed.length && cachedShadow?.key === shadowKey) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = look.effects?.shadow.opacity ?? 1;
      ctx.globalCompositeOperation = look.effects?.shadow.blend ?? "source-over";
      ctx.drawImage(cachedShadow.canvas, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    } else if (shadowed.length) {
      // (worked out at half the size it is drawn at on the board, a shadow being soft; at full size for an export)
      const acc = document.createElement("canvas");
      acc.width = Math.max(1, Math.round(canvas.width * half));
      acc.height = Math.max(1, Math.round(canvas.height * half));
      const actx = acc.getContext("2d", { willReadFrequently: true })!;
      actx.fillStyle = "#fff";
      actx.fillRect(0, 0, acc.width, acc.height);
      actx.globalCompositeOperation = "darken";
      // (each on white, so that "darken" takes the stronger of two shadows)
      const one = document.createElement("canvas");
      one.width = acc.width;
      one.height = acc.height;
      const octx = one.getContext("2d")!;
      for (const l of shadowed) {
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.fillStyle = "#fff";
        octx.fillRect(0, 0, one.width, one.height);
        octx.setTransform(scale * half, 0, 0, scale * half, 0, 0);
        octx.imageSmoothingQuality = "high";
        octx.save();
        turn(octx, l);
        const r = layerRect(l);
        octx.drawImage(shadowOf.get(l.image)!, r.x, r.y, r.w, r.h);
        octx.restore();
        actx.drawImage(one, 0, 0);
      }
      // white is no shadow, black the full one: the grey becomes the alpha of a layer of the shadows' colour over the backdrop
      const tint = parseInt((look.effects?.shadow.color ?? "#000000").slice(1), 16) || 0;
      const [tr, tg, tb] = [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255];
      const px = actx.getImageData(0, 0, acc.width, acc.height);
      for (let i = 0; i < px.data.length; i += 4) {
        px.data[i + 3] = 255 - px.data[i];
        px.data[i] = tr; px.data[i + 1] = tg; px.data[i + 2] = tb;
      }
      actx.globalCompositeOperation = "source-over";
      actx.putImageData(px, 0, 0);
      if (scale < 1) {
        let bySize = shadowCache.get(p);
        if (!bySize) shadowCache.set(p, (bySize = new Map()));
        if (bySize.size > 3) bySize.clear();
        bySize.set(sizeKey, { key: shadowKey, canvas: acc });
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // (the board's opacity of the shadows: each shot's is taken at full strength)
      ctx.globalAlpha = look.effects?.shadow.opacity ?? 1;
      ctx.globalCompositeOperation = look.effects?.shadow.blend ?? "source-over";
      ctx.drawImage(acc, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  };
  p.layers.forEach((l, i) => {
    if (i === strokeAt) paintStroke(ctx, p.w, p.h, look.stroke, backdrop);
    if (i === shadowAt) paintShadows();
    if (l.hidden) return;
    const r = layerRect(l);
    ctx.save();
    turn(ctx, l);
    if (l.opacity !== undefined) ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity));
    if (l.blend && l.blend !== "source-over") ctx.globalCompositeOperation = l.blend;
    // the glow round a character or an item (the canvas's shadow is in its own pixels, not the picture's)
    const glow = layerGlow(l, look);
    if (glow) {
      ctx.shadowColor = `rgba(0,0,0,${glow.strength})`;
      ctx.shadowBlur = glow.size * (p.h / 1080) * scale;
    }
    // (a shot whose shadow is drawn above is drawn without it)
    const src = shadowOf.has(l.image) && !shadowApart.has(l.image) ? solidOf.get(l.image) ?? l.image : l.image;
    if (l.mask?.on) {
      const parts = l.mask.keep.length ? partsOf.get(l.image) : null;
      // at the size it is drawn (no larger than its image)
      const k = Math.min(r.w * scale, src.width) / r.w;
      ctx.drawImage(maskedImage(l, src, l.mask, r.w * k, r.h * k, parts), r.x, r.y, r.w, r.h);
    } else ctx.drawImage(src, r.x, r.y, r.w, r.h);
    ctx.restore();
  });
  if (strokeAt >= p.layers.length) paintStroke(ctx, p.w, p.h, look.stroke, backdrop);
  cutCorners(ctx, p.w, p.h, look.stroke);
}

const imageIds = new WeakMap<HTMLCanvasElement, number>();
let nextImageId = 1;
function idOfImage(c: HTMLCanvasElement): number {
  let id = imageIds.get(c);
  if (!id) imageIds.set(c, (id = nextImageId++));
  return id;
}

/** A picture as a PNG at full size. */
export function pictureBlob(p: PromoPicture, look: BoardLook): Promise<Blob> {
  const canvas = document.createElement("canvas");
  renderPicture(canvas, p, look);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not encode the picture"))), "image/png"));
}

/** A layer of a shot fitted into a box. */
export const layer = (name: string, image: HTMLCanvasElement, x: number, y: number, w: number, h: number, alignY = 0.5): PromoLayer => ({
  name, image, box: { x, y, w, h }, alignY, scale: 1, dx: 0, dy: 0, hidden: false,
});

// --- the window -------------------------------------------------------------------------------------------------------------------

export interface PromoHost {
  /** The cosmetics that can be picked (the catalog). */
  catalog(): Promise<ItemInfo[]>;
  /** The classes (label, game name) that can wear all of these. */
  classesFor(items: ItemInfo[]): { label: string; game: string }[];
  /** The class to start on when it can wear the set (the selected character's), as a game name. */
  preferredClass(): string | null;
  /** The cosmetics the selected character wears now (ids, in the order it put them on), to start the set with. */
  currentSet(): number[];
  /** Takes the pictures and opens them on the board; `say` reports progress. Resolves to what to show when done. */
  generate(items: ItemInfo[], game: string, say: (text: string) => void): Promise<string>;
}

const KEY = "promoSet";
let closeOpen: (() => void) | null = null;

export function closePromo() {
  closeOpen?.();
}

export function openPromo(host: PromoHost) {
  if (closeOpen) return;
  const win = document.createElement("div");
  win.className = "chartWindow rollWindow promoWindow";
  win.setAttribute("role", "dialog");
  win.setAttribute("aria-label", "Promo images");
  win.innerHTML = `<div class="chartHead"><span>Promo images</span><button class="chartClose" title="Close" aria-label="Close">×</button></div>
    <div class="rollBody">
      <h3>The set</h3>
      <div class="promoItems"></div>
      <div class="btns promoItemBtns"><button class="promoAddItem">+ Add item</button></div>
      <label class="chartRow inline">Class <select class="promoClass"></select></label>
      <p class="dim hint">For each item: a main picture (the set worn in RED and BLU, the item on its own beside them), a paint chart, a loadout line-up (the item with random others, unpainted), all 1920 × 1080, and a 512 × 512 thumbnail; an item with styles also gets its styles side by side and a paint chart of each. They open in the Promo tab, where each can be tweaked and the backdrop and border set for all, then exported.</p>
      <div class="btns"><button class="promoClose">Close</button><button class="primary promoGo">Generate</button></div>
      <p class="chartInfo" role="status"></p>
    </div>`;
  const $ = <T extends HTMLElement>(sel: string) => win.querySelector(sel) as T;
  const head = $(".chartHead"), itemsBox = $(".promoItems"), classSel = $<HTMLSelectElement>(".promoClass");
  const go = $<HTMLButtonElement>(".promoGo"), status = $(".chartInfo");

  let items: ItemInfo[] = [];
  const byName = new Map<string, ItemInfo>();
  const names = document.createElement("datalist");
  names.id = `promoItems${Date.now()}`;
  win.appendChild(names);
  /** The set: one row per item (as many as wanted, at least one); null where the name typed is not an item. */
  let picked: (ItemInfo | null)[] = [null];
  let saved: number[] = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { /* none */ }
  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(picked.map((p) => p?.id ?? 0))); } catch { /* not kept */ } };

  /** The rows, drawn again whenever one is added or taken out. */
  function renderRows(focus = -1) {
    itemsBox.innerHTML = "";
    picked.forEach((p, i) => {
      const row = document.createElement("div");
      row.className = "promoItemRow";
      const input = document.createElement("input");
      input.type = "search";
      input.placeholder = `Item ${i + 1}`;
      input.setAttribute("list", names.id);
      input.setAttribute("aria-label", `Item ${i + 1}`);
      input.value = p?.displayName ?? "";
      input.oninput = () => {
        picked[i] = byName.get(input.value.trim().toLowerCase()) ?? null;
        input.classList.toggle("bad", !!input.value.trim() && !picked[i]);
        syncClasses();
        remember();
      };
      row.appendChild(input);
      if (picked.length > 1) {
        const remove = document.createElement("button");
        remove.className = "rollRemove";
        remove.textContent = "×";
        remove.title = "Take this item out of the set";
        remove.setAttribute("aria-label", `Take item ${i + 1} out`);
        remove.onclick = () => { picked.splice(i, 1); renderRows(); syncClasses(); remember(); };
        row.appendChild(remove);
      }
      itemsBox.appendChild(row);
      if (i === focus) input.focus();
    });
  }
  $(".promoAddItem").onclick = () => { picked.push(null); renderRows(picked.length - 1); syncClasses(); };
  renderRows();

  function syncClasses() {
    const set = picked.filter((p): p is ItemInfo => !!p);
    const classes = set.length ? host.classesFor(set) : [];
    const was = classSel.value;
    classSel.innerHTML = "";
    for (const c of classes) classSel.add(new Option(c.label, c.game));
    const preferred = host.preferredClass();
    if (classes.some((c) => c.game === was)) classSel.value = was;
    else if (preferred && classes.some((c) => c.game === preferred)) classSel.value = preferred;
    const typed = picked.length;
    const ok = set.length === typed && new Set(set.map((p) => p.id)).size === typed;
    go.disabled = !ok || !classes.length;
    status.textContent = !ok ? (set.length < typed ? "Pick an item from the list in every row (or take the row out)." : "Every item of the set has to be a different one.") : !classes.length ? `No class can wear ${typed === 1 ? "it" : "all of them"}.` : "";
  }

  void host.catalog().then((list) => {
    items = list;
    for (const it of items) {
      const key = it.displayName.toLowerCase();
      if (!byName.has(key)) {
        byName.set(key, it);
        names.appendChild(new Option(it.displayName));
      }
    }
    // the set the selected character wears, else the last one used
    const worn = host.currentSet().filter((id) => items.some((it) => it.id === id));
    const start = worn.length ? worn : saved;
    const found = start.map((id) => items.find((it) => it.id === id) ?? null).filter((it): it is ItemInfo => !!it);
    picked = found.length ? found : [null];
    renderRows();
    syncClasses();
  });

  let busy = false;
  go.onclick = async () => {
    const set = picked.filter((p): p is ItemInfo => !!p);
    if (busy || !set.length || set.length !== picked.length) return;
    busy = true;
    go.disabled = true;
    try {
      status.textContent = await host.generate(set, classSel.value, (text) => (status.textContent = text));
    } catch (err) {
      status.textContent = `Could not make the pictures: ${String(err)}`;
    } finally {
      busy = false;
      syncClasses();
    }
  };

  head.onpointerdown = (ev) => {
    if ((ev.target as HTMLElement).closest("button")) return;
    const r = win.getBoundingClientRect();
    const dx = ev.clientX - r.left, dy = ev.clientY - r.top;
    head.setPointerCapture(ev.pointerId);
    head.onpointermove = (m) => {
      win.style.left = `${Math.min(Math.max(0, m.clientX - dx), innerWidth - 80)}px`;
      win.style.top = `${Math.min(Math.max(0, m.clientY - dy), innerHeight - 40)}px`;
      win.style.right = "auto";
    };
    head.onpointerup = () => (head.onpointermove = null);
  };
  const close = () => {
    if (busy) return;
    win.remove();
    closeOpen = null;
  };
  $(".chartClose").onclick = close;
  $(".promoClose").onclick = close;
  win.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } });
  document.body.appendChild(win);
  // it opens in the middle of the screen (it can be dragged from there)
  const open = win.getBoundingClientRect();
  win.style.left = `${Math.max(0, (innerWidth - open.width) / 2)}px`;
  win.style.top = `${Math.max(8, (innerHeight - open.height) / 2)}px`;
  win.style.right = "auto";
  closeOpen = close;
  (itemsBox.querySelector("input") as HTMLInputElement | null)?.focus();
}
