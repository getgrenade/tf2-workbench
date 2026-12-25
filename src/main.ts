import { icon } from "./icons";
import { open, save } from "@tauri-apps/plugin-dialog";
import "./tokens.css";
import { accordify } from "./accordion";
import { createDocks } from "./dock/dock";
import { PANEL_DEFS, defaultLayout, simplifiedLayout } from "./dock/defaultLayout";
import { decodeWorkspace, encodeWorkspace } from "./dock/workspaceFile";
import { askConfirm, askName } from "./dock/layoutDialogs";
import { deleteSavedLayout, hasSavedLayout, layoutName, loadSavedLayouts, registerLayout } from "./dock/savedLayouts";
import { openMenu } from "./viewer/popMenu";
import "./style.css";
import { findTf2, indexTf2, readTextFile, writeTextFile } from "./api";
import { createViewTab } from "./viewer/tab";
import { createSettingsUi } from "./settingsUi";
import { createPoseHud } from "./viewer/poseHud";
import { openOverlaySettings } from "./viewer/overlaySettings";
import { loadSettings, onSettingsChange } from "./settingsStore";
import { startUiScale } from "./uiScale";
import { installPointerDnd } from "./dnd";
import { installFileDrop } from "./fileDrop";
import { codeName, binding, hotkeyMatches } from "./hotkeys";
import { applyTheme } from "./theme";
import { applyUiFont } from "./uiFont";
import { applyUiTemplate } from "./uiTemplate";
import { installSliderWheel } from "./sliderWheel";
import { installColorWheel } from "./colorWheel";
import { installNoNativeMenu } from "./noNativeMenu";

