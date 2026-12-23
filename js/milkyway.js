// Milky Way core view in Tonight's sky: nightly core rating (rating.js coreNight) and the core's path on the skyline.
import { DAY, HOUR } from "./astro.js?v=1798051104";
import { $, S, clock, esc, midnightOf, today } from "./core.js?v=1798051104";
import { compassOf, coreNight } from "./rating.js?v=1798051104";
import { skylineSvg } from "./events.js?v=1798051104";
import { renderTonight } from "./tonight.js?v=1798051104";

const pct = v => Math.round(v * 100) + "%";
export function showMilkyWay(on) {
  S.mw = on;
  if (on && S.aur) {
    // Only one special view at a time.
    S.aur = false;
    $("auroraView").hidden = true;
    $("auroraBtn").classList.remove("on");
    $("auroraBtn").setAttribute("aria-pressed", "false");
    $("auroraBtn").querySelector("span").textContent = "Aurora";
  }
  $("mwView").hidden = !on;
  $("skyView").hidden = on;
  $("mwBtn").classList.toggle("on", on);
  $("mwBtn").setAttribute("aria-pressed", on);
  $("twMode").hidden = on;
  if (on) renderMilkyWay();
  else renderTonight();
}
export function renderMilkyWay() {
  if (!S.mw) return;
  const off = S.twOff ?? 0,
    noon = midnightOf(today() + off) + 12 * HOUR;
  $("twTitle").textContent =
    "Milky Way core" + (off === 0 ? " · tonight" : off === 1 ? " · tomorrow night" : off === -1 ? " · last night" : "");
  const nav = `<div class="daynav"><button class="chip icon" data-mwday="-1" aria-label="Previous night">‹ Prev</button>${off ? '<button class="chip" data-mwday="0">Tonight</button>' : ""}<button class="chip icon" data-mwday="1" aria-label="Next night">Next ›</button></div>`;
  if (!window.Astronomy) {
    $("mwView").innerHTML = nav + '<p class="note">Sky math library didn\'t load.</p>';
    return;
  }
  const R = coreNight(S.place, S.rateEnv ?? {}, noon);
  const T = [],
    tile = (k, v, sub) => T.push(`<div class="fact"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ""}</div>`);
  tile("Core score", `${R.score}<small>/10</small>`, R.sky != null && R.clear != null ? `sky ${R.sky} before clouds` : "");
  tile(
    "Core window",
    R.win ? `${R.hrs.toFixed(1)} h` : "none",
    R.win ? `${clock(R.win.start)}–${clock(R.win.end)}` : "true dark, moon down, core up",
  );
  if (R.best)
    tile("Best height", `${Math.round(R.best.alt)}°`, `at ${clock(R.best.ms)}, ${Math.round(R.best.az)}° ${compassOf(R.best.az)}`);
  if (R.best) tile("Darkness", `mag ${R.best.lm.toFixed(1)}`, "faintest stars at best time");
  if (R.win)
    tile(
      "Clouds",
      R.clear == null ? "--" : pct(R.clear) + "<small> clear</small>",
      (R.src === "forecast" ? "forecast" : R.src === "typical" ? "typical year" : "no data yet") +
        (R.clearHrs >= 1 ? ` · over ${R.clearHrs.toFixed(1)} h` : ""),
    );
  const flags = R.flags?.length ? `<p class="note">${R.flags.map(f => esc(f.t)).join(" · ")}</p>` : "";
  const sky = S.rateEnv?.hz
    ? skylineSvg(R, S.rateEnv.hz)
    : '<p class="note">The skyline appears once the terrain for this place has loaded.</p>';
  $("mwView").innerHTML =
    `${nav}${R.note ? `<p class="note"><b>${esc(R.note)}</b></p>` : ""}<div class="facts mini evtiles">${T.join("")}</div>${flags}
    <h3 class="sub">Core path</h3>${sky}
    <p class="evfoot">Core = the galactic center in Sagittarius. Counted as up when it is at least 2° above the skyline, in true dark (sun below −18°), with the moon below the horizon. Score: hours of window (3 h or more = full), height (20° or more = full), sky darkness, then clouds.</p>`;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-mwday]");
  if (!b) return;
  const d = +b.dataset.mwday;
  S.twOff = d === 0 ? 0 : (S.twOff ?? 0) + d;
  renderMilkyWay();
});
document.addEventListener("mw-render", renderMilkyWay);
document.addEventListener("ratings-ready", () => (S.mw ? renderMilkyWay() : !S.aur && renderTonight()));
