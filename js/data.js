// Data loaders. Weather comes back in Celsius and km/h; the screens convert.
import { HOUR, sunAlt, readSheet } from "./astro.js?v=1798181928";

export const SHEET =
  "https://docs.google.com/spreadsheets/d/1JIB8_D0bfzETF40m1bwZYjDbKVsWinMlfiZvPdXuIfk/gviz/tq?tqx=out:csv&headers=1&sheet=Sheet1";
export const HOME = { id: "home", name: "Johnson City", admin: "Tennessee", cc: "US", lat: 36.3134, lon: -82.3535 };
export const JANE = { id: "jane", name: "Jane Bald", admin: "Roan Highlands", cc: "US", lat: 36.1093, lon: -82.0917, elev: 1770 };
export const STATES = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
  DC: "District of Columbia",
};
export const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const placeLabel = p => {
  const a = Object.keys(STATES).find(k => STATES[k] === p.admin) ?? p.admin;
  return a ? p.name + ", " + a : p.name;
};

const r1 = v => (v == null ? null : Math.round(v * 10) / 10);
const getJSON = async (url, opts) => {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(new URL(url).hostname + " answered " + r.status);
  return r.json();
};

// Open-Meteo forecast (the "Model" source; also gives the place's time zone and daily sun times).
export async function loadModel(p) {
  const u =
    "https://api.open-meteo.com/v1/forecast?latitude=" +
    p.lat.toFixed(4) +
    "&longitude=" +
    p.lon.toFixed(4) +
    "&current=temperature_2m,apparent_temperature,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,is_day,relative_humidity_2m,uv_index" +
    "&daily=temperature_2m_max,temperature_2m_min,uv_index_max,sunrise,sunset,cloud_cover_mean,wind_speed_10m_max,wind_direction_10m_dominant,precipitation_probability_max,precipitation_sum,snowfall_sum,weather_code" +
    "&hourly=uv_index,temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,snowfall,precipitation_probability,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,dew_point_2m" +
    "&forecast_hours=72&forecast_days=16&timezone=auto&timeformat=unixtime" +
    (p.elev != null ? "&elevation=" + p.elev : "");
  const d = await getJSON(u),
    c = d.current,
    y = d.daily,
    h = d.hourly;
  const from = Math.max(
    0,
    h.time.findIndex(t => t * 1000 > c.time * 1000 - HOUR),
  );
  return {
    zone: d.timezone,
    elev: p.elev ?? d.elevation ?? null,
    at: c.time * 1000,
    now: {
      t: c.temperature_2m,
      feel: c.apparent_temperature,
      cloud: c.cloud_cover,
      w: c.wind_speed_10m,
      g: c.wind_gusts_10m,
      dir: c.wind_direction_10m,
      code: c.weather_code,
      day: c.is_day === 1,
      rh: c.relative_humidity_2m,
      uv: c.uv_index ?? null,
    },
    days: y.time.map((t, i) => ({
      at: t * 1000,
      hi: y.temperature_2m_max[i],
      lo: y.temperature_2m_min[i],
      uvMax: y.uv_index_max?.[i] ?? null,
      rise: y.sunrise[i] * 1000,
      set: y.sunset[i] * 1000,
      cloud: y.cloud_cover_mean?.[i] ?? null,
      w: y.wind_speed_10m_max?.[i] ?? null,
      dir: y.wind_direction_10m_dominant?.[i] ?? null,
      pop: y.precipitation_probability_max?.[i] ?? null,
      mm: y.precipitation_sum?.[i] ?? null,
      sn: y.snowfall_sum?.[i] ?? null,
      code: y.weather_code?.[i] ?? 0,
    })),
    hr: h.time.slice(from).map((t, k) => {
      const i = from + k;
      return {
        t: t * 1000,
        uv: h.uv_index?.[i] ?? null,
        T: r1(h.temperature_2m[i]),
        feel: r1(h.apparent_temperature?.[i]),
        code: h.weather_code[i] ?? 0,
        day: h.is_day[i] === 1,
        w: r1(h.wind_speed_10m[i]),
        g: r1(h.wind_gusts_10m?.[i]),
        dir: h.wind_direction_10m[i],
        mm: r1(h.precipitation[i] ?? 0),
        sn: r1(h.snowfall[i] ?? 0),
        pop: h.precipitation_probability[i] ?? 0,
        cl: h.cloud_cover?.[i] ?? 0,
        lo: h.cloud_cover_low?.[i] ?? 0,
        mid: h.cloud_cover_mid?.[i] ?? 0,
        hi: h.cloud_cover_high?.[i] ?? 0,
        rh: h.relative_humidity_2m?.[i] ?? null,
        dew: r1(h.dew_point_2m?.[i]),
      };
    }),
  };
}