// files dropped from the file explorer go to the rows that take them; the page's own drags are made with the pointer (see dnd.ts)
installPointerDnd();
void installFileDrop().catch((error) => console.error("File drop is not available", error));
const app = document.getElementById("app")!;
app.innerHTML = `
  <header>
    <button id="sceneMenu" hidden class="barBtn" title="Scene: save or load a scene file" aria-label="Scene menu">${icon("menu")}</button>
    <button id="layoutMenu" hidden class="barBtn" title="Layout: show or hide the panels, put the layout back as it was" aria-label="Layout menu">${icon("layoutPanelLeft")}</button>
    <nav>
      <button id="tabView" class="on">Viewer</button>
      <button id="tabCompiler">Compiler</button>
      <button id="tabSettings">Settings</button>
    </nav>
    <span id="barSep" hidden></span>
    <div id="sceneBar" hidden><div id="sceneTabs"></div><span id="shotStatus" class="dim"></span></div>
    <div class="headerInfo"><span class="stat" id="status">Looking for TF2…</span><div id="viewerStats" hidden></div></div>
    <span style="flex:1"></span>
    <button id="pick">Choose TF2 folder…</button>
  </header>
  <div id="settings" hidden></div>
  <div id="promoPage" hidden></div>
  <div id="view" hidden>
    <aside id="dockLeft" class="panel dock" data-dock="left">
      <section id="panelOutliner" class="dockSection">
      <h3 class="first">Outliner</h3>
      <div id="entList" class="entList"><button id="entAdd" data-hier-bar aria-haspopup="menu" title="Add a character, a buildable, a light, a camera or a folder">+ Add</button></div>
      </section>
      <section id="panelProperties" class="dockSection">
      <h3 class="propsHead">Properties</h3>
      <div id="propTransform" class="propTransform"></div>
      <div id="propEmpty" class="propEmpty dim" hidden>Nothing is selected. Click something in the view or in the outliner.</div>
      <div id="propChar">
      <div id="buildPanel" class="buildPanel" hidden></div>
      <div id="classBlock">
      <div id="cls" class="classes" role="group" aria-label="Class"></div></div>
      <div class="teams"><button id="teamRed" class="team red">RED</button><button id="teamBlu" class="team blu">BLU</button><button id="teamGray" class="team gray" title="Plain grey (RGB 115) instead of the character's own colours and shine (on top of the team): for icons in the grey clay style" aria-pressed="false">GRAY</button></div>
      <div class="grayLook" id="grayLook" hidden><label title="The grey's colour (RGB 115 is the grey clay style's)">Tint <input type="color" id="grayColor" value="#737373" /></label><button id="grayColorReset" title="Back to the clay grey (RGB 115)">Reset</button><label title="Keep the materials' normal maps: their bumps and creases lit on the grey (no shine)"><input type="checkbox" id="grayBump" /> Normal mapping</label></div>
      <div class="teams propSkins" id="propSkins" hidden></div>
      <label hidden><input type="checkbox" id="wire" /> Wireframe</label>
      <div id="bodyBlock">
      <h3 class="bgHead" title="The model's own bodygroups (bold: which of their models shows, and whether they are drawn), then the parts of the body that can be hidden">Bodygroups <span class="bgBtns"><button id="bodyAll" title="Show every part">All</button><button id="bodyNone" title="Hide every part (an item alone)">None</button><button id="bodyReset" title="The model's own switches back to what the cosmetics set (or the default)">Reset</button></span></h3>
      <div id="bodyGroups" class="bodyGroups"></div>
      <div id="lodBar" class="lodBar" hidden></div>
      </div>
      <div id="effectsBlock">
      <h3 class="bgHead">Effects <button id="condReset" title="Clear every effect on the selected character">Clear</button></h3>
      <div id="conditions" class="conditions"></div>
      </div>
      <div id="jiggleBlock" hidden>
      <h3 class="bgHead">Jiggle bones <span class="dim" style="font-weight:400">read-only</span></h3>
      <div id="jiggleList" class="jiggleList"></div>
      </div>
      <div id="info"></div>
      </div>
      <div id="propLight" class="lightPane lightProps" hidden></div>
      <div id="propCamera" class="propCamera" hidden></div>
      <div id="propEffect" class="lightPane lightProps propEffect" hidden>
        <section class="lightCol" data-effect="shadow" hidden>
          <h3>Ground shadows <button id="shadowReset" title="Reset the shadow settings">Reset</button></h3>
          <div class="checks"><label><input type="checkbox" id="shadowOn" checked /> Ground shadow</label></div>
          <label class="slider">Direction <output></output><input type="range" id="shadowAz" min="0" max="360" step="1" value="32" /></label>
          <label class="slider">Length <output></output><input type="range" id="shadowLen" min="0" max="4" step="0.05" value="0.8" /></label>
          <label class="slider">Blur <output></output><input type="range" id="shadowBlur" min="0" max="30" step="0.5" value="0.5" /></label>
          <label class="slider">Opacity <output></output><input type="range" id="shadowOpacity" min="0" max="1" step="0.01" value="0.8" /></label>
        </section>
        <section class="lightCol" data-effect="fog" hidden>
          <h3>Fog <button id="fogReset" title="Reset the fog settings">Reset</button></h3>
          <div class="checks"><label title="A fog in the scene, measured from the floor in character heights: it keeps its place when the camera moves or zooms, and shows in screenshots"><input type="checkbox" id="fogOn" /> Fog</label></div>
          <label class="colorRow" title="Gradient: the fog is its gradient alone. Animated: the gradient says where it lies, and a noise that drifts says how thick it is there: banks of haze with depth, glowing toward the light">Style <select id="fogStyle"><option value="gradient">Gradient</option><option value="mist">Animated</option></select></label>
          <div class="checks"><label title="Off: the fog lies in the world, measured from the floor. On: it lies over the picture, from its bottom edge to its top edge, and stays put as the camera moves"><input type="checkbox" id="fogView" /> Follow the view</label></div>
          <label class="colorRow">Colour <input type="color" id="fogColor" value="#bdbdbd" /></label>
          <label class="slider">Floor density <output></output><input type="range" id="fogBottom" min="0" max="1" step="0.01" value="0.28" /></label>
          <label class="slider">High density <output></output><input type="range" id="fogTop" min="0" max="1" step="0.01" value="0" /></label>
          <label class="slider">Height <output></output><input type="range" id="fogMid" min="0" max="2" step="0.01" value="0" /></label>
          <label class="slider">Softness <output></output><input type="range" id="fogSoft" min="0.02" max="1" step="0.01" value="0.76" /></label>
          <div id="fogMistBox" hidden>
            <label class="slider" title="How big the banks of mist are, in character heights">Bank size <output></output><input type="range" id="fogScale" min="0.2" max="6" step="0.05" value="2.5" /></label>
            <label class="slider" title="How much of the noise is mist: low is knots of it with clear air between, high is nearly a blanket">Coverage <output></output><input type="range" id="fogCoverage" min="0" max="1" step="0.01" value="0.45" /></label>
            <label class="slider" title="Layers of finer noise riding on the banks">Detail <output></output><input type="range" id="fogDetail" min="1" max="4" step="1" value="3" /></label>
            <label class="slider" title="How fast the mist drifts">Drift speed <output></output><input type="range" id="fogSpeed" min="0" max="2" step="0.01" value="0.12" /></label>
            <label class="slider" title="The way it drifts, in degrees about the vertical">Drift direction <output></output><input type="range" id="fogWind" min="0" max="360" step="1" value="40" /></label>
            <label class="slider" title="How strongly the mist glows when you look toward the main light: shafts of haze">Light glow <output></output><input type="range" id="fogShafts" min="0" max="1" step="0.01" value="0.6" /></label>
            <label class="slider" title="0: smooth. 2 and more: the mist's thickness in flat steps, a cel-shaded fog">Cel bands <output></output><input type="range" id="fogBands" min="0" max="8" step="1" value="0" /></label>
          </div>
          
        </section>
        <section class="lightCol" data-effect="ao" hidden>
          <h3>Ambient occlusion <button id="aoReset" title="Reset the occlusion settings">Reset</button></h3>
          <div class="checks"><label title="Darkens creases and contact points from the depth of the picture, after the shading, so the materials stay as they are; screenshots include it"><input type="checkbox" id="aoOn" /> Ambient occlusion</label></div>
          <label class="slider">Strength <output></output><input type="range" id="aoStrength" min="0" max="1" step="0.01" value="0.8" /></label>
          <label class="slider">Radius <output></output><input type="range" id="aoRadius" min="0.01" max="0.5" step="0.01" value="0.12" /></label>
          <label class="slider">Contrast <output></output><input type="range" id="aoPower" min="0.5" max="4" step="0.05" value="1.5" /></label>
          <label class="colorRow" title="The colour that what is occluded goes toward: black darkens plainly, a colour tints the creases (a dark blue or brown looks softer than black)">Tint <input type="color" id="aoTint" value="#000000" /></label>
          <label class="slider" title="How much the creases keep the surface's own colour, deeper and more saturated, instead of going to the tint: a red wall is dark red there, not grey">Colour bleed <output></output><input type="range" id="aoBleed" min="0" max="1" step="0.01" value="0" /></label>
          <div class="dim hint">Radius is in character heights.</div>
        </section>
        <section class="lightCol" data-effect="rim" hidden>
          <h3>Fresnel rim light <button id="rimReset" title="Reset rim light settings">Reset</button></h3>
          <div class="checks"><label><input type="checkbox" id="rimOn" /> Rim light</label><label><input type="checkbox" id="rimAll" /> All around</label><label title="Turn the soft Fresnel falloff into a solid painted band"><input type="checkbox" id="rimPainted" /> Painted rim</label></div>
          <label class="colorRow">Colour <input type="color" id="rimColor" value="#ffffff" /></label>
          <label class="slider">Strength <output></output><input type="range" id="rimStrength" min="0" max="8" step=".05" value="3" /></label>
          <label class="slider">Edge width <output></output><input type="range" id="rimWidth" min=".02" max="1" step=".01" value=".3" /></label>
          <label class="slider" title="Direction in the camera view: 0° right, 90° top, ±180° left"><span>Direction</span><output></output><input type="range" id="rimDirection" min="-180" max="180" step="1" value="0" /></label>
          <label class="slider">Spread <output></output><input type="range" id="rimSoftness" min="0" max="1" step=".01" value=".65" /></label>
          <label class="slider" title="Higher cutoff gives a thinner painted band">Line cutoff <output></output><input type="range" id="rimCutoff" min=".01" max=".99" step=".01" value=".25" /></label>
          <label class="slider" title="Zero gives a crisp edge with pixel antialiasing">Edge softness <output></output><input type="range" id="rimEdgeSoftness" min="0" max=".5" step=".01" value="0" /></label>
          
        </section>
      </div>
      <div id="camerasPane" class="camerasPane" hidden></div>
      </section>
      <section id="panelTextures" class="dockSection">
      <h3 class="first">Textures</h3>
      <div id="texturesPane">
      <div id="texView" class="texView"></div>
      <div id="cosmeticStats" class="cosStats"></div>
      </div>
      </section>
      <section id="compilerPane" class="dockSection compilerPane" hidden></section>
      <div id="compilerSplit" class="dockSplit" role="separator" title="Drag to resize the compiler and the panels under it"></div>
    </aside>
    <div id="viewMain">
    <div id="canvasWrap">
      <div id="compilerFlyout" class="panel compilerPane"></div>
      <button id="flyoutToggle" title="Hide / show the materials" aria-label="Hide or show the materials"></button>
      <div id="flyoutGrip" title="Drag to change the width of the panel (double-click: the usual width)" role="separator" aria-orientation="vertical"></div>
      <div id="iconFrame" hidden>
        <i class="iconCut" style="top:0;height:17.7734%"></i><i class="iconCut" style="top:82.0313%;bottom:0"></i>
        <i class="iconFadeBand" data-edge="top"></i><i class="iconFadeBand" data-edge="bottom"></i>
        <i class="iconLine" style="top:17.7734%"></i><i class="iconLine" style="top:82.0313%"></i><span class="iconTag">512 × 512</span>
      </div>
      <div id="iconPanel" class="panel" hidden>
        <h3 class="first" title="The camera the icon is taken with">Camera <span class="bgBtns"><button id="iconFovReset" title="Back to 5 degrees">Reset</button></span></h3>
        <div class="ui-prop" title="The field of view in horizontal degrees (the icon is square: the same up and down): less flattens the item like a long lens, more gives it depth"><span class="ui-key">Field of view</span><div class="ui-val"><input type="range" class="ui-range" id="iconFov" min="5" max="60" step="1" /><input type="number" class="ui-num" id="iconFovNumber" min="1" max="90" step="1" /></div></div>
        <h3 title="Eases the picture out at the lines, so the cut there is not a hard edge. Outside the lines the picture is cut away.">Fade</h3>
        <div class="iconFadeEdge" data-edge="top">
          <label class="iconFadeSwitch" title="Eases the top of the picture out, down from the upper line"><input type="checkbox" data-k="on" /> Top</label>
          <div class="ui-prop" title="How many rows (of 512) the fade takes, down from the upper line"><span class="ui-key">Height</span><div class="ui-val"><input type="range" class="ui-range" data-k="height" min="0" max="200" step="1" /><input type="number" class="ui-num" data-k="height" min="0" max="329" step="1" /></div></div>
          <div class="ui-prop" title="1 is a straight ramp; more keeps the picture solid longer and drops faster at the end, less drops early"><span class="ui-key">Curve</span><div class="ui-val"><input type="range" class="ui-range" data-k="curve" min="0.3" max="4" step="0.1" /><input type="number" class="ui-num" data-k="curve" min="0.1" max="8" step="0.1" /></div></div>
        </div>
        <div class="iconFadeEdge" data-edge="bottom">
          <label class="iconFadeSwitch" title="Eases the bottom of the picture out, up from the lower line"><input type="checkbox" data-k="on" /> Bottom</label>
          <div class="ui-prop" title="How many rows (of 512) the fade takes, up from the lower line"><span class="ui-key">Height</span><div class="ui-val"><input type="range" class="ui-range" data-k="height" min="0" max="200" step="1" /><input type="number" class="ui-num" data-k="height" min="0" max="329" step="1" /></div></div>
          <div class="ui-prop" title="1 is a straight ramp; more keeps the picture solid longer and drops faster at the end, less drops early"><span class="ui-key">Curve</span><div class="ui-val"><input type="range" class="ui-range" data-k="curve" min="0.3" max="4" step="0.1" /><input type="number" class="ui-num" data-k="curve" min="0.1" max="8" step="0.1" /></div></div>
        </div>
        <h3 title="Which parts of the character are drawn in the icon">Merc parts <span class="bgBtns"><button id="iconPartsAuto" title="The parts the item's equip region shows (as when the studio opened)">Auto</button><button id="iconPartsAll" title="Show every part">All</button><button id="iconPartsNone" title="Hide every part: the item alone">None</button></span></h3>
        <div id="iconParts" class="iconParts"></div>
        <h3 title="Hide triangles of the item or of the merc by drawing over the view">Hide by hand <span class="bgBtns"><button id="iconHideReset" title="Bring back everything hidden by hand on the target">Reset</button></span></h3>
        <div class="ui-prop" title="What the tools hide: the item being compiled, or the merc"><span class="ui-key">Target</span><div class="ui-val single"><div class="iconSeg" id="iconHideTarget"><button data-t="items" class="on">Item</button><button data-t="body">Merc</button></div></div></div>
        <div class="ui-prop"><span class="ui-key">Tool</span><div class="ui-val single"><div class="iconSeg" id="iconHideTools"><button data-tool="box" title="Box: drag a rectangle over the view; what it covers is hidden">Box</button><button data-tool="lasso" title="Lasso: draw a free shape over the view; what it encloses is hidden">Lasso</button><button data-tool="brush" title="Brush: paint over the view; what you paint over is hidden at once">Brush</button></div></div></div>
        <div class="ui-prop" id="iconBrushRow" hidden title="The brush's size on screen (pixels)"><span class="ui-key">Brush size</span><div class="ui-val"><input type="range" class="ui-range" id="iconBrush" min="6" max="120" step="1" value="24" /><input type="number" class="ui-num" id="iconBrushNumber" min="2" max="400" step="1" value="24" /></div></div>
        <div class="iconHint dim">Shift brings back what was hidden. Alt + drag turns the camera; Esc puts the tool away.</div>
      </div>
      <div id="iconBar" hidden><span class="dim">Keep the item between the lines</span><button id="iconCreate">Create backpack icon</button><span id="iconStatus" class="dim"></span></div>
      <div id="viewHeader">
      <div id="viewFov" role="spinbutton" tabindex="0" aria-label="Field of view" title="Field of view (horizontal degrees). Drag sideways or scroll to change it (Shift: in steps of 5), click to type a value"><span class="fovKey">FOV</span><span class="fovValue"></span></div>
      <div id="viewModes">
        <button id="hudGrid" title="Show / hide the floor grid" aria-label="Floor grid"></button>
        <button id="hudOutline" title="Show / hide the outline around what is selected" aria-label="Selection outline"></button>
        <button id="hudGround" title="Show / hide the ground plane (its colour and fade are in the World panel)" aria-label="Ground plane"></button>
        <button id="hudLights" title="Show / hide the light indicators (click one to edit that light)" aria-label="Light indicators"></button>
        <button id="modeWire" title="Wireframe: the edges drawn over the view" aria-label="Wireframe"></button>
        <button id="viewOverlaysMore" class="moreBtn" aria-haspopup="true" aria-expanded="false" title="Settings of the wireframe, the floor grid and the selection outline" aria-label="Overlay settings">${icon("chevronDown")}</button>
        <span class="sep"></span>
        <button id="modeShaded" title="Shaded: the materials as lit in the game" aria-label="Shaded"></button>
        <button id="modeDiffuse" title="Diffuse: just the base texture colour, unlit" aria-label="Diffuse"></button>
        <button id="modeGray" title="Grayscale: the lit picture without colour, to read the values" aria-label="Grayscale"></button>
        <span class="sep"></span>
        <button id="hudMute" title="Sound: click to mute; the slider under it sets the volume" aria-label="Mute sound"></button>
      </div>
      </div>
      <div id="viewActions" hidden></div>
      <div id="viewFollow" role="status" hidden><span class="followKey">Following</span><span class="followName"></span><button class="followMode" type="button">Static</button><button class="followStop" title="Stop following (the camera stays where it is). A double click on empty space does the same" aria-label="Stop following">×</button></div>
      <div id="viewPlayHint" role="status" hidden><kbd aria-label="Escape key">Esc</kbd><span>TO EXIT PLAY MODE</span></div>
      <div id="viewFlyHint" role="status" hidden><kbd aria-label="Escape key">Esc</kbd><span>TO EXIT FLY MODE</span><span class="flyKeys">WASD move · Q / E down / up · Shift fast · Ctrl slow · wheel speed</span></div>
      <div id="viewTools">
      </div>
      <div id="viewToolbar">
      <div id="viewSelect"><button id="boxSelect" title="Box select: stays on until you switch it off. The Q key does one box and switches itself off. Drag in the view to select what the box covers. Shift adds, Ctrl takes away. Alt + drag still orbits" aria-label="Box select" aria-pressed="false"></button></div>
      <div id="gizmoParts"><button id="gizMove" title="Move gizmo (W); edit by mouse (Shift+W); reset position (Alt+W)" aria-label="Move gizmo"></button><button id="gizRotate" title="Rotation gizmo (E); edit by mouse (Shift+E); reset rotation (Alt+E)" aria-label="Rotation gizmo"></button><button id="gizScale" title="Scale gizmo (R); edit by mouse (Shift+R); reset scale (Alt+R)" aria-label="Scale gizmo"></button><button id="gizView" title="View Rotation Gizmo: a ring that turns the control about your line of sight, with a dot in the middle to drag the control around in the view plane" aria-label="View Rotation Gizmo"></button><button id="gizOrient" title="" aria-label="Gizmo orientation"></button></div>
      <div id="viewFocus"><button id="focusFace" title="Focus on the selected character's face" aria-label="Focus face">${icon("scanFace")}<span class="btnLabel">Focus face</span></button><button id="focusBody" title="Frame the selected character" aria-label="Frame character">${icon("personStanding")}<span class="btnLabel">Frame character</span></button><button id="focusAll" title="Frame all characters" aria-label="Frame all characters">${icon("users")}<span class="btnLabel">Frame all</span></button></div>
      <div id="viewCapture"><button id="shot" title="Screenshot: saves a PNG of the view (size and transparency are in Settings)" aria-label="Screenshot">${icon("camera")}<span class="btnLabel">Screenshot</span></button><button id="shotPsd" title="Layered PSD: saves a Photoshop file with the post-processing effects on layers of their own, with the blend modes that put them back (size is in Settings)" aria-label="Layered PSD">${icon("layers")}<span class="btnLabel">PSD</span></button><button id="shotVideo" title="Video: records the view or a turntable round the character as MP4, WebM or an optimized GIF (never larger than the view)" aria-label="Video">${icon("video")}<span class="btnLabel">Video</span></button><button id="paintChart" title="Paint chart: the selected character's paintable cosmetic in every paint at once, all orbiting together; lay it out and save it as a PNG" aria-label="Paint chart">${icon("paintBucket")}<span class="btnLabel">Paint chart</span></button><button id="randomLoadout" title="Random loadout: rolls cosmetics (and poses) by your rules, as often as you like; up to five characters at once" aria-label="Random loadout">${icon("dices")}<span class="btnLabel">Random loadout</span></button><button id="promo" title="Promo images: a set of items (one or more) pictured every way (main pictures, paint charts, styles, loadouts, thumbnails), to tweak and export in the Promo tab" aria-label="Promo images">${icon("images")}<span class="btnLabel">Promo</span></button></div>
      </div>
      <div id="dockFolds">
        <button id="foldL" class="foldBtn" title="Fold the left panel" aria-label="Fold the left panel"></button>
        <button id="foldR" class="foldBtn" title="Fold the right panel" aria-label="Fold the right panel"></button>
        <button id="foldB" class="foldBtn" title="Fold the bottom panel" aria-label="Fold the bottom panel"></button>
      </div>
      <div id="viewHud">
        <button id="hudPlay" title="Play / pause the animation of the selected character (Space)" aria-label="Play or pause"></button>
        <button id="hudPose" title="Enter / exit pose mode: freezes the current frame into an editable pose" aria-label="Pose mode"></button>
        <button id="hudGame" title="Play mode: steer the character like in the game" aria-label="Play mode"></button>
        <button id="hudFly" title="Fly mode" aria-label="Fly mode"></button>
      </div>
    </div>
    </div>
    <aside id="dockRight" class="panel dock" data-dock="right">
      <section id="cosmeticsPane" class="dockSection">
      <h3 class="first">Cosmetics</h3>
      <div class="row2"><input id="itemSearch" class="text" placeholder="Search cosmetics…" spellcheck="false" /><button id="itemsClear" title="Clear the search">Clear</button></div>
      <div id="itemScopes" class="slotBtns"><button data-scope="solo" class="on" title="Items made for this class only">Class</button><button data-scope="shared" title="Items several classes (or all) can wear">All-class</button><button data-scope="workshop" title="Your own cosmetics from the workshop importer (tf/workshop/import_source), for this class">Workshop</button></div>
      <div id="itemRegions" class="regionBtns"></div>
      <div id="itemTools" class="row2"><button id="itemSelectAll" title="Select every equipped cosmetic, then pick one paint for all of them">Select all</button><button id="itemsRemoveAll" title="Take off every cosmetic (locked ones stay on)">Remove all</button></div>
      <div id="equippedRow"><div id="weaponEquipped" class="chips" title="What the character holds: click it for its paint, killstreak and Festivizer"></div><div id="itemEquipped" class="chips"></div></div>
      <div id="itemList" class="itemlist"></div>
      <div class="itemFoot" id="itemFoot"><button id="itemMedals" class="iconBtn" title="Show medals &amp; badges" aria-pressed="false">${icon("medal")}</button><button id="itemWorkshopRefresh" class="iconBtn" title="Reload the workshop cosmetics from tf/workshop/import_source (this also happens when you come back to this window and the zips changed)" aria-label="Reload workshop cosmetics">${icon("refreshCw")}</button><span id="itemCount" class="dim hint"></span></div>
      </section>
      <section id="weaponsPane" class="dockSection">
        <h3 class="first">Loadout</h3>
        <div class="row2"><input id="weaponSearch" class="text" placeholder="Search weapons…" spellcheck="false" /><button id="weaponsClear" title="Clear the search">Clear</button></div>
        <div id="weaponSlots" class="slotBtns"><button data-slot="taunt" title="Taunts with a prop; picking one plays the taunt">Taunt</button><button data-slot="primary" class="on">Primary</button><button data-slot="secondary">Secondary</button><button data-slot="melee">Melee</button><button data-slot="pda" title="PDAs, sappers, toolbox, disguise kit">PDA</button><button data-slot="action" title="Canteens, Secret Diary, ConTracker, Duck Badge, noise makers, Grappling Hook">Action</button><button data-slot="objective" title="The Intelligence briefcases (flags) of the game's maps, carried on the back as in game, and the PASS Time JACK">Objective</button></div>
        <div id="weaponPop" class="paintMenu weaponPop" hidden>
          <div class="paintTitle" id="weaponPopTitle"></div>
          <div class="weaponPopSection" id="warPaintSection"><div class="weaponPopHead">War Paint</div><div id="warPaint" hidden></div></div>
          <div class="weaponPopSection" id="weaponKillstreak" title="The held weapon's killstreak: a Specialized Killstreak's sheen, and a Professional Killstreak's eye effect in the sheen's colour">
            <div class="weaponPopHead">Killstreak</div>
            <div class="killstreakRow">
              <label><span>Sheen</span><select id="ksSheen"></select></label>
              <label><span>Killstreaker</span><select id="ksEffect"></select></label>
              <div class="ksLast">
                <label class="ksSpeed" title="How fast the sheen sweeps over the weapon (100%: as in game)"><span>Speed</span><input type="range" id="ksSpeed" min="25" max="400" step="5" value="100" /><span class="dim" id="ksSpeedValue">100%</span></label>
                <label class="ksHigh" title="A streak of 10 kills or more: the eye effect at its strongest, and the sheen sweeping without a pause (five seconds apart below five kills)"><input type="checkbox" id="ksHigh" /> 10+ streak</label>
              </div>
            </div>
          </div>
          <div class="weaponPopSection" id="weaponUnusualSection" hidden title="The held weapon's unusual effect (Hot, Isotope, Cool, Energy Orb), made for its kind of weapon as in game"><div class="weaponPopHead">Unusual effect</div><div class="particlePickerRow"><select id="unusualWeapon" aria-label="Weapon unusual effect"><option value="">None</option></select><button id="unusualWeaponClear" title="Remove weapon effect" aria-label="Remove weapon effect" disabled>×</button></div></div>
          <div class="weaponPopSection" id="tauntUnusualSection" hidden title="The taunt's unusual effect: it plays while the character taunts"><div class="weaponPopHead">Unusual effect</div><div class="particlePickerRow"><select id="unusualTaunt" aria-label="Taunt unusual effect"><option value="">None</option><option value="arctic">Arctic Delight</option></select><button id="unusualTauntClear" title="Remove taunt effect" aria-label="Remove taunt effect" disabled>×</button></div></div>
          <div id="hatUnusualSection" class="paintUnusual" hidden title="The unusual effect over this cosmetic (one per character)"><div class="weaponPopHead">Unusual effect</div><div class="particlePickerRow"><select id="unusualHat" aria-label="Hat unusual effect"><option value="">None</option><option value="silver">Silver Serenade</option></select><button id="unusualHatClear" title="Remove hat effect" aria-label="Remove hat effect" disabled>×</button></div></div>
          <div class="weaponPopSection" id="weaponStyleSection" hidden><div class="weaponPopHead">Style</div><select id="weaponStyle" aria-label="Style"></select></div>
          <div class="weaponPopSection" id="weaponAttachSection" hidden title="What can be put on the held weapon"><div class="weaponPopHead">Attachment</div>
            <label id="weaponFestive" class="festiveRow" hidden title="Put a Festivizer on the held weapon: its string of lights, as in game"><input type="checkbox" /> Festivizer</label>
            <div id="festiveTypeRow" class="festiveTypeRow" hidden title="What the Festivizer looks like: the game's lights, or a Festivizer replacement mod (a .vpk or folder that replaces the festivizer models, such as barbed wire)">
              <select id="festiveType" aria-label="Festivizer type"><option value="">Lights (game)</option></select>
              <button id="festiveTypeImport" title="Import a Festivizer replacement mod (.vpk)">Import…</button>
            </div>
            <div id="festiveTypeStatus" class="festiveTypeStatus" hidden></div>
            <div id="weaponStatClock" class="statClockRow" hidden title="Put a Strange counter on the held weapon (a Stat Clock: the counter on the weapon, its dials showing the count), as in game">
              <label class="festiveRow"><input type="checkbox" /> Strange counter</label>
              <input type="number" id="statClockCount" class="text" min="0" max="999999" step="1" value="0" aria-label="Strange counter count" title="The count its dials show (up to six digits)" />
            </div>
          </div>
          <div class="weaponPopSection" id="weaponSpellSection" hidden title="The held weapon's Halloween spells, drawn as the game draws them during Halloween"><div class="weaponPopHead">Halloween spells</div>
            <label id="weaponSpellPumpkin" class="festiveRow" title="Pumpkin Bombs (Squash Rockets, Gourd Grenades): its rockets, grenades and stickybombs explode in pumpkins, its rockets trail sparks"><input type="checkbox" /> Pumpkin Bombs</label>
            <label id="weaponSpellFire" class="festiveRow" title="Halloween Fire (Spectral Flame): its flames are green, and what it sets alight burns in green"><input type="checkbox" /> Halloween Fire</label>
            <label id="weaponSpellGhosts" class="festiveRow" title="Exorcism: whoever it kills leaves ghosts"><input type="checkbox" /> Exorcism</label>
          </div>
          <label id="weaponPackOnly" class="festiveRow weaponPopSection" hidden title="Leave the held weapon out of the picture but keep the backpack that comes with it (the Quick-Fix's, the Vaccinator's, a banner's); the pose stays the weapon's"><input type="checkbox" /> Hide weapon, keep backpack</label>
        </div>
        <div id="weaponList" class="itemlist"></div>
        <div class="itemFoot" id="weaponFoot"><span id="weaponCount" class="dim hint"></span></div>
      </section>
    </aside>
    <aside id="dockBottom" class="panel dock" data-dock="bottom">
      <section id="lightSetupsPane" class="lightPane lightSetupsPane" hidden><section id="lightSetupsBody" class="lightCol lightSetups"></section></section>
      <div id="particlesPane" class="particlesPane" hidden>
        <div class="attrItemRow" title="The item the settings below are set on: pick one, or open a cosmetic's card"><label for="attrItem">Item</label><select id="attrItem" aria-label="Item the attributes are set on"></select></div>
        <div id="attrEmpty" class="dim hint attrEmpty" hidden>This character wears no items. Add a cosmetic to give it an unusual effect, a jingle or a canteen.</div>
        <section class="attrSection" id="attrUnusualSection">
          <h3>Unusual effects</h3>
          <div id="unusualBar" class="particleFind"><input id="unusualSearch" class="text" placeholder="Filter the effects by name or ID…" aria-label="Filter unusual effects" /></div>
          <div class="particlePickers">
            <div><label for="unusualHatPane">Hat effect <span class="dim">(on the item picked above)</span></label><div class="particlePickerRow"><select id="unusualHatPane" aria-label="Hat unusual effect" title="The hat's unusual effect (on the first hat worn unless picked on another hat's card)"><option value="">None</option></select><button id="unusualHatPaneClear" title="Remove hat effect" aria-label="Remove hat effect" disabled>×</button></div><div id="unusualHatOffset" class="particleOffset"></div></div>
            <div hidden><label for="unusualTauntPane">Taunt effect</label><div class="particlePickerRow"><select id="unusualTauntPane" aria-label="Taunt unusual effect"><option value="">None</option></select><button id="unusualTauntPaneClear" title="Remove taunt effect" aria-label="Remove taunt effect" disabled>×</button></div><div id="unusualTauntOffset" class="particleOffset"></div></div>
          </div>
          <label id="unusualNoGenteelRow" class="check particleGenteel" title="Puts out the Genteel Smoke (the pipe smoke, attached effect 28) of the pipes, cigars and cigarettes this character wears" hidden><input type="checkbox" id="unusualNoGenteel" /> Disable Genteel Smoke</label>
          <div class="row2"><button id="unusualRestart" title="Starts every effect on this character again">Restart effects</button></div>
        </section>
        <section class="attrSection perItem">
          <h3>QC editor</h3>
          <div id="attrQc" class="attrQc"></div>
        </section>
        <section class="attrSection perItem">
          <h3>Item behavior</h3>
          <div class="attrRows">
            <label class="attrRow" title="How its wearer's steps sound: the Jingle Belt's bells added to them, or the Ball-Kicking Boots' cleats or the Sprinting Cephalopod's tentacles in their place"><span>Footsteps</span><select id="attrJingle"><option value="">As in game</option><option value="normal">Normal</option><option value="jingle">Jingle bells</option><option value="jingle2">Higher jingle bells</option><option value="cleats">Soccer cleats</option><option value="octopus">Tentacles</option></select></label>
            <label class="check attrRow" title="It works as a canteen: charged when Play starts, used with the action key (H); its looks are its styles, or else its BLU (charged) and RED (used) skins"><input type="checkbox" id="attrCanteen" /> Works as a canteen</label>
          </div>
        </section>
        <section class="attrSection">
          <h3>Custom effects</h3>
          <div class="row2"><button id="unusualLoadZip" title="Adds an effect from a .zip (a folder tree with particles/*.pcf and the materials it uses). It is kept by the app and shows up in both pickers under Custom effects.">Load custom effect (.zip)…</button></div>
          <div id="unusualCustom" class="particleCustom"></div>
          <div id="unusualCatalog" class="dim hint">Loading the installed unusual catalog…</div>
        </section>
        <div id="unusualStatus" class="dim hint" role="status"></div>
      </div>
      <div id="animPane" class="animPane">
      <div class="animCol">
        <div class="seqFilter"><input id="seqSearch" class="text" placeholder="Filter sequences (e.g. stand, run, attack)" spellcheck="false" /><label class="inline-check seqJunk" title="Leaves out the sequences that are of no use for showing a character: aim matrices, gestures, reloads, ragdoll, hand and arm poses, swimming"><input type="checkbox" id="hideJunk" checked /> Hide junk</label></div>
        <select id="seqList" size="6"></select>
      </div>
      <div class="animCol">
        <div class="row2"><button id="play" class="playIconBtn" title="Play or pause the animation (Space). Ctrl+click: every character" aria-label="Pause"><svg class="lucide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg></button> <button id="rewind" title="Back to frame 0 (Ctrl+click: every character)" aria-label="Back to frame 0"></button> <select id="speed"><option value="0.1">0.1x</option><option value="0.25">0.25x</option><option value="0.5">0.5x</option><option value="1" selected>1x</option><option value="2">2x</option></select> <label class="inline"><input type="checkbox" id="loopAll" checked /> Loop</label> <label class="inline" title="Play taunts over the weapon pose, as the game does, so they blend in and out. Off: the animation exactly as its file holds it."><input type="checkbox" id="blendTaunts" checked /> Blend taunts</label><div id="frameLabel" class="dim hint"></div></div>
        <input type="range" id="scrub" min="0" max="1" step="0.01" value="0" />
        <div class="row2 faceRow"><label class="inline" title="The face of the scene that goes with the animation (a taunt's expressions, as the game plays them)"><input type="checkbox" id="sceneFaces" checked /> Scene face</label> <button id="voiceMute" title="Hear the lines the taunt's scene says (the selected character's)">🔊 Sound on</button> <select id="voicePick" title="Which line plays, for a sound the game picks at random from several" hidden></select> <button id="voiceLines" title="Voice lines: the class's lines, played on the selected character with their face and lip sync; scrub one for a face">Voice lines…</button> <button id="faceKeep" title="Put the face of this moment on the flex sliders, where it stays when the animation changes" disabled>Keep face</button> <span id="faceInfo" class="dim hint"></span></div>
        <h3>Pose parameters <span><button id="paramsReset" title="Engine defaults: zero state where the range spans zero, else the middle">Defaults</button> <button id="paramsZero" title="All parameters at the low end of their range, which is how hlmv starts">hlmv 0</button></span></h3>
        <div id="poseParams"></div>
      </div>
      </div>
      <div id="posePane" class="posePane" hidden>
        <div class="poseLibBar">
          <input id="poseName" class="text" placeholder="Name (optional)" spellcheck="false" />
          <button id="poseSave" title="Save the whole pose of the selected character, with a thumbnail">Capture pose</button>
          <button id="poseSaveHand" title="Select a hand in pose mode to save its fingers" disabled>Capture hand pose</button>
          <span class="grow"></span>
          <button id="poseFolder" title="Open the poses folder: copy poses in or out of it to share them">Open folder</button>
        </div>
        <div class="poseFindBar">
          <input id="poseSearch" class="text" placeholder="Search poses…" spellcheck="false" />
          <div id="poseFilter" class="slotBtns"><button data-f="" class="on">All</button><button data-f="pose">Poses</button><button data-f="hand">Hands</button></div>
        </div>
        <div id="poseStatus" class="dim hint"></div>
        <div id="poseLibrary" class="itemlist poseList"></div>
        <div class="itemFoot" id="poseFoot"><span id="poseCount" class="dim hint"></span></div>
      </div>
      <div id="propsPane" class="propPane" hidden></div>
      <div id="effectsPane" class="effectsPane" hidden></div>
      <div id="lightPane" class="lightPane" hidden>
        <section class="lightCol worldView" id="worldView">
          <h3>World setup</h3>
          <div class="worldSetupRow"><select id="worldSetup" aria-label="World setup" title="Puts a saved world on the scene: what is behind it, the sky, the reflections, the ground, the weather, the holiday and Pyroland (not the characters, the camera or the lights)"></select><button id="worldSetupDelete" title="Delete this saved world setup (the Default one stays)">Delete</button></div>
          <div class="worldSetupRow"><input id="worldSetupName" class="text" placeholder="Setup name" maxlength="80" spellcheck="false" aria-label="World setup name" /><button id="worldSetupSave" title="Save the world as it is now under this name (the same name again: replaces it)">Save</button></div>
          <div id="worldSetupStatus" class="dim hint" role="status"></div>
          <h3>Scene</h3>
          <input type="color" id="bgColor" value="#404040" hidden />
          <div id="worldBackdrop" class="worldBackdrop" title="What is behind the scene: a colour, a gradient or a picture (a skybox covers it)"></div>
          <label class="slider" title="How far apart the characters stand">Spacing <output></output><input type="range" id="entSpacing" min="30" max="200" step="1" value="37" /></label>
          <label class="slider" title="Horizontal field of view in degrees, as a camera's own setting">Field of view <output></output><input type="range" id="fov" min="10" max="100" step="1" value="30" /></label>
          <div class="checks"><label title="The hair, scarves and other loose parts of the characters swing with their movement"><input type="checkbox" id="jiggle" checked /> Jiggle bones</label><label title="Each model drawn at the level of detail the game draws it at for its size on screen: the characters, their cosmetics and weapons, and props each switch at their own QC's $lod distances as the camera moves away"><input type="checkbox" id="worldLods" /> LODs</label></div>
          <label class="colorRow" title="The holiday the game is celebrating: on a map, its health and ammo kits take the game's models for it (the birthday's, Halloween's medkits; Pyrovision shows the birthday's too), and at Christmas and in Pyrovision its ropes carry lights. A map's own custom kits stay as they are">Holiday <select id="worldHoliday"><option value="none">None</option><option value="birthday">TF2 Birthday</option><option value="halloween">Halloween</option><option value="christmas">Christmas</option></select></label>
          <label class="colorRow" title="Pyrovision, the Pyro's view: the particles and sounds it swaps (rainbows, bubbles), silly gibs, its painted border, and on a map the game makes Pyroland of, the map's pastel look and sky">Pyroland <select id="worldPyroland"><option value="off">Off</option><option value="on">On</option></select></label>
          <div class="checks" id="worldPyroChecks"><label title="Pyrovision's painted border around the view, with its rippling edges (pyro_vignette)"><input type="checkbox" id="worldPyroBorder" checked /> Border</label><label title="The game only makes Pyroland of the maps it lists (2Fort, Badlands, Dustbowl, Gravel Pit, Viaduct, Hightower, Badwater, Gold Rush, Doomsday). On, any other map's materials that have a Pyroland look (the game's shared textures) get it too; its own custom textures stay as they are"><input type="checkbox" id="worldPyroForce" /> Pyroland look on any map</label></div>
        </section>
        <section class="lightCol" hidden>
          <h3>Light <button id="lightReset" title="Reset light">Reset</button></h3>
          <label class="slider">Azimuth <output></output><input type="range" id="azimuth" min="0" max="360" step="1" value="0" /></label>
          <label class="slider">Elevation <output></output><input type="range" id="elevation" min="-89" max="89" step="1" value="0" /></label>
          <label class="slider">Intensity <output></output><input type="range" id="intensity" min="0" max="3" step="0.05" value="1" /></label>
          <label class="colorRow">Colour <input type="color" id="lightColor" value="#ffffff" /></label>
          <label class="slider">Ambient <output></output><input type="range" id="ambient" min="0" max="1" step="0.01" value="0.3" /></label>
          <label class="colorRow">Ambient colour <input type="color" id="ambientColor" value="#ffffff" /></label>
          <div class="checks">
            <label title="The light turns with the camera, as in hlmv"><input type="checkbox" id="follow" checked /> Follows camera</label>
            <label><input type="checkbox" id="gizmo" /> Show marker</label>
          </div>
          <div class="dim hint">Shift + drag in the view aims the light.</div>
        </section>
        <section class="lightCol" hidden>
          <h3>Point light <button id="pointReset" title="Reset the point light">Reset</button></h3>
          <div class="checks">
            <label><input type="checkbox" id="pointOn" /> Enabled</label>
            <label title="Drag its arrows in the view to move the light (Ctrl + drag also works)"><input type="checkbox" id="pointMarker" checked /> Marker &amp; gizmo</label>
          </div>
          <label class="slider">Azimuth <output></output><input type="range" id="pointAz" min="0" max="360" step="1" value="45" /></label>
          <label class="slider">Elevation <output></output><input type="range" id="pointEl" min="-89" max="89" step="1" value="20" /></label>
          <label class="slider">Distance <output></output><input type="range" id="pointDist" min="0.2" max="4" step="0.05" value="1.2" /></label>
          <label class="slider">Radius <output></output><input type="range" id="pointRange" min="0.2" max="8" step="0.05" value="2.5" /></label>
          <label class="slider">Falloff <output></output><input type="range" id="pointFalloff" min="0.2" max="6" step="0.1" value="1.5" /></label>
          <label class="slider">Intensity <output></output><input type="range" id="pointInt" min="0" max="6" step="0.05" value="1.5" /></label>
          <label class="colorRow">Colour <input type="color" id="pointColor" value="#ffffff" /></label>
          <div class="dim hint">Distance and radius are in model sizes.</div>
        </section>
      </div>
      <div id="postPane" class="postPane" hidden>
        <div class="postHead"><span class="dim">Effects in the scene</span><span class="postHeadButtons"><button id="postHideAll" aria-pressed="false" title="Hides every post-processing effect at once, to see the scene without them (each keeps its settings and its own switch)">Hide all</button><button id="postAdd" aria-haspopup="menu" title="Add an effect to the scene">+ Add</button></span></div>
        <div id="postList" class="entList hier postList"></div>
      </div>
      <div id="flexPane" class="flexPane" hidden>
        <div id="flexList" class="flexList"></div>
        <div class="flexFooter"><button id="flexReset" title="Every controller back to 0 (double-click a slider to reset just that one)">Reset</button><label class="flexEyesFollow" title="The eyes look at the camera, as in the game's loadout and item previews (off: they look straight ahead, as a player's do in the game). The eye controllers still turn them from there"><input type="checkbox" id="flexEyesFollow" /> Eyes follow camera</label></div>
      </div>
    </aside>
  </div>
`;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $("status");

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

