// Deep Sky tab: the Messier catalog (data/messier.json, from OpenNGC) rated for naked-eye viewing tonight at the
// selected place (rating.js deepNight), a search box, and a page per object with its path on the skyline.
import { HOUR } from "./astro.js?v=1798686318";
import { $, F, S, clock, esc, fmt, midnightOf, store, today } from "./core.js?v=1798686318";
import { aodAt, compassOf, deepNight, eventKind, starAltAz, observer, terrainAt } from "./rating.js?v=1798686318";
import { computeRatings, pct, roundXY, skylineSvg, stripY } from "./events.js?v=1798686318";
import { sightPeaks } from "./terrain.js?v=1798686318";
import { OSM_STATUS, loadPeaks, peaksInView } from "./peaks.js?v=1798686318";
import { declination } from "./vendor/geomag.min.js?v=1798686318";
import { NATURAL_FOV, galacticPlane, makeView } from "./sky3d.js?v=1798686318";
import { TEX, eqjToEcef, loadLand, loadTextures, makeGlobe, subsolar } from "./earth3d.js?v=1798686318";
import { cometAt, cometNeeds, cometsTonight, findComets, issAge, issPasses, issTrack, loadOrbits } from "./orbits.js?v=1798686318";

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
const CON = {
  And: "Andromeda",
  Aqr: "Aquarius",
  Aql: "Aquila",
  Aur: "Auriga",
  Cnc: "Cancer",
  CVn: "Canes Venatici",
  CMa: "Canis Major",
  Cap: "Capricornus",
  Cas: "Cassiopeia",
  Cet: "Cetus",
  Com: "Coma Berenices",
  Cyg: "Cygnus",
  Dra: "Draco",
  Gem: "Gemini",
  Her: "Hercules",
  Hya: "Hydra",
  Leo: "Leo",
  Lep: "Lepus",
  Lyr: "Lyra",
  Mon: "Monoceros",
  Oph: "Ophiuchus",
  Ori: "Orion",
  Peg: "Pegasus",
  Per: "Perseus",
  Pup: "Puppis",
  Sge: "Sagitta",
  Sgr: "Sagittarius",
  Sco: "Scorpius",
  Sct: "Scutum",
  Ser: "Serpens",
  Tau: "Taurus",
  Tri: "Triangulum",
  UMa: "Ursa Major",
  Vir: "Virgo",
  Vul: "Vulpecula",
};
let CAT = null,
  catTried = false;
async function loadCat() {
  if (CAT || catTried) return CAT;
  catTried = true;
  try {
    const r = await fetch("data/messier.json?v=1798686318");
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
  const key = `${S.place.lat.toFixed(3)},${S.place.lon.toFixed(3)}|${today()}|${envNow() ? (S.rateEnvStamp ?? 1) : 0}`;
  if (S.dsNight && S.dsKey === key) return S.dsNight;
  const N = deepNight(S.place, envNow() ?? {}, midnightOf(today()) + 12 * HOUR, CAT);
  if (!N) return null;
  N.objs.forEach(R => ((R.key = "m" + R.o.m), (R._key = "ds:" + R.key)));
  const env = envNow() ?? {};
  N.iss = issPasses(S.place, env, 3);
  N.comets = cometsTonight(S.place, env, N, 12);
  // Fainter comets you picked earlier (from search) stay available.
  for (const k of sel3d()) if (k.startsWith("c-") && !N.comets.some(R => R.key === k)) N.comets.push(...findComets(k, S.place, env, N, 1));
  [...N.iss, ...N.comets].forEach(R => (R._key = "ds:" + R.key));
  N.moon = moonItem(N);
  N.sun = bodyItem(N, "Sun", "sun");
  N.mw = coreItem(N);
  N.planets = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"].map(b => ({
    ...bodyItem(N, b, "pl-" + b.toLowerCase()),
    kind: "planet",
    body: b,
  }));
  N.radiants = radiantItems(N);
  [N.moon, N.sun, N.mw, ...N.planets, ...N.radiants].forEach(R => (R._key = "ds:" + R.key));
  S.dsLive = new Map([...N.objs, ...N.iss, ...N.comets, N.moon, N.sun, N.mw, ...N.planets, ...N.radiants].map(R => [R._key, R]));
  N.byKey = new Map([...N.objs, ...N.iss, ...N.comets, N.moon, N.sun, N.mw, ...N.planets, ...N.radiants].map(R => [R.key, R]));
  S.dsNight = N;
  S.dsKey = key;
  return N;
}
export function showDeep(on) {
  S.deep = on;
  store.set("mode", on ? "deep" : "weather");
  document.documentElement.classList.toggle("deep", on);
  document
    .querySelectorAll("#modebar [data-mode]")
    .forEach(b => b.setAttribute("aria-pressed", String((b.dataset.mode === "deep") === on)));
  if (on) {
    renderDeep();
    window.scrollTo(0, 0);
  } else window.dispatchEvent(new Event("weather-shown")); // things drawn while hidden (zero size) redraw now
}
function upTxt(R) {
  if (!R.first) return "Not up tonight";
  if (R.allNight) return "All night";
  const n = R.night;
  if (R.first === n.start) return `Sets ${clock(R.last)}`;
  if (R.last === R.night.end || R.last >= n.end - 10 * 60e3) return `Rises ${clock(R.first)}`;
  return `${clock(R.first)}–${clock(R.last)}`;
}
// The moon as a 3D-sky item (not rated; shown for orientation).
function moonItem(N) {
  const A = window.Astronomy;
  return {
    key: "moon",
    kind: "moon",
    pathName: "Moon",
    night: { start: N.start, end: N.end },
    posAt: ms => {
      const t = A.MakeTime(new Date(ms)),
        obs = new A.Observer(S.place.lat, S.place.lon, S.place.elev ?? 0),
        eq = A.Equator("Moon", t, obs, true, true),
        h = A.Horizon(t, obs, eq.ra, eq.dec, "normal");
      return { az: h.azimuth, alt: h.altitude };
    },
  };
}
function bodyItem(N, body, key) {
  const A = window.Astronomy;
  return {
    key,
    kind: key,
    pathName: body,
    night: { start: N.start, end: N.end },
    posAt: ms => {
      const t = A.MakeTime(new Date(ms)),
        obs = new A.Observer(S.place.lat, S.place.lon, S.place.elev ?? 0),
        eq = A.Equator(body, t, obs, true, true),
        h = A.Horizon(t, obs, eq.ra, eq.dec, "normal");
      return { az: h.azimuth, alt: h.altitude };
    },
  };
}
// Meteor shower radiants for showers peaking within 60 days of tonight (from the events list and its IMO data).
function radiantItems(N) {
  const out = [];
  for (const e of S.ev || []) {
    const k = eventKind(e);
    if (k.kind !== "meteor") continue;
    const peak = Date.parse(e.peakU || "") || (e.d ? midnightOf(e.d) : NaN);
    if (!isFinite(peak) || peak < N.start - 20 * 864e5 || peak > N.start + 60 * 864e5) continue; // recent or coming up
    out.push({
      key: "rad-" + e.n.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      kind: "radiant",
      pathName: e.n
        .replace(/meteor shower/i, "")
        .replace(/\(.*?\)/g, "")
        .replace(/[^\p{L}\p{N} '-]/gu, "")
        .trim(),
      peak,
      rad: { ra: k.ra, dec: k.dec },
      night: { start: N.start, end: N.end },
      posAt: ms => starAltAz(k.ra, k.dec, ms, observer(S.place)),
    });
  }
  return out;
}
// The Milky Way: its core as a point, plus the band along the galactic equator.
function coreItem(N) {
  return {
    key: "mw",
    kind: "mw",
    pathName: "Milky Way core",
    night: { start: N.start, end: N.end },
    posAt: ms => starAltAz(266.405, -29.008, ms, observer(S.place)),
  };
}
// Objects shown in the 3D sky (remembered on this phone).
export const sel3d = () => (S.ds3d ??= new Set(store.get("ds3d", null) ?? []));
const save3d = () => store.set("ds3d", [...sel3d()]);
export function toggle3d(key, on) {
  const s = sel3d();
  if (on ?? !s.has(key)) s.add(key);
  else s.delete(key);
  save3d();
}
// Automatically shown: anything happening from now to 3 days ahead, on top of what you picked. Meteor showers
// peaking in that time (their radiant), the next visible ISS pass, the Moon for a full moon or lunar eclipse,
// the Sun for a solar eclipse, and comets bright enough for binoculars (mag 8 or brighter). Removing one with ×
// hides it for that occurrence only (remembered on this phone); the next one is added again.
function autoItems(N) {
  const now = Date.now(),
    end = now + 3 * 864e5,
    out = [];
  const soon = ms => isFinite(ms) && ms >= now - 12 * 36e5 && ms <= end;
  for (const R of N.radiants)
    if (soon(R.peak)) out.push({ key: R.key, id: R.key + "@" + new Date(R.peak).toISOString().slice(0, 10), why: "meteor shower peak" });
  const pass = N.iss.find(R => soon(R.start));
  if (pass) out.push({ key: pass.key, id: "iss@" + Math.round(pass.start / 6e4), why: "visible ISS pass" });
  for (const e of S.ev || []) {
    const k = eventKind(e).kind,
      ms = Date.parse(e.peakU || "") || (e.d ? midnightOf(e.d) : NaN);
    if (!soon(ms)) continue;
    const key = k === "solar" ? "sun" : k === "lunar" || (k === "moon" && /full|super|blue/i.test(e.n)) ? "moon" : null;
    if (key) out.push({ key, id: key + "@" + e.n + "@" + new Date(ms).toISOString().slice(0, 10), why: e.n });
  }
  for (const R of N.comets) if (R.mag <= 8) out.push({ key: R.key, id: R.key, why: "comet in binocular range" });
  const off = new Set(store.get("ds3dAutoOff", []));
  const seen = new Set();
  return out.filter(a => !off.has(a.id) && !seen.has(a.key) && seen.add(a.key));
}
// The 3D sky's objects: your picks plus the automatic ones (marked "auto").
function shown3d(N) {
  const sel = sel3d(),
    autos = autoItems(N).filter(a => !sel.has(a.key) && N.byKey.has(a.key));
  S.ds3dAuto = new Map(autos.map(a => [a.key, a]));
  return [...sel, ...autos.map(a => a.key)];
}
function dismissAuto(key) {
  const a = S.ds3dAuto?.get(key);
  if (!a) return;
  store.set("ds3dAutoOff", [...store.get("ds3dAutoOff", []), a.id].slice(-60));
}
// One list row: tap the row to add it to (or take it off) the 3D sky; tap ▾ for all its details.
function itemHtml(R, title, sub, odds) {
  const inS = sel3d().has(R.key),
    open = S.dsOpen === R.key;
  return `<div class="dsitem${open ? " open" : ""}"><button class="dsrow" data-tog="${R.key}" aria-pressed="${inS}"><span class="dstxt"><b>${title}</b><small>${sub}</small></span><span class="dsodds">${odds}</span><span class="in3d${inS ? " on" : ""}" title="${inS ? "In the 3D sky" : "Add to the 3D sky"}">${inS ? "✓ 3D" : "+ 3D"}</span></button><button class="dsmore" data-more="${R.key}" aria-expanded="${open}" aria-label="Details">▾</button></div>${open ? `<div class="dsdetail">${detailHtml(R)}</div>` : ""}`;
}
function rowHtml(R) {
  const o = R.o,
    sub = R.best
      ? `${TYPE[o.t] ?? o.t} · best ${clock(R.best.ms)}`
      : `${TYPE[o.t] ?? o.t} · ${R.first ? "too low or too bright out" : "not up tonight"}`;
  return itemHtml(R, esc(label(o)), esc(sub), R.best ? pct(R.chance) : "--");
}
const detailHtml = R => (R.kind === "deep" ? objectBody(R) : R.kind === "iss" || R.kind === "comet" ? orbitBody(R) : bodyBody(R));
export async function renderDeep() {
  if (!S.deep) return;
  const box = $("deepView");
  const [cat, orb] = await Promise.all([loadCat(), loadOrbits()]);
  S.dsOrb = orb;
  if (!cat) {
    box.innerHTML = '<p class="note">The object catalog didn\'t load. Check your connection and try again.</p>';
    return;
  }
  if (!window.Astronomy) {
    box.innerHTML = '<p class="note">Sky math library didn\'t load.</p>';
    return;
  }
  const N = night();
  if (S.ds3dView) return render3dView(N);
  const q = (S.dsQ ?? "").trim().toLowerCase();
  const head = `<div class="head"><h2>Deep sky · tonight <small class="wiptag">WIP</small></h2><div class="tools"><button class="chip" data-open3d aria-label="Open the 3D sky">3D${sel3d().size ? ` · ${sel3d().size}` : ""}</button></div></div>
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
      issHtml(N) +
      cometsHtml(N) +
      `<h3 class="sub">Best tonight</h3>` +
      (top.length
        ? top.map(rowHtml).join("")
        : '<p class="note">Nothing is likely to be visible to the naked eye tonight (clouds, moonlight or a bright sky).</p>') +
      bodiesHtml(N) +
      `<h3 class="sub">All Messier objects <small>scroll for more</small></h3><div class="dsscroll">` +
      N.objs.map(rowHtml).join("") +
      "</div>";
  }
  const keepScroll = box.querySelector(".dsscroll")?.scrollTop ?? 0; // re-rendering must not jump the list back to the top
  box.innerHTML = `${head}<div id="dsList">${body}</div>
    <p class="evfoot">Chance to see = naked eye, from a dark-adapted spot at this place: the object's brightness and size against the sky's darkness (light pollution, moon, twilight, haze), then clouds. Counted once the sun is 12° down and the object is 3° above your skyline. It's an estimate fitted to the Bortle scale's naked-eye notes; binoculars show far more. Catalog: OpenNGC (CC BY-SA 4.0).</p>`;
  const sc = box.querySelector(".dsscroll");
  if (sc) sc.scrollTop = keepScroll;
}
// ---------- 3D options (⚙ menu) ----------
const OPT_DEF = {
  sharp: typeof matchMedia === "function" && matchMedia("(min-width: 900px)").matches, // big screens get the sharp globe
  eqGrid: false,
  faint: false,
  cons: false,
  band: true,
  eStars: true,
  eBand: true,
  ePaths: true,
  eTrack: true,
  eImg: false, // simple by default: the satellite picture downloads about 450 KB
  eLights: true,
  eClouds: false,
  dsImg: false,
  ridges: true,
  distHaze: true,
  peakNames: false,
};
const opt = k =>
  k === "stars"
    ? store.get("ds3dStars", true)
    : k === "detail"
      ? store.get("ds3dDetail", false)
      : { ...OPT_DEF, ...store.get("ds3dOpt", {}) }[k];
function setOpt(k, v) {
  if (k === "stars") return store.set("ds3dStars", v);
  if (k === "detail") return store.set("ds3dDetail", v);
  store.set("ds3dOpt", { ...OPT_DEF, ...store.get("ds3dOpt", {}), [k]: v });
}
function optionsHtml(tab) {
  const box = (k, t, sub, dis) =>
    `<label class="optrow${dis ? " dis" : ""}"><input type="checkbox" data-opt3="${k}"${opt(k) ? " checked" : ""}${dis ? " disabled" : ""} /><span>${t}${sub ? `<small>${sub}</small>` : ""}</span></label>`;
  // A setting with sub-settings: the sub-settings sit indented under it, joined by a line, and grey out while it's off.
  const grp = (k, t, sub, kids) =>
    `<div class="optgrp">${box(k, t, sub)}<div class="optkids">${kids.map(([ck, ct, cs]) => box(ck, ct, cs, !opt(k))).join("")}</div></div>`;
  // Low performance mode: stored app-wide (not per view), so both 3D views and future ones follow it.
  const lowBox = `<label class="optrow"><input type="checkbox" data-lowperf${store.get("lowPerf", false) ? " checked" : ""} /><span>Low performance mode<small>for slower devices: much lighter drawing while moving, slightly lighter when still, plain globe</small></span></label>`;
  const rows =
    tab === "earth"
      ? grp("eImg", "Satellite picture", "NASA Blue Marble", [
          ["eLights", "City lights at night", "NASA Black Marble"],
          ["eClouds", "Clouds", `yesterday's satellite passes${TEX.cloudsDate ? " (" + TEX.cloudsDate + ")" : ""}`],
        ]) +
        box("eStars", "Stars behind the globe") +
        box("eBand", "Milky Way band") +
        box("ePaths", "Sun and Moon paths") +
        box("eTrack", "ISS ground track") +
        box("sharp", "Sharp globe", "more detail for big screens; on by default there") +
        lowBox
      : grp("stars", "Stars you could see", "", [["faint", "Binocular stars", "adds stars to magnitude 8; limit +3.5 mag"]]) +
        box("cons", "Constellation lines and names") +
        box("band", "Milky Way band") +
        box("eqGrid", "Celestial grid") +
        grp("detail", "Peak marks, bearings and altitudes", "", [
          ["peakNames", "Always show peak names", "off: tap a ▲ mark to see its name"],
        ]) +
        grp("ridges", "Ridge layers", "each line of hills drawn as its own layer, nearest darkest (more detail with the precise skyline)", [
          ["distHaze", "Distance haze", "farther ridges fade toward the sky's colour, more on hazy days (air-quality forecast)"],
        ]) +
        box("dsImg", "Deep sky pictures", "real photos (Digitized Sky Survey) at true size and angle") +
        lowBox;
  return `<details class="opt3"${S.optOpen ? " open" : ""}><summary>⚙ Options</summary><div class="optlist">${rows}</div></details>`;
}
// Celestial (equatorial) grid: declination circles every 15° around the celestial pole and hour lines every 2 h of
// right ascension, all meeting at the pole (Polaris is within 1° of it in the north). Coordinates are J2000.
function eqGridAt(t, obs) {
  const at = (ra, dec) => {
    const h = starAltAz(ra, dec, t, obs);
    return [h.az, h.alt < -1 ? NaN : h.alt];
  };
  const circles = [],
    hours = [];
  for (let dec = -75; dec <= 75; dec += 15) {
    const L = [];
    for (let ra = 0; ra <= 360; ra += 4) L.push(at(ra, dec));
    circles.push({ dec, pts: L });
  }
  for (let ra = 0; ra < 360; ra += 30) {
    const L = [];
    for (let dec = -88; dec <= 88; dec += 4) L.push(at(ra, dec));
    hours.push(L);
  }
  const pole = obs.latitude >= 0 ? starAltAz(0, 90, t, obs) : starAltAz(0, -90, t, obs);
  return { circles, hours, pole, north: obs.latitude >= 0 };
}
// Constellation lines and names (d3-celestial, BSD-3-Clause) and stars fainter than 6.5 to magnitude 8, loaded only when asked for.
let CONS = null,
  FAINT = null;
