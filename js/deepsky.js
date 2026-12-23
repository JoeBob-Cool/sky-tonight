// Deep Sky tab: the Messier catalog (data/messier.json, from OpenNGC) rated for naked-eye viewing tonight at the
// selected place (rating.js deepNight), a search box, and a page per object with its path on the skyline.
import { HOUR } from "./astro.js?v=1798055719";
import { $, S, clock, esc, midnightOf, store, today } from "./core.js?v=1798055719";
import { compassOf, deepNight } from "./rating.js?v=1798055719";
import { skylineSvg } from "./events.js?v=1798055719";

const TYPE = {
  G: "Galaxy",
  GCl: "Globular cluster",
  OCl: "Open cluster",
  PN: "Planetary nebula",
  Neb: "Nebula",
  HII: "Nebula (star-forming)",
  RfN: "Reflection nebula",
  SNR: "Supernova remnant",
  "Cl+N": "Nebula and cluster",
  "*Ass": "Star cloud",
  Other: "Asterism",
  "**": "Double star",
};
const CON = { And: "Andromeda", Aqr: "Aquarius", Aql: "Aquila", Aur: "Auriga", Cnc: "Cancer", CVn: "Canes Venatici", CMa: "Canis Major", Cap: "Capricornus", Cas: "Cassiopeia", Cet: "Cetus", Com: "Coma Berenices", Cyg: "Cygnus", Dra: "Draco", Gem: "Gemini", Her: "Hercules", Hya: "Hydra", Leo: "Leo", Lep: "Lepus", Lyr: "Lyra", Mon: "Monoceros", Oph: "Ophiuchus", Ori: "Orion", Peg: "Pegasus", Per: "Perseus", Pup: "Puppis", Sge: "Sagitta", Sgr: "Sagittarius", Sco: "Scorpius", Sct: "Scutum", Ser: "Serpens", Tau: "Taurus", Tri: "Triangulum", UMa: "Ursa Major", Vir: "Virgo", Vul: "Vulpecula" };
const pct = v => Math.round(v * 100) + "%";
let CAT = null,
  catTried = false;