function showIndex() {
  status.textContent = "";
  indexed = true;
  if (!$("view").hidden) void viewTab.onIndexed();
}

let indexed = false;
const poseHud = createPoseHud($("canvasWrap"));
const viewTab = createViewTab({
  wrap: $("canvasWrap"),
  classes: $("cls"),
  wire: $<HTMLInputElement>("wire"),
  jiggle: $<HTMLInputElement>("jiggle"),
  worldLods: $<HTMLInputElement>("worldLods"),
  worldHoliday: $<HTMLSelectElement>("worldHoliday"),
  worldPyroland: $<HTMLSelectElement>("worldPyroland"),
  worldSetup: $<HTMLSelectElement>("worldSetup"),
  worldSetupDelete: $<HTMLButtonElement>("worldSetupDelete"),
  worldSetupName: $<HTMLInputElement>("worldSetupName"),
  worldSetupSave: $<HTMLButtonElement>("worldSetupSave"),
  worldSetupStatus: $<HTMLDivElement>("worldSetupStatus"),
  worldPyroChecks: $<HTMLDivElement>("worldPyroChecks"),
  worldPyroBorder: $<HTMLInputElement>("worldPyroBorder"),
  worldPyroForce: $<HTMLInputElement>("worldPyroForce"),
  fov: $<HTMLInputElement>("fov"),
  info: $("info"),
  azimuth: $<HTMLInputElement>("azimuth"),
  elevation: $<HTMLInputElement>("elevation"),
  intensity: $<HTMLInputElement>("intensity"),
  lightColor: $<HTMLInputElement>("lightColor"),
  ambient: $<HTMLInputElement>("ambient"),
  ambientColor: $<HTMLInputElement>("ambientColor"),
  follow: $<HTMLInputElement>("follow"),
  gizmo: $<HTMLInputElement>("gizmo"),
  ao: {
    on: $<HTMLInputElement>("aoOn"),
    strength: $<HTMLInputElement>("aoStrength"),
    radius: $<HTMLInputElement>("aoRadius"),
    power: $<HTMLInputElement>("aoPower"),
    tint: $<HTMLInputElement>("aoTint"),
    bleed: $<HTMLInputElement>("aoBleed"),
    reset: $<HTMLButtonElement>("aoReset"),
  },
  rimLight: {
    on: $<HTMLInputElement>("rimOn"), allAround: $<HTMLInputElement>("rimAll"), color: $<HTMLInputElement>("rimColor"),
    strength: $<HTMLInputElement>("rimStrength"), width: $<HTMLInputElement>("rimWidth"), direction: $<HTMLInputElement>("rimDirection"), softness: $<HTMLInputElement>("rimSoftness"), reset: $<HTMLButtonElement>("rimReset"),
    painted: $<HTMLInputElement>("rimPainted"), cutoff: $<HTMLInputElement>("rimCutoff"), edgeSoftness: $<HTMLInputElement>("rimEdgeSoftness"),
  },
  fog: {
    on: $<HTMLInputElement>("fogOn"),
    color: $<HTMLInputElement>("fogColor"),
    top: $<HTMLInputElement>("fogTop"),
    bottom: $<HTMLInputElement>("fogBottom"),
    middle: $<HTMLInputElement>("fogMid"),
    softness: $<HTMLInputElement>("fogSoft"),
    view: $<HTMLInputElement>("fogView"),
    style: $<HTMLSelectElement>("fogStyle"),
    scale: $<HTMLInputElement>("fogScale"),
    coverage: $<HTMLInputElement>("fogCoverage"),
    detail: $<HTMLInputElement>("fogDetail"),
    speed: $<HTMLInputElement>("fogSpeed"),
    wind: $<HTMLInputElement>("fogWind"),
    shafts: $<HTMLInputElement>("fogShafts"),
    bands: $<HTMLInputElement>("fogBands"),
    reset: $<HTMLButtonElement>("fogReset"),
  },
  shadow: {
    on: $<HTMLInputElement>("shadowOn"),
    azimuth: $<HTMLInputElement>("shadowAz"),
    length: $<HTMLInputElement>("shadowLen"),
    blur: $<HTMLInputElement>("shadowBlur"),
    opacity: $<HTMLInputElement>("shadowOpacity"),
    reset: $<HTMLButtonElement>("shadowReset"),
  },
  lightReset: $<HTMLButtonElement>("lightReset"),
  point: {
    on: $<HTMLInputElement>("pointOn"),
    azimuth: $<HTMLInputElement>("pointAz"),
    elevation: $<HTMLInputElement>("pointEl"),
    distance: $<HTMLInputElement>("pointDist"),
    range: $<HTMLInputElement>("pointRange"),
    falloff: $<HTMLInputElement>("pointFalloff"),
    intensity: $<HTMLInputElement>("pointInt"),
    color: $<HTMLInputElement>("pointColor"),
    marker: $<HTMLInputElement>("pointMarker"),
    reset: $<HTMLButtonElement>("pointReset"),
  },
  pose: {
    hud: poseHud,
    status: $("poseStatus"),
    name: $<HTMLInputElement>("poseName"),
    save: $<HTMLButtonElement>("poseSave"),
    saveHand: $<HTMLButtonElement>("poseSaveHand"),
    filter: $("poseFilter"),
    folder: $<HTMLButtonElement>("poseFolder"),
    library: $("poseLibrary"),
    search: $<HTMLInputElement>("poseSearch"),
    foot: $("poseFoot"),
    count: $("poseCount"),
  },
  capture: {
    shot: $<HTMLButtonElement>("shot"),
    psd: $<HTMLButtonElement>("shotPsd"),
    video: $<HTMLButtonElement>("shotVideo"),
    status: $("shotStatus"),
    menu: $<HTMLButtonElement>("sceneMenu"),
    paintChart: $<HTMLButtonElement>("paintChart"),
    randomLoadout: $<HTMLButtonElement>("randomLoadout"),
    promo: $<HTMLButtonElement>("promo"),
  },
  entities: {
    list: $("entList"),
    add: $<HTMLButtonElement>("entAdd"),
    buildPanel: $("buildPanel"),
    spacing: $<HTMLInputElement>("entSpacing"),
  },
  items: {
    search: $<HTMLInputElement>("itemSearch"),
    scopes: $("itemScopes"),
    regions: $("itemRegions"),
    medals: $<HTMLButtonElement>("itemMedals"),
    selectAll: $<HTMLButtonElement>("itemSelectAll"),
    refresh: $<HTMLButtonElement>("itemWorkshopRefresh"),
    list: $("itemList"),
    equipped: $("itemEquipped"),
    count: $("itemCount"),
    foot: $("itemFoot"),
    clear: $<HTMLButtonElement>("itemsClear"),
    removeAll: $<HTMLButtonElement>("itemsRemoveAll"),
  },
  anim: {
    search: $<HTMLInputElement>("seqSearch"),
    junk: $<HTMLInputElement>("hideJunk"),
    list: $<HTMLSelectElement>("seqList"),
    play: $<HTMLButtonElement>("play"),
    rewind: $<HTMLButtonElement>("rewind"),
    speed: $<HTMLSelectElement>("speed"),
    loop: $<HTMLInputElement>("loopAll"),
    blend: $<HTMLInputElement>("blendTaunts"),
    scrub: $<HTMLInputElement>("scrub"),
    frameLabel: $("frameLabel"),
    params: $("poseParams"),
    paramsReset: $<HTMLButtonElement>("paramsReset"),
    paramsZero: $<HTMLButtonElement>("paramsZero"),
  },
  face: { scene: $<HTMLInputElement>("sceneFaces"), mute: $<HTMLButtonElement>("voiceMute"), pick: $<HTMLSelectElement>("voicePick"), keep: $<HTMLButtonElement>("faceKeep"), lines: $<HTMLButtonElement>("voiceLines"), info: $("faceInfo") },
  flex: { list: $("flexList"), reset: $<HTMLButtonElement>("flexReset") },
  teams: [$<HTMLButtonElement>("teamRed"), $<HTMLButtonElement>("teamBlu")],
  weapons: {
    search: $<HTMLInputElement>("weaponSearch"),
    slots: $("weaponSlots"),
    list: $("weaponList"),
    count: $("weaponCount"),
    foot: $("weaponFoot"),
    clear: $<HTMLButtonElement>("weaponsClear"),
    equipped: $("weaponEquipped"),
  },
  focusFace: $<HTMLButtonElement>("focusFace"),
  focusBody: $<HTMLButtonElement>("focusBody"),
  focusAll: $<HTMLButtonElement>("focusAll"),
  unusual: { hat: $<HTMLSelectElement>("unusualHat"), taunt: $<HTMLSelectElement>("unusualTaunt"), hatClear: $<HTMLButtonElement>("unusualHatClear"), tauntClear: $<HTMLButtonElement>("unusualTauntClear"), restart: $<HTMLButtonElement>("unusualRestart"), status: $("unusualStatus"), search: $<HTMLInputElement>("unusualSearch"), catalog: $("unusualCatalog"), bar: $("unusualBar"), loadZip: $<HTMLButtonElement>("unusualLoadZip"), custom: $("unusualCustom") },
  isIndexed: () => indexed,
  reveal: (id) => docks.reveal(id),
});