export async function loadAir(p) {
  const j = await getJSON(
    "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" +
      p.lat.toFixed(4) +
      "&longitude=" +
      p.lon.toFixed(4) +
      "&current=us_aqi,pm2_5,pm10,aerosol_optical_depth,ozone&hourly=us_aqi,aerosol_optical_depth&forecast_hours=24&timezone=auto&timeformat=unixtime",
  );
  const cu = j.current ?? {},
    hh = j.hourly;
  return {
    at: (cu.time ?? 0) * 1000,
    aqi: cu.us_aqi ?? null,
    pm25: cu.pm2_5 ?? null,
    pm10: cu.pm10 ?? null,
    aod: cu.aerosol_optical_depth ?? null,
    o3: cu.ozone ?? null,
    hr: hh ? hh.time.map((t, i) => ({ t: t * 1000, a: hh.us_aqi[i] ?? null, d: hh.aerosol_optical_depth[i] ?? null })) : [],
  };
}
export const aqiCat = v =>
  v <= 50
    ? ["Good", "#00E400", "#1B2633"]
    : v <= 100
      ? ["Moderate", "#FFFF00", "#1B2633"]
      : v <= 150
        ? ["Unhealthy for some", "#FF7E00", "#1B2633"]
        : v <= 200
          ? ["Unhealthy", "#FF0000", "#FFFFFF"]
          : v <= 300
            ? ["Very unhealthy", "#8F3F97", "#FFFFFF"]
            : ["Hazardous", "#7E0023", "#FFFFFF"];
export const hazeOf = d => (d < 0.1 ? "Clear" : d < 0.2 ? "Slight haze" : d < 0.4 ? "Hazy" : d < 0.8 ? "Smoky" : "Heavy smoke");

// National Weather Service (US only).
const NWS = "https://api.weather.gov",
  GJ = { headers: { Accept: "application/geo+json" } };
const ok = u => typeof u === "string" && u.startsWith(NWS + "/");
const toC = (v, u) => r1(u === "C" ? v : (v - 32) / 1.8);
const mphOf = s => Math.max(0, ...(String(s ?? "").match(/\d+/g) ?? []).map(Number));
const codeOf = t =>
  /thunder/i.test(t)
    ? 95
    : /snow|flurr|sleet|ice/i.test(t)
      ? 71
      : /drizzle/i.test(t)
        ? 51
        : /rain|shower/i.test(t)
          ? 61
          : /fog|haze|smoke/i.test(t)
            ? 45
            : /mostly cloudy|^cloudy|overcast/i.test(t)
              ? 3
              : /partly|mostly (sunny|clear)/i.test(t)
                ? 2
                : 0;
