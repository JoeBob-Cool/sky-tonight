// Hourly, daily and air quality panels.
import { HOUR, dayOf, moonAt, sunAlt } from "./astro.js?v=1798181928";
import { aqiCat, hazeOf, uvCat } from "./data.js?v=1798181928";
import { $, CODES, F, S, arrow, clock, deg, esc, hourOnly, md, skyIcon, today, wkday, zone } from "./core.js?v=1798181928";
import { miles } from "./now.js?v=1798181928";

// ---------- hourly ----------
export function renderHourly() {
  const w = S.w;
  if (!w) {
    $("hours").innerHTML = "";
    return;
  }
  const nws = S.src === "nws" && S.nw?.hr?.length ? S.nw.hr : null,
    base = (nws ?? w.hr).slice(0, 48),
    p = S.place;
  let lastDay = null;
  $("hours").innerHTML = base
    .map(h => {
      const m = w.hr.find(x => Math.abs(x.t - h.t) < HOUR / 2) ?? {},
        dk = sunAlt(h.t + HOUR / 2, p.lat, p.lon) < -18,
        dn = dayOf(h.t, zone());
      const label = dn !== lastDay ? ((lastDay = dn), dn === today() ? "Today" : wkday(h.t)) : "";
      const cl = (v, n) => `<div title="${n} clouds ${Math.round(v ?? 0)}%"><i style="width:${Math.round(v ?? 0)}%"></i></div>`;
      return `<div class="hr${dk ? " dk" : ""}"><div class="day">${label}</div><div class="t">${hourOnly(h.t)}</div>${skyIcon(h.code, h.day, m.cl)}<div class="T">${deg(h.T)}</div>
      <div class="clouds">${cl(m.hi, "High")}${cl(m.mid, "Mid")}${cl(m.lo, "Low")}</div><div>${m.cl != null ? Math.round(m.cl) + "% ☁" : ""}</div>
      <div class="pop">${h.pop ? Math.round(h.pop) + "%" + (m.sn > 0 || (h.code >= 71 && h.code <= 77) || h.code === 85 || h.code === 86 ? " ❄" : " 💧") : "&nbsp;"}</div><div class="w">${arrow(h.dir)}${Math.round(F() ? (h.w ?? 0) / 1.609 : (h.w ?? 0))}${m.g && !nws ? "<small>/" + Math.round(F() ? m.g / 1.609 : m.g) + "</small>" : ""}</div></div>`;
    })
    .join("");
  $("hrNote").textContent =
    (nws ? "Temperature, wind and rain chance from the NWS; clouds from the forecast model. " : "") +
    "Cloud bars: high, mid, low. Darker cards are true dark. Wind " +
    (F() ? "mph" : "km/h") +
    (nws ? "." : " with gusts.");
}

// ---------- daily ----------
export function renderDaily() {
  const w = S.w;
  if (!w) {
    $("days").innerHTML = "";
    return;
  }
  const nwsDay = S.src === "nws" && S.nw?.days?.length ? S.nw.days : null;
  $("days").innerHTML =
    w.days
      .map((d, i) => {
        const dn = dayOf(d.at, zone()),
          m = moonAt(d.at + 22 * HOUR, zone());
        let hi = d.hi,
          lo = d.lo,
          tx = CODES[d.code] ?? "",
          code = d.code;
        if (nwsDay) {
          const hit = nwsDay.filter(x => dayOf(x.t, zone()) === dn),
            dd = hit.find(x => x.day),
            nn = hit.find(x => !x.day);
          if (dd) {
            hi = dd.T;
            tx = dd.tx;
            code = dd.code;
          }
          if (nn) lo = nn.T;
        }
        return `<div class="dayrow"><div class="dn">${i === 0 ? "Today" : wkday(d.at)}<small>${md(d.at)}</small></div>${skyIcon(code, true, d.cloud)}
      <div class="mid">${esc(tx)}<br>${d.cloud != null ? Math.round(d.cloud) + "% clouds · " : ""}${d.pop ? Math.round(d.pop) + "% precip · " : ""}moon ${Math.round(m.lit * 100)}%</div>
      <div class="tx"><span class="hi">${deg(hi)}</span> <span class="lo">${deg(lo)}</span></div></div>`;
      })
      // First 7 days shown; the rest behind a small arrow (remembered while the app is open).
      .filter((_, i) => S.daysAll || i < 7)
      .join("") +
    (w.days.length > 7
      ? `<button class="morebtn" id="daysMore" aria-expanded="${!!S.daysAll}" aria-label="${S.daysAll ? "Show 7 days" : "Show all " + w.days.length + " days"}">${S.daysAll ? "▲" : "▼"}</button>`
      : "");
  $("dailyTitle").textContent = S.daysAll ? `Next ${w.days.length} days` : "Next 7 days";
}