// The sections of the side panels fold, and so do the panels themselves (the handles at the edges of the 3D view).
document.querySelectorAll<HTMLElement>("#lightPane .lightCol, #lightSetupsPane .lightCol").forEach((section) => accordify(section, "light"));
accordify(document.querySelector<HTMLElement>(".animCol:last-child")!, "anim");
for (const id of ["bodyBlock", "effectsBlock", "jiggleBlock"]) accordify(document.getElementById(id)!, "props");
accordify(document.getElementById("iconPanel")!, "icon");
// (the Attributes panel's sections fold too: unusual effects, the QC editor, the item's behavior, custom effects)
document.querySelectorAll<HTMLElement>("#particlesPane .attrSection").forEach((section) => accordify(section, "attributes"));

// The panels (outliner, properties, the browsers, the animation and lighting tabs ...) sit in three docks that are always there; they can be
// dragged from one dock to another, split off into groups and tabbed together, hidden and brought back from the Layout menu.
const docks = createDocks({
  view: $("view"),
  docks: { left: $("dockLeft"), right: $("dockRight"), bottom: $("dockBottom") },
  folds: { left: $("foldL"), right: $("foldR"), bottom: $("foldB") },
  panels: PANEL_DEFS.map((d) => ({ id: d.id, title: d.title, el: $(d.element) })),
  defaults: defaultLayout({ props: true }),
  storageKey: "tf2workbench.layout",
});
poseHud.library.onclick = () => docks.reveal("poses"); // the library icon in the pose toolbar
// the Add menu of the outliner opens the prop browser
document.addEventListener("workbench:reveal-panel", (e) => { const id = (e as CustomEvent<string>).detail; if (docks.panels().some((p) => p.id === id)) docks.reveal(id); });
$("viewOverlaysMore").onclick = () => openOverlaySettings($("viewOverlaysMore"));
/** Asks for a name and keeps the layout of the docks as it is now (where the panels are, which ones were put away) under it. */
async function registerCurrentLayout() {
  const raw = await askName({ title: "Register layout", label: "Name of the layout", ok: "Register" });
  const name = raw === null ? "" : layoutName(raw);
  if (!name) return;
  if (hasSavedLayout(name) && !(await askConfirm({ title: "Replace the layout?", message: `A layout called "${name}" is registered already. Replace it with the layout as it is now?`, ok: "Replace" }))) return;
  registerLayout(name, docks.snapshot());
}