const pointCache = new Map();
export async function nwsPoint(p) {
  const key = p.lat.toFixed(4) + "," + p.lon.toFixed(4);
  if (!pointCache.has(key)) {
    const r = await fetch(NWS + "/points/" + key, GJ);
    if (r.status >= 500) throw new Error("NWS answered " + r.status);
    const q = r.ok ? ((await r.json()).properties ?? {}) : null;
    pointCache.set(key, q && ok(q.forecastHourly) ? { st: q.observationStations, hr: q.forecastHourly, dy: q.forecast } : null);
  }
  return pointCache.get(key);
}
export async function loadNws(p, now = Date.now()) {
  const pt = await nwsPoint(p);
  if (!pt) throw new Error("NWS covers US places only");
  const [ja, jb] = (await Promise.all([getJSON(pt.hr, GJ), getJSON(pt.dy, GJ)])).map(j => j.properties ?? {});
  const hr = (ja.periods ?? [])
    .filter(q => Date.parse(q.endTime) > now)
    .slice(0, 72)
    .map(q => {
      const tx = q.shortForecast ?? "",
        d = COMPASS.indexOf(q.windDirection),
        t = Date.parse(q.startTime);
      return {
        t,
        T: toC(q.temperature, q.temperatureUnit),
        code: codeOf(tx),
        day: sunAlt(t + 1800000, p.lat, p.lon) > -0.8,
        w: r1(mphOf(q.windSpeed) * 1.609),
        dir: d < 0 ? null : d * 22.5,
        pop: q.probabilityOfPrecipitation?.value ?? 0,
        rh: q.relativeHumidity?.value ?? null,
        dew: r1(q.dewpoint?.value ?? null),
        tx,
      };
    });
  const days = (jb.periods ?? []).map(q => ({
    name: q.name,
    day: q.isDaytime,
    t: Date.parse(q.startTime),
    T: toC(q.temperature, q.temperatureUnit),
    tx: q.shortForecast,
    long: q.detailedForecast,
    pop: q.probabilityOfPrecipitation?.value ?? null,
    wind: q.windSpeed,
    dir: q.windDirection,
    code: codeOf(q.shortForecast ?? ""),
  }));
  return { at: Date.parse(ja.updateTime ?? ja.generatedAt ?? "") || now, el: ja.elevation?.value ?? null, hr, days };
}
// Station: the NWS lists the observation stations near a forecast point, but not strictly by distance and without
// regard to height. Take the first 12 it lists, rank them by distance with every 300 ft of height difference
// counting like an extra mile (mountain valleys and ridges differ a lot), then use the best-ranked one whose latest
// reading has a temperature and is under 2 hours old.
const stationCache = new Map();
const stMiles = (a, b, c, d) => {
  const r = Math.PI / 180,
    x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 7917.5 * Math.asin(Math.sqrt(x));
};
export async function loadStation(p) {
  const key = p.lat.toFixed(4) + "," + p.lon.toFixed(4) + "," + (p.elev ?? "");
  if (!stationCache.has(key)) {
    const pt = await nwsPoint(p);
    if (!pt || !ok(pt.st)) throw new Error("No US station here");
    const feats = (await getJSON(pt.st, GJ)).features ?? [];
    const here = p.elev != null ? p.elev : null; // meters
    const list = feats
      .slice(0, 12)
      .map((g, order) => {
        const f = g.properties ?? {},
          lat = g.geometry?.coordinates?.[1],
          lon = g.geometry?.coordinates?.[0];
        if (lat == null || lon == null || !f.stationIdentifier) return null;
        const elev = f.elevation?.value ?? null,
          mi = stMiles(p.lat, p.lon, lat, lon),
          dft = here != null && elev != null ? Math.abs(elev - here) * 3.281 : 0;
        return { id: f.stationIdentifier, name: f.name, lat, lon, elev, mi, order, score: mi + dft / 300 };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score);
    if (!list.length) throw new Error("No station found");
    stationCache.set(key, list);
  }
  const list = stationCache.get(key),
    fresh = 2 * 3600e3;
  // Latest readings for the best-ranked few at once; first usable one wins, in rank order.
  const tryObs = s =>
    getJSON(NWS + "/stations/" + encodeURIComponent(s.id) + "/observations/latest", GJ)
      .then(j => j.properties ?? {})
      .catch(() => ({}));
  for (let k = 0; k < list.length; k += 3) {
    const batch = list.slice(k, k + 3),
      obs = await Promise.all(batch.map(tryObs));
    for (let n = 0; n < batch.length; n++) {
      const s = batch[n],
        o = obs[n],
        at = Date.parse(o.timestamp);
      if (o.temperature?.value == null || !(Date.now() - at < fresh)) continue;
      return {
        id: s.id,
        name: s.name,
        lat: s.lat,
        lon: s.lon,
        elev: s.elev,
        rank: k + n + 1,
        of: list.length,
        nwsFirst: s.order === 0,
        at,
        t: o.temperature.value,
        feel: o.windChill?.value ?? o.heatIndex?.value ?? null,
        w: o.windSpeed?.value ?? null,
        g: o.windGust?.value ?? null,
        dir: o.windDirection?.value ?? null,
        rh: o.relativeHumidity?.value ?? null,
        text: o.textDescription || "",
      };
    }
    if (k >= 6) break; // at most 9 stations checked
  }
  throw new Error("no recent readings from nearby stations");
}

// Nearby stations through Synoptic Data (optional source; needs the person's own free Synoptic token, kept on this
// device only). Synoptic gathers many networks: NWS/FAA airports, state mesonets, wildfire (RAWS) and highway stations,
// and backyard stations (CWOP). Every reading goes through Synoptic's quality checks, and flagged values are dropped.
// Professional networks come first; a backyard station is used only when no professional one is within 25 miles.
const SYN = "https://api.synopticdata.com/v2";
const miles = (a, b, c, d) => {
  const r = Math.PI / 180,
    x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 7917.5 * Math.asin(Math.sqrt(x));
};
const synNets = new Map(); // network id -> { short, long }
const BACKYARD = /APRSWXNET|CWOP|citizen/i;
export async function loadSynoptic(p, token) {
  if (!token) throw new Error("needs your Synoptic token");
  if (!synNets.size) {
    const n = await getJSON(SYN + "/networks?token=" + encodeURIComponent(token)).catch(() => null);
    for (const x of n?.MNET ?? []) synNets.set(String(x.ID), { short: x.SHORTNAME || "", long: x.LONGNAME || "" });
  }
  const u =
    SYN +
    "/stations/latest?token=" +
    encodeURIComponent(token) +
    "&radius=" +
    p.lat.toFixed(4) +
    "," +
    p.lon.toFixed(4) +
    ",40&limit=40&within=120&status=active&units=metric&qc_checks=all&qc_remove_data=on" +
    "&vars=air_temp,wind_speed,wind_gust,wind_direction,relative_humidity,wind_chill,heat_index,weather_condition";
  const j = await getJSON(u);
  if (j?.SUMMARY?.RESPONSE_CODE !== 1 && !j?.STATION?.length) throw new Error(j?.SUMMARY?.RESPONSE_MESSAGE || "no stations nearby");
  const val = (ob, name) => {
    const k = Object.keys(ob ?? {}).find(k => k.startsWith(name + "_value"));
    return k ? ob[k] : null;
  };
  const here = (p.elev ?? null) != null ? p.elev * 3.281 : null; // ft
  const list = (j.STATION ?? [])
    .map(st => {
      const t = val(st.OBSERVATIONS, "air_temp");
      if (t?.value == null) return null;
      const lat = +st.LATITUDE,
        lon = +st.LONGITUDE,
        mi = miles(p.lat, p.lon, lat, lon),
        ft = st.ELEVATION != null && st.ELEVATION !== "" ? +st.ELEVATION : null,
        net = synNets.get(String(st.MNET_ID)) ?? { short: "", long: "" },
        backyard = BACKYARD.test(net.short + " " + net.long);
      // Closest first, with every 300 ft of height difference counting like an extra mile.
      const score = mi + (here != null && ft != null ? Math.abs(ft - here) / 300 : 0);
      return { st, t, lat, lon, mi, ft, net, backyard, score };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score);
  const pro = list.filter(x => !x.backyard && x.mi <= 25),
    pick = pro[0] ?? list[0];
  if (!pick) throw new Error("no recent readings nearby");
  const ob = pick.st.OBSERVATIONS,
    ms = v => (v?.value != null ? v.value * 3.6 : null); // m/s -> km/h, like the NWS readings
  return {
    id: pick.st.STID,
    name: pick.st.NAME,
    lat: pick.lat,
    lon: pick.lon,
    elev: pick.ft != null ? pick.ft / 3.281 : null, // meters, like the NWS station
    net: pick.net.short || "",
    netLong: pick.net.long || "",
    backyard: pick.backyard,
    others: list.length - 1,
    at: Date.parse(pick.t.date_time),
    t: pick.t.value,
    feel: val(ob, "wind_chill")?.value ?? val(ob, "heat_index")?.value ?? null,
    w: ms(val(ob, "wind_speed")),
    g: ms(val(ob, "wind_gust")),
    dir: val(ob, "wind_direction")?.value ?? null,
    rh: val(ob, "relative_humidity")?.value ?? null,
    text: val(ob, "weather_condition")?.value || "",
  };
}

// Places.
export async function searchPlaces(text) {
  const [name, where = ""] = String(text)
      .split(",")
      .map(x => x.trim()),
    want = (STATES[where.toUpperCase()] ?? where).toLowerCase();
  if (!name) return [];
  const all =
    (await getJSON("https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=" + encodeURIComponent(name)))
      .results ?? [];
  return all
    .filter(x => !want || [x.admin1, x.country, x.country_code].some(v => String(v ?? "").toLowerCase() === want))
    .map(x => ({
      id: "g" + x.id,
      name: x.name,
      admin: x.admin1 ?? x.country ?? "",
      cc: x.country_code ?? "",
      lat: x.latitude,
      lon: x.longitude,
    }));
}
export async function nameSpot(lat, lon) {
  try {
    const j = await getJSON(
      "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" + lat + "&longitude=" + lon + "&localityLanguage=en",
    );
    return { name: j.city || j.locality || "My location", admin: j.principalSubdivision || j.countryName || "", cc: j.countryCode || "" };
  } catch {
    return { name: "My location", admin: "", cc: "" };
  }
}

// The ASTRO sheet, read live.
const OLD_SHEET = "https://docs.google.com/spreadsheets/d/1R_2qJ8rxaCcktgMAxTlnjt4kFB8NKQO4iEQ1eaXlHsk/gviz/tq?tqx=out:csv&headers=1";
// Reads the Claude-linked sheet; falls back to the original sheet if it can't be read.
export async function loadEvents() {
  for (const url of [SHEET, OLD_SHEET]) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const ev = readSheet(await r.text());
      if (ev.length) {
        ev.fallback = url === OLD_SHEET;
        return ev;
      }
    } catch {}
  }
  throw new Error("Couldn't read the events sheet");
}