async function loadCons() {
  if (CONS) return CONS;
  try {
    const d = await (await fetch("data/constellations.json?v=1798686318")).json(),
      A = window.Astronomy,
      t = A.MakeTime(new Date()),
      V = (ra, dec) => A.VectorFromSphere(new A.Spherical(dec, ra, 1), t);
    CONS = {
      lines: d.lines.map(seg => seg.map(([ra, dec]) => V(ra, dec))),
      names: d.names.map(([ra, dec, n, r]) => ({ v: V(ra, dec), n, r })),
    };
  } catch {
    CONS = { lines: [], names: [] };
  }
  return CONS;
}
async function loadFaint() {
  if (FAINT) return FAINT;
  try {
    const d = await (await fetch("data/stars-faint.json?v=1798686318")).json(),
      A = window.Astronomy,
      t = A.MakeTime(new Date());
    FAINT = d.stars.map(([ra, dec, m]) => ({ v: A.VectorFromSphere(new A.Spherical(dec, ra, 1), t), m, k: 6000 }));
  } catch {
    FAINT = [];
  }
  return FAINT;
}
function consAt(t) {
  if (!CONS) return null;
  const A = window.Astronomy,
    R = A.Rotation_EQJ_HOR(A.MakeTime(new Date(t)), observer(S.place)),
    toAA = v => {
      const h = A.RotateVector(R, v);
      return [((Math.atan2(-h.y, h.x) * 180) / Math.PI + 360) % 360, (Math.asin(h.z) * 180) / Math.PI];
    };
  return { lines: CONS.lines.map(seg => seg.map(toAA)), names: CONS.names.filter(x => x.r <= 2).map(x => ({ aa: toAA(x.v), n: x.n })) };
}

// ---------- Compass: point the phone, the 3D sky follows ----------
// Uses the phone's orientation sensor (Chrome on Android: "deviceorientationabsolute"; iPhone: webkitCompassHeading),
// corrects magnetic north to true north with the World Magnetic Model (about −7° in East Tennessee), and smooths
// the motion. Phone compasses are often 5–15° off; a figure-8 wave recalibrates them.
const COMPASS = { on: false, note: "", v: null, last: 0, raf: 0, rel: null, off: null, absLast: 0 };
const D2Rc = Math.PI / 180;
// Direction the back camera faces, in the sensor's own east-north-up frame: −(R·ẑ) with R = Rz(α)·Rx(β)·Ry(γ).
// (The camera points the same way whichever way the screen is turned, so portrait and landscape both work.)
function camVec(e) {
  const a = e.alpha * D2Rc,
    b = e.beta * D2Rc,
    g = e.gamma * D2Rc;
  return [
    -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g),
    -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g),
    -Math.cos(b) * Math.cos(g),
  ];
}
const azOf = v => Math.atan2(v[0], v[1]);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// Two readings blended (a "complementary filter"): the gyroscope-based one is smooth and quick but drifts and doesn't
// know north; the compass-based one knows true north but jitters. Movement comes from the gyroscope; the compass
// slowly pulls the heading to true north. Where the phone gives only one, that one is used, lightly smoothed.
function onRel(e) {
  if (e.alpha == null || e.absolute) return;
  COMPASS.rel = camVec(e);
  if (COMPASS.off != null) push(rot(COMPASS.rel, COMPASS.off), 0.6);
}
const rot = (v, t) => [v[0] * Math.cos(t) + v[1] * Math.sin(t), -v[0] * Math.sin(t) + v[1] * Math.cos(t), v[2]];
function onOrient(e) {
  let v;
  if (e.webkitCompassHeading != null) {
    // iPhone: heading of the top edge (magnetic); tilt from beta.
    const hd = (e.webkitCompassHeading + declination(S.place.lat, S.place.lon)) * D2Rc,
      alt = (e.beta - 90) * D2Rc;
    v = [Math.cos(alt) * Math.sin(hd), Math.cos(alt) * Math.cos(hd), Math.sin(alt)];
    return push(v, 0.25);
  }
  if (e.alpha == null) return;
  // Android's absolute frame is magnetic north: turn by the declination to true north.
  v = rot(camVec(e), declination(S.place.lat, S.place.lon) * D2Rc);
  COMPASS.absLast = Date.now();
  if (COMPASS.rel && Math.hypot(v[0], v[1]) > 0.15) {
    // Heading difference between the two frames, followed slowly (about 2 s) so compass jitter is filtered out.
    const d = wrap(azOf(v) - azOf(COMPASS.rel));
    // Jitter check: how far the compass jumps around the steady heading. Large jumps mean it needs calibrating.
    if (COMPASS.off != null) {
      const j = Math.abs(wrap(d - COMPASS.off)) / D2Rc;
      COMPASS.jit = (COMPASS.jit ?? j) * 0.97 + j * 0.03;
      const bad = COMPASS.jit > 12;
      if (bad !== !!COMPASS.bad) {
        COMPASS.bad = bad;
        COMPASS.note = bad
          ? "Compass is jumpy here (metal, magnets or a phone case nearby?) · wave the phone in a figure 8 to calibrate"
          : COMPASS.okNote;
        renderDeep();
      }
    }
    COMPASS.off = COMPASS.off == null ? d : wrap(COMPASS.off + wrap(d - COMPASS.off) * 0.04);
    return; // movement itself comes from the gyroscope readings
  }
  push(v, 0.25);
}
function push(v, k) {
  const s = COMPASS.v ? COMPASS.v.map((c, i) => c + (v[i] - c) * k) : v;
  COMPASS.v = s;
  COMPASS.last = Date.now();
  if (!COMPASS.raf)
    COMPASS.raf = requestAnimationFrame(() => {
      COMPASS.raf = 0;
      if (!VIEW || !COMPASS.v) return;
      const [vx, vy, vz] = COMPASS.v,
        n = Math.hypot(vx, vy, vz) || 1;
      VIEW.az = (Math.atan2(vx, vy) / D2Rc + 360) % 360;
      VIEW.alt = Math.max(-10, Math.min(90, Math.asin(vz / n) / D2Rc));
      VIEW.draw();
    });
}
async function setCompass(on) {
  const evt = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
  window.removeEventListener(evt, onOrient);
  window.removeEventListener("deviceorientation", onRel);
  Object.assign(COMPASS, { on: false, v: null, rel: null, off: null, last: 0, absLast: 0, jit: null, bad: false });
  if (on) {
    try {
      if (typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent.requestPermission) {
        if ((await DeviceOrientationEvent.requestPermission()) !== "granted") throw new Error("denied");
      }
      window.addEventListener(evt, onOrient);
      if (evt === "deviceorientationabsolute") window.addEventListener("deviceorientation", onRel);
      COMPASS.on = true;
      COMPASS.note =
        COMPASS.okNote = `Compass on · true north (magnetic ${declination(S.place.lat, S.place.lon).toFixed(1)}° corrected) · gyroscope-smoothed · ±10°: wave the phone in a figure 8 to calibrate`;
      setTimeout(() => {
        if (COMPASS.on && !COMPASS.last) {
          COMPASS.note = "No compass readings from this phone or browser";
          VIEW?.draw();
        }
      }, 2500);
    } catch {
      COMPASS.note = "Compass permission wasn't given";
    }
  }
  renderDeep();
}