/** Deleting a registered layout asks first (the × of its entry in the menu). */
async function deleteRegisteredLayout(name: string) {
  if (await askConfirm({ title: "Delete the layout?", message: `Delete the layout "${name}"? This cannot be undone.`, ok: "Delete", danger: true })) deleteSavedLayout(name);
}

/** Saves the layout of the docks as a workspace file the user picks. */
async function saveWorkspace() {
  const path = await save({ title: "Save workspace", defaultPath: "workspace.json", filters: [{ name: "TF2 Workbench workspace", extensions: ["json"] }] });
  if (!path) return;
  try { await writeTextFile(path, encodeWorkspace(docks.snapshot())); }
  catch (error) { await askConfirm({ title: "Could not save the workspace", message: String(error), ok: "OK" }); }
}

/** Puts the layout of a workspace file on the docks. */
async function loadWorkspace() {
  const path = await open({ title: "Load workspace", multiple: false, directory: false, filters: [{ name: "TF2 Workbench workspace", extensions: ["json"] }] });
  if (typeof path !== "string") return;
  try { docks.apply(decodeWorkspace(await readTextFile(path))); }
  catch (error) { await askConfirm({ title: "Could not load the workspace", message: error instanceof Error ? error.message : String(error), ok: "OK" }); }
}