// Radar frames from RainViewer (past 2 hours, 10-minute steps, zoom 7 at most).
export async function radarFrames() {
  const j = await getJSON("https://api.rainviewer.com/public/weather-maps.json");
  return { host: j.host, frames: j.radar?.past ?? [] };
}

// Real monitor readings (EPA AirNow), saved once an hour by the repository's GitHub job.
export async function loadAirNow() {
  const r = await fetch("data/airnow.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("AirNow file answered " + r.status);
  return r.json();
}

// NOAA Space Weather Prediction Center: Kp now, the 3-day Kp forecast, and the 30-minute aurora forecast (OVATION).
const SWPC = "https://services.swpc.noaa.gov";
const utc = s => Date.parse(String(s).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? "" : "Z"));
export async function loadAurora() {
  const [now, fc, ov] = await Promise.allSettled([
    getJSON(SWPC + "/json/planetary_k_index_1m.json"),
    getJSON(SWPC + "/products/noaa-planetary-k-index-forecast.json"),
    getJSON(SWPC + "/json/ovation_aurora_latest.json"),
  ]);
  const out = { kp: null, fc: [], ov: null, errs: [] };
  if (now.status === "fulfilled" && now.value.length) {
    const x = now.value[now.value.length - 1];
    out.kp = { t: utc(x.time_tag), v: x.estimated_kp ?? x.kp_index };
  } else out.errs.push("Kp now");
  if (fc.status === "fulfilled") {
    const rows = fc.value,
      head = Array.isArray(rows[0]) ? rows[0] : null;
    out.fc = (head ? rows.slice(1).map(r => Object.fromEntries(head.map((k, i) => [k, r[i]]))) : rows)
      .map(r => ({
        t: utc(r.time_tag),
        v: parseFloat(r.kp ?? r.Kp),
        kind: String(r.observed ?? r.kind ?? "").toLowerCase(),
        g: r.noaa_scale ?? null,
      }))
      .filter(r => !isNaN(r.t) && !isNaN(r.v));
  } else out.errs.push("Kp forecast");
  if (ov.status === "fulfilled") {
    const o = ov.value,
      grid = new Float32Array(360 * 181);
    for (const [lon, lat, p] of o.coordinates ?? []) grid[((lat + 90) | 0) * 360 + ((((lon % 360) + 360) % 360) | 0)] = p;
    out.ov = { obs: utc(o["Observation Time"]), fc: utc(o["Forecast Time"]), grid };
  } else out.errs.push("aurora map");
  return out;
}
export const ovAt = (ov, lat, lon) =>
  ov.grid[Math.max(0, Math.min(180, Math.round(lat) + 90)) * 360 + (((Math.round(lon) % 360) + 360) % 360)];

