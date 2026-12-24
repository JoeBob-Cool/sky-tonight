// Other section: extra weather views and their maps.
import { addFull } from "./mapfull.js?v=1798155558";
import { HOUR, RAD, dayOf } from "./astro.js?v=1798155558";
import { placeLabel, uvCat } from "./data.js?v=1798155558";
import { $, F, S, clock, dirName, esc, hourOnly, store, today, wkday, zone } from "./core.js?v=1798155558";
import { uvSummary } from "./forecast.js?v=1798155558";
import { GRID, grid, inside, rampAt, rampCss } from "./map.js?v=1798155558";
import { miles } from "./now.js?v=1798155558";
import { bearing, tzClock } from "./tap.js?v=1798155558";

// ---------- Other: CAPE, freezing level, pressure, fog, cloud base, wind confidence, tides and waves ----------
export const OT = { kind: store.get("other", "cape"), cache: {} };
export async function otherData(src) {
  const p = S.place,
    key = src + ":" + p.lat.toFixed(3) + "," + p.lon.toFixed(3),
    hit = OT.cache[key];
  if (hit && Date.now() - hit.at < HOUR) return hit;
  if (Date.now() < GRID.wait) throw new Error("Open-Meteo asked us to slow down; try again in a minute");
  const ll = "latitude=" + p.lat.toFixed(4) + "&longitude=" + p.lon.toFixed(4) + "&forecast_hours=48&timezone=auto&timeformat=unixtime";
  const url =
    src === "ens"
      ? "https://ensemble-api.open-meteo.com/v1/ensemble?models=gfs_seamless&hourly=wind_speed_10m,wind_direction_10m&" + ll
      : src === "sea"
        ? "https://marine-api.open-meteo.com/v1/marine?hourly=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,sea_level_height_msl&" +
          ll
        : "https://api.open-meteo.com/v1/forecast?hourly=cape,freezing_level_height,surface_pressure,pressure_msl,visibility,temperature_2m,dew_point_2m,wind_speed_10m,cloud_cover_low,uv_index&" +
          ll +
          (p.elev != null ? "&elevation=" + p.elev : "");
  const r = await fetch(url);
  if (r.status === 429) {
    GRID.wait = Date.now() + 60000;
    throw new Error("Open-Meteo's free limit was hit; try again in a minute");
  }
  if (!r.ok) {
    let why = "";
    try {
      why = (await r.json()).reason ?? "";
    } catch {}
    throw new Error(why || "Open-Meteo answered " + r.status);
  }
  const j = await r.json();
  return (OT.cache[key] = { at: Date.now(), h: j.hourly, t: j.hourly.time.map(x => x * 1000), elev: j.elevation });
}
// 48-hour bar chart; colorOf picks each bar's color. opt.lab turns a bar's value into text (units, offsets);
// opt.grid = false for category charts. Horizontal lines mark values; tap or drag across the bars to read any hour.
const CHARTS = new Map();
let chartSeq = 0;
function niceStep(max) {
  const raw = max / 4,
    p = 10 ** Math.floor(Math.log10(raw)),
    m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
export function bars(t, vals, max, colorOf, label, opt = {}) {
  const lab = opt.lab ?? (v => String(Math.round(v)));
  const days = [];
  t.forEach(x => {
    const dn = dayOf(x, zone());
    if (!days.length || days[days.length - 1].d !== dn) days.push({ d: dn, n: 0, t: x });
    days[days.length - 1].n++;
  });
  const id = "oc" + ++chartSeq;
  CHARTS.set(id, { t, vals, lab, label });
  let grid = "";
  if (opt.grid !== false && max > 0) {
    const st = opt.step ?? niceStep(max);
    for (let v = st; v < max * 0.98; v += st)
      grid += `<span class="gl" style="bottom:${((v / max) * 100).toFixed(2)}%"><em>${esc(lab(v))}</em></span>`;
  }
  return `<div class="oread" id="${id}-r" aria-live="polite">Tap or drag on the bars to read a value</div>
    <div class="ochart" data-chart="${id}" aria-label="${esc(label)}">${grid}${vals.map((v, i) => `<i style="height:${v == null ? 0 : Math.max(1, Math.min(100, (v / max) * 100))}%;background:${colorOf(v)}"></i>`).join("")}</div>
    <div class="oaxis">${days.map(x => `<span style="flex:${x.n}">${x.n / t.length < 0.1 ? "" : x.d === today() ? "Today" : wkday(x.t)}</span>`).join("")}</div>`;
}
// Reading a bar: works with a tap, or by dragging sideways (vertical swipes still scroll the page).
function readBar(el, clientX) {
  const c = CHARTS.get(el.dataset.chart);
  if (!c) return;
  const r = el.getBoundingClientRect(),
    n = c.vals.length,
    i = Math.max(0, Math.min(n - 1, Math.floor(((clientX - r.left) / r.width) * n)));
  el.querySelectorAll("i.on").forEach(b => b.classList.remove("on"));
  el.querySelectorAll("i")[i]?.classList.add("on");
  const v = c.vals[i],
    out = document.getElementById(el.dataset.chart + "-r");
  if (out) out.innerHTML = `<b>${wkday(c.t[i])} ${hourOnly(c.t[i])}</b> · ${esc(c.label)} <b>${v == null ? "--" : esc(c.lab(v))}</b>`;
}
// Wind band chart with value lines and a tap/drag crosshair (vertical at the time, horizontal at the middle forecast).
const BANDS = new Map();
function bandChart(t, stats, cvt, unit, max, W, H, X, Y, band) {
  const id = "bc" + ++chartSeq;
  BANDS.set(id, { t, stats, cvt, unit, H, Y });
  const st = niceStep(max);
  let grid = "";
  for (let v = st; v < max * 0.98; v += st)
    grid += `<span class="gl" style="top:${(((H - (v / max) * (H - 10)) / H) * 100).toFixed(2)}%"><em>${Math.round(v)} ${unit}</em></span>`;
  const days = [];
  t.forEach(x => {
    const dn = dayOf(x, zone());
    if (!days.length || days[days.length - 1].d !== dn) days.push({ d: dn, n: 0, t: x });
    days[days.length - 1].n++;
  });
  return `<div class="oread" id="${id}-r" aria-live="polite">Tap or drag on the chart to read a value</div>
    <div class="bandwrap" data-band="${id}">${grid}<svg class="band" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Wind forecast range"><polygon points="${band}" fill="rgba(138,180,255,.35)"/><polyline points="${stats.map((x, i) => `${X(i).toFixed(1)},${Y(x.mid).toFixed(1)}`).join(" ")}" fill="none" stroke="#E9D99A" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
      <span class="xv" hidden></span><span class="xh" hidden></span><span class="xd" hidden></span></div>
    <div class="oaxis">${days.map(x => `<span style="flex:${x.n}">${x.n / t.length < 0.1 ? "" : x.d === today() ? "Today" : wkday(x.t)}</span>`).join("")}</div>`;
}
function readBand(el, clientX) {
  const c = BANDS.get(el.dataset.band);
  if (!c) return;
  const r = el.getBoundingClientRect(),
    n = c.stats.length,
    i = Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1)))),
    s = c.stats[i],
    xp = (i / (n - 1)) * 100,
    yp = (c.Y(s.mid) / c.H) * 100;
  const [v, h, dot] = ["xv", "xh", "xd"].map(k => el.querySelector("." + k));
  v.hidden = h.hidden = dot.hidden = false;
  v.style.left = dot.style.left = xp + "%";
  h.style.top = dot.style.top = yp + "%";
  const out = document.getElementById(el.dataset.band + "-r");
  if (out)
    out.innerHTML = `<b>${wkday(c.t[i])} ${hourOnly(c.t[i])}</b> · wind <b>${Math.round(c.cvt(s.mid))} ${c.unit}</b>, likely ${Math.round(c.cvt(s.lo))}–${Math.round(c.cvt(s.hi))}${s.dirSpread != null ? " · direction ±" + Math.round(s.dirSpread) + "°" : ""}`;
}
let dragging = null;
document.addEventListener("pointerdown", e => {
  const el = e.target.closest?.(".ochart[data-chart], .bandwrap[data-band]");
  if (!el) return;
  dragging = el;
  (el.dataset.band ? readBand : readBar)(el, e.clientX);
});
document.addEventListener("pointermove", e => dragging && (dragging.dataset.band ? readBand : readBar)(dragging, e.clientX));
["pointerup", "pointercancel"].forEach(k => document.addEventListener(k, () => (dragging = null)));
export const ft = m => (m == null ? "--" : F() ? Math.round(m * 3.281).toLocaleString() + " ft" : Math.round(m).toLocaleString() + " m");
export const nowIdx = t =>
  Math.max(
    0,
    t.findIndex(x => x + HOUR > Date.now()),
  );