$("layoutMenu").onclick = () => {
  openMenu($("layoutMenu"), [
    { label: "Save workspace…", run: () => void saveWorkspace() },
    { label: "Load workspace…", run: () => void loadWorkspace() },
    { label: "Register layout…", run: () => void registerCurrentLayout() },
    ...docks.panels().map((p, i) => ({ label: p.title, checked: p.visible, keepOpen: true, separator: i === 0, run: () => docks.togglePanel(p.id) })),
    { label: "Load default layout", separator: true, run: () => docks.reset() },
    { label: "Simplified layout", run: () => docks.apply(simplifiedLayout()) },
    // the layouts that were registered, under the default one
    ...loadSavedLayouts().map((s) => ({ label: s.name, run: () => docks.apply(s.layout), remove: () => void deleteRegisteredLayout(s.name), removeTitle: `Delete the layout "${s.name}"` })),
  ]);
};


{
  // the materials panel can be put away to see the whole view; remembered
  const wrap = $("canvasWrap");
  try { wrap.classList.toggle("flyoutCollapsed", localStorage.getItem("tf2workbench.flyoutCollapsed") === "1"); } catch { /* open */ }
  $("flyoutToggle").onclick = () => {
    const collapsed = wrap.classList.toggle("flyoutCollapsed");
    try { localStorage.setItem("tf2workbench.flyoutCollapsed", collapsed ? "1" : "0"); } catch { /* not remembered */ }
  };
  // ... and made wider or narrower by its edge; remembered
  const WIDTH_KEY = "tf2workbench.flyoutWidth", DEFAULT_WIDTH = 480, MIN_WIDTH = 300;
  const setWidth = (px: number) => wrap.style.setProperty("--flyoutW", `${px}px`);
  const widest = () => Math.max(MIN_WIDTH, wrap.clientWidth - 60);
  try { const saved = Number(localStorage.getItem(WIDTH_KEY)); if (Number.isFinite(saved) && saved >= MIN_WIDTH) setWidth(Math.min(saved, widest())); } catch { /* the usual width */ }
  const grip = $("flyoutGrip");
  grip.onpointerdown = (down) => {
    down.preventDefault();
    grip.setPointerCapture(down.pointerId);
    const left = wrap.getBoundingClientRect().left;
    let width = 0;
    const move = (e: PointerEvent) => { width = Math.round(Math.min(widest(), Math.max(MIN_WIDTH, e.clientX - left))); setWidth(width); };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      if (width) try { localStorage.setItem(WIDTH_KEY, String(width)); } catch { /* not remembered */ }
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
    wrap.classList.add("resizingFlyout");
    grip.addEventListener("pointerup", () => wrap.classList.remove("resizingFlyout"), { once: true });
  };
  grip.ondblclick = () => { setWidth(DEFAULT_WIDTH); try { localStorage.removeItem(WIDTH_KEY); } catch { /* ok */ } };
}