// ---------- 3D sky ----------
// The selected object's card (position at the slider time); updated live while sliding, without a re-render.
function cardHtml(hi) {
  if (!hi) return "";
  const p = posOf(hi, S.ds3dT);
  const where =
    p && p.alt > 0
      ? `${Math.round(p.alt)}° high, ${Math.round(p.az)}° ${compassOf(p.az)} at ${clock(S.ds3dT)}`
      : `below the horizon at ${clock(S.ds3dT)}`;
  const right =
    hi.kind === "deep"
      ? hi.best
        ? pct(hi.chance)
        : "--"
      : hi.kind === "comet"
        ? `mag ${hi.mag.toFixed(1)}`
        : hi.kind === "planet"
          ? `mag ${window.Astronomy.Illumination(hi.body, window.Astronomy.MakeTime(new Date(S.ds3dT))).mag.toFixed(1)}`
          : "";
  return `<div class="card3"><div><b>${esc(longOf(hi))}</b><small>${where}${hi.best ? ` · best ${clock(hi.best.ms)}` : ""}</small></div><span class="dsodds">${right}</span></div>`;
}
// Short label for the sky view, and a position function for any item.
const shortOf = R =>
  R.kind === "radiant"
    ? R.pathName.replace(/s$/, "") + " radiant"
    : R.kind === "deep"
      ? "M" + R.o.m
      : R.kind === "comet"
        ? R.pathName
        : R.kind === "iss"
          ? "ISS"
          : R.kind === "mw"
            ? "Milky Way core"
            : R.pathName;
const longOf = R =>
  R.kind === "radiant"
    ? `${R.pathName} radiant (peak ${fmt(R.peak, { month: "numeric", day: "numeric" })})`
    : R.kind === "planet"
      ? R.body
      : R.kind === "deep"
        ? label(R.o)
        : R.kind === "comet"
          ? R.c.name
          : R.kind === "iss"
            ? `ISS ${dayClock(R.start)}`
            : R.kind === "mw"
              ? "Milky Way"
              : R.pathName;
function posOf(R, ms) {
  if (R.kind === "iss") return ms >= R.start && ms <= R.end ? R.posAt(ms) : null; // only during its pass
  if (R.posAt) return R.posAt(ms);
  return starAltAz(R.rad.ra, R.rad.dec, ms, observer(S.place));
}
// The 3D views ask for their data on every redraw (dozens a second while dragging). Nothing in it depends on which way
// the view points, so the same answer is reused while nothing it depends on has changed, for at most 1.5 s.
function memoState(fn) {
  let key = "",
    at = 0,
    val = null;
  return () => {
    const k = [
        S.ds3dT,
        JSON.stringify(store.get("ds3dOpt", {})),
        [...(S.ds3dShown ?? [])].join(),
        S.ds3dHi,
        S.place.lat,
        S.place.lon,
        S.place.eye,
        !!TEX.day + "" + !!TEX.lights + !!TEX.clouds,
        PEAKS.get(placeKey())?.length,
        PEAKLOAD.has(placeKey()),
        !!envNow()?.hz,
        starCache?.lm,
        DSS ? DSSIMG.size : -1,
      ].join("|"),
      now = performance.now();
    if (val && k === key && now - at < 1500) return val;
    key = k;
    at = now;
    return (val = fn());
  };
}
// Paths are worked out once per object per night, not on every redraw.
function cachedPath(N, R) {
  if (!R.posAt) return null;
  if (R._pathFor !== N.start) {
    R._path = bodyPath(N, R);
    R._pathFor = N.start;
  }
  return R._path;
}
function bodyPath(N, R) {
  const out = [];
  for (let ms = N.start; ms <= N.end; ms += 15 * 60e3) out.push({ ms, ...R.posAt(ms) });
  return out;
}
// Zoom buttons: both dim at the natural 1:1 view; "−" lights when zoomed out (wider), "+" lights when zoomed in.
function zoomUi(fov) {
  const zin = document.querySelector('[data-zoom3="0.8"]'),
    zout = document.querySelector('[data-zoom3="1.25"]');
  zin?.classList.toggle("lit", fov < 59.5);
  zout?.classList.toggle("lit", fov > 60.5);
}
const PEAKLOAD = new Set(),
  PEAKS = new Map(),
  placeKey = () => S.place.lat.toFixed(3) + "," + S.place.lon.toFixed(3);
let VIEW = null,
  GLOBE = null,
  STARS = null;
// Background stars (Yale Bright Star Catalogue, about 9,100 stars to magnitude 6.5), as J2000 unit vectors.
async function loadStars() {
  if (STARS) return STARS;
  try {
    const d = await (await fetch("data/stars.json?v=1798686318")).json(),
      A = window.Astronomy,
      t = A.MakeTime(new Date());
    STARS = d.stars.map(([ra, dec, m, k], i) => ({
      v: A.VectorFromSphere(new A.Spherical(dec, ra, 1), t),
      m,
      k: k * 100,
      name: d.names[i],
    }));
  } catch {
    STARS = [];
  }
  return STARS;
}
// Stars you could actually see at time t: one rotation (J2000 → local horizon) for all of them, normal refraction,
// then only those brighter than the faintest star visible tonight at that hour, after haze dimming near the horizon.
let starCache = null;
function starsAt(N, t) {
  if (!STARS?.length) return [];
  const faint = opt("faint") && FAINT,
    key = t + "|" + S.place.lat + "," + S.place.lon + "|" + S.dsKey + "|" + !!faint;
  if (starCache?.key === key) return starCache.list;
  const A = window.Astronomy,
    tm = A.MakeTime(new Date(t)),
    R = A.Rotation_EQJ_HOR(tm, observer(S.place));
  const st = N.steps.reduce((a, b) => (Math.abs(b.ms - t) < Math.abs(a.ms - t) ? b : a), N.steps[0]);
  const lm = (st ? st.lm : 6) + (faint ? 3.5 : 0), // 7×50 binoculars reach about 3.5 magnitudes fainter
    k = st ? st.k : 0.2,
    out = [];
  for (const s0 of faint ? STARS.concat(FAINT) : STARS) {
    if (s0.m > lm + 0.2) continue;
    const h = A.RotateVector(R, s0.v);
    let alt = (Math.asin(h.z) * 180) / Math.PI;
    if (alt < -1) continue;
    alt += A.Refraction("normal", alt);
    const az = ((Math.atan2(-h.y, h.x) * 180) / Math.PI + 360) % 360,
      X = 1 / Math.sin((Math.max(alt, 1) + 244 / (165 + 47 * Math.pow(Math.max(alt, 1), 1.1))) * (Math.PI / 180)); // airmass (Pickering)
    const mm = s0.m + k * (X - 1);
    if (mm > lm) continue;
    out.push({ az, alt, m: mm, k: s0.k, name: s0.name });
  }
  starCache = { key, list: out, lm };
  return out;
}
// Earth tab: globe with day and night, your spot, and the ISS at the chosen time with its ground track.
function earthCard(N) {
  const t = S.ds3dT,
    tr = issTrack(t, t, 60e3)[0],
    next = N.iss.find(R => R.end >= Date.now());
  return tr
    ? `<div class="card3"><div><b>ISS at ${clock(t)}</b><small>over ${Math.abs(tr.lat).toFixed(0)}°${tr.lat >= 0 ? "N" : "S"} ${Math.abs(tr.lon).toFixed(0)}°${tr.lon >= 0 ? "E" : "W"}, ${Math.round(tr.km)} km up${next ? ` · next visible pass ${dayClock(next.start)}` : ""}</small></div></div>`
    : `<p class="note">ISS orbit data hasn't downloaded yet.</p>`;
}
function earthHtml(N, inNight, picker) {
  const t = S.ds3dT,
    card = `<div id="card3e">${earthCard(N)}</div>`;
  return `<div class="cvwrap${S.ds3dFull ? " full" : ""}"><canvas id="cv3e" aria-label="3D Earth: drag to spin, pinch to zoom"></canvas>
      <div class="zoom3"><button data-zoom3="0.8" aria-label="Zoom in">+</button><button data-zoom3="1.25" aria-label="Zoom out">−</button>${S.ds3dFull ? '<button class="startog" data-full3 aria-pressed="true" aria-label="Exit full screen">✕</button>' : ""}</div>${S.ds3dFull ? `<div class="time3"><input id="t3d" type="range" min="${N.start}" max="${N.end}" step="300000" value="${t}" aria-label="Time" /><span id="t3dl">${clock(t)}</span>${inNight ? '<button class="chip" data-now3>Now</button>' : ""}</div>` : ""}</div>
    ${S.ds3dFull ? "" : `<div class="time3"><input id="t3d" type="range" min="${N.start}" max="${N.end}" step="300000" value="${t}" aria-label="Time" /><span id="t3dl">${clock(t)}</span>${inNight ? '<button class="chip" data-now3>Now</button>' : ""}</div>`}
    ${card}
    ${picker}
    <p class="evfoot">Drag to spin, pinch or use + and − to zoom; the time slider matches the Sky view. Objects you add here or in the Sky view show in both. Behind the globe: stars, the Sun and Moon, your chosen objects and the Milky Way band at their true directions, plus faint dashed lines for the Sun's path over the year (gold) and the Moon's path over the month (pale). Dashed purple = where the ISS passes over for the next orbit and a half from the chosen time. Night side shaded from the Sun's true position, with a soft edge for twilight. Land outlines: Natural Earth (public domain).</p>`;
}
// What the globe's background shows: stars to magnitude 5 (no light pollution in space), the Sun, the Moon,
// and the objects chosen for the 3D sky, all as true directions at time t.
let skyCache = null;
function globeSky(N, t, noStars) {
  const key = t + "|" + (S.ds3dShown ?? [...sel3d()]).join(",") + "|" + !!noStars + "|" + !!STARS + "|" + S.ds3dHi;
  if (skyCache?.key === key) return skyCache.list;
  const A = window.Astronomy,
    tm = A.MakeTime(new Date(t)),
    out = [];
  if (!noStars && STARS)
    for (const st of STARS) {
      if (st.m > 5) continue;
      out.push({
        d: eqjToEcef(st.v, t),
        r: Math.max(0.5, 2.2 - 0.38 * st.m),
        col: st.k > 7000 ? "#dfe8ff" : st.k > 5000 ? "#fff6e6" : "#ffd9b0",
        label: st.m < 1.3 ? st.name : null,
      });
    }
  out.push({ d: eqjToEcef(A.GeoVector("Sun", tm, true), t), r: 8, col: "#ffc857", label: "Sun", big: true });
  out.push({ d: eqjToEcef(A.GeoVector("Moon", tm, true), t), r: 6, col: "#e9d99a", label: "Moon", big: true });
  for (const k of S.ds3dShown ?? sel3d()) {
    const R = N.byKey.get(k);
    if (!R) continue;
    let v = null;
    if (R.kind === "deep") v = A.VectorFromSphere(new A.Spherical(R.o.dec, R.o.ra, 1), tm);
    else if (R.kind === "comet") v = cometAt(R.c, t).vec;
    else if (R.kind === "mw") v = A.VectorFromSphere(new A.Spherical(-29.008, 266.405, 1), tm);
    else if (R.kind === "planet") v = A.GeoVector(R.body, tm, true);
    else if (R.kind === "radiant") v = A.VectorFromSphere(new A.Spherical(R.rad.dec, R.rad.ra, 1), tm);
    if (v)
      out.push({
        d: eqjToEcef(v, t),
        r: (R.kind === "planet" ? 4 : 3.5) + (R.key === S.ds3dHi ? 2 : 0),
        col: R.kind === "mw" ? "#c9a0ff" : R.kind === "planet" ? "#ffd9a0" : R.kind === "radiant" ? "#7fd3ff" : "#ffffff",
        label: shortOf(R),
        big: true,
      });
  }
  skyCache = { key, list: out };
  return out;
}
// Guide lines behind the globe, as true directions at time t: the Milky Way (galactic equator), the Sun's path
// over the year (the ecliptic) and the Moon's path over the next 27.3 days.
let lineVecs = null,
  lineCache = null;