export async function renderOther() {
  const k = OT.kind,
    box = $("otherBox");
  $("otherSel").value = k;
  renderOtherMap();
  box.innerHTML = '<p class="note">Loading…</p>';
  try {
    if (k === "windc") {
      const d = await otherData("ens"),
        h = d.h,
        members = Object.keys(h).filter(x => /^wind_speed_10m(_member\d+)?$/.test(x)),
        dirs = Object.keys(h).filter(x => /^wind_direction_10m(_member\d+)?$/.test(x));
      const stats = d.t.map((_, i) => {
        const v = members
            .map(m => h[m][i])
            .filter(x => x != null)
            .sort((a, b) => a - b),
          q = f => v[Math.min(v.length - 1, Math.max(0, Math.round(f * (v.length - 1))))];
        const ang = dirs.map(m => h[m][i]).filter(x => x != null),
          sx = ang.reduce((a, x) => a + Math.sin(x * RAD), 0) / (ang.length || 1),
          cx = ang.reduce((a, x) => a + Math.cos(x * RAD), 0) / (ang.length || 1),
          R = Math.hypot(sx, cx);
        return { lo: q(0.1), mid: q(0.5), hi: q(0.9), dirSpread: ang.length ? Math.sqrt(-2 * Math.log(Math.max(R, 1e-6))) / RAD : null };
      });
      const cvt = v => (F() ? v / 1.609 : v),
        unit = F() ? "mph" : "km/h",
        i0 = nowIdx(d.t),
        s0 = stats[i0],
        spread = cvt(s0.hi - s0.lo);
      const conf = x => (cvt(x.hi - x.lo) < (F() ? 5 : 8) ? "High" : cvt(x.hi - x.lo) < (F() ? 10 : 16) ? "Medium" : "Low");
      const max = Math.max(...stats.map(x => cvt(x.hi))) * 1.1 || 1,
        W = 480,
        H = 140,
        X = i => (i / (stats.length - 1)) * W,
        Y = v => H - (cvt(v) / max) * (H - 10);
      const band =
        stats.map((x, i) => `${X(i).toFixed(1)},${Y(x.hi).toFixed(1)}`).join(" ") +
        " " +
        stats
          .map((x, i) => `${X(i).toFixed(1)},${Y(x.lo).toFixed(1)}`)
          .reverse()
          .join(" ");
      const later = [6, 12, 24, 36].map(n => i0 + n).filter(i => stats[i]);
      box.innerHTML = `<div class="onow"><b>${conf(s0)} confidence</b><span>now: ${Math.round(cvt(s0.mid))} ${unit}, likely ${Math.round(cvt(s0.lo))}–${Math.round(cvt(s0.hi))}${s0.dirSpread != null ? " · direction ±" + Math.round(s0.dirSpread) + "°" : ""}</span></div>
        ${bandChart(d.t, stats, cvt, unit, max, W, H, X, Y, band)}
        <table class="otable"><tr><th>When</th><th>Wind</th><th>Likely range</th><th>Direction ±</th><th>Confidence</th></tr>${later.map(i => `<tr><td>${wkday(d.t[i])} ${hourOnly(d.t[i])}</td><td>${Math.round(cvt(stats[i].mid))} ${unit}</td><td>${Math.round(cvt(stats[i].lo))}–${Math.round(cvt(stats[i].hi))}</td><td>${stats[i].dirSpread != null ? Math.round(stats[i].dirSpread) + "°" : "--"}</td><td>${conf(stats[i])}</td></tr>`).join("")}</table>
        <p class="note">From ${members.length} versions of NOAA's GFS forecast (an ensemble). Gold line = middle forecast; blue band = where 80% of them land. A wide band or a big direction ± means the wind forecast is uncertain.</p>`;
    } else if (k === "sea") {
      const d = await otherData("sea"),
        h = d.h,
        i0 = nowIdx(d.t),
        has = (h.wave_height ?? []).some(x => x != null) || (h.sea_level_height_msl ?? []).some(x => x != null);
      if (!has) {
        box.innerHTML = `<p>No ocean data for ${esc(placeLabel(S.place))}. Tides and waves only exist on or near a coast; pick a coastal place to see them.</p>`;
        return;
      }
      const m2 = v => (v == null ? "--" : F() ? (v * 3.281).toFixed(1) + " ft" : v.toFixed(1) + " m");
      const tide = h.sea_level_height_msl ?? [],
        ex = [];
      for (let i = 1; i < tide.length - 1; i++) {
        if (tide[i] == null) continue;
        if (tide[i] > tide[i - 1] && tide[i] >= tide[i + 1]) ex.push(["High", i]);
        if (tide[i] < tide[i - 1] && tide[i] <= tide[i + 1]) ex.push(["Low", i]);
      }
      box.innerHTML = `<div class="onow"><b>${m2(h.wave_height?.[i0])}</b><span>waves, every ${h.wave_period?.[i0] != null ? Math.round(h.wave_period[i0]) + " s" : "--"} from ${dirName(h.wave_direction?.[i0])} · swell ${m2(h.swell_wave_height?.[i0])}, ${h.swell_wave_period?.[i0] != null ? Math.round(h.swell_wave_period[i0]) + " s" : "--"}</span></div>
        <h3 class="sub">Wave height, next 48 hours</h3>${bars(d.t, h.wave_height ?? [], Math.max(1, ...(h.wave_height ?? []).filter(x => x != null)) * 1.1, () => "#4FC3F7", "Wave height", { lab: m2 })}
        ${
          tide.some(x => x != null)
            ? `<h3 class="sub">Tide (sea level vs. average)</h3><table class="otable"><tr><th>Tide</th><th>When</th><th>Level</th></tr>${ex
                .slice(0, 8)
                .map(([n, i]) => `<tr><td>${n}</td><td>${wkday(d.t[i])} ${clock(d.t[i])}</td><td>${m2(tide[i])}</td></tr>`)
                .join("")}</table>`
            : ""
        }
        <p class="note">Open-Meteo marine forecast for the nearest sea grid point (about 5–25 km). Tide times are to the nearest hour; check an official tide table before relying on them for safety.</p>`;
    } else {
      const d = await otherData("wx"),
        h = d.h,
        i0 = nowIdx(d.t);
      if (k === "uv") {
        const v = h.uv_index,
          peak = v.reduce((m, x, i) => ((x ?? -1) > (v[m] ?? -1) ? i : m), i0);
        box.innerHTML =
          (uvSummary() || `<div class="onow"><b>UV ${Math.round(v[i0] ?? 0)}</b><span>${uvCat(v[i0] ?? 0)[0]} now</span></div>`) +
          `
          <h3 class="sub">Next 48 hours · peak ${Math.round(v[peak] ?? 0)} (${uvCat(v[peak] ?? 0)[0].toLowerCase()}) ${wkday(d.t[peak])} ${hourOnly(d.t[peak])}</h3>
          ${bars(d.t, v, 11, x => uvCat(x ?? 0)[1], "UV index", { step: 2 })}
          <p class="note">UV index: 0–2 low, 3–5 moderate, 6–7 high, 8–10 very high, 11+ extreme. Use sun protection at 3 and above. Includes clouds; snow and high elevation like Roan raise it.</p>`;
      } else if (k === "cape") {
        const v = h.cape,
          lab = x =>
            x == null ? "--" : x < 300 ? "Very little" : x < 1000 ? "Weak" : x < 2500 ? "Moderate" : x < 4000 ? "Strong" : "Extreme",
          col = x => (x < 300 ? "#5CD67A" : x < 1000 ? "#F4D35E" : x < 2500 ? "#FF8A3D" : "#E5383B");
        const peak = v.reduce((m, x, i) => (x > v[m] ? i : m), i0);
        box.innerHTML = `<div class="onow"><b>${Math.round(v[i0] ?? 0)} J/kg</b><span>${lab(v[i0])} storm energy now · peak ${Math.round(v[peak] ?? 0)} (${lab(v[peak]).toLowerCase()}) ${wkday(d.t[peak])} ${hourOnly(d.t[peak])}</span></div>
          ${bars(d.t, v, Math.max(1000, ...v.filter(x => x != null)) * 1.05, col, "CAPE", { lab: x => Math.round(x) + " J/kg" })}
          <p class="note">CAPE is how much energy rising air has. Under 300 means storms are unlikely; over 1,000 means storms can grow strong if something sets them off. It doesn't say whether storms will actually form.</p>`;
      } else if (k === "frz") {
        const v = h.freezing_level_height,
          site = S.place.elev ?? d.elev;
        box.innerHTML = `<div class="onow"><b>${ft(v[i0])}</b><span>freezing level now (above sea level)${site != null ? " · this place is at " + ft(site) : ""}</span></div>
          ${bars(d.t, v, Math.max(...v.filter(x => x != null), 1) * 1.05, x => (site != null && x <= site ? "#4FC3F7" : "#8FA0B3"), "Freezing level", { lab: ft })}
          <p class="note">The height where the air reaches 32°F (0°C). Blue bars = at or below this place's elevation, so it's freezing here: watch for frost, rime and icy roads up high.</p>`;
      } else if (k === "pres") {
        const msl = h.pressure_msl,
          sfc = h.surface_pressure,
          now = msl[i0],
          ago = msl[Math.max(0, i0 - 3)] ?? msl[i0],
          ahead = msl[Math.min(msl.length - 1, i0 + 3)],
          tr = ahead - now;
        const p = x => (x == null ? "--" : F() ? (x * 0.02953).toFixed(2) + " inHg" : Math.round(x) + " hPa"),
          mn = Math.min(...msl.filter(x => x != null)) - 3;
        box.innerHTML = `<div class="onow"><b>${p(now)}</b><span>sea-level pressure · ${Math.abs(tr) < 0.7 ? "steady" : tr > 0 ? "rising" : "falling"} (${tr >= 0 ? "+" : ""}${F() ? (tr * 0.02953).toFixed(2) : tr.toFixed(1)} in 3 h) · at this elevation ${p(sfc[i0])}</span></div>
          ${bars(
            d.t,
            msl.map(x => (x == null ? null : x - mn)),
            Math.max(...msl.filter(x => x != null)) - mn + 1,
            () => "#B07CFF",
            "Sea-level pressure",
            { lab: x => p(x + mn) },
          )}
          <p class="note">Sea-level pressure is what weather maps use; the other number is the actual pressure where you stand. Falling pressure usually means clouds and weather moving in; rising usually means clearing.</p>`;
      } else if (k === "fog") {
        const risk = i => {
          const sp = h.temperature_2m[i] - h.dew_point_2m[i],
            w = h.wind_speed_10m[i],
            vis = h.visibility[i];
          return vis != null && vis < 1000 ? 3 : sp <= 1 && w < 10 ? 2 : sp <= 2.5 && w < 15 ? 1 : 0;
        };
        const names = ["Low", "Possible", "Likely", "Fog forecast"],
          cols = ["#3C4F66", "#8FA0B3", "#C3CDD8", "#FFFFFF"],
          r = d.t.map((_, i) => risk(i)),
          vis = h.visibility[i0];
        box.innerHTML = `<div class="onow"><b>${names[r[i0]]}</b><span>fog risk now · visibility ${vis == null ? "--" : F() ? (vis / 1609).toFixed(vis < 1609 ? 1 : 0) + " mi" : (vis / 1000).toFixed(1) + " km"} · temp–dew point gap ${Math.round((h.temperature_2m[i0] - h.dew_point_2m[i0]) * (F() ? 1.8 : 1))}°</span></div>
          ${bars(
            d.t,
            r.map(x => x + 1),
            4,
            x => cols[x - 1],
            "Fog risk",
            { lab: x => names[x - 1], grid: false },
          )}
          <p class="note">Taller, lighter bars = higher fog risk. Fog forms when the temperature drops to the dew point with light wind; valleys fog first while summits often stay clear above it.</p>`;
      } else if (k === "base") {
        const est = i => Math.max(0, (h.temperature_2m[i] - h.dew_point_2m[i]) * 125),
          v = d.t.map((_, i) => est(i)),
          site = S.place.elev ?? d.elev ?? 0;
        box.innerHTML = `<div class="onow"><b>${ft(v[i0])}</b><span>estimated cloud base above ground${site ? " · about " + ft(v[i0] + site) + " above sea level" : ""} · low clouds ${Math.round(h.cloud_cover_low[i0] ?? 0)}%</span></div>
          ${bars(d.t, v, Math.max(...v, 500) * 1.05, x => (x < 300 ? "#C3CDD8" : "#4FC3F7"), "Cloud base", { lab: ft })}
          <p class="note">Estimate from the gap between temperature and dew point (about 125 m per °C, or 228 ft per °F, the pilot's rule of thumb). It's the height where rising air would form cloud; it only matters if there are clouds. If it's below a summit's height, that summit is likely in the cloud.</p>`;
      }
    }
  } catch (e) {
    box.innerHTML = `<p class="note">Couldn't load this: ${esc(e.message)}</p>`;
  }
}