/** The tab of the Textures panel's group the viewer had before the compiler opened it (put back when the compiler is left). */
let viewerTabBeforeTextures: string | null = null;
let compilerShown = false;
/** The compiler shows the Textures panel (of the item being built); leaving it, the group goes back to the tab the viewer had. */
function texturesForCompiler(on: boolean) {
  if (on === compilerShown) return;
  compilerShown = on;
  const layout = docks.snapshot();
  const group = Object.values(layout.docks).flatMap((d) => d.groups).find((g) => g.tabs.includes("textures"));
  if (on) {
    viewerTabBeforeTextures = group && group.active !== "textures" ? group.active : null;
    if (group) docks.activate("textures");
  } else {
    if (viewerTabBeforeTextures && group?.tabs.includes(viewerTabBeforeTextures)) docks.activate(viewerTabBeforeTextures);
    viewerTabBeforeTextures = null;
  }
}

function showTab(which: "view" | "compiler" | "settings") {
  const inView = which === "view" || which === "compiler";
  $("view").hidden = !inView;
  $("promoPage").hidden = !inView; // (the scene tab strip then shows the view or the board in front)
  $("viewerStats").hidden = !inView;
  $("sceneBar").hidden = !inView;
  $("sceneMenu").hidden = !inView;
  $("layoutMenu").hidden = !inView;
  $("barSep").hidden = !inView;
  $("settings").hidden = which !== "settings";
  $("tabView").classList.toggle("on", which === "view");
  $("tabCompiler").classList.toggle("on", which === "compiler");
  $("tabSettings").classList.toggle("on", which === "settings");
  // the compiler is the viewer with the item being built where the cosmetics browser is
  // the compiler takes the left panel (the panel keeps its width, so the 3D view and its camera stay as they are); the cosmetics and weapons
  // browsers stay on the right, so other items can be put on the character
  $("compilerPane").hidden = which !== "compiler";
  $("dockLeft").classList.toggle("compiling", which === "compiler");
  // the materials slide out over the 3D view from the left panel; the view underneath keeps its size
  $("canvasWrap").classList.toggle("compiling", which === "compiler");
  viewTab.setCompiler(which === "compiler");
  texturesForCompiler(which === "compiler");
  if (inView) void viewTab.onShown();
  else setFullscreen(false);
}