// Light pollution: David Lorenz's World Atlas of Artificial Night Sky Brightness (2025 edition), read from his site.
// Values come from his binary tiles (600 × 600 points, 1/120°, 65S–75N), decoded the same way his own viewer does.
export const LP_YEAR = 2025;
const LP_ZONES = [
  [0.01, "0", "#000000"],
  [0.06, "1a", "#222222"],
  [0.11, "1b", "#424242"],
  [0.19, "2a", "#142F72"],
  [0.33, "2b", "#2154D8"],
  [0.58, "3a", "#0F5714"],
  [1.0, "3b", "#1FA12A"],
  [1.73, "4a", "#6E641E"],
  [3.0, "4b", "#B8A625"],
  [5.2, "5a", "#BF641E"],
  [9.0, "5b", "#FD9650"],
  [15.59, "6a", "#FB5A49"],
  [27.0, "6b", "#FB998A"],
  [46.77, "7a", "#A0A0A0"],
  [Infinity, "7b", "#F2F2F2"],
];
export const lpZones = () => LP_ZONES.map(([lim, z, c]) => ({ lim, z, c, mag: 22 - (5 * Math.log(1 + lim)) / Math.log(100) }));
const lpCache = new Map();
async function gunzip(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u; // already decompressed by the browser
  const out = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return new Uint8Array(out);
}
export async function lpAt(lat, lon) {
  if (lat < -65 || lat >= 75) return null;
  const fromDL = (((lon + 180) % 360) + 360) % 360,
    fromS = lat + 65,
    tx = Math.floor(fromDL / 5) + 1,
    ty = Math.floor(fromS / 5) + 1;
  const url = "https://djlorenz.github.io/astronomy/binary_tiles/" + LP_YEAR + "/binary_tile_" + tx + "_" + ty + ".dat.gz";
  if (!lpCache.has(url))
    lpCache.set(
      url,
      fetch(url)
        .then(r => {
          if (!r.ok) throw new Error("Atlas answered " + r.status);
          return r.arrayBuffer();
        })
        .then(gunzip)
        .then(u => new Int8Array(u.buffer, u.byteOffset, u.byteLength)),
    );
  let d;
  try {
    d = await lpCache.get(url);
  } catch (e) {
    lpCache.delete(url);
    throw e;
  }
  const ix = Math.round(120 * (fromDL - 5 * (tx - 1) + 1 / 240)),
    iy = Math.round(120 * (fromS - 5 * (ty - 1) + 1 / 240));
  let change = 0;
  for (let i = 1; i < iy; i++) change += d[600 * i + 1];
  for (let i = 1; i < ix; i++) change += d[600 * (iy - 1) + 1 + i];
  const ratio = (5 / 195) * (Math.exp(0.0195 * (128 * d[0] + d[1] + change)) - 1),
    mpsas = 22 - (5 * Math.log(1 + ratio)) / Math.log(100);
  const zone = LP_ZONES.find(z => ratio < z[0]);
  return { ratio, mpsas, zone: zone[1], color: zone[2] };
}

// UV index category (WHO/EPA scale): label and colors.
export const uvCat = v =>
  v < 3
    ? ["Low", "#5CD67A", "#0B1220"]
    : v < 6
      ? ["Moderate", "#F4D35E", "#0B1220"]
      : v < 8
        ? ["High", "#FF8A3D", "#0B1220"]
        : v < 11
          ? ["Very high", "#E5383B", "#FFFFFF"]
          : ["Extreme", "#B07CFF", "#0B1220"];