// ---------- air ----------
export function nearestMonitor() {
  const sites = S.an?.sites ?? [],
    p = S.place;
  let best = null;
  for (const s of sites) {
    const d = miles(p.lat, p.lon, s.lat, s.lon);
    if (d <= 75 && (!best || d < best.d)) best = { ...s, d };
  }
  return best;
}
export function monitorHtml() {
  const m = nearestMonitor();
  if (!m) return S.an?.sites?.length ? '<p class="note">No AirNow monitor within 75 miles of here.</p>' : "";
  const NAMES = { pm25: "PM2.5", pm10: "PM10", o3: "Ozone" },
    top = Object.entries(m.p).sort((a, b) => b[1].aqi - a[1].aqi)[0],
    [name, bg, ink] = aqiCat(top[1].aqi);
  const t = Date.parse(top[1].t.length === 16 ? top[1].t + ":00Z" : top[1].t);
  return `<h3 class="sub">Measured now</h3><div class="aqi"><div class="num" style="background:${bg};color:${ink}">${Math.round(top[1].aqi)}</div><div><b>${name}</b>
    <p>${esc(m.name)} monitor · ${m.d.toFixed(0)} mi away · ${isNaN(t) ? "" : clock(t)}</p><p>${Object.entries(m.p)
      .map(([k, v]) => NAMES[k] + " AQI " + v.aqi)
      .join(" · ")}</p></div></div><h3 class="sub">Forecast model</h3>`;
}
// UV summary for the Other section: now, today's peak, and the hours that need sun protection.
export function uvSummary() {
  const w = S.w;
  if (!w || w.now?.uv == null) return "";
  const u = w.now.uv,
    [name, bg, ink] = uvCat(u),
    d0 = w.days?.[0],
    hrs = w.hr.slice(0, 24),
    peak = hrs.reduce((m, h) => ((h.uv ?? -1) > (m.uv ?? -1) ? h : m), hrs[0] ?? {});
  const sunUp = hrs.filter(h => (h.uv ?? 0) >= 3);
  return `<div class="aqi"><div class="num" style="background:${bg};color:${ink}">${Math.round(u)}</div><div><b>${name} UV now</b>
    <p>${peak?.uv != null ? `Peak in the next 24 hours: ${Math.round(peak.uv)} (${uvCat(peak.uv)[0].toLowerCase()})${peak.uv > 0 ? ", " + (dayOf(peak.t, zone()) === today() ? "today" : wkday(peak.t)) + " around " + hourOnly(peak.t) : ""}` : ""}</p>
    <p>${sunUp.length ? "UV 3 or higher from " + hourOnly(sunUp[0].t) + " to " + hourOnly(sunUp[sunUp.length - 1].t + HOUR) + ": use sun protection" : "No sun protection needed in the next 24 hours"}</p></div></div>`;
}
export function renderAir() {
  const a = S.aq;
  if (!a || a.aqi == null) {
    $("airBox").innerHTML = monitorHtml() + '<p class="note">The model forecast is unavailable right now.</p>';
    return;
  }
  const [name, bg, ink] = aqiCat(a.aqi);
  $("airBox").innerHTML =
    monitorHtml() +
    `<div class="aqi"><div class="num" style="background:${bg};color:${ink}">${Math.round(a.aqi)}</div><div><b>${name}</b><p>PM2.5 ${a.pm25 != null ? a.pm25.toFixed(1) : "--"} µg/m³ · PM10 ${a.pm10 != null ? Math.round(a.pm10) : "--"} µg/m³</p><p>Smoke and haze: ${a.aod != null ? hazeOf(a.aod) + " (aerosol depth " + a.aod.toFixed(2) + ")" : "--"}</p></div></div>
    <div class="aqbars" aria-label="US AQI, next 24 hours">${a.hr
      .map(h => {
        const [, c] = aqiCat(h.a ?? 0);
        return `<i style="height:${Math.min(100, (h.a ?? 0) / 1.5)}%;background:${c}" title="${hourOnly(h.t)}: AQI ${h.a ?? "--"}"></i>`;
      })
      .join("")}</div>
    <p class="note">US AQI for the next 24 hours. Global model, about 45 km grid. Haze above 0.2 dims faint stars.</p>`;
}