function globeLines(t) {
  const A = window.Astronomy;
  if (!lineVecs) {
    const t0 = A.MakeTime(new Date(t)),
      sun = [],
      moon = [];
    for (let d = 0; d <= 366; d += 2) sun.push(A.GeoVector("Sun", A.MakeTime(new Date(t + d * 864e5)), true));
    for (let h = 0; h <= 27.4 * 24; h += 4) moon.push(A.GeoVector("Moon", A.MakeTime(new Date(t + h * 36e5)), true));
    lineVecs = { at: t, sun, moon, gal: galacticPlane().map(g => A.VectorFromSphere(new A.Spherical(g.dec, g.ra, 1), t0)) };
  }
  if (Math.abs(t - lineVecs.at) > 3 * 864e5) {
    lineVecs = null;
    return globeLines(t);
  }
  if (lineCache?.t === t) return lineCache.list;
  const list = [
    { kind: "band", pts: lineVecs.gal.map(v => eqjToEcef(v, t)), col: "rgba(200,190,255,.16)", w: 34 },
    { kind: "band", pts: lineVecs.gal.map(v => eqjToEcef(v, t)), col: "rgba(210,200,255,.24)", w: 14 },
    { kind: "band", pts: lineVecs.gal.map(v => eqjToEcef(v, t)), col: "rgba(225,215,255,.28)", w: 4 },
    { kind: "path", pts: lineVecs.sun.map(v => eqjToEcef(v, t)), col: "rgba(255,200,87,.35)", w: 1, dash: [4, 5] },
    { kind: "path", pts: lineVecs.moon.map(v => eqjToEcef(v, t)), col: "rgba(233,217,154,.3)", w: 1, dash: [2, 4] },
  ];
  lineCache = { t, list };
  return list;
}
async function startGlobe(N) {
  await Promise.all([loadLand(), loadStars()]);
  const cv = $("cv3e");
  if (!cv) return;
  const want = { day: opt("eImg"), lights: opt("eImg") && opt("eLights"), clouds: opt("eImg") && opt("eClouds") };
  loadTextures(want, S.ds3dT).then(got => got && GLOBE?.draw());
  const state = memoState(() => {
    const t = S.ds3dT;
    return {
      t,
      home: { lat: S.place.lat, lon: S.place.lon },
      sun: subsolar(t),
      track: opt("eTrack") ? issTrack(t - 10 * 60e3, t + 140 * 60e3, 30e3) : null,
      now: issTrack(t, t, 60e3)[0] ?? null,
      sky: globeSky(N, t, !opt("eStars")),
      lines: globeLines(t).filter(L => (L.kind === "band" ? opt("eBand") : opt("ePaths"))),
      sharp: opt("sharp"),
      tex: opt("eImg") ? { day: TEX.day, lights: opt("eLights") ? TEX.lights : null, clouds: opt("eClouds") ? TEX.clouds : null } : null,
    };
  });
  const keep = GLOBE
    ? { lon: GLOBE.lon, lat: GLOBE.lat, zoom: S.ds3dFresh ? 1 : GLOBE.zoom }
    : { lon: S.place.lon, lat: Math.max(-60, Math.min(60, S.place.lat)) };
  S.ds3dFresh = false;
  window.SKYDEBUG3 = {
    get VIEW() {
      return VIEW;
    },
    get GLOBE() {
      return GLOBE;
    },
    posM(m) {
      const R = S.dsNight?.objs.find(R => R.o.m === m);
      return R ? starAltAz(R.o.ra, R.o.dec, S.ds3dT, observer(S.place)) : null;
    },
    get PEAKS() {
      return [...PEAKS.values()];
    },
  };
  fitFull();
  GLOBE = makeGlobe(cv, {
    ...keep,
    state,
    onZoom: z => {
      document.querySelector('[data-zoom3="0.8"]')?.classList.toggle("lit", z > 1.01);
      document.querySelector('[data-zoom3="1.25"]')?.classList.toggle("lit", z < 0.99);
    },
  });
  GLOBE.resize();
}
// Deep sky pictures: DSS2 colour photos (built by the Imagery job), loaded once when the option is on.
let DSS = null;
const DSSIMG = new Map();
function picsAt(N, t, sunAlt) {
  if (!opt("dsImg")) return null;
  if (!DSS) {
    DSS = {};
    fetch("data/dss/index.json?v=1798686318")
      .then(r => r.json())
      .then(j => ((DSS = j), VIEW?.draw()))
      .catch(() => {});
    return null;
  }
  // Fade like the real thing: nothing in daylight, rising through twilight, full in true dark.
  const alpha = Math.max(0, Math.min(1, (-sunAlt - 4) / 12)) * 0.95;
  if (alpha <= 0) return null;
  const obs = observer(S.place),
    out = [];
  for (const R of N.objs) {
    const o = R.o,
      fov = DSS[o.m];
    if (!fov) continue;
    const c = starAltAz(o.ra, o.dec, t, obs);
    if (c.alt < -2) continue;
    // A point half a picture north (along the hour circle) gives both the scale and the angle on screen.
    const nd = Math.min(89.99, o.dec + fov / 2),
      nra = o.dec + fov / 2 > 89.99 ? o.ra + 180 : o.ra,
      n = starAltAz(nra, nd, t, obs);
    let img = DSSIMG.get(o.m);
    if (!img) {
      img = new Image();
      img.onload = () => VIEW?.draw();
      img.src = `data/dss/M${o.m}.jpg?v=1798686318`;
      DSSIMG.set(o.m, img);
    }
    out.push({ img, az: c.az, alt: c.alt, nAz: n.az, nAlt: n.alt, alpha });
  }
  window.SKYDEBUG3 && (window.SKYDEBUG3.PICSN = out.length);
  return out;
}
// Every named peak found around the place, with why it is or isn't labelled, so the labels can be checked.
function peakListHtml() {
  const k = placeKey(),
    list = PEAKS.get(k);
  const ft = F(),
    h = m => (ft ? Math.round(m / 0.3048).toLocaleString() + " ft" : Math.round(m).toLocaleString() + " m"),
    dst = km => (ft ? (km / 1.609).toFixed(1) + " mi" : km.toFixed(1) + " km");
  const cmp = a =>
    ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(a / 22.5) % 16];
  let body;
  if (PEAKLOAD.has(k)) body = '<p class="note">Finding peaks and checking each line of sight…</p>';
  else if (list == null) body = '<p class="note">Couldn\'t load peak names. Tap ↻ at the top to try again.</p>';
  else {
    const shown = new Map((peaksInView(S.place, list, envNow()?.hz) ?? []).map(p => [p.name + p.lat, p]));
    const rows = [...list].filter(p => p.az != null).sort((a, b) => shown.has(b.name + b.lat) - shown.has(a.name + a.lat) || a.km - b.km);
    const nShown = rows.filter(p => shown.has(p.name + p.lat)).length;
    body =
      `<p class="note">${rows.length} named peaks within ${ft ? "19 mi" : "30 km"} · ${nShown} labelled. Sources: OpenStreetMap and USGS. Tap “map” to check a spot.</p>` +
      `<p class="note">OpenStreetMap: ${
        {
          fresh: "just downloaded",
          saved: "saved copy",
          old: "servers busy — using an older saved copy",
          failed: "servers busy and nothing saved yet (USGS names only)",
        }[OSM_STATUS.state] ?? "—"
      }${OSM_STATUS.at && OSM_STATUS.state !== "failed" ? " from " + new Date(OSM_STATUS.at).toLocaleDateString() : ""}${OSM_STATUS.server ? " (" + OSM_STATUS.server + ")" : ""}</p>` +
      '<div class="pkscroll">' +
      rows
        .map(p => {
          const on = shown.has(p.name + p.lat);
          const why = on
            ? shown.get(p.name + p.lat).blocking
              ? "Labelled · forms the skyline"
              : "Labelled · in view"
            : p.vis === false
              ? `Hidden · ground ${dst(p.blockKm)} away rises ${p.blockBy.toFixed(1)}° above it`
              : "Not labelled · well below a farther ridge";
          return `<div class="pkrow${on ? " on" : ""}"><div><b>${esc(p.name)}</b><span>${h(p.ele)}${p.eleFromMap ? " (from terrain)" : ""} · ${dst(p.km)} ${cmp(p.az)} (${Math.round(p.az)}°) · ${p.alt.toFixed(1)}° up</span><span class="why">${why} · ${esc(p.src ?? "")}</span></div><a href="https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=15/${p.lat}/${p.lon}" target="_blank" rel="noopener">map</a></div>`;
        })
        .join("") +
      "</div>";
  }
  return `<details class="pklist"${S.pklOpen ? " open" : ""}><summary>Peaks around here — check the labels</summary>${body}</details>`;
}
function render3dView(N) {
  const sel = sel3d();
  if (!store.get("ds3dInit", false)) {
    // First visit only: start with the Moon, the Milky Way and the Sun (removing everything later is allowed).
    ["moon", "mw", "sun"].forEach(k => sel.add(k));
    save3d();
    store.set("ds3dInit", true);
  }
  S.ds3dShown = shown3d(N);
  const items = S.ds3dShown.map(k => N.byKey.get(k)).filter(Boolean);
  if (!items.find(R => R.key === S.ds3dHi)) S.ds3dHi = items[0]?.key ?? null;
  const inNight = Date.now() >= N.start && Date.now() <= N.end;
  if (S.ds3dT == null || S.ds3dT < N.start || S.ds3dT > N.end) S.ds3dT = inNight ? Date.now() : N.start + (N.end - N.start) / 2;
  const tab = S.ds3dTab ?? "sky";
  const chips = items
    .map(
      R =>
        `<span class="chip3 ${R.key === S.ds3dHi ? "sel" : ""}"><button data-hi3="${R.key}"${S.ds3dAuto?.has(R.key) ? ` title="Added for you: ${esc(S.ds3dAuto.get(R.key).why)}"` : ""}>${esc(longOf(R))}${S.ds3dAuto?.has(R.key) ? ' <small class="autotag">auto</small>' : ""}</button><button class="x" data-rm3="${R.key}" aria-label="Remove ${esc(longOf(R))}">×</button></span>`,
    )
    .join("");
  const q = (S.ds3dQ ?? "").trim().toLowerCase();
  const pool = [
    N.moon,
    N.sun,
    N.mw,
    ...N.planets,
    ...N.radiants,
    ...N.iss.filter(R => R.end >= Date.now()), // every visible pass still to come (next 3 days), not just tonight's
    ...N.comets,
    ...N.objs,
  ];
  const hits = q
    ? pool
        .filter(R => {
          const hay = (
            R.kind === "deep"
              ? [`m${R.o.m}`, `m ${R.o.m}`, R.o.id, ...(R.o.names || []), TYPE[R.o.t], CON[R.o.con]]
              : [
                  longOf(R),
                  R.kind,
                  R.kind === "radiant" ? "meteor shower" : "",
                  R.kind === "planet" ? "planet" : "",
                  R.kind === "iss" ? "iss|space station" : "",
                ]
          )
            .join("|")
            .toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 8)
    : [];
  // Any comet by name or designation, however faint (3+ letters), with its brightness so it's clear what it takes.
  if (q.length >= 3)
    for (const R of findComets(q, S.place, envNow() ?? {}, N, 6))
      if (!hits.some(h => h.key === R.key) && hits.length < 12) {
        if (!N.byKey.has(R.key)) (N.byKey.set(R.key, R), N.comets.push(R), (R._key = "ds:" + R.key));
        hits.push(N.byKey.get(R.key));
      }
  const hi = N.byKey.get(S.ds3dHi);
  const card = `<div id="card3w">${cardHtml(hi)}</div>`;
  // Shared by both tabs: chosen objects (tap to select, × to remove) and a search box to add more.
  const picker = `<div class="chips3">${chips || '<span class="note">Nothing chosen yet. Add objects below or with “+ 3D” in the list.</span>'}</div>
    <input id="s3d" type="search" placeholder="Add: planet, M13, comet, meteor shower, Moon…" value="${esc(S.ds3dQ ?? "")}" autocomplete="off" aria-label="Add an object" />
    <div id="s3dres">${!hits.length && /^(iss|space)/.test(q) ? '<p class="note">No visible ISS passes here in the next 3 days (it has to be sunlit while your sky is dark).</p>' : ""}${hits.map(R => `<button class="dsrow" data-add3="${R.key}"><span><b>${esc(longOf(R))}</b>${R.kind === "comet" ? `<small>mag ${R.mag.toFixed(1)} · ${esc(cometNeeds(R))}</small>` : ""}</span><span class="in3d${sel.has(R.key) ? " on" : ""}">${sel.has(R.key) ? "✓ 3D" : "+ 3D"}</span></button>`).join("")}</div>`;
  $("deepView").innerHTML =
    `<div id="sky3d"><div class="head"><button class="chip icon" data-close3d>‹ Back</button><h2>3D <small class="wiptag">WIP</small></h2>
      <button class="chip icon full3" data-full3 aria-label="Full screen">⛶</button><div class="tools seg"><button data-tab3="sky" aria-pressed="${tab === "sky"}">Sky</button><button data-tab3="earth" aria-pressed="${tab === "earth"}">Earth</button></div></div>
    <div class="bar3">${tab === "sky" ? `<select id="hzmode" class="hzsel" aria-label="Skyline detail"><option value="std"${store.get("hzPrecise", false) ? "" : " selected"}>Skyline: standard</option><option value="precise"${store.get("hzPrecise", false) ? " selected" : ""}>Skyline: precise</option></select>` : "<span></span>"}${optionsHtml(tab)}</div>
    ${
      tab === "earth"
        ? earthHtml(N, inNight, picker)
        : `<div class="cvwrap${S.ds3dFull ? " full" : ""}"><canvas id="cv3d" aria-label="3D sky view: drag to look around, pinch to zoom, tap an object to select it"></canvas>
      <div class="zoom3"><button data-zoom3="0.8" aria-label="Zoom in">+</button><button data-zoom3="1.25" aria-label="Zoom out">−</button><button class="startog" data-stars3 aria-pressed="${store.get("ds3dStars", true)}" aria-label="Show stars">★</button><button class="startog" data-detail3 aria-pressed="${store.get("ds3dDetail", false)}" aria-label="Detailed mode: peak names and bearings">⛰</button><button class="startog" data-compass3 aria-pressed="${COMPASS.on}" aria-label="Compass: point your phone at the sky">🧭</button>${S.ds3dFull ? '<button class="startog" data-full3 aria-pressed="true" aria-label="Exit full screen">✕</button>' : ""}</div>${S.ds3dFull ? `<div class="time3"><input id="t3d" type="range" min="${N.start}" max="${N.end}" step="300000" value="${S.ds3dT}" aria-label="Time" /><span id="t3dl">${clock(S.ds3dT)}</span>${inNight ? '<button class="chip" data-now3>Now</button>' : ""}</div>` : ""}</div>
    ${S.ds3dFull ? "" : `<div class="time3"><input id="t3d" type="range" min="${N.start}" max="${N.end}" step="300000" value="${S.ds3dT}" aria-label="Time" /><span id="t3dl">${clock(S.ds3dT)}</span>${inNight ? '<button class="chip" data-now3>Now</button>' : ""}</div>`}
    ${card}
    ${store.get("ds3dDetail", false) ? `<div id="pklw">${peakListHtml()}</div>` : ""}
    ${S.hzLoading ? '<p class="note"><b>Loading the precise skyline…</b> (about 8–12 MB the first time at this place, then saved)</p>' : ""}
    ${picker}
    <p class="evfoot">Precise skyline: about 15 m terrain detail to 5 km, 30 m to 30 km and distant ranges to 80 km, checked three times per degree; Standard: about 60–120 m to 30 km. The choice applies everywhere a skyline is used. Drag to look around, pinch or use + and − to zoom, slide the time, tap an object to select it. <span id="peaknote"></span> Your real skyline is in green; the faint dashed line is the true level horizon (0°). ⛰ turns on detailed mode: named peaks (from OpenStreetMap, placed by their real elevation and distance), bearings every 10° and altitude labels. Stars (★ to hide) are the ones you could actually see at that time from here: fainter ones are left out for light pollution, moonlight, twilight and haze. Positions are computed for this place; the ISS shows only during its passes. Stars: Yale Bright Star Catalogue.</p>`
    }</div>`;
  if (tab === "earth") return startGlobe(N);
  if (tab !== "sky") return;
  if (!STARS && opt("stars")) loadStars().then(() => VIEW?.draw());
  if (!CONS && opt("cons")) loadCons().then(() => VIEW?.draw());
  if (!FAINT && opt("faint")) loadFaint().then(() => ((starCache = null), VIEW?.draw()));
  if (store.get("ds3dDetail", false) && !PEAKS.has(placeKey()) && !PEAKLOAD.has(placeKey())) {
    const k = placeKey();
    PEAKLOAD.add(k);
    loadPeaks(S.place)
      .then(async list => {
        if (!list) return list;
        const h0 = envNow()?.hz?.h0; // missing → sightPeaks uses the ground under the place
        try {
          return await sightPeaks(S.place, h0, list);
        } catch {
          return list.filter(x => isFinite(x.ele)); // tiles failed: fall back to map heights only
        }
      })
      .then(list => {
        PEAKLOAD.delete(k);
        PEAKS.set(k, list);
        const w = $("pklw");
        if (w) w.innerHTML = peakListHtml();
        VIEW?.draw();
        if (list == null) setTimeout(() => PEAKS.get(k) === null && (PEAKS.delete(k), S.deep && S.ds3dView && renderDeep()), 30000); // one quiet retry
      });
  }
  const cv = $("cv3d"),
    obs = observer(S.place),
    A = window.Astronomy;
  const state = memoState(() => {
    const t = S.ds3dT,
      eq = A.Equator("Sun", A.MakeTime(new Date(t)), obs, true, true),
      sunH = A.Horizon(A.MakeTime(new Date(t)), obs, eq.ra, eq.dec, "normal"),
      sunAlt = sunH.altitude;
    // Distance haze for the ridge layers, from the forecast aerosol (AOD) at that hour: clear air (~0.05) shows a
    // little, an ordinary day (~0.15) about two thirds, hazy (0.25+) the full 40%. Unknown → ordinary.
    let light = null;
    if (opt("ridges") && opt("distHaze")) {
      const env = envNow(),
        aod = (env && aodAt(env, t)) ?? 0.15;
      light = { haze: 0.4 * Math.max(0.25, Math.min(1, aod / 0.25)) };
    }
    const its = [...(S.ds3dShown ?? sel3d())]
      .map(k => N.byKey.get(k))
      .filter(Boolean)
      .map(R => ({
        key: R.key,
        kind: R.kind,
        short: shortOf(R),
        pos: posOf(R, t),
        path: R.path ?? cachedPath(N, R), // every tracked object: the highlighted one gets arrows, the rest a faint dotted line
      }));
    const band = opt("band") ? galacticPlane().map(g => starAltAz(g.ra, g.dec, t, obs)) : null,
      cons = opt("cons") ? consAt(t) : null;
    const eqgrid = opt("eqGrid") ? eqGridAt(t, obs) : null;
    const stars = opt("stars") ? starsAt(N, t) : null,
      detail = opt("detail"),
      peaks = detail ? peaksInView(S.place, PEAKS.get(placeKey()), envNow()?.hz) : null,
      peakStatus = !detail
        ? ""
        : PEAKLOAD.has(placeKey())
          ? "Finding peak names…"
          : PEAKS.get(placeKey()) === null
            ? "Peak names couldn't load — retrying soon (or tap ↻)"
            : PEAKS.has(placeKey())
              ? `${peaks.length} named peak${peaks.length === 1 ? "" : "s"} in view${opt("peakNames") ? "" : " · tap ▲ for names"}`
              : "";
    return {
      items: its,
      hi: S.ds3dHi,
      t,
      hz: envNow()?.hz ?? null,
      sunAlt,
      band,
      eqgrid,
      stars,
      starLm: starCache?.lm,
      detail,
      peaks,
      peakStatus,
      cons,
      binoc: opt("faint"),
      pics: picsAt(N, t, sunAlt),
      layers: opt("ridges"),
      light,
      peakNames: opt("peakNames"),
      compass: COMPASS.on ? COMPASS.note : "",
    };
  });
  const keep = VIEW ? { az: VIEW.az, alt: VIEW.alt, fov: S.ds3dFresh ? NATURAL_FOV : VIEW.fov, peakSel: VIEW.peakSel } : {};
  S.ds3dFresh = false;
  window.SKYDEBUG3 = {
    posM(m) {
      const R = S.dsNight?.objs.find(R => R.o.m === m);
      return R ? starAltAz(R.o.ra, R.o.dec, S.ds3dT, observer(S.place)) : null;
    },

    get VIEW() {
      return VIEW;
    },
    get GLOBE() {
      return GLOBE;
    },
    get PEAKS() {
      return [...PEAKS.values()];
    },
  };
  fitFull();
  VIEW = makeView(cv, { ...keep, inset: S.ds3dFull ? 64 : 0, state, onZoom: zoomUi, onPick: k => ((S.ds3dHi = k), renderDeep()) });
  if ((S.ds3dJump || keep.az == null) && hi) {
    S.ds3dJump = false;
    const p = posOf(hi, S.ds3dT) ?? hi.best ?? hi.peakPt;
    if (p) VIEW.lookAt(p.az, p.alt);
  }
  VIEW.resize();
}
document.addEventListener("input", e => {
  if (e.target.id === "t3d") {
    S.ds3dT = +e.target.value;
    $("t3dl").textContent = clock(S.ds3dT);
    VIEW?.draw();
    if (S.ds3dTab === "earth") GLOBE?.draw();
    const cw = $("card3w"),
      ce = $("card3e");
    if (cw) cw.innerHTML = cardHtml(S.dsNight?.byKey.get(S.ds3dHi));
    if (ce && S.dsNight) ce.innerHTML = earthCard(S.dsNight);
  }
  if (e.target.id === "s3d") {
    S.ds3dQ = e.target.value;
    const pos = e.target.selectionStart;
    renderDeep().then(() => {
      const el = $("s3d");
      if (el) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    });
  }
});
document.addEventListener(
  "toggle",
  e => {
    if (e.target.classList?.contains("opt3")) S.optOpen = e.target.open;
  },
  true,
);
document.addEventListener("change", e => {
  if (e.target.dataset?.opt3) {
    setOpt(e.target.dataset.opt3, e.target.checked);
    starCache = null;
    skyCache = null;
    renderDeep();
    return;
  }
  if (e.target.id === "hzmode") {
    store.set("hzPrecise", e.target.value === "precise");
    S.hzLoading = true;
    renderDeep();
    computeRatings(); // rebuilds the terrain (and every rating that uses it); "ratings-ready" redraws
    return;
  }
  // (The card already follows the slider live; no full redraw on release, so the page doesn't jump.)
});
document.addEventListener("click", e => {
  const g = (sel, fn) => {
    const b = e.target.closest(sel);
    if (b) fn(b);
    return !!b;
  };
  if (g("[data-hi3]", b => ((S.ds3dHi = b.dataset.hi3), (S.ds3dJump = true), renderDeep()))) return;
  if (g("[data-rm3]", b => (dismissAuto(b.dataset.rm3), toggle3d(b.dataset.rm3, false), renderDeep()))) return;
  if (
    g("[data-add3]", b => {
      toggle3d(b.dataset.add3);
      if (sel3d().has(b.dataset.add3)) ((S.ds3dHi = b.dataset.add3), (S.ds3dJump = true));
      renderDeep();
    })
  )
    return;
  if (g("[data-tab3]", b => ((S.ds3dTab = b.dataset.tab3), (S.ds3dFresh = true), renderDeep()))) return;
  if (g("[data-zoom3]", b => (S.ds3dTab === "earth" ? GLOBE?.zoomBy(+b.dataset.zoom3) : VIEW?.zoom(+b.dataset.zoom3)))) return;
  if (g("[data-maginfo]", () => ((S.magInfo = !S.magInfo), renderDeep()))) return;
  if (g("[data-stars3]", () => (store.set("ds3dStars", !store.get("ds3dStars", true)), renderDeep()))) return;
  if (g("[data-compass3]", () => setCompass(!COMPASS.on))) return;
  if (g("[data-full3]", () => setFull(!S.ds3dFull))) return;
  if (g("[data-detail3]", () => (store.set("ds3dDetail", !store.get("ds3dDetail", false)), renderDeep()))) return;
  g("[data-now3]", () => ((S.ds3dT = Date.now()), renderDeep()));
});
document.addEventListener(
  "toggle",
  e => {
    if (e.target.classList?.contains("pklist")) S.pklOpen = e.target.open;
  },
  true,
);
// Full screen: the map fills the screen (and the browser's own bars hide where the phone allows it). The page's root
// goes full screen, not the map itself, so re-drawing the view doesn't drop out of it.
// Full screen on a page the app has CSS-zoomed (big touch screens): a fixed box measured in CSS pixels comes out
// zoom× too big, pushing the globe's centre off the screen. Size the box to exactly the visible screen instead.
function fitFull() {
  const w = document.querySelector(".cvwrap.full");
  if (!w) return;
  const z = parseFloat(document.documentElement.style.zoom) || 1,
    vv = window.visualViewport;
  const vw = Math.min(innerWidth, vv?.width ?? innerWidth),
    vh = Math.min(innerHeight, vv?.height ?? innerHeight);
  Object.assign(w.style, { left: "0px", top: "0px", right: "auto", bottom: "auto", width: vw / z + "px", height: vh / z + "px" });
}
// Low performance mode: a class on the page that the 3D views read.
document.documentElement.classList.toggle("lowperf", !!store.get("lowPerf", false));
document.addEventListener("change", e => {
  if (!e.target.matches?.("[data-lowperf]")) return;
  store.set("lowPerf", e.target.checked);
  document.documentElement.classList.toggle("lowperf", e.target.checked);
  GLOBE?.resize();
  VIEW?.resize();
});
function setFull(on) {
  S.ds3dFull = on;
  document.body.classList.toggle("full3", on);
  try {
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: "hide" })?.catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {});
  } catch {}
  renderDeep();
}
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && S.ds3dFull) setFull(false); // back gesture / system exit
});
// The app's refresh button also retries peak names that failed to load.
document.addEventListener("click", e => {
  if (!e.target.closest("#refreshBtn")) return;
  for (const [k, v] of PEAKS) if (v === null) PEAKS.delete(k);
  if (S.deep && S.ds3dView) renderDeep();
});
// After the other resize handlers (the app may change the page zoom on a resize), so the sizes are current.
const onResize3 = () =>
  requestAnimationFrame(() => {
    fitFull();
    S.ds3dTab === "earth" ? GLOBE?.resize() : VIEW?.resize();
  });