// ---------- Other maps: the same views drawn on a map, tap for exact values ----------
export const OM = { map: null, layer: null, hr: 0, loaded: false };
export const ORAMP = {
  cape: [
    [100, "#2F4A86"],
    [500, "#5CD67A"],
    [1000, "#F4D35E"],
    [2500, "#FF8A3D"],
    [4000, "#E5383B"],
  ],
  frz: [
    [0, "#7B3FB8"],
    [3000, "#3D5BD9"],
    [6000, "#4FC3F7"],
    [10000, "#5CD67A"],
    [14000, "#F4D35E"],
  ],
  pres: [
    [996, "#3D5BD9"],
    [1008, "#8FA0B3"],
    [1016, "#C3CDD8"],
    [1028, "#FF8A3D"],
  ],
  base: [
    [0, "#FFFFFF"],
    [1000, "#C3CDD8"],
    [3000, "#4FC3F7"],
    [6000, "#3D5BD9"],
  ],
  sea: [
    [0.3, "#4FC3F7"],
    [1, "#5CD67A"],
    [2, "#F4D35E"],
    [4, "#FF8A3D"],
    [7, "#E5383B"],
  ],
  uv: [
    [0.5, "#5CD67A"],
    [3, "#F4D35E"],
    [6, "#FF8A3D"],
    [8, "#E5383B"],
    [11, "#B07CFF"],
  ],
};
export const OVAL = {
  // value per grid point and hour, in the units the legend uses
  cape: (x, h) => x.cape?.[h],
  frz: (x, h) => (x.freezing_level_height?.[h] == null ? null : x.freezing_level_height[h] * 3.281),
  pres: (x, h) => x.pressure_msl?.[h],
  uv: (x, h) => x.uv_index?.[h],
  fog: (x, h) => x.visibility?.[h],
  base: (x, h) => (x.temperature_2m?.[h] == null ? null : Math.max(0, (x.temperature_2m[h] - x.dew_point_2m[h]) * 125 * 3.281)),
  sea: (x, h) => x.wave_height?.[h],
};
export function omLegend(k) {
  const r = ORAMP[k],
    ramp = r ? `<span class="ramp" style="background:${rampCss(r)}"></span>` : "";
  return {
    cape: `CAPE, J/kg ${ramp} 100 · 1,000 · 2,500 · 4,000+`,
    frz: `Freezing level, ft above sea level ${ramp} 0 · 6,000 · 14,000+`,
    pres: `Sea-level pressure, hPa ${ramp} lines every 4 hPa · L/H = lowest/highest`,
    fog: "White = low visibility (fog, mist, heavy rain or snow); solid white is under 1 km.",
    base: `Estimated cloud base, ft above ground ${ramp} 0 · 1,000 · 3,000 · 6,000+`,
    sea: `Wave height, m ${ramp} 0.3 · 1 · 2 · 4 · 7+ (ocean only)`,
    uv: `UV index ${ramp} low · 3 · 6 · 8 · 11+ (night = clear)`,
    windc: "",
  }[k];
}
export async function renderOtherMap() {
  const k = OT.kind,
    note = $("omNote");
  if (k === "windc") {
    $("omWrap").hidden = true;
    note.textContent = "Wind confidence has no map: it would take about 30 forecasts per point.";
    return;
  }
  $("omWrap").hidden = false;
  note.textContent = "";
  const L = window.L;
  if (!L) return;
  if (!OM.map) {
    OM.map = L.map("omap", { zoomSnap: 0.5 }).setView([S.place.lat, S.place.lon], 6);
    addFull(OM.map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 12,
      className: "base",
      attribution: "© OpenStreetMap contributors · Open-Meteo",
    }).addTo(OM.map);
    OM.pin = L.circleMarker([S.place.lat, S.place.lon], {
      radius: 6,
      color: "#1B2633",
      weight: 2,
      fillColor: "#E9D99A",
      fillOpacity: 1,
      interactive: false,
    }).addTo(OM.map);
    OM.map.on("click", e => omTap(e.latlng));
    OM.map.on("moveend", () => {
      if (OM.loaded && !inside(GRID[OT.kind === "sea" ? "sea" : "wx"], OM.map.getBounds()))
        (($("omLoad").textContent = "Update map for this view"), ($("omLoad").hidden = false));
    });
  }
  OM.layer?.remove();
  OM.layer = null;
  const src = k === "sea" ? "sea" : "wx",
    G = GRID[src],
    ready = G && Date.now() - G.at < HOUR && inside(G, OM.map.getBounds());
  $("omLoad").hidden = ready;
  $("omLoad").textContent = "Load " + $("otherSel").selectedOptions[0].textContent.toLowerCase() + " map for this view";
  $("omStep").hidden = !ready;
  $("omLeg").innerHTML = ready ? omLegend(k) : "Loads on tap to stay within Open-Meteo's free limits.";
  if (!ready && !OM.force) return;
  OM.force = false;
  $("omLoad").hidden = true;
  $("omLabel").textContent = "Loading…";
  let g;
  try {
    g = await grid(src, OM.map);
  } catch (e) {
    $("omLeg").textContent = "Couldn't load this map: " + e.message;
    $("omLoad").hidden = false;
    return;
  }
  OM.loaded = true;
  $("omStep").hidden = false;
  $("omLeg").innerHTML = omLegend(k);
  const hrs = g.times.filter(t => t > Date.now() - HOUR).length,
    i0 = g.times.length - hrs;
  OM.hr = Math.max(0, Math.min(hrs - 1, OM.hr));
  const h = i0 + OM.hr,
    t = g.times[h];
  $("omLabel").textContent = OM.hr === 0 ? "Now" : (dayOf(t, zone()) !== today() ? wkday(t) + " " : "") + clock(t);
  $("omPrev").disabled = OM.hr === 0;
  $("omNext").disabled = OM.hr >= hrs - 1;
  const [s0, n0, w0, e0] = g.b,
    N = g.N,
    dy = (n0 - s0) / (N - 1) / 2,
    dx = (e0 - w0) / (N - 1) / 2,
    cv = document.createElement("canvas");
  cv.width = cv.height = N;
  const c2 = cv.getContext("2d"),
    img = c2.createImageData(N, N),
    vals = g.h.slice(0, N * N).map(x => OVAL[k](x, h));
  vals.forEach((v, n) => {
    if (v == null) return;
    if (k === "fog") {
      if (v < 5000) img.data.set([255, 255, 255, Math.round(230 * (1 - Math.max(0, v - 1000) / 4000))], n * 4);
      return;
    }
    if (k === "cape" && v < 100) return;
    if (k === "uv" && v < 0.5) return;
    img.data.set([...rampAt(ORAMP[k], v), k === "pres" ? 90 : 150], n * 4);
  });
  c2.putImageData(img, 0, 0);
  const group = L.layerGroup([
    L.imageOverlay(
      cv.toDataURL(),
      [
        [s0 - dy, w0 - dx],
        [n0 + dy, e0 + dx],
      ],
      { className: "fc", interactive: false },
    ),
  ]);
  if (k === "pres") isobars(vals, g, group);
  OM.layer = group.addTo(OM.map);
}
// Isobars every 4 hPa by marching squares over the grid, plus L/H at the lowest and highest points.
export function isobars(vals, g, group) {
  const L = window.L,
    N = g.N,
    [s0, n0, w0, e0] = g.b,
    at = (r, c) => [n0 - ((n0 - s0) * r) / (N - 1), w0 + ((e0 - w0) * c) / (N - 1)],
    V = (r, c) => vals[r * N + c];
  const ok = vals.filter(v => v != null);
  if (!ok.length) return;
  for (let lev = Math.ceil(Math.min(...ok) / 4) * 4; lev <= Math.max(...ok); lev += 4) {
    for (let r = 0; r < N - 1; r++)
      for (let c = 0; c < N - 1; c++) {
        const q = [
            [r, c],
            [r, c + 1],
            [r + 1, c + 1],
            [r + 1, c],
          ],
          v = q.map(([a, b]) => V(a, b));
        if (v.some(x => x == null)) continue;
        const pts = [];
        for (let i = 0; i < 4; i++) {
          const a = v[i],
            b = v[(i + 1) % 4];
          if (a < lev !== b < lev) {
            const f = (lev - a) / (b - a),
              [la1, lo1] = at(...q[i]),
              [la2, lo2] = at(...q[(i + 1) % 4]);
            pts.push([la1 + (la2 - la1) * f, lo1 + (lo2 - lo1) * f]);
          }
        }
        if (pts.length >= 2) L.polyline(pts.slice(0, 2), { color: "#E9D99A", weight: 1.2, opacity: 0.8, interactive: false }).addTo(group);
        if (pts.length === 4) L.polyline(pts.slice(2, 4), { color: "#E9D99A", weight: 1.2, opacity: 0.8, interactive: false }).addTo(group);
      }
  }
  const lo = vals.indexOf(Math.min(...ok)),
    hi = vals.indexOf(Math.max(...ok));
  for (const [i, tx, col] of [
    [lo, "L", "#FF5A5A"],
    [hi, "H", "#4FC3F7"],
  ])
    L.marker(at(Math.floor(i / N), i % N), {
      interactive: false,
      icon: L.divIcon({
        className: "hl",
        html: `<b style="color:${col}">${tx}</b><small>${Math.round(vals[i])}</small>`,
        iconSize: [40, 30],
      }),
    }).addTo(group);
}
export async function omTap(ll) {
  const k = OT.kind,
    lat = ll.lat,
    lon = ((ll.lng + 540) % 360) - 180,
    p = S.place,
    L = window.L;
  const pop = L.popup({ maxWidth: 260 }).setLatLng(ll).setContent("Checking this spot…").openOn(OM.map);
  const g = GRID[k === "sea" ? "sea" : "wx"],
    hrs = g ? g.times.filter(t => t > Date.now() - HOUR) : [],
    want = hrs[OM.hr] ?? Date.now();
  try {
    if (Date.now() < GRID.wait) throw new Error("Open-Meteo asked us to slow down; try again in a minute");
    const q = "latitude=" + lat.toFixed(3) + "&longitude=" + lon.toFixed(3) + "&forecast_hours=48&timezone=auto&timeformat=unixtime";
    const r = await fetch(
      k === "sea"
        ? "https://marine-api.open-meteo.com/v1/marine?hourly=wave_height,wave_period,wave_direction,swell_wave_height&" + q
        : "https://api.open-meteo.com/v1/forecast?hourly=cape,freezing_level_height,pressure_msl,surface_pressure,visibility,temperature_2m,dew_point_2m,wind_speed_10m,cloud_cover_low,uv_index&" +
            q,
    );
    if (r.status === 429) {
      GRID.wait = Date.now() + 60000;
      throw new Error("Open-Meteo's free limit was hit; try again in a minute");
    }
    if (!r.ok) throw new Error("Open-Meteo answered " + r.status);
    const j = await r.json(),
      H = j.hourly,
      i = Math.max(
        0,
        H.time.findIndex(t => Math.abs(t * 1000 - want) < HOUR / 2),
      ),
      tz = j.timezone,
      when = tzClock(H.time[i] * 1000, tz);
    const mi = miles(p.lat, p.lon, lat, lon),
      head = `<b>${lat.toFixed(4)}, ${lon.toFixed(4)}</b> · ${mi < 0.5 ? "here" : Math.round(mi) + " mi " + dirName(bearing(p.lat, p.lon, lat, lon)) + " of " + esc(p.name)}<br><small>${when}${j.elevation != null ? " · ground " + ft(j.elevation) : ""}</small>`;
    const ph = x => (x == null ? "--" : F() ? (x * 0.02953).toFixed(2) + " inHg (" + Math.round(x) + " hPa)" : Math.round(x) + " hPa");
    const body = {
      cape: () => `CAPE <b>${Math.round(H.cape[i] ?? 0)} J/kg</b>`,
      uv: () => `UV index <b>${Math.round(H.uv_index[i] ?? 0)}</b> · ${uvCat(H.uv_index[i] ?? 0)[0]}`,
      frz: () =>
        `Freezing level <b>${ft(H.freezing_level_height[i])}</b>${j.elevation != null && H.freezing_level_height[i] <= j.elevation ? " · freezing at the ground" : ""}`,
      pres: () => `Sea-level <b>${ph(H.pressure_msl[i])}</b><br>At this elevation ${ph(H.surface_pressure[i])}`,
      fog: () => {
        const v = H.visibility[i],
          sp = H.temperature_2m[i] - H.dew_point_2m[i];
        return `Visibility <b>${v == null ? "--" : F() ? (v / 1609).toFixed(1) + " mi" : (v / 1000).toFixed(1) + " km"}</b> · temp–dew point gap ${Math.round(sp * (F() ? 1.8 : 1))}°`;
      },
      base: () =>
        `Cloud base about <b>${ft(Math.max(0, (H.temperature_2m[i] - H.dew_point_2m[i]) * 125))}</b> above ground (estimate) · low clouds ${Math.round(H.cloud_cover_low[i] ?? 0)}%`,
      sea: () =>
        H.wave_height?.[i] == null
          ? "No ocean data at this spot."
          : `Waves <b>${F() ? (H.wave_height[i] * 3.281).toFixed(1) + " ft" : H.wave_height[i].toFixed(1) + " m"}</b> every ${Math.round(H.wave_period[i])} s from ${dirName(H.wave_direction[i])}`,
    }[k];
    pop.setContent(`<div class="pt"><p>${head}</p><p>${body()}</p></div>`);
  } catch (e) {
    pop.setContent("Couldn't check this spot: " + esc(e.message));
  }
}