async function loadCat() {
  if (CAT || catTried) return CAT;
  catTried = true;
  try {
    const r = await fetch("data/messier.json?v=1798055719");
    CAT = (await r.json()).objects;
  } catch {
    CAT = null;
  }
  return CAT;
}
const nameOf = o => o.names?.[0] || "";
const label = o => `M${o.m}${nameOf(o) ? " " + nameOf(o) : ""}`;
// Recompute when the place or night changes (also after the weather and terrain load).
// The weather, haze and terrain for the place now selected (none while a new place is still loading).
const envNow = () => (S.rateEnv && S.rateEnvTag === S.place.lat + "," + S.place.lon ? S.rateEnv : null);
function night() {
  const key = `${S.place.lat.toFixed(3)},${S.place.lon.toFixed(3)}|${today()}|${envNow() ? S.rateEnvStamp ?? 1 : 0}`;
  if (S.dsNight && S.dsKey === key) return S.dsNight;
  const N = deepNight(S.place, envNow() ?? {}, midnightOf(today()) + 12 * HOUR, CAT);
  if (!N) return null;
  N.objs.forEach(R => (R._key = "ds:" + R.o.m));
  S.dsLive = new Map(N.objs.map(R => [R._key, R]));
  S.dsNight = N;
  S.dsKey = key;
  return N;
}
export function showDeep(on) {
  S.deep = on;
  store.set("mode", on ? "deep" : "weather");
  document.documentElement.classList.toggle("deep", on);
  document.querySelectorAll("#modebar [data-mode]").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.mode === "deep") === on)));
  if (on) {
    renderDeep();
    window.scrollTo(0, 0);
  }
}
function upTxt(R) {
  if (!R.first) return "Not up tonight";
  if (R.allNight) return "All night";
  const n = R.night;
  if (R.first === n.start) return `Sets ${clock(R.last)}`;
  if (R.last === R.night.end || R.last >= n.end - 10 * 60e3) return `Rises ${clock(R.first)}`;
  return `${clock(R.first)}–${clock(R.last)}`;
}
function rowHtml(R) {
  const o = R.o,
    sub = R.best
      ? `${TYPE[o.t] ?? o.t} · best ${clock(R.best.ms)}`
      : `${TYPE[o.t] ?? o.t} · ${R.first ? "too low or too bright out" : "not up tonight"}`;
  return `<button class="dsrow" data-ds="${o.m}"><span><b>${esc(label(o))}</b><small>${esc(sub)}</small></span><span class="dsodds">${R.best ? pct(R.chance) : "--"}</span></button>`;
}
export async function renderDeep() {
  if (!S.deep) return;
  const box = $("deepView");
  if (!(await loadCat())) {
    box.innerHTML = '<p class="note">The object catalog didn\'t load. Check your connection and try again.</p>';
    return;
  }
  if (!window.Astronomy) {
    box.innerHTML = '<p class="note">Sky math library didn\'t load.</p>';
    return;
  }
  const N = night();
  if (S.dsSel) return renderObject(N, S.dsSel);
  const q = (S.dsQ ?? "").trim().toLowerCase();
  const head = `<div class="head"><h2>Deep sky · tonight</h2></div>
    <input id="dsSearch" type="search" placeholder="Search: M42, Orion, galaxy…" value="${esc(S.dsQ ?? "")}" autocomplete="off" aria-label="Search objects" />`;
  let body;
  if (q) {
    const hits = N.objs.filter(R => {
      const o = R.o,
        hay = [`m${o.m}`, `m ${o.m}`, o.id, ...(o.names || []), TYPE[o.t], CON[o.con]].join("|").toLowerCase();
      return hay.includes(q);
    });
    body = hits.length ? hits.map(rowHtml).join("") : '<p class="note">No Messier object matches that.</p>';
  } else {
    const ranked = N.objs.filter(R => R.best).sort((a, b) => b.chance - a.chance || b.best.alt - a.best.alt);
    const top = ranked.filter(R => R.chance >= 0.05).slice(0, 12);
    body =
      `<h3 class="sub">Best tonight</h3>` +
      (top.length ? top.map(rowHtml).join("") : '<p class="note">Nothing is likely to be visible to the naked eye tonight (clouds, moonlight or a bright sky).</p>') +
      `<h3 class="sub">All Messier objects</h3>` +
      N.objs.map(rowHtml).join("");
  }
  box.innerHTML = `${head}<div id="dsList">${body}</div>
    <p class="evfoot">Chance to see = naked eye, from a dark-adapted spot at this place: the object's brightness and size against the sky's darkness (light pollution, moon, twilight, haze), then clouds. Counted once the sun is 12° down and the object is 3° above your skyline. It's an estimate fitted to the Bortle scale's naked-eye notes; binoculars show far more. Catalog: OpenNGC (CC BY-SA 4.0).</p>`;
}
function renderObject(N, m) {
  const R = N.objs.find(x => x.o.m === m);
  if (!R) {
    S.dsSel = null;
    return renderDeep();
  }
  const o = R.o,
    b = R.best;
  const T = [],
    tile = (k, v, sub) => T.push(`<div class="fact"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ""}</div>`);
  tile(
    "Chance to see",
    b ? pct(R.chance) : "--",
    b ? (b.clear == null ? "no cloud data yet" : `${pct(R.bestSky.sky)} before clouds`) : "not in a dark sky tonight",
  );
  tile("Best time", b ? clock(b.ms) : "--", b ? `${Math.round(b.alt)}° high, ${Math.round(b.az)}° ${compassOf(b.az)}` : "");
  tile("Highest", R.peakPt ? `${Math.round(R.peakPt.alt)}°` : "--", R.peakPt ? `at ${clock(R.peakPt.ms)}, ${compassOf(R.peakPt.az)}` : "below your skyline tonight");
  tile("Up", upTxt(R), "above your skyline, sunset to sunrise");
  // About: quick facts as small tiles.
  const A = [],
    fact = (k, v, sub) => A.push(`<div class="fact"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ""}</div>`);
  fact("Type", esc(TYPE[o.t] ?? o.t));
  fact("Constellation", esc(CON[o.con] ?? o.con));
  fact("Brightness", `mag ${o.mag.toFixed(1)}`, "lower = brighter");
  fact("Size", o.maj >= 1.5 ? `${Math.round(o.maj)}′ × ${Math.round(o.min)}′` : "star-like", o.maj >= 1.5 ? `full moon ≈ 31′` : "");
  fact("Catalog", esc(o.id || "Messier only"));
  // Why this chance: the steps of the estimate at the best time, top to bottom.
  const W = [],
    step = (k, v, sub) => W.push(`<div class="dsstep"><span>${k}${sub ? `<small>${sub}</small>` : ""}</span><b>${v}</b></div>`);
  if (b) {
    step("Faintest stars you can see", `mag ${b.lm.toFixed(1)}`, "light pollution, moon, twilight");
    step("Object after the air dims it", `mag ${b.mExt.toFixed(1)}`, `at ${Math.round(b.alt)}° high`);
    if (b.pen > 0.005) step("Spread-out light", `+${b.pen.toFixed(1)} mag`, "large objects look fainter");
    step("Chance with a clear sky", pct(b.sky));
    step("Clouds", b.clear == null ? "unknown" : pct(1 - b.clear), b.src === "forecast" ? "forecast" : "typical year");
    W.push(`<div class="dsstep total"><span>Chance to see</span><b>${pct(b.chance)}</b></div>`);
  }
  const sky = envNow()?.hz
    ? skylineSvg(R, envNow().hz)
    : '<p class="note">The skyline appears once the terrain for this place has loaded.</p>';
  $("deepView").innerHTML = `<div class="head"><button class="chip icon" data-dsback>‹ Back</button></div>
    <h2 class="dstitle">${esc(label(o))}</h2><p class="note">${esc(TYPE[o.t] ?? o.t)} in ${esc(CON[o.con] ?? o.con)}${o.names?.[1] ? ` · also "${esc(o.names[1])}"` : ""}</p>
    <div class="facts mini evtiles">${T.join("")}</div>
    <h3 class="sub">Path tonight</h3>${sky}
    <h3 class="sub">About</h3><div class="facts mini evtiles">${A.join("")}</div>${o.note ? `<p class="note">${esc(o.note)}</p>` : ""}
    ${W.length ? `<h3 class="sub">Why this chance <small>at ${clock(b.ms)}</small></h3><div class="dssteps">${W.join("")}</div>` : ""}
    <p class="evfoot">Naked-eye estimate. Positions are computed for this place; the chance is fitted to the Bortle scale's naked-eye notes.</p>`;
}
document.addEventListener("input", e => {
  if (e.target.id !== "dsSearch") return;
  S.dsQ = e.target.value;
  const pos = e.target.selectionStart;
  renderDeep().then(() => {
    const el = $("dsSearch");
    if (el) {
      el.focus();
      el.setSelectionRange(pos, pos);
    }
  });
});
document.addEventListener("click", e => {
  const m = e.target.closest("[data-mode]");
  if (m && m.closest("#modebar")) return showDeep(m.dataset.mode === "deep");
  const r = e.target.closest("[data-ds]");
  if (r) {
    S.dsSel = +r.dataset.ds;
    renderDeep();
    window.scrollTo(0, 0);
    return;
  }
  if (e.target.closest("[data-dsback]")) {
    S.dsSel = null;
    renderDeep();
  }
});
document.addEventListener("ds-render", renderDeep);
document.addEventListener("ratings-ready", () => {
  S.rateEnvStamp = (S.rateEnvStamp ?? 0) + 1;
  if (S.deep) renderDeep();
});