/** In the compiler, the divider between the compiler and the panels kept under it (World / Light): dragged like the docks' own. Remembered. */
function installCompilerSplit() {
  const dock = $("dockLeft");
  const split = $("compilerSplit");
  const KEY = "tf2workbench.compilerLowerHeight";
  try { const saved = Number(localStorage.getItem(KEY)); if (saved > 0) dock.style.setProperty("--cmpLowerH", `${saved}px`); } catch { /* 38% */ }
  split.onpointerdown = (down) => {
    down.preventDefault();
    split.setPointerCapture(down.pointerId);
    split.classList.add("dragging");
    let height = 0;
    const move = (e: PointerEvent) => {
      const r = dock.getBoundingClientRect();
      height = Math.round(Math.min(Math.max(r.bottom - e.clientY, 70), r.height - 120));
      dock.style.setProperty("--cmpLowerH", `${height}px`);
    };
    const up = () => {
      split.removeEventListener("pointermove", move);
      split.removeEventListener("pointerup", up);
      split.removeEventListener("pointercancel", up);
      split.classList.remove("dragging");
      try { if (height) localStorage.setItem(KEY, String(height)); } catch { /* not remembered */ }
    };
    split.addEventListener("pointermove", move);
    split.addEventListener("pointerup", up);
    split.addEventListener("pointercancel", up);
  };
}
installCompilerSplit();

/** Tab: hide the header and all docks so the render fills the window; Tab again to come back. */
function setFullscreen(on: boolean) {
  $("app").classList.toggle("fullview", on);
}
window.addEventListener("keydown", (e) => {
  if (!hotkeyMatches("view.fullscreen", e) || $("view").hidden) return;
  const t = e.target as HTMLElement;
  if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && (t.type === "text" || t.type === "search"))) return;
  e.preventDefault();
  if (e.repeat) return;
  setFullscreen(!$("app").classList.contains("fullview"));
  (document.activeElement as HTMLElement | null)?.blur();
});
/** The tooltips that name a key follow the bindings of the Settings. */
function refreshHotkeyTitles() {
  const key = (id: Parameters<typeof binding>[0]) => codeName(binding(id).split("+").pop() ?? "") || "unbound";
  for (const [button, name, id, reset] of [["gizMove", "Move", "tool.move", "position"], ["gizRotate", "Rotation", "tool.rotate", "rotation"], ["gizScale", "Scale", "tool.scale", "scale"]] as const) {
    const k = key(id);
    $(button).title = binding(id) ? `${name} gizmo (${k}); edit by mouse (Shift+${k}); reset ${reset} (Alt+${k})` : `${name} gizmo (no key)`;
  }
  $("hudPlay").title = `Play / pause the animation of the selected character (${key("play.toggle")}; ${key("play.toggleAll")} or Ctrl + click: everyone)`;
}
onSettingsChange(refreshHotkeyTitles);
$("tabView").onclick = () => showTab("view");
$("tabCompiler").onclick = () => showTab("compiler");
$("tabSettings").onclick = () => showTab("settings");
window.addEventListener("tf2wb-open-settings", () => showTab("settings"));
installSliderWheel();
installColorWheel();
installNoNativeMenu();
void createSettingsUi($("settings"));
void loadSettings().then((s) => { applyTheme(s.uiBase, s.uiAccent); void applyUiFont(s.uiFont); applyUiTemplate(s.uiTemplate); refreshHotkeyTitles(); startUiScale(); });
showTab("view");

async function load(dir: string) {
  status.textContent = "Indexing VPKs…";
  try {
    await indexTf2(dir);
    showIndex();
  } catch (e) {
    status.innerHTML = `<span class="err">${esc(String(e))} Use “Choose TF2 folder…” and select the <code>tf</code> folder inside Team Fortress 2.</span>`;
  }
}

$("pick").onclick = async () => {
  const dir = await open({ directory: true, title: "Select the TF2 'tf' folder" });
  if (typeof dir === "string") await load(dir);
};

void (async () => {
  const dir = await findTf2();
  if (dir) await load(dir);
  else {
    status.innerHTML = `<span class="err">TF2 not found automatically. Click “Choose TF2 folder…”.</span>`;
  }
})();