window.addEventListener("resize", onResize3);
window.visualViewport?.addEventListener("resize", () => S.ds3dFull && onResize3());

// ---------- ISS and comets ----------
// "Tonight 6:42 PM" / "Tomorrow …" / "Fri …", in the place's time zone.
const dayClock = ms => {
  const key = t => fmt(t, { year: "numeric", month: "numeric", day: "numeric" }),
    d = key(ms);
  const word = d === key(Date.now()) ? "Tonight" : d === key(Date.now() + 864e5) ? "Tomorrow" : fmt(ms, { weekday: "short" });
  return `${word} ${clock(ms)}`;
};
const passKind = R => (R.peakPt.alt >= 40 ? "High pass" : R.peakPt.alt >= 25 ? "Medium" : "Low");
// Moon, planets, Sun, Milky Way core and meteor radiants: tap ▾ for the path and times.
function bodiesHtml(N) {
  const env = envNow() ?? {},
    now = Date.now();
  const row = R => {
    const p = R.posAt(now),
      hz = terrainAt(env, p.az),
      sub =
        p.alt <= 0 ? "below the horizon now" : `now ${Math.round(p.alt)}° ${compassOf(p.az)}${p.alt < hz ? " · behind your skyline" : ""}`;
    return itemHtml(R, esc(R.pathName), esc(sub), "");
  };
  return `<h3 class="sub">Moon, planets and more</h3>${[N.moon, ...N.planets, N.mw, ...N.radiants, N.sun].map(row).join("")}`;
}
function issHtml(N) {
  const age = issAge();
  if (!S.dsOrb?.iss)
    return `<h3 class="sub">ISS passes</h3><p class="note">ISS orbit data hasn't downloaded yet; it updates once a day.</p>`;
  const stale =
    age > 4 ? `<p class="note">The ISS orbit data is ${Math.round(age)} days old, so times may be off by a few minutes.</p>` : "";
  const rows = N.iss
    .map(R =>
      itemHtml(
        R,
        dayClock(R.start),
        `${compassOf(R.startPt.az)} → ${compassOf(R.endPt.az)} · ${Math.max(1, Math.round((R.end - R.start) / 60e3))} min · max ${Math.round(R.peakPt.alt)}°`,
        passKind(R),
      ),
    )
    .join("");
  return `<h3 class="sub">ISS passes <small>next 3 days</small></h3>${stale}${rows || '<p class="note">No visible ISS passes here in the next 3 days (it has to be sunlit while your sky is dark).</p>'}`;
}
function cometsHtml(N) {
  if (!S.dsOrb?.comets) return `<h3 class="sub">Comets</h3><p class="note">Comet data hasn't downloaded yet; it updates once a day.</p>`;
  const rows = N.comets
    .map(R =>
      itemHtml(
        R,
        esc(R.c.name),
        `in ${esc(R.con)} · ${R.best ? `best ${clock(R.best.ms)}, ${Math.round(R.best.alt)}° ${compassOf(R.best.az)} · ${cometNeeds(R)}` : "not up in a dark sky tonight"}`,
        `mag ${R.mag.toFixed(1)}<small class="unc">uncertain</small>`,
      ),
    )
    .join("");
  return `<h3 class="sub">Comets <small>brighter than mag 12 · the 3D search finds any comet</small></h3>${rows || '<p class="note">No comets are predicted brighter than magnitude 12 tonight.</p>'}`;
}
function orbitBody(R) {
  const T = [],
    tile = (k, v, sub) => T.push(`<div class="fact"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ""}</div>`);
  let title, sub, about, foot;
  if (R.kind === "iss") {
    title = `ISS · ${dayClock(R.start)}`;
    sub = "International Space Station";
    tile("Appears", clock(R.start), `${compassOf(R.startPt.az)}, ${Math.round(R.startPt.alt)}° high`);
    tile("Highest", `${Math.round(R.peakPt.alt)}°`, `at ${clock(R.peakPt.ms)}, ${compassOf(R.peakPt.az)}`);
    tile(
      "Disappears",
      clock(R.end),
      `${compassOf(R.endPt.az)}, ${Math.round(R.endPt.alt)}° high${R.fades ? " (fades into Earth's shadow)" : ""}`,
    );
    tile(
      "Clouds",
      R.clear == null ? "--" : pct(1 - R.clear),
      R.src === "forecast" ? "forecast at the highest point" : R.src === "typical" ? "typical year" : "no data yet",
    );
    about = [
      ["Visible", `${Math.max(1, Math.round((R.end - R.start) / 60e3))} min while sunlit, at least 10° up, sun 6°+ below the horizon`],
      ["Distance at highest", `${Math.round(R.peakPt.km).toLocaleString()} km`],
      ["Orbit data", `CelesTrak, ${S.dsOrb?.iss ? `${issAge().toFixed(1)} days old` : "not loaded"}`],
    ];
    foot =
      "Times are good to about a minute for a few days ahead; the station sometimes boosts its orbit, which the daily data update catches.";
  } else {
    title = R.c.name;
    sub = `Comet in ${R.con}`;
    tile("Brightness", `mag ${R.mag.toFixed(1)}`, "uncertain: comets often differ from forecasts");
    tile(
      "Best time",
      R.best ? clock(R.best.ms) : "--",
      R.best ? `${Math.round(R.best.alt)}° high, ${compassOf(R.best.az)}` : "not up in a dark sky tonight",
    );
    tile(
      "Highest",
      R.peakPt ? `${Math.round(R.peakPt.alt)}°` : "--",
      R.peakPt ? `at ${clock(R.peakPt.ms)}, ${compassOf(R.peakPt.az)}` : "below your skyline tonight",
    );
    tile("You'll need", cometNeeds(R), R.best ? `faintest stars mag ${R.best.lm.toFixed(1)} at best time` : "");
    about = [
      ["Distance from Earth", `${R.delta.toFixed(2)} AU (${Math.round(R.delta * 149.6)} million km)`],
      ["Distance from the sun", `${R.r.toFixed(2)} AU`],
      [
        "Closest to the sun",
        `${new Date(R.c.T).toLocaleDateString([], { month: "numeric", day: "numeric", year: "numeric" })} at ${R.c.q.toFixed(2)} AU`,
      ],
      ["Orbit data", "Minor Planet Center, updated daily"],
    ];
    foot =
      "Position is computed from the orbit and is reliable; the brightness uses the standard comet formula, which is often off by a magnitude or more.";
  }
  const sky = envNow()?.hz
    ? skylineSvg(R, envNow().hz)
    : '<p class="note">The skyline appears once the terrain for this place has loaded.</p>';
  return `<p class="note">${esc(sub)}</p>
    <div class="facts mini evtiles">${T.join("")}</div>
    <h3 class="sub">Path</h3>${sky}${envNow()?.hz ? '<p class="tsread sk" aria-live="polite">Drag along the path to check any time.</p>' : ""}
    ${timesHtml(R)}
    <h3 class="sub">About</h3><div class="dssteps">${about.map(([k, v]) => `<div class="dsstep"><span>${k}</span><b>${v}</b></div>`).join("")}</div>
    <p class="evfoot">${foot}</p>`;
}
// Magnitude explained, with familiar objects for scale and this object marked.
function magInfoHtml(o) {
  const ref = [
    [-26.7, "The Sun"],
    [-12.7, "Full moon"],
    [-4.6, "Venus at its brightest"],
    [-1.5, "Sirius, the brightest star"],
    [2.0, "Polaris, the North Star"],
    [4.0, "Faintest stars in a city or suburb on a moonlit night"],
    [6.5, "Faintest stars from a very dark site"],
  ];
  const rows = [...ref, [o.mag, `This object (${label(o)})`, true]]
    .sort((a, b) => a[0] - b[0])
    .map(
      ([m, t, me]) =>
        `<span class="${me ? "here" : ""}">${m > 0 ? "+" : ""}${m.toFixed(1)}</span><span class="${me ? "here" : ""}">${esc(t)}</span>`,
    )
    .join("");
  return `<div class="lpinfo"><p>Magnitude is how bright something looks. The scale runs backwards: lower numbers are brighter, and negative numbers are very bright. Each step of 1 is about 2.5× dimmer; 5 steps is exactly 100× dimmer.</p><div class="lpscale">${rows}</div><p class="dim">For nebulae and galaxies this is the total light; spread over a large area, it looks fainter than a star of the same number (see Why this chance).</p></div>`;
}
// The Times section (heading with the clock/graph switch, then the clock or graph and the times list).
function timesHtml(R) {
  const g = store.get("tview", "clock") === "graph";
  return `<h3 class="sub tvhead${g ? " graph" : ""}">${R.kind === "iss" ? "Times that day" : "Times tonight"}<button class="tvbtn" data-tview type="button" aria-label="Switch between clock and graph" title="Clock / graph"><svg class="ic-graph" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M6 16c3-8 6-10 8-10s3 4 6 10"/></svg><svg class="ic-clock" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></button></h3>${timesClock(R)}`;
}
// Details for the Moon, Sun, planets, Milky Way core and meteor radiants: where it is now, its path and its times.
function bodyBody(R) {
  const N = night();
  R.path ??= cachedPath(N, R);
  const env = envNow() ?? {};
  if (!R.peakPt && R.path) {
    const up = R.path.filter(q => q.alt > terrainAt(env, q.az));
    R.peakPt = up.length ? up.reduce((m, q) => (q.alt > m.alt ? q : m)) : null;
  }
  const nw = R.posAt(Date.now()),
    hz = terrainAt(env, nw.az);
  const where =
    nw.alt <= 0
      ? "Below the horizon now"
      : `Now ${Math.round(nw.alt)}° high, ${Math.round(nw.az)}° ${compassOf(nw.az)}${nw.alt < hz ? `, behind your skyline (ridge ${Math.round(hz)}°)` : ""}`;
  const what = {
    moon: "Earth's moon",
    sun: "The Sun",
    mw: "Center of the Milky Way, in Sagittarius",
    radiant: "Meteor shower radiant (where the meteors seem to come from)",
    planet: "Planet",
  }[R.kind];
  const sky = env.hz ? skylineSvg(R, env.hz) : '<p class="note">The skyline appears once the terrain for this place has loaded.</p>';
  return `<p class="note">${esc(what ?? R.pathName)} · ${where}.</p>${R.kind === "sun" ? '<p class="note flag">Never look at the Sun directly or through a camera or binoculars without a proper solar filter.</p>' : ""}
    <h3 class="sub">Path tonight</h3>${sky}${envNow()?.hz ? '<p class="tsread sk" aria-live="polite">Drag along the path to check any time.</p>' : ""}
    ${timesHtml(R)}`;
}
// The clock and graph run noon to noon: tonight's, or for an ISS pass on a later night, that night's.
function tcStart(R) {
  const base = midnightOf(today()) + 12 * HOUR;
  return R.kind === "iss" ? base + Math.floor((R.start - base) / (24 * HOUR)) * 24 * HOUR : base;
}
// Times tonight: a round 24-hour clock (midnight at the top, like north on the round skyline) with daylight,
// twilight and full dark around the edge, and when the object is up inside: gray while it's still behind your
// skyline, gold once it's over it. Worked out every 4 minutes from noon to noon for this place and its skyline.
function timesClock(R) {
  const A = window.Astronomy;
  if (!A || (!R.rad && !R.posAt)) return "";
  const env = envNow() ?? {},
    obs = observer(S.place),
    iss = R.kind === "iss",
    t0 = tcStart(R),
    STEP = iss ? 20e3 : 4 * 60e3, // an ISS pass lasts minutes, so it's sampled every 20 s
    n = (24 * HOUR) / STEP;
  const sunAlt = ms =>
    A.Horizon(
      A.MakeTime(new Date(ms)),
      obs,
      ...(() => {
        const e = A.Equator(A.Body.Sun, A.MakeTime(new Date(ms)), obs, true, true);
        return [e.ra, e.dec];
      })(),
      "normal",
    ).altitude;
  // Worked out once per object, day, place and skyline; redraws (the now line) reuse it.
  const ck = [t0, S.place.lat, S.place.lon, S.place.eye, !!env.hz].join("|");
  if (R._tcKey !== ck) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const ms = t0 + i * STEP,
        a = posOf(R, ms) ?? { alt: -90, az: 0 }, // ISS: only its visible pass counts
        hz = terrainAt(env, a.az),
        sun = sunAlt(ms);
      pts.push({ ms, alt: a.alt, az: a.az, hz, sun, up: a.alt > 0, over: a.alt > hz, dark: sun < -18, day: sun > -0.83 });
    }
    R._tcPts = pts;
    R._tcKey = ck;
  }
  const pts = R._tcPts;
  // Moment a state flips between two samples, by straight-line interpolation of the two heights.
  const cross = (p, q, f) => {
    const a = f(p),
      b = f(q);
    return p.ms + (q.ms - p.ms) * (a / (a - b || 1));
  };
  const ev = [];
  if (iss) {
    // The pass starts and ends where it becomes visible (sunlit, 10°+ up, over the skyline), not at the horizon.
    ev.push({ k: "appear", ms: R.start, az: R.startPt.az }, { k: "vanish", ms: R.end, az: R.endPt.az });
  } else
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        q = pts[i];
      if (p.up !== q.up) ev.push({ k: q.up ? "rise" : "set", ms: cross(p, q, x => x.alt), az: q.az });
      if (p.over !== q.over) ev.push({ k: q.over ? "clear" : "drop", ms: cross(p, q, x => x.alt - x.hz), az: q.az, hz: q.hz });
    }
  const hi = iss ? { ...R.peakPt } : pts.reduce((m, x) => (x.alt > m.alt ? x : m), pts[0]);
  const needDark = !iss && R.kind !== "sun",
    runLabel = iss ? "Visible pass" : R.kind === "sun" ? "Over your skyline" : "In view, full dark";
  const flip = want => {
    const i = pts.findIndex((x, j) => j && x.dark === want && pts[j - 1].dark !== want);
    return i > 0 ? { ms: cross(pts[i - 1], pts[i], x => x.sun + 18) } : null;
  };
  const dusk = flip(true),
    dawn = flip(false);
  // In view in full dark: the longest run that is over the skyline while the sky is fully dark.
  let run = null,
    cur = null;
  for (const x of pts) {
    if (x.over && (x.dark || !needDark)) {
      cur ??= { a: x.ms, b: x.ms };
      cur.b = x.ms;
      if (!run || cur.b - cur.a > run.b - run.a) run = { ...cur };
    } else cur = null;
  }
  // Snap the run's ends to the exact crossing times instead of the 4-minute samples.
  if (iss && run) run = { a: R.start, b: R.end };
  else if (run) {
    const near = (ms, dir) =>
      [...ev.filter(e => e.k === (dir < 0 ? "clear" : "drop")), dir < 0 ? dusk : dawn]
        .filter(e => e && (dir < 0 ? e.ms <= ms && e.ms > ms - STEP : e.ms >= ms && e.ms < ms + STEP))
        .reduce((m, e) => (m == null || (dir < 0 ? e.ms > m : e.ms < m) ? e.ms : m), null);
    run.a = near(run.a, -1) ?? run.a;
    run.b = near(run.b, +1) ?? run.b;
  }
  // Drawing.
  const C = 150,
    ang = ms => ((((ms - midnightOf(today())) / HOUR) % 24) / 24) * 2 * Math.PI,
    P = (ms, r) => [C + r * Math.sin(ang(ms)), C - r * Math.cos(ang(ms))],
    f = v => v.toFixed(1);
  const band = (a, b, r1, r2, fill) => {
    const span = b - a,
      large = span > 12 * HOUR ? 1 : 0,
      [x1, y1] = P(a, r2),
      [x2, y2] = P(b, r2),
      [x3, y3] = P(b, r1),
      [x4, y4] = P(a, r1);
    return `<path d="M${f(x1)} ${f(y1)}A${r2} ${r2} 0 ${large} 1 ${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}A${r1} ${r1} 0 ${large} 0 ${f(x4)} ${f(y4)}Z" fill="${fill}"/>`;
  };
  const line = (a, b, r, col, w) => {
    const large = b - a > 12 * HOUR ? 1 : 0,
      [x1, y1] = P(a, r),
      [x2, y2] = P(b, r);
    return `<path d="M${f(x1)} ${f(y1)}A${r} ${r} 0 ${large} 1 ${f(x2)} ${f(y2)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  // Runs of the same state, drawn as one piece each.
  const runs = (key, val) => {
    const out = [];
    let st = null;
    for (const x of pts) {
      const v = key(x);
      if (v === val) st ??= x.ms;
      else if (st != null) (out.push([st, x.ms]), (st = null));
    }
    if (st != null) out.push([st, pts[pts.length - 1].ms]);
    return out;
  };
  let g = "";
  const skyState = x => (x.day ? "day" : x.dark ? "dark" : "tw");
  for (const [a, b] of runs(skyState, "day")) g += band(a, b, 96, 128, "#5A7FA8");
  for (const [a, b] of runs(skyState, "tw")) g += band(a, b, 96, 128, "#2E4A6E");
  for (const [a, b] of runs(skyState, "dark")) g += band(a, b, 96, 128, "#0C1320");
  g += `<circle cx="${C}" cy="${C}" r="128" fill="none" stroke="#2E3B4B"/><circle cx="${C}" cy="${C}" r="96" fill="none" stroke="#2E3B4B"/>`;
  for (let h = 0; h < 24; h++) {
    const ms = midnightOf(today()) + h * HOUR,
      [a, b] = P(ms, 128),
      [c, d] = P(ms, h % 3 ? 123 : 118);
    g += `<line x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}" stroke="#6B7A8C"/>`;
  }
  const LAB = { 0: "12a", 3: "3a", 6: "6a", 9: "9a", 12: "12p", 15: "3p", 18: "6p", 21: "9p" };
  for (const h in LAB) {
    const [x, y] = P(midnightOf(today()) + h * HOUR, 140);
    g += `<text x="${f(x)}" y="${f(y + 4)}" text-anchor="middle" font-size="11" fill="#9AA8B8">${LAB[h]}</text>`;
  }
  const upBehind = runs(x => x.up && !x.over, true),
    over = runs(x => x.over, true);
  for (const [a, b] of upBehind) g += line(a, b, 82, "#6B7A8C", 6);
  for (const [a, b] of over) g += line(a, b, 82, "#E9D99A", 8);
  const dot = (ms, col) => {
    const [x, y] = P(ms, 82);
    return `<circle cx="${f(x)}" cy="${f(y)}" r="5" fill="${col}" stroke="#1B2633" stroke-width="2"/>`;
  };
  for (const e of ev) g += dot(e.ms, ["clear", "drop", "appear", "vanish"].includes(e.k) ? "#E9D99A" : "#9AA8B8");
  if (hi.alt > 0) {
    const [x, y] = P(hi.ms, 82);
    g += `<circle cx="${f(x)}" cy="${f(y)}" r="8" fill="none" stroke="#F0997B" stroke-width="2"/>`;
  }
  const now = Date.now();
  if (now >= t0 && now <= t0 + 24 * HOUR) {
    const [a, b] = P(now, 128),
      [c, d] = P(now, 70),
      [tx, ty] = P(now, 61);
    g += `<line x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}" stroke="#E8EDF3" stroke-width="1.5"/><text x="${f(tx)}" y="${f(ty + 4)}" text-anchor="middle" font-size="11" fill="#E8EDF3">now</text>`;
  }
  const hm = ms => {
    const m = Math.round(ms / 60e3);
    return `${Math.floor(m / 60)} h ${m % 60} min`;
  };
  const mid = run
    ? `<text x="${C}" y="${C - 14}" text-anchor="middle" font-size="12" fill="#9AA8B8">${runLabel}</text><text x="${C}" y="${C + 6}" text-anchor="middle" font-size="17" font-weight="500" fill="#E9D99A">${clock(run.a)} – ${clock(run.b)}</text><text x="${C}" y="${C + 26}" text-anchor="middle" font-size="12" fill="#9AA8B8">${hm(run.b - run.a)} · peak ${Math.round(hi.alt)}°</text>`
    : `<text x="${C}" y="${C - 4}" text-anchor="middle" font-size="13" fill="#9AA8B8">Not over your skyline</text><text x="${C}" y="${C + 14}" text-anchor="middle" font-size="13" fill="#9AA8B8">${needDark ? "in full dark tonight" : "today"}</text>`;
  const svg = `<svg class="tclock" viewBox="0 0 300 300" role="img" aria-label="24-hour clock of when ${esc(R.pathName || "this object")} is up tonight">${g}${mid}</svg>`;
  const legend = `<div class="tclegend"><span><i style="background:#5A7FA8"></i>Day</span><span><i style="background:#2E4A6E"></i>Twilight</span><span><i style="background:#0C1320;border:1px solid #2E3B4B"></i>Full dark</span><span><i class="bar" style="background:#6B7A8C"></i>Up, behind ridge</span><span><i class="bar" style="background:#E9D99A"></i>Over skyline</span></div>`;
  // Exact times, in clock order from noon.
  const rows = [];
  const NAMES = {
    appear: "Appears",
    vanish: "Disappears",
    rise: "Rises (horizon)",
    clear: "Clears your skyline",
    drop: "Drops behind skyline",
    set: "Sets (horizon)",
  };
  const all = [...ev.map(e => ({ ...e, name: NAMES[e.k] }))];
  if (dusk) all.push({ ms: dusk.ms, name: "Full dark starts" });
  if (dawn) all.push({ ms: dawn.ms, name: "Full dark ends" });
  if (hi.alt > 0) all.push({ ms: hi.ms, name: "Highest", az: hi.az, alt: hi.alt });
  all.sort((a, b) => a.ms - b.ms);
  for (const e of all) {
    const extra =
      e.name === "Highest"
        ? `${Math.round(e.alt)}° ${compassOf(e.az)}`
        : e.k === "clear"
          ? `${Math.round(e.hz)}° ridge, ${compassOf(e.az)}`
          : e.az != null
            ? compassOf(e.az)
            : "";
    const gold = ["clear", "drop", "appear", "vanish"].includes(e.k);
    rows.push(
      `<div class="tcrow"><span>${e.name}</span><b${gold ? ' class="gold"' : ""}>${clock(e.ms)}${extra ? ` · ${extra}` : ""}</b></div>`,
    );
  }
  if (!ev.length)
    rows.push(`<div class="tcrow"><span>${hi.alt > 0 ? "Up all day and night (never sets here)" : "Never rises here"}</span><b></b></div>`);
  // Height-over-time graph (the other view): noon to noon, same sky shading and colors as the clock.
  const GL = 6,
    GR = 300,
    GT = 30,
    GB = 136,
    gx = ms => GL + ((ms - t0) / (24 * HOUR)) * (GR - GL),
    gy = a => GB - ((Math.max(a, -5) + 5) / 95) * (GB - GT);
  let G = "";
  for (const [st, col] of [
    ["day", "#5A7FA8"],
    ["tw", "#2E4A6E"],
    ["dark", "#0C1320"],
  ])
    for (const [a, b] of runs(skyState, st))
      G += `<rect x="${f(gx(a))}" y="${GT}" width="${f(gx(b) - gx(a))}" height="${GB - GT}" fill="${col}"/>`;
  for (const a of [30, 60, 90])
    G += `<line x1="${GL}" x2="${GR}" y1="${f(gy(a))}" y2="${f(gy(a))}" stroke="#fff" stroke-opacity=".08"/><text x="${GR + 4}" y="${f(gy(a) + 4)}" font-size="11" fill="#9AA8B8">${a}°</text>`;
  G += `<line x1="${GL}" x2="${GR}" y1="${f(gy(0))}" y2="${f(gy(0))}" stroke="#fff" stroke-opacity=".2"/>`;
  G += `<path d="${pts.map((x, i) => (i ? "L" : "M") + f(gx(x.ms)) + " " + f(gy(x.hz))).join("")}" fill="none" stroke="#9AA8B8" stroke-width="1" stroke-dasharray="3 3"/>`;
  {
    let d = "",
      o = null;
    const flush = () =>
      d && (G += `<path d="${d}" fill="none" stroke="${o ? "#E9D99A" : "#6B7A8C"}" stroke-width="${o ? 3 : 2}" stroke-linejoin="round"/>`);
    let prev = null;
    for (const x of pts) {
      if (x.alt < -5) {
        flush();
        d = "";
        prev = null;
        continue;
      }
      const P2 = f(gx(x.ms)) + " " + f(gy(x.alt));
      if (prev && x.over !== o) {
        d += "L" + P2;
        flush();
        d = "M" + P2;
      } else d += (d ? "L" : "M") + P2;
      o = x.over;
      prev = x;
    }
    flush();
  }
  for (let h = 1; h < 24; h += 2) {
    const x = pts[Math.round((h * HOUR) / STEP)],
      cx = f(gx(x.ms)),
      cy = GT - 14;
    G +=
      x.alt < 0
        ? `<line x1="${cx - 4}" x2="${+cx + 4}" y1="${cy}" y2="${cy}" stroke="#6B7A8C" stroke-width="2"/>`
        : `<g transform="translate(${cx} ${cy}) rotate(${Math.round(x.az)})"><path d="M0 -6L4 5L0 2L-4 5Z" fill="${x.over ? "#E8EDF3" : "#6B7A8C"}"/></g>`;
  }
  if (now >= t0 && now <= t0 + 24 * HOUR) {
    const pn = pts[Math.round((now - t0) / STEP)];
    G += `<line x1="${f(gx(now))}" x2="${f(gx(now))}" y1="${GT}" y2="${GB}" stroke="#E8EDF3" stroke-dasharray="2 3"/>`;
    if (pn.alt > -5) G += `<circle cx="${f(gx(now))}" cy="${f(gy(pn.alt))}" r="4.5" fill="#5DCAA5" stroke="#1B2633" stroke-width="2"/>`;
  }
  if (hi.alt > 0) {
    const px = gx(hi.ms),
      py = gy(hi.alt),
      lx = Math.min(GR - 30, Math.max(GL + 30, px)),
      ly = py - 26 >= GT + 2 ? py - 26 : py + 8; // above the peak when there is room
    G += `<circle cx="${f(px)}" cy="${f(py)}" r="5" fill="#1B2633" stroke="#F0997B" stroke-width="2"/><rect x="${f(lx - 30)}" y="${f(ly)}" width="60" height="18" rx="9" fill="#1B2633"/><text x="${f(lx)}" y="${f(ly + 13)}" text-anchor="middle" font-size="11" fill="#E8EDF3">${clock(hi.ms)}</text>`;
  }
  for (let h = 0; h <= 24; h += 4)
    G += `<text x="${f(gx(t0 + h * HOUR))}" y="${GB + 16}" text-anchor="${h ? (h === 24 ? "end" : "middle") : "start"}" font-size="11" fill="#9AA8B8">${["12p", "4p", "8p", "12a", "4a", "8a", "12p"][h / 4]}</text>`;
  const graph = `<svg class="tgraph" viewBox="0 0 330 156" role="img" aria-label="Height of ${esc(R.pathName || "this object")} through the day and night">${G}</svg>`;
  const gLegend = `<div class="tclegend"><span><i class="bar" style="background:#E9D99A"></i>Over skyline</span><span><i class="bar" style="background:#6B7A8C"></i>Behind ridge</span><span><i class="dash"></i>Your skyline</span><span><i class="bar" style="background:#5DCAA5;width:8px;height:8px;border-radius:50%;vertical-align:0"></i>Now</span></div>`;
  return `<div class="tview${store.get("tview", "clock") === "graph" ? " graph" : ""}" data-t0="${t0}"><div class="tvclock">${svg}${legend}</div><div class="tvgraph">${graph}${gLegend}</div></div><p class="tsread" aria-live="polite">Drag across it to check any time.</p><div class="tcrows">${rows.join("")}</div>${env.hz ? "" : '<p class="note">Skyline times use a flat horizon until the terrain for this place loads.</p>'}`;
}
function objectBody(R) {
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
  tile(
    "Highest",
    R.peakPt ? `${Math.round(R.peakPt.alt)}°` : "--",
    R.peakPt ? `at ${clock(R.peakPt.ms)}, ${compassOf(R.peakPt.az)}` : "below your skyline tonight",
  );
  tile("Up", upTxt(R), "above your skyline, sunset to sunrise");
  // About: quick facts as small tiles.
  const A = [],
    fact = (k, v, sub) => A.push(`<div class="fact"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ""}</div>`);
  fact("Type", esc(TYPE[o.t] ?? o.t));
  fact("Constellation", esc(CON[o.con] ?? o.con));
  fact(
    `Brightness <button class="lpi${S.magInfo ? " on" : ""}" data-maginfo aria-label="What magnitude means" aria-expanded="${!!S.magInfo}">i</button>`,
    `mag ${o.mag.toFixed(1)}`,
    "lower = brighter",
  );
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
  return `<p class="note">${esc(TYPE[o.t] ?? o.t)} in ${esc(CON[o.con] ?? o.con)}${o.names?.[1] ? ` · also "${esc(o.names[1])}"` : ""}</p>
    <div class="facts mini evtiles">${T.join("")}</div>
    <h3 class="sub">Path tonight</h3>${sky}${envNow()?.hz ? '<p class="tsread sk" aria-live="polite">Drag along the path to check any time.</p>' : ""}
    ${timesHtml(R)}
    <h3 class="sub">About</h3><div class="facts mini evtiles">${A.join("")}</div>${S.magInfo ? magInfoHtml(o) : ""}${o.note ? `<p class="note">${esc(o.note)}</p>` : ""}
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
  const t = e.target.closest("[data-tog]");
  if (t && !t.closest("#sky3d")) {
    toggle3d(t.dataset.tog);
    renderDeep();
    return;
  }
  const mo = e.target.closest("[data-more]");
  if (mo) {
    S.dsOpen = S.dsOpen === mo.dataset.more ? null : mo.dataset.more;
    renderDeep();
    return;
  }
  if (e.target.closest("[data-open3d]")) {
    S.ds3dView = true;
    S.ds3dFresh = true; // every visit starts at the natural 1:1 view (both zoom buttons dark)
    renderDeep();
    window.scrollTo(0, 0);
    return;
  }
  if (e.target.closest("[data-close3d]")) {
    if (COMPASS.on) setCompass(false);
    if (S.ds3dFull) setFull(false);
    S.ds3dView = false;
    renderDeep();
  }
});
document.addEventListener("ds-render", renderDeep);
document.addEventListener("ratings-ready", () => {
  S.rateEnvStamp = (S.rateEnvStamp ?? 0) + 1;
  S.hzLoading = false;
  if (S.deep) renderDeep();
});

// Clock / graph switch in the Times tonight section; the choice is remembered and applies to every object.
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-tview]");
  if (!b) return;
  e.stopPropagation();
  const graph = store.get("tview", "clock") !== "graph";
  store.set("tview", graph ? "graph" : "clock");
  document.querySelectorAll(".tview").forEach(v => v.classList.toggle("graph", graph));
  document.querySelectorAll(".tvhead").forEach(h => h.classList.toggle("graph", graph));
});

// Drag on the clock, the graph or the skyline path to read the object's position at any moment.
const SCRUB_SEL = ".dsdetail .tclock, .dsdetail .tgraph, .dsdetail svg[data-sk]";
function scrubItem() {
  const N = S.dsNight;
  return N && S.dsOpen ? N.byKey.get(S.dsOpen) : null;
}
function svgPt(svg, e) {
  const p = svg.createSVGPoint();
  p.x = e.clientX;
  p.y = e.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
}
function sunAltAt(ms) {
  const A = window.Astronomy,
    t = A.MakeTime(new Date(ms)),
    obs = new A.Observer(S.place.lat, S.place.lon, S.place.elev ?? 0),
    eq = A.Equator(A.Body.Sun, t, obs, true, true);
  return A.Horizon(t, obs, eq.ra, eq.dec, "normal").altitude;
}
function scrubText(R, ms) {
  const p = posOf(R, ms),
    sun = sunAltAt(ms),
    sky = sun > -0.83 ? "daylight" : sun > -18 ? "twilight" : "full dark";
  if (!p) return `${clock(ms)} · not visible (outside the pass) · ${sky}`;
  const hz = terrainAt(envNow() ?? {}, p.az),
    where = p.alt <= 0 ? "below the horizon" : p.alt <= hz ? `behind your skyline (ridge ${Math.round(hz)}°)` : "over your skyline";
  return `${clock(ms)} · ${Math.round(p.alt)}° high · ${Math.round(p.az)}° ${compassOf(p.az)} · ${where} · ${sky}`;
}
function scrubMark(svg, html) {
  let g = svg.querySelector("g.scrubmark");
  if (!g) {
    g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "scrubmark");
    svg.appendChild(g);
  }
  g.innerHTML = html;
}
function scrubAt(svg, e) {
  const R = scrubItem();
  if (!R) return;
  const pt = svgPt(svg, e),
    H24 = 24 * HOUR;
  let ms, read;
  const posCol = p => (!p || p.alt <= 0 ? "#9AA8B8" : p.alt > terrainAt(envNow() ?? {}, p.az) ? "#E9D99A" : "#6B7A8C");
  if (svg.classList.contains("tclock") || svg.classList.contains("tgraph")) {
    const view = svg.closest(".tview"),
      t0 = +view.dataset.t0;
    read = view.nextElementSibling;
    if (svg.classList.contains("tclock")) {
      const a = Math.atan2(pt.x - 150, -(pt.y - 150)),
        h = ((((a / (2 * Math.PI)) * 24) % 24) + 24) % 24;
      ms = midnightOf(today()) + h * HOUR;
      ms = t0 + ((((ms - t0) % H24) + H24) % H24);
      const p = posOf(R, ms),
        ang = ((((ms - midnightOf(today())) / HOUR) % 24) / 24) * 2 * Math.PI,
        P = r => [150 + r * Math.sin(ang), 150 - r * Math.cos(ang)],
        [x1, y1] = P(66),
        [x2, y2] = P(128),
        [dx, dy] = P(82);
      scrubMark(
        svg,
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#5DCAA5" stroke-width="2"/><circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="6" fill="${posCol(p)}" stroke="#5DCAA5" stroke-width="2"/>`,
      );
    } else {
      const GL = 6,
        GR = 300,
        GT = 30,
        GB = 136,
        x = Math.max(GL, Math.min(GR, pt.x));
      ms = t0 + ((x - GL) / (GR - GL)) * H24;
      const p = posOf(R, ms),
        y = p ? GB - ((Math.max(p.alt, -5) + 5) / 95) * (GB - GT) : GB;
      scrubMark(
        svg,
        `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${GT}" y2="${GB}" stroke="#5DCAA5" stroke-width="1.5"/>${p && p.alt > -5 ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${posCol(p)}" stroke="#5DCAA5" stroke-width="2"/>` : ""}`,
      );
    }
  } else {
    // Skyline: the moment on the drawn path nearest the finger (worked out every 2 minutes along tonight's path).
    const fig = svg.closest("figure.skyline");
    read = fig.querySelector(".tsread") ?? fig.nextElementSibling;
    if (read?.classList.contains("tsread") && read.parentNode !== fig) svg.after(read); // readout right under the drawing
    const round = svg.dataset.sk === "round",
      top = +svg.dataset.top,
      xy = p => (round ? (p.alt >= 0 ? roundXY(p.az, p.alt) : null) : p.alt > -1 ? [p.az, stripY(p.alt, top)] : null);
    const path = (R.path || []).filter(Boolean);
    if (!path.length) return;
    const k = `${path[0].ms}|${path[path.length - 1].ms}`;
    if (R._scrubK !== k) {
      R._scrubPts = [];
      for (let t = path[0].ms; t <= path[path.length - 1].ms; t += 2 * 60e3) {
        const p = posOf(R, t);
        if (p) R._scrubPts.push({ ms: t, ...p });
      }
      R._scrubK = k;
    }
    let best = null,
      bd = Infinity;
    for (const p of R._scrubPts) {
      const c = xy(p);
      if (!c) continue;
      const d = (c[0] - pt.x) ** 2 + (c[1] - pt.y) ** 2;
      if (d < bd) ((bd = d), (best = { p, c }));
    }
    if (!best) return;
    ms = best.p.ms;
    scrubMark(
      svg,
      `<circle cx="${best.c[0].toFixed(1)}" cy="${best.c[1].toFixed(1)}" r="${round ? 6 : 5.5}" fill="${posCol(best.p)}" stroke="#5DCAA5" stroke-width="2"/>`,
    );
  }
  if (read?.classList.contains("tsread")) read.textContent = scrubText(R, ms);
}
let scrubbing = null;
document.addEventListener("pointerdown", e => {
  const svg = e.target.closest?.(SCRUB_SEL);
  if (!svg) return;
  scrubbing = svg;
  svg.setPointerCapture?.(e.pointerId);
  scrubAt(svg, e);
});
document.addEventListener("pointermove", e => scrubbing && scrubAt(scrubbing, e));
for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => (scrubbing = null));
