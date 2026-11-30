/** The World panel's Weather section: rain or snow over the scene, how much, and the wind. */
import { DEFAULT_WEATHER, type WeatherKind, type WeatherState } from "./weather";

export interface WeatherHost {
  get(): WeatherState;
  set(next: WeatherState): void;
}

export function createWeatherUi(section: HTMLElement, host: WeatherHost) {
  section.innerHTML = `<h3>Weather <button data-action="reset" title="No weather">Reset</button></h3>
<label class="colorRow" title="The game's rain or snow (func_precipitation), falling round the camera">Precipitation <select data-control="weatherKind"><option value="none">None</option><option value="rain">Rain</option><option value="snow">Snow</option></select></label>
<label class="slider" title="How much falls: 1 is the usual">Density <output></output><input type="range" data-control="weatherDensity" min=".1" max="4" step=".05" /></label>
<label class="slider" title="How big the drops and flakes are drawn: 1 is the game's size">Scale <output></output><input type="range" data-control="weatherScale" min=".25" max="10" step=".05" /></label>
<label class="slider" title="How hard the wind blows it sideways, in units a second">Wind <output></output><input type="range" data-control="weatherWind" min="0" max="400" step="5" /></label>
<label class="slider" title="Which way the wind blows">Wind direction <output></output><input type="range" data-control="weatherAngle" min="0" max="360" step="1" /></label>`;
  const q = <T extends HTMLElement>(key: string) => section.querySelector<T>(`[data-control="${key}"]`)!;
  const kind = q<HTMLSelectElement>("weatherKind"), density = q<HTMLInputElement>("weatherDensity"), wind = q<HTMLInputElement>("weatherWind"), angle = q<HTMLInputElement>("weatherAngle"), scale = q<HTMLInputElement>("weatherScale");
  const out = (input: HTMLInputElement, text: string) => { input.parentElement!.querySelector("output")!.textContent = text; };
  const sync = () => {
    const w = host.get();
    kind.value = w.kind;
    density.value = String(w.density);
    wind.value = String(w.wind);
    angle.value = String(w.windAngle);
    scale.value = String(w.scale);
    out(scale, `${w.scale.toFixed(2)}×`);
    out(density, w.density.toFixed(2));
    out(wind, String(Math.round(w.wind)));
    out(angle, `${Math.round(w.windAngle)}°`);
    for (const input of [density, wind, angle, scale]) input.disabled = w.kind === "none";
  };
  const change = () => { host.set({ kind: kind.value as WeatherKind, density: +density.value, wind: +wind.value, windAngle: +angle.value, scale: +scale.value }); sync(); };
  kind.onchange = change;
  // (the density makes the drops again: it is taken when the slider is let go)
  density.oninput = () => out(density, (+density.value).toFixed(2));
  density.onchange = change;
  wind.oninput = angle.oninput = scale.oninput = change;
  section.querySelector<HTMLButtonElement>('[data-action="reset"]')!.onclick = () => { host.set({ ...DEFAULT_WEATHER }); sync(); };
  sync();
  return { sync };
}
