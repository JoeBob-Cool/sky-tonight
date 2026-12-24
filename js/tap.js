// Tap any map point for that spot's details.
import { HOUR, RAD, moonUp, sunAlt } from "./astro.js?v=1798103891";
import { lpAt, nameSpot } from "./data.js?v=1798103891";
import { S, clock, deg, dirName, esc, span, spd, store } from "./core.js?v=1798103891";
import { EX, GRID, LOOP, MAP, SAT } from "./map.js?v=1798103891";
import { miles } from "./now.js?v=1798103891";

// ---------- tap any map for that point's details ----------
export const PT = { cache: new Map(), last: 0 };
export async function pointData(lat, lon) {
  const key = lat.toFixed(2) + "," + lon.toFixed(2),
    hit = PT.cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60000) return hit;
  if (Date.now() < GRID.wait) throw new Error("Open-Meteo asked us to slow down; try again in a minute");
  const r = await fetch(
    "https://api.open-meteo.com/v1/forecast?latitude=" +
      lat.toFixed(3) +
      "&longitude=" +
      lon.toFixed(3) +
      "&current=temperature_2m,apparent_temperature,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,snowfall,weather_code" +
      "&hourly=temperature_2m,apparent_temperature,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation_probability,precipitation,snowfall" +
      "&daily=sunrise,sunset&forecast_days=2&forecast_hours=12&timezone=auto&timeformat=unixtime",
  );
  if (r.status === 429) {
    GRID.wait = Date.now() + 60000;
    throw new Error("Open-Meteo's free limit was hit; try again in a minute");
  }
  if (!r.ok) throw new Error("Open-Meteo answered " + r.status);
  const d = await r.json(),
    v = {
      at: Date.now(),
      tz: d.timezone,
      elev: d.elevation,
      c: d.current,
      h: d.hourly,
      day0: d.daily.time[0] * 1000,
      set: d.daily.sunset[0] * 1000,
      rise1: d.daily.sunrise[1] * 1000,
    };
  PT.cache.set(key, v);
  return v;
}
export async function pointAir(lat, lon) {
  const r = await fetch(
    "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" +
      lat.toFixed(3) +
      "&longitude=" +
      lon.toFixed(3) +
      "&current=us_aqi,pm2_5,aerosol_optical_depth&timezone=auto",
  );
  if (!r.ok) throw new Error("air answered " + r.status);
  return (await r.json()).current;
}
export const tzClock = (ms, tz) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(ms));
export function moonFree(lat, lon, from, to) {
  const step = 5 * 60000;
  let free = 0,
    first = null,
    last = null;
  for (let t = from; t < to; t += step) {
    const m = t + step / 2;
    if (sunAlt(m, lat, lon) < -18 && moonUp(m, lat, lon) <= 0) {
      free += step;
      first ??= t;
      last = t + step;
    }
  }
  return { free, first, last };
}
export const bearing = (a, b, c, d) => {
  const y = Math.sin((d - b) * RAD) * Math.cos(c * RAD),
    x = Math.cos(a * RAD) * Math.sin(c * RAD) - Math.sin(a * RAD) * Math.cos(c * RAD) * Math.cos((d - b) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
};
export async function tapPoint(map, ll) {
  const now = Date.now();
  if (now - PT.last < 800) return;
  PT.last = now;
  const lat = ll.lat,
    lon = ((ll.lng + 540) % 360) - 180,
    p = S.place,
    L = window.L;
  const pop = L.popup({ maxWidth: 280 }).setLatLng(ll).setContent("Checking this spot…").openOn(map);
  const mi = miles(p.lat, p.lon, lat, lon),
    where =
      mi < 0.5
        ? "here"
        : (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + " mi " + dirName(bearing(p.lat, p.lon, lat, lon)) + " of " + esc(p.name);
  const [wx, lp, air] = await Promise.allSettled([
    pointData(lat, lon),
    lpAt(lat, lon),
    EX.kind === "smoke" ? pointAir(lat, lon) : Promise.resolve(null),
  ]);
  const lines = [`<b>${lat.toFixed(4)}, ${lon.toFixed(4)}</b> · ${where}`];
  if (wx.status === "fulfilled") {
    const v = wx.value,
      c = v.c,
      tz = v.tz;
    lines.push(
      `Now: <b>${deg(c.temperature_2m)}</b>${Math.abs(c.apparent_temperature - c.temperature_2m) >= 1 ? " (feels " + deg(c.apparent_temperature) + ")" : ""} · clouds ${Math.round(c.cloud_cover)}%${c.cloud_cover_low != null ? ` <small>(low ${Math.round(c.cloud_cover_low)} / mid ${Math.round(c.cloud_cover_mid)} / high ${Math.round(c.cloud_cover_high)})</small>` : ""} · wind ${dirName(c.wind_direction_10m)} ${spd(c.wind_speed_10m)}`,
    );
    const mf = moonFree(lat, lon, v.set, v.rise1);
    lines.push(
      `Tonight: ${mf.free ? span(mf.free) + " moon-free dark, " + tzClock(mf.first, tz) + "–" + tzClock(mf.last, tz) : "no moon-free true dark"} · sunset ${tzClock(v.set, tz)}`,
    );
    // The map's own line.
    const hr = ["temp", "wind"].includes(EX.kind)
      ? (() => {
          const hs = v.h.time.map(t => t * 1000),
            want = GRID.wx?.times?.filter(t => t > Date.now() - HOUR)[EX.hr];
          const i = want ? hs.findIndex(t => Math.abs(t - want) < HOUR / 2) : -1;
          return i < 0 ? null : i;
        })()
      : null;
    const H = v.h,
      rainNow = (c.precipitation ?? 0) > 0 || (c.snowfall ?? 0) > 0;
    if (EX.kind === "temp" && hr != null)
      lines.push(
        `Temperature at ${tzClock(H.time[hr] * 1000, tz)}: <b>${deg(H.temperature_2m[hr])}</b>, feels ${deg(H.apparent_temperature[hr])}`,
      );
    else if (EX.kind === "wind" && hr != null)
      lines.push(
        `Wind at ${tzClock(H.time[hr] * 1000, tz)}: <b>${dirName(H.wind_direction_10m[hr])} ${spd(H.wind_speed_10m[hr])}</b>, gusts ${spd(H.wind_gusts_10m[hr])}`,
      );
    else if (LOOP.timer && LOOP.frames[LOOP.i]?.kind === "fc") {
      const t = LOOP.frames[LOOP.i].at,
        i = H.time.findIndex(x => Math.abs(x * 1000 - t) < HOUR / 2);
      if (i >= 0)
        lines.push(
          `Forecast clouds at ${tzClock(t, tz)}: <b>${Math.round(H.cloud_cover[i])}%</b> (low ${Math.round(H.cloud_cover_low[i])} / mid ${Math.round(H.cloud_cover_mid[i])} / high ${Math.round(H.cloud_cover_high[i])})`,
        );
    } else if (MAP.on.radar && !EX.kind)
      lines.push(
        rainNow
          ? `Radar: ${c.snowfall > 0 ? "snow" : "rain"} now (${(c.precipitation ?? 0).toFixed(1)} mm/h)`
          : `Radar: no rain or snow right now · next 3 h chance ${Math.max(...H.precipitation_probability.slice(0, 3).map(x => x ?? 0))}%`,
      );
  } else lines.push("Weather: " + esc(wx.reason?.message ?? "unavailable"));
  if (EX.kind === "smoke" && air.status === "fulfilled" && air.value) {
    const a = air.value;
    lines.push(
      `Haze (model): aerosol depth ${a.aerosol_optical_depth?.toFixed(2) ?? "--"} · PM2.5 ${a.pm2_5?.toFixed(1) ?? "--"} · AQI ${a.us_aqi ?? "--"}`,
    );
  }
  if (EX.kind === "fire" && EX.fires?.length) {
    const n = EX.fires.map(f => ({ ...f, d: miles(lat, lon, f.lat, f.lon) })).sort((x, y) => x.d - y.d)[0];
    lines.push(`Nearest named wildfire: ${esc(n.name)}, ${Math.round(n.d)} mi ${dirName(bearing(lat, lon, n.lat, n.lon))}`);
  }
  if (lp.status === "fulfilled" && lp.value)
    lines.push(`Sky: ${lp.value.mpsas.toFixed(2)} mag/arcsec² <small>(light pollution atlas, zone ${lp.value.zone})</small>`);
  if (MAP.sat && SAT[MAP.sat]?.at && !EX.kind) lines.push(`<small>Satellite picture from ${clock(SAT[MAP.sat].at)}</small>`);
  lines.push(
    `<button class="mini" data-use-pt="${lat.toFixed(5)},${lon.toFixed(5)}">◎ Use this spot</button> <button class="mini" data-save-pt="${lat.toFixed(4)},${lon.toFixed(4)}">☆ Save place</button>`,
  );
  pop.setContent(`<div class="pt">${lines.map(x => `<p>${x}</p>`).join("")}</div>`);
}
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-use-pt]");
  if (!b) return;
  const [lat, lon] = b.dataset.usePt.split(",").map(Number);
  b.textContent = "Moving here…";
  b.disabled = true;
  const n = await nameSpot(lat, lon).catch(() => ({ name: "My location" }));
  const name = n.name === "My location" || !n.name ? lat.toFixed(4) + ", " + lon.toFixed(4) : "Near " + n.name;
  document.dispatchEvent(new CustomEvent("use-place", { detail: { id: "c" + Date.now(), ...n, name, lat, lon } }));
  window.L && b.closest(".leaflet-popup") && b.textContent && (b.textContent = "◉ Using this spot");
});
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-save-pt]");
  if (!b) return;
  const [lat, lon] = b.dataset.savePt.split(",").map(Number),
    n = await nameSpot(lat, lon);
  S.saved.push({
    id: "s" + Date.now(),
    ...n,
    name: n.name === "My location" ? lat.toFixed(2) + ", " + lon.toFixed(2) : "Near " + n.name,
    lat,
    lon,
  });
  store.set("saved", S.saved);
  b.textContent = "★ Saved";
  b.disabled = true;
});
