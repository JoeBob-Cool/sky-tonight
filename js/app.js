// Sky Tonight web app: screens and state. Math lives in astro.js, data loading in data.js.
import { HOUR, DAY, RAD, dayAt, dayOf, moonAt, moonTimes, moonUp, sunAlt, sunDay } from "./astro.js?v=1798011632";
import {
  HOME,
  JANE,
  COMPASS,
  placeLabel,
  loadModel,
  loadAir,
  aqiCat,
  hazeOf,
  nwsPoint,
  loadNws,
  loadStation,
  searchPlaces,
  nameSpot,
  loadEvents,
  radarFrames,
  loadAirNow,
  loadAurora,
  ovAt,
  lpAt,
  lpZones,
  LP_YEAR,
  uvCat,
} from "./data.js?v=1798011632";
import { drawMoon } from "./moon3d.js?v=1798011632";
import { rateEvent, ratingEnv, compassOf } from "./rating.js?v=1798011632";

const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem("sky." + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("sky." + k, JSON.stringify(v));
    } catch {}
  },
};

const S = {
  place: store.get("place", HOME),
  saved: store.get("saved", [HOME, JANE]),
  unit: store.get("unit", "F"),
  src: store.get("src", null),
  w: null,
  nw: null,
  st: null,
  aq: null,
  ev: [],
  evMode: "up",
  open: new Set(),
  tw: store.get("tw", "one"),
  us: true,
  loading: false,
};

// ---------- units and formatting ----------
const F = () => S.unit === "F";
const deg = c => (c == null || isNaN(c) ? "--" : Math.round(F() ? c * 1.8 + 32 : c)) + "°";
const spd = k => (k == null ? "--" : Math.round(F() ? k / 1.609 : k) + (F() ? " mph" : " km/h"));
const zone = () => S.w?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmt = (ms, o) => (ms == null || isNaN(ms) ? "--" : new Intl.DateTimeFormat("en-US", { timeZone: zone(), ...o }).format(new Date(ms)));
const clock = ms => fmt(ms, { hour: "numeric", minute: "2-digit" });
const hourOnly = ms => fmt(ms, { hour: "numeric" });
const wkday = ms => fmt(ms, { weekday: "short" });
const md = ms => fmt(ms, { month: "numeric", day: "numeric" });
const dirName = d => (d == null ? "" : COMPASS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16]);
const span = ms => {
  const m = Math.round(ms / 60000);
  return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " m";
};
const today = () => dayOf(Date.now(), zone());
const midnightOf = day => {
  const d0 = S.w?.days?.[0];
  if (d0) {
    const i = day - dayOf(d0.at, zone());
    return S.w.days[i]?.at ?? d0.at + i * DAY;
  }
  return day * DAY + new Date().getTimezoneOffset() * 60000;
};

// ---------- little pictures ----------
const arrow = d =>
  `<svg class="arrow" viewBox="0 0 20 20" style="transform:rotate(${(d ?? 0) + 180}deg)"><path d="M10 2l4.5 13L10 12l-4.5 3z" fill="var(--accent)"/></svg>`;
const SKY = {
  sun: '<circle cx="16" cy="16" r="6" fill="#F6CF57"/><g stroke="#F6CF57" stroke-width="2" stroke-linecap="round"><path d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1"/></g>',
  moon: '<path d="M20.5 5.5a11 11 0 1 0 6 16.2A9 9 0 0 1 20.5 5.5z" fill="#E9D99A"/>',
  cloud: '<path d="M9 25h14.5a5.5 5.5 0 0 0 .6-11 7.5 7.5 0 0 0-14.3 2A4.5 4.5 0 0 0 9 25z" fill="#C3CDD8"/>',
};
const skyIcon = (code, day, cloudPct) => {
  const c = code ?? 0,
    body = day ? SKY.sun : SKY.moon;
  const part = `<g transform="translate(-5 -5) scale(.8)">${body}</g><g transform="translate(3 3) scale(.9)">${SKY.cloud}</g>`;
  const drops = col => `<g stroke="${col}" stroke-width="2" stroke-linecap="round"><path d="M11 27l-1 3M16 27l-1 3M21 27l-1 3"/></g>`;
  let g;
  if (c >= 95) g = SKY.cloud + '<path d="M17 22l-3 5h3l-2 4" stroke="#F6CF57" stroke-width="2" fill="none"/>';
  else if ((c >= 71 && c <= 77) || c === 85 || c === 86)
    g =
      SKY.cloud +
      '<g fill="#FFFFFF"><circle cx="11" cy="28.5" r="1.5"/><circle cx="16" cy="29.5" r="1.5"/><circle cx="21" cy="28.5" r="1.5"/></g>';
  else if (c >= 51) g = SKY.cloud + drops("#8AB4FF");
  else if (c === 45 || c === 48)
    g = '<g stroke="#C3CDD8" stroke-width="2.4" stroke-linecap="round"><path d="M6 11h20M4 16h24M6 21h20M9 26h14"/></g>';
  else if (c === 3 || (cloudPct ?? 0) > 85) g = SKY.cloud;
  else if (c >= 1 || (cloudPct ?? 0) > 25) g = part;
  else g = body;
  return `<svg class="sky" viewBox="0 0 32 32" aria-hidden="true">${g}</svg>`;
};
const CODES = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Freezing fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Showers",
  81: "Showers",
  82: "Heavy showers",
  85: "Snow showers",
  86: "Snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm, hail",
  99: "Thunderstorm, hail",
};
const moonSvg = m => {
  const r = 46,
    c = 50,
    k = Math.cos(m.turn * 2 * Math.PI),
    rx = Math.abs(k) * r;
  const gibbous = m.lit > 0.5,
    path = `M${c} ${c - r} A${r} ${r} 0 0 1 ${c} ${c + r} A${rx.toFixed(2)} ${r} 0 0 ${gibbous ? 1 : 0} ${c} ${c - r}Z`;
  return `<svg viewBox="0 0 100 100" role="img" aria-label="${esc(m.name)}, ${Math.round(m.lit * 100)}% lit"><circle cx="${c}" cy="${c}" r="${r}" fill="#2C3A4E"/><path d="${path}" fill="#F1E6B8" ${m.waxing ? "" : `transform="translate(100 0) scale(-1 1)"`}/><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#5E7590" stroke-width="1"/></svg>`;
};
const rateBox = r =>
  r == null ? "" : `<span class="rate${r <= 3 ? " lo3" : ""}" aria-label="Rating ${r} of 10 here">${r}<small>/10</small></span>`;
// ---------- location-based ratings (js/rating.js) ----------
const evKey = e => e.d + e.n;
const locRate = e => S.rate?.get(evKey(e)) ?? null;
// The day shown for an event: the computed night or moment when there is one, else the sheet's date.
const evDay = e => {
  const R = locRate(e);
  if (!R) return e.d;
  if (R.night) return dayOf(R.night.start, zone());
  const M = keyMoment(R);
  return M ? dayOf(M.start + (R.kind === "moon" || R.kind === "season" ? 30 * 60e3 : 0), zone()) : e.d;
};
async function computeRatings() {
  if (!window.Astronomy || !S.ev?.length) return;
  const p = S.place,
    tag = p.lat + "," + p.lon;
  S.rateTag = tag;
  let env;
  try {
    env = await ratingEnv(p, lpAt);
  } catch {
    env = { wx: null, aod: null, clim: null, sqm: null };
  }
  const out = new Map();
  for (let i = 0; i < S.ev.length; i++) {
    if (S.rateTag !== tag) return; // place changed meanwhile
    const r = rateEvent(S.ev[i], p, env);
    if (r) out.set(evKey(S.ev[i]), r);
    if (i % 4 === 3) await new Promise(res => setTimeout(res, 0)); // keep the page responsive
  }
  S.rate = out;
  S.rateEnv = env;
  renderNext();
  renderEvents();
}
const dtShort = ms => fmt(ms, { weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
const pct = v => Math.round(v * 100) + "%";
const md2y = ms => fmt(ms, { month: "numeric", day: "numeric", year: "numeric" });
const posTxt = (alt, az) => `${Math.round(az)}° ${compassOf(az)}, ${Math.round(alt)}° high`;
const awayFromHome = () => {
  const p = S.place,
    dLat = (p.lat - HOME.lat) * 111,
    dLon = (p.lon - HOME.lon) * 111 * Math.cos(HOME.lat * RAD);
  return Math.hypot(dLat, dLon) > 150;
};
function clearTxt(R) {
  if (R.clear == null) return "No cloud data yet";
  return R.src === "forecast" ? `${pct(R.clear)} clear (forecast)` : `${pct(R.clear)} clear on a typical year (10-year history)`;
}
// The event's key time span, from the computed result (not the sheet's date).
function keyMoment(R) {
  if (!R) return null;
  if (R.kind === "meteor" && R.night) return { start: R.win?.start ?? R.night.start, end: R.win?.end ?? R.night.end, what: "Good window" };
  if ((R.kind === "lunar" || R.kind === "solar") && R.contacts?.length) {
    const seen = R.contacts.filter(c => c.alt > 0),
      c = seen.length ? seen : R.contacts;
    return { start: c[0].ms, end: c[c.length - 1].ms, what: "Eclipse" };
  }
  if (R.kind === "moon" && R.pick) return { start: R.pick.ms - 30 * 60e3, end: R.pick.ms + 30 * 60e3, what: R.pick.what };
  if (R.kind === "season" && R.sun?.length) {
    const b = R.sun.filter(x => x.c != null).sort((a, b) => b.c - a.c)[0] ?? R.sun[0];
    return { start: b.ms - 30 * 60e3, end: b.ms + 30 * 60e3, what: b.what };
  }
  return null;
}
// Weather over the key time span, from the 16-day hourly forecast used by the ratings.
function liveWx(m) {
  const w = S.rateEnv?.wx;
  if (!m) return null;
  const a = m.start - HOUR,
    b = m.end + HOUR;
  if (!w || !w.t.length) return null;
  const last = w.t[w.t.length - 1];
  if (a > last) return `Forecast reaches this on ${md(a - 16 * DAY)} (16 days ahead).`;
  const ix = w.t.map((t, i) => (t >= a && t <= b ? i : -1)).filter(i => i >= 0);
  if (!ix.length) return m.end < Date.now() ? null : "No forecast for this time.";
  const avg = k => Math.round(ix.reduce((s, i) => s + (w[k][i] ?? 0), 0) / ix.length),
    mx = k => Math.max(...ix.map(i => w[k][i] ?? 0)),
    mn = k => Math.min(...ix.map(i => w[k][i] ?? 1e9));
  const spread = Math.min(...ix.map(i => w.temp[i] - w.td[i]));
  return `Clouds <b>${avg("ccl")}% low · ${avg("ccm")}% mid · ${avg("cch")}% high</b> · ${deg(mn("temp")) === deg(mx("temp")) ? deg(mn("temp")) : deg(mn("temp")) + " to " + deg(mx("temp"))} · dew-point gap ${F() ? Math.round(spread * 1.8) : spread.toFixed(1)}° · gusts to ${spd(mx("gust") * 3.6)} · visibility ${Math.round(mn("vis") / 1000)} km`;
}
// Bookmark tags (pointing down) along the bottom of an event row: tiny icons when closed, icon + words when opened.
const TAG_ICON = {
  fog: '<path d="M3 6h14M1 10h16M4 14h12" />',
  wind: '<path d="M2 7h10a3 3 0 1 0-3-3M2 11h14a3 3 0 1 1-3 3M2 15h6" />',
  dew: '<path d="M10 2c3 4.5 5 7.5 5 10a5 5 0 0 1-10 0c0-2.5 2-5.5 5-10z" />',
  frost: '<path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9M7 2.5l3 2 3-2M7 17.5l3-2 3 2" />',
  burst: '<path d="M10 1l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />',
  rare: '<path d="M5 2h10M5 18h10M6 2c0 5 8 5 8 8s-8 3-8 8M14 2c0 5-8 5-8 8s8 3 8 8" />',
};
const tagKind = f => (f.k === "dew" && /frost/i.test(f.t) ? "frost" : f.k);
const tagSvg = k => `<svg viewBox="0 0 20 20" aria-hidden="true">${TAG_ICON[k] ?? ""}</svg>`;
const tagsHtml = (R, open) =>
  R?.flags?.length
    ? `<div class="tags${open ? " full" : ""}">${R.flags
        .map(f => {
          const k = tagKind(f);
          return open
            ? `<span class="tag tg-${f.k}">${tagSvg(k)}${esc(f.t)}</span>`
            : `<span class="tag mini tg-${f.k}" title="${esc(f.t)}" role="img" aria-label="${esc(f.t)}">${tagSvg(k)}</span>`;
        })
        .join("")}</div>`
    : "";
// The opened event: headline tiles, weather for the key time, sky details, sun and moon, then the sheet's facts.
function tilesHtml(R) {
  const T = [],
    tile = (k, v, sub, cls = "") =>
      T.push(`<div class="fact${cls}"><span>${k}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ""}</div>`);
  const confTxt =
    { high: "forecast, next 3 days", mid: "long-range forecast", low: "typical year only", none: "no weather data" }[R.conf] ?? "";
  const skyT = () => R.skyPure != null && tile("Sky score", `${R.skyPure}<small>/10</small>`, "geometry, moon, darkness", " t-sky");
  const condT = () =>
    R.cond2 != null &&
    tile("Conditions score", `${R.cond2}<small>/10</small>`, `clouds, haze, fog · ${confTxt}`, " t-cond c-" + (R.conf || "none"));
  tile("Rating here", `${R.score}<small>/10</small>`, "");
  let extra = null;
  if (R.kind === "meteor" && R.best) {
    tile("Visible rate", `${Math.round(R.best.vr)}<small>/hr</small>`, `best at ${clock(R.best.ms)}`);
    skyT();
    condT();
    tile("Good window", R.win ? `${R.win.hrs.toFixed(1)} h` : "none", R.win ? `${clock(R.win.start)}–${clock(R.win.end)}` : "");
  } else if ((R.kind === "lunar" || R.kind === "solar") && R.contacts?.length) {
    const mx = R.contacts.find(c => /Maximum/.test(c.label));
    tile("Eclipse", esc(R.eclKind), R.kind === "solar" ? `${pct(R.obscuration)} of the sun covered` : `${pct(R.visFrac)} visible here`);
    skyT();
    condT();
    tile("Maximum", clock(mx.ms), mx.alt > 0 ? posTxt(mx.alt, mx.az) : "below the horizon");
  } else if (R.kind === "moon" && R.pick) {
    tile(R.pick.what, clock(R.pick.ms), `${Math.round(R.pick.az)}° ${compassOf(R.pick.az)}`);
    skyT();
    condT();
    tile("Moon lit", pct(R.lit ?? 1), `${Math.abs(Math.round(R.pick.gap))} min from ${R.pick.what === "Moonrise" ? "sunset" : "sunrise"}`);
  } else if (R.kind === "season" && R.sun) {
    R.sun.slice(0, 2).forEach(x => tile(x.what, clock(x.ms), `${Math.round(x.az)}° ${compassOf(x.az)}`));
    condT();
  } else {
    skyT();
    condT();
  }
  if (!R.note)
    tile(
      "Clouds",
      R.clear == null ? "--" : pct(R.clear) + "<small> clear</small>",
      R.src === "forecast" ? "forecast" : R.src === "typical" ? "typical year" : "no data yet",
    );
  return `<div class="facts mini evtiles">${T.join("")}</div>`;
}
function skyRows(R) {
  const rows = [],
    add = (k, v) => v != null && v !== "" && rows.push(`<dt>${k}</dt><dd>${v}</dd>`);
  if (R.note) add("Note", esc(R.note));
  if (R.kind === "meteor" && R.best) {
    const m = R.moon;
    add("Best night", `${md(R.night.start)}–${md(R.night.end)}`);
    add("Radiant", posTxt(R.best.alt, R.best.az) + (R.rad.con ? ` · ${esc(R.rad.con)}` : "") + ` <small>at ${clock(R.best.ms)}</small>`);
    add("Shower strength", `${pct(R.best.actPct)} of peak at best time <small>(ZHR ${R.zhr} at peak)</small>`);
    add(
      "Moon",
      `${pct(m.lit)} lit · ` +
        (m.downAll
          ? "down all night"
          : m.upAll
            ? "up all night"
            : [m.set && "sets " + clock(m.set), m.rise && "rises " + clock(m.rise)].filter(Boolean).join(", ")),
    );
    add(
      "Darkness",
      `faintest stars mag ${R.best.lm.toFixed(1)} · sky ${R.best.sb.toFixed(2)} mag/arcsec²` +
        (R.siteSB != null ? ` <small>(light pollution alone ${R.siteSB.toFixed(2)})</small>` : ""),
    );
    add("Haze", R.aod != null ? `aerosol depth ${R.aod.toFixed(2)}` : "typical <small>(forecast starts 5 days out)</small>");
  }
  if ((R.kind === "lunar" || R.kind === "solar") && R.contacts?.length)
    add(
      "Phases",
      '<ul class="contacts">' +
        R.contacts
          .map(c => `<li><b>${esc(c.label)}</b> ${dtShort(c.ms)} · ${c.alt > 0 ? posTxt(c.alt, c.az) : "below the horizon"}</li>`)
          .join("") +
        "</ul>",
    );
  if (R.kind === "season" && R.sun)
    R.sun.forEach(
      x => x.c != null && add(x.what + " sky", `${pct(x.c)} clear <small>(${x.src === "forecast" ? "forecast" : "typical year"})</small>`),
    );
  if (R.rarity)
    add(
      "Rarity",
      `${esc(R.rarity.what)} seen from here: last ${R.rarity.last ? md2y(R.rarity.last) : "none in 25+ years"}, next ${R.rarity.next ? md2y(R.rarity.next) : "none in 20+ years"} <small>(not in the rating)</small>`,
    );
  return rows.length ? `<h3 class="sub">Sky</h3><dl>${rows.join("")}</dl>` : "";
}
function evDetail(e, R, M, wx, skyDay) {
  const pk = Date.parse(e.peakU || "");
  const about = [
    ["Type", esc(e.type)],
    ["Peak", isNaN(pk) ? esc(e.x.peak) : dtShort(pk)],
    ["Active window", esc(e.x.win)],
    ["Notes", e.x.notes ? esc(e.x.notes) + (awayFromHome() ? ' <span class="flag">written for East TN</span>' : "") : ""],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join("");
  const top = R ? tilesHtml(R) : window.Astronomy ? "" : '<p class="note">Sky math library didn\'t load; ratings unavailable.</p>';
  const wxBox = wx ? `<div class="wx"><b>Weather${M ? " · " + esc(M.what.toLowerCase()) : ""}</b><br>${wx}</div>` : "";
  return `${top}${wxBox}${R ? skyRows(R) : ""}${evSky(e, skyDay)}<h3 class="sub">About</h3><dl>${about}</dl>`;
}

// ---------- loading ----------
function status(text, err) {
  const el = $("status");
  el.textContent = text ?? "";
  el.className = "status" + (err ? " err" : "");
}

async function loadAll() {
  if (S.loading) return;
  S.loading = true;
  status("Updating…");
  const p = S.place;
  const [w, aq, ev, pt, an] = await Promise.allSettled([loadModel(p), loadAir(p), loadEvents(), nwsPoint(p), loadAirNow()]);
  S.an = an.status === "fulfilled" ? an.value : null;
  const errs = [];
  if (w.status === "fulfilled") S.w = w.value;
  else {
    S.w = null;
    errs.push("weather");
  }
  S.aq = aq.status === "fulfilled" ? aq.value : null;
  if (ev.status === "fulfilled") S.ev = ev.value;
  else errs.push("the ASTRO sheet");
  S.us = pt.status === "fulfilled" && !!pt.value;
  if (!S.us && S.src !== "model") S.src = "model";
  if (S.src == null) S.src = S.us ? "nws" : "model";
  await loadSource(errs);
  S.loading = false;
  render();
  computeRatings();
  status(errs.length ? "Couldn't load " + errs.join(" and ") + ". Pull to refresh or tap ↻." : "", errs.length > 0);
}
async function loadSource(errs = []) {
  S.nw = S.st = null;
  if (S.src === "nws") {
    try {
      S.nw = await loadNws(S.place);
    } catch (e) {
      errs.push("NWS (" + e.message + ")");
    }
  }
  if (S.src === "st") {
    try {
      S.st = await loadStation(S.place);
    } catch (e) {
      errs.push("the station (" + e.message + ")");
    }
  }
}

// ---------- current conditions ----------
// NWS wind chill formula (°F, mph), used when a source gives temperature and wind but no feels-like.
const chill = (c, kmh) => {
  if (c == null || kmh == null) return null;
  const t = c * 1.8 + 32,
    v = kmh / 1.609;
  if (t > 50 || v <= 3) return c;
  return (35.74 + 0.6215 * t - 35.75 * v ** 0.16 + 0.4275 * t * v ** 0.16 - 32) / 1.8;
};
function current() {
  const w = S.w,
    n = w?.now;
  if (S.src === "st" && S.st?.t != null)
    return {
      t: S.st.t,
      feel: S.st.feel ?? chill(S.st.t, S.st.w),
      w: S.st.w,
      g: S.st.g,
      dir: S.st.dir,
      cond: S.st.text,
      at: S.st.at,
      cloud: n?.cloud,
      day: n?.day,
      code: n?.code,
    };
  if (S.src === "nws" && S.nw?.hr?.length) {
    const h = S.nw.hr.find(b => b.t + HOUR > Date.now()) ?? S.nw.hr[0];
    return {
      t: h.T,
      feel: chill(h.T, h.w),
      w: h.w,
      g: null,
      dir: h.dir,
      cond: h.tx,
      at: S.nw.at,
      cloud: n?.cloud,
      day: h.day,
      code: h.code,
    };
  }
  return n
    ? { t: n.t, feel: n.feel, w: n.w, g: n.g, dir: n.dir, cond: CODES[n.code] ?? "", at: w.at, cloud: n.cloud, day: n.day, code: n.code }
    : null;
}
function hiLoToday() {
  if (S.src === "nws" && S.nw?.days?.length) {
    const t = today(),
      d = S.nw.days.filter(x => dayOf(x.t, zone()) === t);
    const hi = d.find(x => x.day)?.T,
      lo = d.find(x => !x.day)?.T;
    if (hi != null || lo != null) return { hi: hi ?? S.w?.days?.[0]?.hi, lo: lo ?? S.w?.days?.[0]?.lo };
  }
  return { hi: S.w?.days?.[0]?.hi, lo: S.w?.days?.[0]?.lo };
}
const miles = (a, b, c, d) => {
  const R = 3958.8,
    x = ((c - a) * Math.PI) / 180,
    y = ((d - b) * Math.PI) / 180,
    h = Math.sin(x / 2) ** 2 + Math.cos((a * Math.PI) / 180) * Math.cos((c * Math.PI) / 180) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

function renderNow() {
  const c = current(),
    p = S.place,
    z = today(),
    start = midnightOf(z);
  $("placeName").textContent = placeLabel(p);
  $("nowTemp").textContent = c ? deg(c.t) : "--°";
  $("nowCond").textContent = c?.cond ?? "";
  const feels =
    c?.feel != null && c?.t != null && Math.abs(c.feel - c.t) >= 1
      ? (c.feel < c.t && c.w > 4.8 ? "Wind chill " : "Feels like ") + deg(c.feel)
      : "";
  const uvNow = S.w?.now?.uv;
  $("nowFeel").innerHTML =
    esc(feels) +
    (uvNow != null
      ? `${feels ? " &nbsp;·&nbsp; " : ""}<span class="uvchip${uvNow >= 8 ? " uvhot" : ""}">UV ${Math.round(uvNow)}</span>`
      : "");
  const hl = hiLoToday();
  $("nowHiLo").innerHTML = `<span class="hi">H ${deg(hl.hi)}</span> &nbsp;<span class="lo">L ${deg(hl.lo)}</span>`;
  const m = moonAt(Date.now(), zone());
  // Realistic moon when the phone can draw it; the simple drawing stays as the fallback underneath.
  if (!$("moonDisc").dataset.real) $("moonDisc").innerHTML = moonSvg(m) + '<canvas id="moon3d" aria-hidden="true"></canvas>';
  else $("moonDisc").querySelector("svg").outerHTML = moonSvg(m);
  drawMoon($("moon3d"), Date.now()).then(ok => {
    $("moonDisc").classList.toggle("real", ok);
    if (ok) $("moonDisc").dataset.real = "1";
  });
  $("moonName").textContent = m.name;
  $("moonLit").textContent = Math.round(m.lit * 100) + "% lit";
  const sd = sunDay(start, p.lat, p.lon),
    mt = moonTimes(start, p.lat, p.lon);
  const facts = [
    ["Clouds", c?.cloud != null ? Math.round(c.cloud) + "%" : "--"],
    [
      "Wind",
      c
        ? arrow(c.dir) + spd(c.w) + " " + dirName(c.dir) + (c.g ? `<small>&nbsp;g ${Math.round(F() ? c.g / 1.609 : c.g)}</small>` : "")
        : "--",
    ],
    ["Sunrise", clock(sd.sun.up)],
    ["Sunset", clock(sd.sun.down)],
    ["Moonrise", clock(mt.rise)],
    ["Moonset", clock(mt.set)],
  ];
  $("nowFacts").innerHTML = facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join("");
  let line = "";
  if (S.src === "st" && S.st?.t != null) {
    const s = S.st,
      mi = s.lat != null ? miles(p.lat, p.lon, s.lat, s.lon) : null,
      el = s.elev != null && S.w?.elev != null ? (s.elev - S.w.elev) * 3.281 : null;
    line =
      `Station ${esc(s.name)} (${esc(s.id)})` +
      (mi != null ? ` · ${mi.toFixed(1)} mi away` : "") +
      (el != null
        ? ` · ${el >= 0 ? "+" : "−"}${Math.abs(el) >= 1000 ? (Math.abs(el) / 1000).toFixed(1) + "k" : Math.round(Math.abs(el))} ft`
        : "") +
      ` · reading at ${clock(s.at)}`;
  } else if (S.src === "nws")
    line = S.nw ? `National Weather Service forecast · updated ${clock(S.nw.at)}` : "NWS unavailable, showing the forecast model";
  else
    line = S.w
      ? `Open-Meteo forecast model · ${clock(S.w.at)}` + (p.elev ? ` · at ${Math.round(p.elev * 3.281).toLocaleString()} ft` : "")
      : "";
  $("srcLine").innerHTML = line;
  $("srcSel").value = S.src ?? "model";
  for (const o of $("srcSel").options) o.disabled = o.value !== "model" && !S.us;
  $("unitBtn").textContent = F() ? "°F" : "°C";
}

// ---------- tonight ----------
const ZONES = [
  ["True dark", "var(--dark0)", -90],
  ["Astronomical", "var(--astro)", -18],
  ["Nautical", "var(--naut)", -12],
  ["Civil", "var(--civil)", -6],
  ["Daylight", "var(--day)", -0.833],
];
const zoneOf = alt => (alt < -18 ? 0 : alt < -12 ? 1 : alt < -6 ? 2 : alt < -0.833 ? 3 : 4);
// Twilight for one day, in either layout: "one" (all zones on one line) or "split" (each zone on its own line, like the widget).
function sky(day) {
  const p = S.place,
    start = midnightOf(day),
    end = midnightOf(day + 1),
    len = end - start,
    step = 5 * 60000;
  const segs = [],
    moonSegs = [];
  for (let t = start; t < end; t += step) {
    const zi = zoneOf(sunAlt(t + step / 2, p.lat, p.lon)),
      up = moonUp(t + step / 2, p.lat, p.lon) > 0;
    const last = segs[segs.length - 1];
    if (last && last.z === zi) last.n++;
    else segs.push({ z: zi, n: 1 });
    const lm = moonSegs[moonSegs.length - 1];
    if (lm && lm.up === up) lm.n++;
    else moonSegs.push({ up, n: 1 });
  }
  return {
    day,
    start,
    end,
    len,
    total: Math.round(len / step),
    segs,
    moonSegs,
    a: sunDay(start, p.lat, p.lon),
    b: sunDay(end, p.lat, p.lon),
    m: moonTimes(start, p.lat, p.lon),
  };
}
const pctOf = (X, n) => ((n / X.total) * 100).toFixed(3) + "%";
const posOf = (X, t) => (t == null ? null : Math.max(0, Math.min(100, ((t - X.start) / X.len) * 100)));
const axis = '<div class="twaxis"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>12a</span></div>';
function twOne(X, now) {
  const nowPct = posOf(X, Date.now()),
    showNow = now && Date.now() >= X.start && Date.now() < X.end;
  return `<div class="tw"><div class="twline">${X.segs.map(s => `<i style="width:${pctOf(X, s.n)};background:${ZONES[s.z][1]}" title="${ZONES[s.z][0]}"></i>`).join("")}</div>
    <div class="moonline">${X.moonSegs.map(s => `<i style="width:${pctOf(X, s.n)};background:${s.up ? "var(--accent)" : "transparent"}"></i>`).join("")}</div>
    ${showNow ? `<span class="nowmark" style="left:calc(${nowPct.toFixed(2)}% - 1px)"></span>` : ""}${axis}
    <div class="legend">${ZONES.map(([n, col]) => `<span><i style="background:${col};${n === "True dark" ? "outline:1px solid var(--track)" : ""}"></i>${n}</span>`).join("")}<span><i style="background:var(--accent)"></i>Moon up</span></div></div>
    <div class="twrows"><div><h3>Morning</h3>${[
      ["True dark ends", X.a.astro.up],
      ["Nautical dawn", X.a.nautical.up],
      ["Civil dawn", X.a.civil.up],
      ["Sunrise", X.a.sun.up],
    ]
      .map(([k, v]) => `<p><span>${k}</span>${clock(v)}</p>`)
      .join("")}</div>
    <div><h3>Evening</h3>${[
      ["Sunset", X.a.sun.down],
      ["Civil dusk", X.a.civil.down],
      ["Nautical dusk", X.a.nautical.down],
      ["True dark begins", X.a.astro.down],
    ]
      .map(([k, v]) => `<p><span>${k}</span>${clock(v)}</p>`)
      .join("")}</div></div>`;
}
function twSplit(X) {
  const a = X.a,
    rng = (x, y) => (x == null || y == null ? "–" : clock(x).replace(/ [AP]M/, "") + "–" + clock(y).replace(/ [AP]M/, ""));
  const bars = list =>
    list
      .filter(([x, y]) => x != null && y != null && y > x)
      .map(([x, y]) => `<i style="left:${posOf(X, x)}%;width:${posOf(X, y) - posOf(X, x)}%"></i>`)
      .join("");
  const dl = a.sun.up != null && a.sun.down != null ? span(a.sun.down - a.sun.up) : "";
  const rows = [
    [
      "True dark · until / from",
      "var(--dark0)",
      a.astro.up ? clock(a.astro.up) : "–",
      a.astro.down ? clock(a.astro.down) : "–",
      [
        [X.start, a.astro.up ?? (a.astro.down ? null : X.end)],
        [a.astro.down, X.end],
      ],
    ],
    [
      "Astronomical",
      "var(--astro)",
      rng(a.astro.up, a.nautical.up),
      rng(a.nautical.down, a.astro.down),
      [
        [a.astro.up, a.nautical.up],
        [a.nautical.down, a.astro.down],
      ],
    ],
    [
      "Nautical",
      "var(--naut)",
      rng(a.nautical.up, a.civil.up),
      rng(a.civil.down, a.nautical.down),
      [
        [a.nautical.up, a.civil.up],
        [a.civil.down, a.nautical.down],
      ],
    ],
    [
      "Civil",
      "var(--civil)",
      rng(a.civil.up, a.sun.up),
      rng(a.sun.down, a.civil.down),
      [
        [a.civil.up, a.sun.up],
        [a.sun.down, a.civil.down],
      ],
    ],
    [
      "Daylight" + (dl ? " · " + dl : "") + " · noon " + clock(a.noon),
      "var(--day)",
      clock(a.sun.up),
      clock(a.sun.down),
      [[a.sun.up, a.sun.down]],
    ],
    [
      "Moon · rise / set",
      "var(--accent)",
      X.m.rise ? clock(X.m.rise) : "–",
      X.m.set ? clock(X.m.set) : "–",
      (() => {
        const out = [];
        let t = X.start;
        for (const s of X.moonSegs) {
          const e = t + s.n * 5 * 60000;
          if (s.up) out.push([t, e]);
          t = e;
        }
        return out;
      })(),
    ],
  ];
  return `<div class="split">${rows.map(([n, col, l, r, sg]) => `<div class="srow"><span class="sn">${n}</span><b class="sl">${l}</b><span class="sline" style="--c:${col}">${bars(sg)}</span><b class="sr">${r}</b></div>`).join("")}
    <div class="srow"><span></span><b class="sl dim">AM</b>${axis.replace("twaxis", "twaxis sline")}<b class="sr dim">PM</b></div></div>`;
}
const twHtml = (X, now) => (S.tw === "split" ? twSplit(X) : twOne(X, now));
function darkHtml(day) {
  const p = S.place,
    X = sky(day),
    next = sky(day + 1),
    step = 5 * 60000,
    from = X.a.sun.down ?? X.start + 18 * HOUR,
    to = next.a.sun.up ?? X.end + 7 * HOUR;
  let free = 0,
    first = null,
    lastT = null,
    darkTotal = 0;
  for (let t = from; t < to; t += step) {
    const mid = t + step / 2;
    if (sunAlt(mid, p.lat, p.lon) < -18) {
      darkTotal += step;
      if (moonUp(mid, p.lat, p.lon) <= 0) {
        free += step;
        first ??= t;
        lastT = t + step;
      }
    }
  }
  const night = S.w?.hr?.filter(h => h.t >= from && h.t < to) ?? [],
    cl = night.length ? Math.round(night.reduce((s, h) => s + h.cl, 0) / night.length) : null;
  return darkTotal === 0
    ? `<b>No true dark that night</b><p>The sun stays above −18° all night here.</p>`
    : `<b>${free ? span(free) + " of moon-free dark" : "Moon up through all true dark"}</b><p>${free ? clock(first) + " to " + clock(lastT) + " · " : ""}${span(darkTotal)} of true dark in all${cl != null ? " · clouds about " + cl + "% overnight" : ""}</p>`;
}
async function placeLp() {
  const p = S.place,
    key = p.lat.toFixed(3) + "," + p.lon.toFixed(3);
  if (S.lpFor !== key) {
    S.lpFor = key;
    S.lp = null;
    try {
      S.lp = await lpAt(p.lat, p.lon);
    } catch {
      S.lp = false;
    }
  }
  const el = $("lpLine");
  if (!el) return;
  el.innerHTML = S.lp ? `Sky here: <b>${S.lp.mpsas.toFixed(2)} mag/arcsec²</b> · zone ${S.lp.zone} (light pollution atlas)` : "";
}
function renderTonight() {
  if (S.aur) return;
  const z = today() + (S.twOff ?? 0),
    off = S.twOff ?? 0;
  $("twTitle").textContent =
    off === 0
      ? "Tonight's sky"
      : off === 1
        ? "Tomorrow night"
        : off === -1
          ? "Last night"
          : "Sky on " +
            new Intl.DateTimeFormat("en-US", { weekday: "short", month: "numeric", day: "numeric", timeZone: "UTC" }).format(
              new Date(z * DAY),
            );
  $("twToday").hidden = off === 0;
  $("darkWin").innerHTML = darkHtml(z) + '<p class="lp" id="lpLine"></p>';
  placeLp();
  $("twBar").innerHTML = twHtml(sky(z), true);
  $("twRows").innerHTML = "";
  $("twMode").textContent = S.tw === "split" ? "One line" : "Split by zone";
}

// ---------- hourly ----------
function renderHourly() {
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
      <div class="pop">${h.pop ? Math.round(h.pop) + "%" + (m.sn > 0 ? " ❄" : " 💧") : "&nbsp;"}</div><div class="w">${arrow(h.dir)}${Math.round(F() ? (h.w ?? 0) / 1.609 : (h.w ?? 0))}${m.g && !nws ? "<small>/" + Math.round(F() ? m.g / 1.609 : m.g) + "</small>" : ""}</div></div>`;
    })
    .join("");
  $("hrNote").textContent =
    (nws ? "Temperature, wind and rain chance from the NWS; clouds from the forecast model. " : "") +
    "Cloud bars: high, mid, low. Darker cards are true dark. Wind " +
    (F() ? "mph" : "km/h") +
    (nws ? "." : " with gusts.");
}

// ---------- daily ----------
function renderDaily() {
  const w = S.w;
  if (!w) {
    $("days").innerHTML = "";
    return;
  }
  const nwsDay = S.src === "nws" && S.nw?.days?.length ? S.nw.days : null;
  $("days").innerHTML = w.days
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
    .join("");
}

// ---------- air ----------
function nearestMonitor() {
  const sites = S.an?.sites ?? [],
    p = S.place;
  let best = null;
  for (const s of sites) {
    const d = miles(p.lat, p.lon, s.lat, s.lon);
    if (d <= 75 && (!best || d < best.d)) best = { ...s, d };
  }
  return best;
}
function monitorHtml() {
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
function uvSummary() {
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
function renderAir() {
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

// ---------- events ----------
const evMs = e => midnightOf(e.d) || e.d * DAY;
function nightWx(e) {
  const start = midnightOf(e.d),
    d = S.w?.days?.find(x => dayOf(x.at, zone()) === e.d);
  if (!d) return e.d >= today() ? "Forecast not available yet (it reaches 16 days out)." : null;
  const hrs = S.w.hr.filter(h => h.t >= start + 20 * HOUR && h.t < start + 29 * HOUR),
    cl = hrs.length ? Math.round(hrs.reduce((s, h) => s + h.cl, 0) / hrs.length) : null;
  return `<b>${deg(d.hi)} / ${deg(d.lo)}</b> · ${esc(CODES[d.code] ?? "")} · ${d.cloud != null ? Math.round(d.cloud) + "% clouds (day avg)" : ""}${cl != null ? " · " + cl + "% clouds 8 PM–5 AM" : ""}${d.pop ? " · " + Math.round(d.pop) + "% precip" : ""} · wind to ${spd(d.w)} ${dirName(d.dir)}`;
}
function evSky(e, day = e.d) {
  const X = sky(day),
    a = X.a,
    dl = a.sun.up != null && a.sun.down != null ? span(a.sun.down - a.sun.up) : "--";
  const facts = [
    ["Sunrise", clock(a.sun.up)],
    ["Sunset", clock(a.sun.down)],
    ["Solar noon", clock(a.noon)],
    ["Daylight", dl],
    ["Moonrise", clock(X.m.rise)],
    ["Moonset", clock(X.m.set)],
  ];
  return `<h3 class="sub">Sun and moon on ${md(X.start + 12 * HOUR)}</h3><div class="facts mini">${facts.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join("")}</div>
    <div class="dark">${darkHtml(e.d)}</div>${twHtml(X, false)}`;
}
function renderNext() {
  const t = today(),
    e = [...S.ev].sort((a, b) => evDay(a) - evDay(b)).find(x => evDay(x) >= t),
    b = $("nextEvent");
  if (!e) {
    b.hidden = true;
    return;
  }
  const dd = evDay(e),
    n = dd - t;
  b.hidden = false;
  b.dataset.key = e.d + e.n;
  b.innerHTML = `<small>Next astro event</small><strong>${esc(e.s)}</strong><em>${esc(sayDay(dd))} · ${n === 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days"}${!isNaN(Date.parse(e.peakU || "")) ? " · peak " + dtShort(Date.parse(e.peakU)) : ""}</em>${rateBox(locRate(e)?.score ?? null)}`;
}
const sayDay = d =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", month: "numeric", day: "numeric", timeZone: "UTC" }).format(new Date(d * DAY));
function renderEvents() {
  const t = today(),
    list = [...S.ev]
      .sort((a, b) => evDay(a) - evDay(b))
      .filter(e => (S.evMode === "up" ? evDay(e) >= t : S.evMode === "past" ? evDay(e) < t : true));
  if (S.evMode === "past") list.reverse();
  if (!S.ev.length) {
    $("evList").innerHTML = '<p class="note">No events loaded. The sheet must be shared as "Anyone with the link can view".</p>';
    return;
  }
  const warn = S.ev.fallback
    ? '<p class="note flag">Couldn\'t read the "AstroEvents -- Claude Linked" sheet, so these come from the original ASTRO sheet without ratings. Share the Claude-linked sheet as "Anyone with the link can view".</p>'
    : "";
  $("evList").innerHTML =
    warn +
      list
        .map(e => {
          const key = e.d + e.n,
            open = S.open.has(key),
            R = locRate(e),
            dd = evDay(e);
          const M = keyMoment(R),
            wx = R ? liveWx(M) : nightWx(e),
            n = dd - t,
            skyDay = R?.night ? dayOf(R.night.start, zone()) : M ? dayOf(M.start, zone()) : e.d;
          return `<div class="ev${dd < t ? " past" : ""}${open ? " open" : ""}" id="ev-${e.d}"><button aria-expanded="${open}" data-key="${esc(key)}"><span class="date"><b>${new Date(dd * DAY).getUTCMonth() + 1}/${new Date(dd * DAY).getUTCDate()}</b><small>${new Date(dd * DAY).getUTCFullYear()}</small></span>
      <span class="nm">${esc(e.n)}<small>${esc(sayDay(dd))}${R?.night ? " night" : ""}${n >= 0 ? " · " + (n === 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days") : ""}</small></span>${rateBox(R ? R.score : null)}</button>${tagsHtml(R, open)}
      <div class="evd">${open ? evDetail(e, R, M, wx, skyDay) : ""}</div></div>`;
        })
        .join("") || '<p class="note">Nothing here.</p>';
}

// ---------- map ----------
const MAP = { map: null, radar: [], frame: 0, timer: null, sat: store.get("sat", "geo"), on: { radar: true } };
async function initMap() {
  if (MAP.map || !window.L) return;
  const L = window.L,
    p = S.place;
  MAP.map = L.map("mapBox", { zoomControl: true, attributionControl: true }).setView([p.lat, p.lon], 6);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 12,
    className: "base",
    attribution: "© OpenStreetMap contributors",
  }).addTo(MAP.map);
  MAP.pin = L.circleMarker([p.lat, p.lon], { radius: 7, color: "#1B2633", weight: 2, fillColor: "#E9D99A", fillOpacity: 1 }).addTo(MAP.map);
  await Promise.allSettled([setupClouds(), setupRadar()]);
  showExtra();
  MAP.map.on("click", e => tapPoint(MAP.map, e.latlng));
  MAP.map.on("moveend", () => {
    if (["temp", "wind"].includes(EX.kind) && EX.layer && !inside(GRID.wx, MAP.map.getBounds()))
      $("gridBtn") || legendAppend('<button class="chip" id="gridBtn">Update map for this view</button>');
  });
  // Panning to a part of the world another satellite covers switches satellites.
  MAP.map.on("moveend", () => {
    const b = birdFor(MAP.map.getCenter().lng);
    if (b?.id !== MAP.bird?.id && !LOOP.timer) {
      for (const k of ["geo", "ir"]) {
        SAT[k].tl?.remove();
        SAT[k].tl = null;
      }
      setupClouds();
    }
  });
}
async function setupRadar() {
  try {
    const { host, frames } = await radarFrames();
    if (!frames.length) throw new Error("no frames");
    MAP.radar = frames.map(f =>
      Object.assign(
        window.L.tileLayer(host + f.path + "/256/{z}/{x}/{y}/2/1_1.png", {
          maxNativeZoom: 7,
          maxZoom: 12,
          opacity: 0,
          zIndex: 20,
          attribution: "Radar © RainViewer",
        }),
        { tpl: host + f.path + "/256/{z}/{x}/{y}/2/1_1.png", nz: 7 },
      ),
    );
    MAP.radar.forEach(l => l.addTo(MAP.map));
    MAP.times = frames.map(f => f.time * 1000);
    showFrame(MAP.radar.length - 1);
  } catch (e) {
    $("mapNote").textContent = "Radar couldn't load (" + e.message + "). " + $("mapNote").textContent;
  }
}
function showFrame(i) {
  MAP.frame = i;
  MAP.radar.forEach((l, k) => l.setOpacity(k === i && MAP.on.radar ? 0.75 : 0));
  $("frameTime").textContent = MAP.times?.[i] ? "Radar " + clock(MAP.times[i]) : "";
}
const tryImg = src =>
  new Promise(res => {
    const im = new Image(),
      t = setTimeout(() => res(false), 8000);
    im.onload = () => {
      clearTimeout(t);
      res(true);
    };
    im.onerror = () => {
      clearTimeout(t);
      res(false);
    };
    im.src = src;
  });
// NASA GIBS satellite layers. The newest frames lag (GeoColor about 40 minutes), so try a few recent times;
// the zoom set and file type are probed too, so a change on NASA's side doesn't break the layer.
const SAT = {
  geo: { suffix: "GeoColor", lag: 40, opacity: 0.85, className: "geo", label: "GeoColor (CIRA/NOAA)" },
  ir: { suffix: "Band13_Clean_Infrared", lag: 30, opacity: 0.9, className: "ir", label: "infrared" },
};
// Which weather satellite sees a longitude. NASA's map service has no satellite for Europe, Africa or the Middle East.
const BIRDS = [
  { id: "GOES-East_ABI", name: "GOES-East", from: -110, to: -20 },
  { id: "GOES-West_ABI", name: "GOES-West", from: -180, to: -110 },
  { id: "Himawari_AHI", name: "Himawari", from: 80, to: 180 },
];
const birdFor = lon => {
  const x = ((lon + 540) % 360) - 180;
  return BIRDS.find(b => x >= b.from && x < b.to) ?? null;
};
async function findSat(k) {
  const c = SAT[k],
    base = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/" + MAP.bird.id + "_" + c.suffix + "/default/",
    t0 = Math.floor((Date.now() - c.lag * 60000) / 600000) * 600000;
  for (const back of [0, 20, 60, 120]) {
    const ts = new Date(t0 - back * 60000).toISOString().slice(0, 19) + "Z",
      tries = [];
    for (const lv of [7, 6, 8])
      for (const ext of ["png", "jpg"]) {
        const url = base + ts + "/GoogleMapsCompatible_Level" + lv + "/{z}/{y}/{x}." + ext;
        tries.push(
          tryImg(url.replace("{z}", 3).replace("{y}", 3).replace("{x}", 2)).then(ok =>
            ok ? { url, lv, at: Date.parse(ts) } : Promise.reject(),
          ),
        );
      }
    try {
      return await Promise.any(tries);
    } catch {}
  }
  return null;
}
async function setupClouds() {
  MAP.bird = birdFor(MAP.map.getCenter().lng);
  if (!MAP.bird) {
    for (const k of ["geo", "ir"]) SAT[k].tl = null;
    showSat();
    return;
  }
  for (const k of ["geo", "ir"]) {
    const hit = await findSat(k),
      c = SAT[k];
    if (hit) {
      c.tl = window.L.tileLayer(hit.url, {
        maxNativeZoom: hit.lv,
        maxZoom: 12,
        opacity: c.opacity,
        zIndex: 10,
        className: c.className,
        attribution: (k === "geo" ? "GeoColor: CIRA/NOAA" : "Infrared: " + MAP.bird.name) + ", NASA GIBS",
      });
      c.at = hit.at;
      c.hit = hit;
    }
    if (k === "geo" && !hit && MAP.sat === "geo") MAP.sat = "ir";
  }
  showSat();
}
// New satellite picture and radar frames, without rebuilding the map.
async function refreshMap() {
  if (LOOP.timer) return;
  for (const k of ["geo", "ir"]) {
    SAT[k].tl?.remove();
    SAT[k].tl = null;
  }
  if (MAP.timer) playRadar();
  MAP.radar.forEach(l => l.remove());
  MAP.radar = [];
  await Promise.allSettled([setupClouds(), setupRadar()]);
}
function showSat() {
  for (const k of ["geo", "ir"]) {
    const c = SAT[k];
    if (!c.tl) continue;
    if (MAP.sat === k) c.tl.addTo(MAP.map);
    else c.tl.remove();
  }
  document
    .querySelectorAll("[data-layer]")
    .forEach(b => b.classList.toggle("on", b.dataset.layer === "radar" ? MAP.on.radar : MAP.sat === b.dataset.layer));
  const c = SAT[MAP.sat],
    miss = MAP.bird ? ["geo", "ir"].filter(k => !SAT[k].tl).map(k => SAT[k].label) : [];
  if (!MAP.bird) {
    $("mapNote").textContent =
      "Radar: RainViewer, past 2 hours. No satellite pictures for this part of the world (NASA's map service covers the Americas, the Pacific, Asia and Australia). The cloud loop still shows the forecast.";
    return;
  }
  $("mapNote").textContent =
    "Radar: RainViewer, past 2 hours. " +
    (c?.tl
      ? "Clouds: " +
        MAP.bird.name +
        " " +
        c.label +
        " at " +
        clock(c.at) +
        (MAP.sat === "geo"
          ? ", true color by day, infrared with fog at night."
          : ", colored = cloud, red = coldest tops (tall storms), clear sky shows through.")
      : "Clouds hidden.") +
    (miss.length ? " Couldn't load " + miss.join(" or ") + "." : "");
}
function toggleLayer(name) {
  if (name === "radar") {
    MAP.on.radar = !MAP.on.radar;
    showFrame(MAP.frame);
    showSat();
    return;
  }
  MAP.sat = MAP.sat === name ? null : name;
  store.set("sat", MAP.sat);
  if (LOOP.timer) {
    stopLoop();
    playLoop();
  } else showSat();
}
async function playRadar() {
  const b = $("playBtn");
  if (MAP.timer) {
    clearInterval(MAP.timer);
    MAP.timer = null;
    b.textContent = "▶ Play radar";
    b.classList.remove("on");
    showFrame(MAP.radar.length - 1);
    clearMem();
    return;
  }
  if (!MAP.radar.length || MAP.radarLoading) return;
  if (!MAP.on.radar) {
    MAP.on.radar = true;
    showSat();
  }
  b.textContent = "Loading…";
  MAP.radarLoading = true;
  // Radar frames sit on the map invisibly, so their tiles may not have been fetched; nudge each one, then wait.
  await download(
    MAP.radar.flatMap(l => tileUrls(l.tpl, l.nz)),
    "Downloading radar frames",
  );
  const wait = preload(MAP.radar, "Drawing radar frames");
  MAP.radar.forEach(l => l.redraw());
  await wait;
  MAP.radarLoading = false;
  $("loopNote").textContent = "";
  b.textContent = "■ Stop radar";
  b.classList.add("on");
  let i = 0;
  MAP.timer = setInterval(() => {
    showFrame(i);
    i = (i + 1) % MAP.radar.length;
  }, 500);
}
function moveMap() {
  if (OM.map) {
    OM.map.setView([S.place.lat, S.place.lon], OM.map.getZoom());
    OM.pin.setLatLng([S.place.lat, S.place.lon]);
  }
  if (!MAP.map) return;
  const p = S.place;
  MAP.map.setView([p.lat, p.lon], MAP.map.getZoom());
  MAP.pin.setLatLng([p.lat, p.lon]);
}

// ---------- more maps: light pollution, smoke, wildfires, temperature, wind ----------
const EX = { kind: store.get("extra", ""), hr: 0, layer: null, grid: {} };
const RAMPS = {
  temp: [
    [-10, "#7B3FB8"],
    [10, "#3D5BD9"],
    [32, "#4FC3F7"],
    [50, "#5CD67A"],
    [68, "#F4D35E"],
    [85, "#FF8A3D"],
    [100, "#E5383B"],
  ],
  smoke: [
    [0.1, "#C9B79C"],
    [0.25, "#D9A55B"],
    [0.5, "#C8682E"],
    [1, "#7A2E1F"],
  ],
  wind: [
    [0, "#7FD1FF"],
    [10, "#5CD67A"],
    [20, "#F4D35E"],
    [30, "#FF8A3D"],
    [45, "#E5383B"],
  ],
};
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rampAt = (r, v) => {
  if (v <= r[0][0]) return hex(r[0][1]);
  for (let i = 1; i < r.length; i++)
    if (v <= r[i][0]) {
      const [a, ca] = r[i - 1],
        [b, cb] = r[i],
        k = (v - a) / (b - a),
        x = hex(ca),
        y = hex(cb);
      return x.map((c, j) => Math.round(c + (y[j] - c) * k));
    }
  return hex(r[r.length - 1][1]);
};
const rampCss = r => "linear-gradient(90deg," + r.map(([, c]) => c).join(",") + ")";
async function gibsLayer(names, dates, levels) {
  for (const name of names)
    for (const date of dates) {
      const tries = [];
      for (const lv of levels)
        for (const ext of ["png", "jpg"]) {
          const url =
            "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/" +
            name +
            "/default/" +
            date +
            "/GoogleMapsCompatible_Level" +
            lv +
            "/{z}/{y}/{x}." +
            ext;
          tries.push(tryImg(url.replace("{z}", 3).replace("{y}", 3).replace("{x}", 2)).then(ok => (ok ? { url, lv } : Promise.reject())));
        }
      try {
        return await Promise.any(tries);
      } catch {}
    }
  return null;
}
// One shared forecast grid per data source, reused while the view stays inside it, so Open-Meteo isn't asked over and over.
// "wx" holds clouds, temperature and wind for both the cloud loop and the forecast maps; "aq" holds smoke.
const GRID = { wx: store.get("grid.wx", null), aq: store.get("grid.aq", null), wait: 0 };
const inside = (g, bb) => g && bb.getSouth() >= g.b[0] && bb.getNorth() <= g.b[1] && bb.getWest() >= g.b[2] && bb.getEast() <= g.b[3];
async function grid(src, map = MAP.map) {
  const view = map.getBounds(),
    old = GRID[src];
  if (old && Date.now() - old.at < HOUR && inside(old, view)) return old;
  if (Date.now() < GRID.wait) throw new Error("Open-Meteo asked us to slow down; try again in a minute");
  const bb = view.pad(0.4),
    N = 11,
    b = [bb.getSouth(), bb.getNorth(), bb.getWest(), bb.getEast()],
    lats = [],
    lons = [];
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      lats.push((b[1] - ((b[1] - b[0]) * r) / (N - 1)).toFixed(2));
      lons.push((b[2] + ((b[3] - b[2]) * c) / (N - 1)).toFixed(2));
    }
  const q = "latitude=" + lats.join(",") + "&longitude=" + lons.join(",") + "&forecast_hours=9&timezone=GMT&timeformat=unixtime";
  const url =
    src === "aq"
      ? "https://air-quality-api.open-meteo.com/v1/air-quality?hourly=aerosol_optical_depth&" + q
      : src === "sea"
        ? "https://marine-api.open-meteo.com/v1/marine?hourly=wave_height,wave_period,wave_direction&" + q
        : "https://api.open-meteo.com/v1/forecast?hourly=cloud_cover,temperature_2m,wind_speed_10m,wind_direction_10m,cape,freezing_level_height,pressure_msl,visibility,dew_point_2m,uv_index&wind_speed_unit=mph&" +
          q;
  const r = await fetch(url);
  if (r.status === 429) {
    GRID.wait = Date.now() + 60000;
    throw new Error("Open-Meteo's free limit was hit; try again in a minute");
  }
  if (!r.ok) throw new Error("Open-Meteo answered " + r.status);
  const j = await r.json(),
    arr = Array.isArray(j) ? j : [j];
  GRID[src] = { at: Date.now(), N, b, times: arr[0].hourly.time.map(t => t * 1000), h: arr.map(x => x.hourly) };
  store.set("grid." + src, GRID[src]);
  return GRID[src];
}
const gridData = () => grid("wx");
function legend(html) {
  $("extraLeg").innerHTML = html;
  $("extraLeg").hidden = !html;
}
function legendAppend(html) {
  $("extraLeg").insertAdjacentHTML("beforeend", " " + html);
  $("extraLeg").hidden = false;
}
async function showExtra() {
  EX.layer?.remove();
  EX.layer = null;
  legend("");
  const k = EX.kind,
    step = ["smoke", "temp", "wind"].includes(k),
    force = EX.force;
  EX.force = false;
  $("hrStep").hidden = !step;
  $("extraSel").value = k;
  if (!k || !MAP.map) return;
  const L = window.L;
  try {
    if (k === "light") {
      EX.layer = L.tileLayer("https://djlorenz.github.io/astronomy/image_tiles/tiles" + LP_YEAR + "/tile_{z}_{x}_{y}.png", {
        minZoom: 2,
        maxNativeZoom: 8,
        maxZoom: 12,
        tileSize: 1024,
        zoomOffset: -2,
        opacity: 0.6,
        zIndex: 15,
        attribution:
          'Light pollution: <a href="https://djlorenz.github.io/astronomy/lp/" target="_blank" rel="noopener">D. Lorenz atlas ' +
          LP_YEAR +
          "</a>",
      }).addTo(MAP.map);
      legend(
        `<span>${lpZones()
          .filter((z, i) => i % 2 === 0 || z.z === "7b")
          .map(
            z =>
              `<span style="white-space:nowrap"><i style="background:${z.c};outline:1px solid var(--track)"></i>${z.z}${isFinite(z.mag) ? " ≥" + z.mag.toFixed(1) : ""}</span>`,
          )
          .join(
            " ",
          )}</span><br>Atlas zone and sky brightness in mag/arcsec² (higher = darker; 22.0 is a natural sky). Tap anywhere for the exact reading. Lorenz atlas ${LP_YEAR}.`,
      );
    } else if (k === "fire") {
      // NASA's fire layers are vector data, so ask NASA's map server (WMS) to draw them as pictures.
      const WMS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi",
        day = new Date(Date.now() - DAY).toISOString().slice(0, 10);
      const probe = name =>
        WMS +
        "?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:3857&BBOX=-10018754,2504688,-7514065,5009377&WIDTH=64&HEIGHT=64&FORMAT=image/png&TRANSPARENT=true&STYLES=&LAYERS=" +
        name +
        "&TIME=" +
        day;
      let name = null;
      for (const n of [
        "VIIRS_NOAA20_Thermal_Anomalies_375m_All",
        "VIIRS_SNPP_Thermal_Anomalies_375m_All",
        "MODIS_Combined_Thermal_Anomalies_All",
      ])
        if (await tryImg(probe(n))) {
          name = n;
          break;
        }
      const group = L.layerGroup();
      if (name)
        L.tileLayer
          .wms(WMS, {
            layers: name,
            format: "image/png",
            transparent: true,
            version: "1.1.1",
            styles: "",
            TIME: day,
            zIndex: 15,
            attribution: "Fire hot spots: NASA FIRMS / GIBS",
          })
          .addTo(group);
      // Named US wildfires from the National Interagency Fire Center, with size and containment.
      let named = 0;
      EX.fires = [];
      try {
        const r = await fetch(
          "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query?where=1%3D1&outFields=*&resultRecordCount=2000&f=geojson",
        );
        if (r.ok) {
          const gj = await r.json();
          for (const f of gj.features ?? []) {
            const q = f.properties ?? {},
              c = f.geometry?.coordinates;
            if (!c) continue;
            const acres = q.IncidentSize ?? q.DailyAcres ?? q.CalculatedAcres ?? null,
              pct = q.PercentContained ?? null,
              nm = q.IncidentName ?? q.POOName ?? "Wildfire";
            if (acres != null && acres < 10) continue;
            named++;
            (EX.fires ??= []).push({ name: nm, lat: c[1], lon: c[0] });
            L.circleMarker([c[1], c[0]], {
              radius: Math.max(4, Math.min(14, 3 + Math.log10((acres ?? 10) + 1) * 2.5)),
              color: "#2A0E05",
              weight: 1,
              bubblingMouseEvents: false,
              fillColor: pct >= 90 ? "#C9B79C" : "#FF7A1A",
              fillOpacity: 0.9,
            })
              .bindPopup(
                `<b>${esc(nm)}</b><br>${acres != null ? Math.round(acres).toLocaleString() + " acres" : "Size unknown"}${pct != null ? " · " + pct + "% contained" : ""}`,
              )
              .addTo(group);
          }
        }
      } catch {}
      if (!name && !named) throw new Error("NASA and NIFC fire data didn't answer");
      EX.layer = group.addTo(MAP.map);
      legend(
        `${name ? "Small red dots = hot spots NASA satellites saw since " + md(Date.now() - DAY) + "." : "NASA hot spots couldn't load."} ${named ? "Orange circles = " + named + " named US wildfires (10+ acres) from NIFC; tap one for size and containment. Tan = 90%+ contained." : ""}`,
      );
    } else if (k === "smoke") {
      // NASA's daily satellite measurement of haze and smoke (aerosol optical depth). Observed, not a forecast.
      const WMS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi",
        base = Date.now() - 18 * HOUR,
        day = new Date(base - EX.hr * DAY).toISOString().slice(0, 10);
      $("hrLabel").textContent = "Loading…";
      const probe = n =>
        WMS +
        "?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:3857&BBOX=-10018754,2504688,-7514065,5009377&WIDTH=64&HEIGHT=64&FORMAT=image/png&TRANSPARENT=true&STYLES=&LAYERS=" +
        n +
        "&TIME=" +
        day;
      let name = null;
      for (const n of [
        "MODIS_Combined_Value_Added_AOD",
        "MODIS_Terra_Aerosol_Optical_Depth",
        "MODIS_Aqua_Aerosol_Optical_Depth",
        "MODIS_Terra_Aerosol",
        "MODIS_Aqua_Aerosol",
      ])
        if (await tryImg(probe(n))) {
          name = n;
          break;
        }
      if (!name) throw new Error("NASA haze layer didn't answer");
      EX.layer = L.tileLayer
        .wms(WMS, {
          layers: name,
          format: "image/png",
          transparent: true,
          version: "1.1.1",
          styles: "",
          TIME: day,
          opacity: 0.75,
          zIndex: 15,
          attribution: "Haze and smoke: NASA MODIS / GIBS",
        })
        .addTo(MAP.map);
      $("hrLabel").textContent = EX.hr === 0 ? "Latest day" : md(base - EX.hr * DAY);
      $("hrPrev").disabled = false;
      $("hrNext").disabled = EX.hr === 0;
      legend(
        `Satellite-measured haze and smoke for ${md(base - EX.hr * DAY)} (aerosol optical depth). Yellow to red = more haze; above about 0.2 dims faint stars. Blank patches are where clouds blocked the view. Use ‹ to see earlier days.`,
      );
    } else {
      const ready = GRID.wx && Date.now() - GRID.wx.at < HOUR && inside(GRID.wx, MAP.map.getBounds());
      if (!ready && !force) {
        $("hrStep").hidden = true;
        legend(
          `<button class="chip on" id="gridBtn">Load ${k === "temp" ? "temperature" : "wind"} map for this view</button> <span>Loads on tap to stay within Open-Meteo's free limits.</span>`,
        );
        return;
      }
      $("hrLabel").textContent = "Loading…";
      const G = await gridData(k),
        hrs = G.times.filter(t => t > Date.now() - HOUR).length,
        i0 = G.times.length - hrs;
      EX.hr = Math.max(0, Math.min(hrs - 1, EX.hr));
      const h = i0 + EX.hr,
        t = G.times[h];
      $("hrLabel").textContent = EX.hr === 0 ? "Now" : (dayOf(t, zone()) !== today() ? wkday(t) + " " : "") + clock(t);
      $("hrPrev").disabled = EX.hr === 0;
      $("hrNext").disabled = EX.hr >= hrs - 1;
      const [s0, n0, w0, e0] = G.b,
        dy = (n0 - s0) / (G.N - 1) / 2,
        dx = (e0 - w0) / (G.N - 1) / 2;
      if (k === "wind") {
        EX.layer = L.layerGroup(
          G.h.map((x, n) => {
            const v = x.wind_speed_10m[h] ?? 0,
              dir = x.wind_direction_10m[h] ?? 0,
              [r, g2, b2] = rampAt(RAMPS.wind, v),
              r0 = Math.floor(n / G.N),
              c0 = n % G.N;
            return L.marker([n0 - ((n0 - s0) * r0) / (G.N - 1), w0 + ((e0 - w0) * c0) / (G.N - 1)], {
              interactive: false,
              icon: L.divIcon({
                className: "windarrow",
                iconSize: [22, 22],
                html: `<svg viewBox="0 0 20 20" style="transform:rotate(${dir + 180}deg)"><path d="M10 1.5l5 14-5-3.5-5 3.5z" fill="rgb(${r},${g2},${b2})" stroke="#0B1220" stroke-width=".8"/></svg>`,
              }),
            });
          }),
        ).addTo(MAP.map);
        legend(
          `Wind 10 m above ground, mph <span class="ramp" style="background:${rampCss(RAMPS.wind)}"></span> 0 · 10 · 20 · 30 · 45+. Arrows point where the wind is blowing.`,
        );
      } else {
        const cv = document.createElement("canvas");
        cv.width = cv.height = G.N;
        const g = cv.getContext("2d"),
          img = g.createImageData(G.N, G.N);
        G.h.forEach((x, n) => {
          if (n >= G.N * G.N) return;
          if (k === "temp") {
            const f = (x.temperature_2m[h] ?? 0) * 1.8 + 32;
            img.data.set([...rampAt(RAMPS.temp, f), 150], n * 4);
          } else {
            const a = x.aerosol_optical_depth[h] ?? 0;
            if (a >= 0.1) img.data.set([...rampAt(RAMPS.smoke, a), Math.min(210, 80 + a * 200)], n * 4);
          }
        });
        g.putImageData(img, 0, 0);
        EX.layer = L.imageOverlay(
          cv.toDataURL(),
          [
            [s0 - dy, w0 - dx],
            [n0 + dy, e0 + dx],
          ],
          { zIndex: 15, className: "fc" },
        ).addTo(MAP.map);
        legend(
          k === "temp"
            ? `Temperature forecast, °F <span class="ramp" style="background:${rampCss(RAMPS.temp)}"></span> −10 · 32 · 68 · 100. One square per forecast point.`
            : `Smoke and haze (aerosol depth) <span class="ramp" style="background:${rampCss(RAMPS.smoke)}"></span> 0.1 · 0.25 · 0.5 · 1+. Clear below 0.1; above 0.2 dims faint stars.`,
        );
      }
    }
  } catch (e) {
    legend("Couldn't load this map: " + esc(e.message));
    $("hrLabel").textContent = "--";
  }
}

const lpHtml = v =>
  `<b>${v.mpsas.toFixed(2)} mag/arcsec²</b> <span style="display:inline-block;width:10px;height:10px;background:${v.color};outline:1px solid #888"></span> zone ${v.zone}<br>Artificial light = ${v.ratio < 0.1 ? v.ratio.toFixed(3) : v.ratio.toFixed(2)}× the natural sky<br><small>Sky brightness straight overhead (Lorenz atlas ${LP_YEAR}).</small>`;
// ---------- cloud loop: past satellite pictures, then the model's forecast cloud cover ----------
const LOOP = { hours: store.get("loopH", 6), fc: store.get("loopFc", true), frames: [], i: 0, timer: null, fcLayers: [] };
const STEP = { 3: 30, 6: 30, 12: 30 };
function satFrames(k) {
  const c = SAT[k];
  if (!c?.hit) return [];
  const iso = t => new Date(t).toISOString().slice(0, 19) + "Z",
    latest = c.hit.at,
    step = STEP[LOOP.hours] * 60000,
    out = [];
  for (let t = latest - LOOP.hours * HOUR; t <= latest; t += step) {
    const url = c.hit.url.replace(iso(latest), iso(t));
    out.push({
      at: t,
      kind: "sat",
      tpl: url,
      nz: c.hit.lv,
      layer: window.L.tileLayer(url, { maxNativeZoom: c.hit.lv, maxZoom: 12, opacity: 0, zIndex: 11, className: c.className }),
    });
  }
  return out;
}
// Forecast clouds: one Open-Meteo request for a grid of points around the map, drawn as soft white shading.
async function forecastFrames() {
  const G = await grid("wx"),
    grd = { N: G.N, b: G.b, times: G.times, v: G.h.map(x => x.cloud_cover) };
  const [s0, n0, w0, e0] = grd.b,
    half = [(n0 - s0) / (grd.N - 1) / 2, (e0 - w0) / (grd.N - 1) / 2],
    out = [];
  // No smoothing: each grid point is drawn as one square of its own forecast value.
  const bounds = [
    [s0 - half[0], w0 - half[1]],
    [n0 + half[0], e0 + half[1]],
  ];
  grd.times.forEach((t, h) => {
    if (t < Date.now() - HOUR / 2 || t > Date.now() + 8.5 * HOUR) return;
    const cv = document.createElement("canvas");
    cv.width = cv.height = grd.N;
    const g = cv.getContext("2d"),
      img = g.createImageData(grd.N, grd.N);
    grd.v.forEach((series, k) => {
      if (k >= grd.N * grd.N) return;
      const a = Math.max(0, Math.min(100, series[h] ?? 0));
      img.data.set([235, 240, 248, Math.round((a / 100) * 190)], k * 4);
    });
    g.putImageData(img, 0, 0);
    out.push({ at: t, kind: "fc", layer: window.L.imageOverlay(cv.toDataURL(), bounds, { opacity: 0, zIndex: 12, className: "fc" }) });
  });
  return out;
}
// ---------- frame downloads ----------
// Frames are downloaded into memory first (held as decoded pictures), then drawn, so playback doesn't wait on the network.
// The memory is let go when a loop stops, when the app goes to the background, and when it's closed.
const MEM = { imgs: [] };
function tileUrls(tpl, nativeZoom) {
  const z = Math.min(Math.round(MAP.map.getZoom()), nativeZoom),
    b = MAP.map.getBounds(),
    n = 2 ** z,
    out = [];
  const a = MAP.map.project(b.getNorthWest(), z).divideBy(256).floor(),
    c = MAP.map.project(b.getSouthEast(), z).divideBy(256).floor();
  for (let y = Math.max(0, a.y); y <= Math.min(n - 1, c.y); y++)
    for (let x = a.x; x <= c.x; x++)
      out.push(
        tpl
          .replace("{z}", z)
          .replace("{y}", y)
          .replace("{x}", ((x % n) + n) % n),
      );
  return out;
}
async function download(urls, label) {
  const n = urls.length;
  let done = 0,
    next = 0;
  $("loopNote").textContent = label + " 0/" + n + "…";
  const one = url =>
    new Promise(res => {
      const im = new Image(),
        t = setTimeout(res, 12000);
      im.onload = im.onerror = () => {
        clearTimeout(t);
        res();
      };
      im.src = url;
      MEM.imgs.push(im);
    });
  const worker = async () => {
    while (next < n) {
      await one(urls[next++]);
      done++;
      if (done % 4 === 0 || done === n) $("loopNote").textContent = label + " " + done + "/" + n + "…";
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
}
function clearMem() {
  MEM.imgs.forEach(im => {
    im.onload = im.onerror = null;
    im.src = "";
  });
  MEM.imgs = [];
}
// Resolves once a layer's pictures have loaded (or after 12 seconds, so one slow tile can't stall the loop).
const loaded = layer =>
  new Promise(res => {
    const t = setTimeout(res, 12000);
    layer.once("load", () => {
      clearTimeout(t);
      res();
    });
  });
async function preload(layers, label) {
  let done = 0;
  const n = layers.length;
  $("loopNote").textContent = label + " 0/" + n + "…";
  await Promise.all(
    layers.map(l =>
      loaded(l).then(() => {
        done++;
        $("loopNote").textContent = label + " " + done + "/" + n + "…";
      }),
    ),
  );
}
async function buildLoop() {
  stopLoop(true);
  $("loopNote").textContent = "Loading frames…";
  LOOP.frames.forEach(f => f.layer.remove());
  const k = MAP.sat ?? "ir",
    past = satFrames(k);
  let fut = [];
  if (LOOP.fc) {
    try {
      fut = await forecastFrames();
    } catch (e) {
      $("loopNote").textContent = "Forecast clouds couldn't load (" + e.message + "). ";
    }
  }
  LOOP.frames = [...past, ...fut];
  await download(
    past.flatMap(f => tileUrls(f.tpl, f.nz)),
    "Downloading cloud frames",
  );
  const wait = preload(
    LOOP.frames.map(f => f.layer),
    "Drawing cloud frames",
  );
  LOOP.frames.forEach(f => f.layer.addTo(MAP.map));
  await wait;
  return LOOP.frames.length;
}
function showLoop(i) {
  LOOP.i = i;
  LOOP.frames.forEach((f, n) => f.layer.setOpacity(n === i ? (f.kind === "fc" ? 1 : SAT[MAP.sat ?? "ir"].opacity) : 0));
  const f = LOOP.frames[i];
  if (!f) return;
  const day = dayOf(f.at, zone()) !== today() ? wkday(f.at) + " " : "";
  $("loopTime").textContent = (f.kind === "fc" ? "Forecast " : "Satellite ") + day + clock(f.at);
  $("loopTime").classList.toggle("fcnow", f.kind === "fc");
}
function stopLoop(quiet) {
  if (LOOP.timer) clearInterval(LOOP.timer);
  LOOP.timer = null;
  LOOP.frames.forEach(f => f.layer.remove());
  LOOP.frames = [];
  clearMem();
  $("loopBtn").textContent = "▶ Play clouds";
  $("loopBtn").classList.remove("on");
  if (!quiet) {
    $("loopTime").textContent = "";
    showSat();
  }
}
async function playLoop() {
  if (LOOP.timer) {
    stopLoop();
    return;
  }
  if (!MAP.map) return;
  $("loopBtn").textContent = "■ Stop clouds";
  $("loopBtn").classList.add("on");
  const n = await buildLoop();
  if (!n) {
    $("loopNote").textContent += "No cloud frames to play.";
    stopLoop();
    return;
  }
  for (const c of Object.values(SAT)) c.tl?.remove();
  const past = LOOP.frames.filter(f => f.kind === "sat").length,
    fut = n - past;
  $("loopNote").textContent =
    `${past} satellite pictures over the last ${LOOP.hours} hours` +
    (fut ? `, then ${fut} hours of forecast cloud cover (weather model, one square per forecast point)` : "") +
    ".";
  let i = 0;
  showLoop(0);
  LOOP.timer = setInterval(
    () => {
      i = (i + 1) % n;
      showLoop(i);
    },
    LOOP.frames[i]?.kind === "fc" ? 700 : 450,
  );
}
function setLoopOpt(b) {
  if (b.dataset.h) {
    LOOP.hours = +b.dataset.h;
    store.set("loopH", LOOP.hours);
  }
  if (b.dataset.fc != null) {
    LOOP.fc = !LOOP.fc;
    store.set("loopFc", LOOP.fc);
  }
  document.querySelectorAll("[data-h]").forEach(x => x.classList.toggle("on", +x.dataset.h === LOOP.hours));
  $("fcBtn").classList.toggle("on", LOOP.fc);
  if (LOOP.timer) {
    stopLoop();
    playLoop();
  }
}

// ---------- aurora (NOAA SWPC) ----------
const AUR = { data: null, at: 0, map: null, overlay: null };
const kpColor = v => (v >= 7 ? "#B07CFF" : v >= 6 ? "#FF5A5A" : v >= 5 ? "#FF9B3D" : v >= 4 ? "#F4D35E" : "#5BF2A2");
const kpWord = v =>
  v >= 9
    ? "Extreme storm (G5)"
    : v >= 8
      ? "Severe storm (G4)"
      : v >= 7
        ? "Strong storm (G3)"
        : v >= 6
          ? "Moderate storm (G2)"
          : v >= 5
            ? "Minor storm (G1)"
            : v >= 4
              ? "Active"
              : "Quiet";
// Rough rule of thumb for North America: the Kp at which a camera can catch aurora low on the northern horizon.
const kpNeeded = lat => {
  const a = Math.abs(lat);
  return a >= 60 ? 2 : a >= 55 ? 3 : a >= 50 ? 5 : a >= 47 ? 6 : a >= 44 ? 7 : a >= 39 ? 8 : 9;
};
async function showAurora(on) {
  S.aur = on;
  $("auroraView").hidden = !on;
  $("skyView").hidden = on;
  $("auroraBtn").classList.toggle("on", on);
  $("auroraBtn").setAttribute("aria-pressed", on);
  $("auroraBtn").querySelector("span").textContent = on ? "Sky" : "Aurora";
  $("twMode").hidden = on;
  $("twTitle").textContent = on ? "Aurora" : $("twTitle").textContent;
  if (!on) {
    renderTonight();
    return;
  }
  if (!AUR.data || Date.now() - AUR.at > 10 * 60000) {
    try {
      AUR.data = await loadAurora();
      AUR.at = Date.now();
    } catch (e) {
      $("auroraView").innerHTML = '<p class="note">NOAA space weather couldn\'t load (' + esc(e.message) + ").</p>";
      return;
    }
  }
  renderAurora();
}
function renderAurora() {
  const d = AUR.data,
    p = S.place,
    na = p.lon < -50 && p.lon > -170,
    need = kpNeeded(p.lat);
  if (!d) return;
  const now = d.kp?.v,
    fc = d.fc.filter(r => r.t > Date.now() - 24 * HOUR).slice(0, 32),
    peak = fc.filter(r => r.t > Date.now()).reduce((m, r) => (r.v > m.v ? r : m), { v: -1 });
  // Chance at the place, and the best chance within ~9° north (aurora that high up can show low on the horizon).
  let here = null,
    horizon = null;
  if (d.ov) {
    here = ovAt(d.ov, p.lat, p.lon);
    horizon = 0;
    const dir = p.lat >= 0 ? 1 : -1;
    for (let k = 0; k <= 9; k++) for (let dl = -3; dl <= 3; dl++) horizon = Math.max(horizon, ovAt(d.ov, p.lat + dir * k, p.lon + dl));
  }
  const days = [];
  fc.forEach(r => {
    const dn = dayOf(r.t, zone());
    if (!days.length || days[days.length - 1].d !== dn) days.push({ d: dn, n: 0, t: r.t });
    days[days.length - 1].n++;
  });
  const top = 9,
    lineAt = (need / top) * 100;
  $("auroraView").innerHTML = `
    <div class="kpnow"><div class="num" style="background:${kpColor(now ?? 0)}">${now != null ? now.toFixed(1) : "--"}</div><div><b>Kp ${now != null ? now.toFixed(1) : "--"} · ${now != null ? kpWord(now) : ""}</b>
      <p>${d.kp ? "Measured at " + clock(d.kp.t) : ""}${peak.v >= 0 ? " · forecast peak Kp " + peak.v.toFixed(1) + " " + wkday(peak.t) + " " + clock(peak.t) : ""}</p></div></div>
    <div class="chance">${
      d.ov
        ? `<b>${horizon >= 10 ? horizon + "% chance low on the northern horizon" : here >= 3 ? here + "% chance overhead" : "No aurora expected here right now"}</b>
      <p>NOAA 30-minute forecast for ${clock(d.ov.fc)}: ${here}% overhead, ${horizon}% within view to the north.${na ? " Here a camera usually needs about Kp " + need + " or higher (rough rule for North America)." : ""}</p>`
        : "<b>Aurora map unavailable</b>"
    }</div>
    <h3 class="sub">Kp, last day and next 3 days</h3>
    <div class="kpbars">${fc.map(r => `<i class="${r.kind === "observed" ? "" : "est"}" style="height:${Math.max(2, (r.v / top) * 100)}%;background:${kpColor(r.v)}" title="${wkday(r.t)} ${clock(r.t)}: Kp ${r.v.toFixed(2)} (${esc(r.kind)})"></i>`).join("")}
      ${na ? `<div class="kpline" style="bottom:${lineAt}%"><span>Kp ${need} for here</span></div>` : ""}</div>
    <div class="kpdays">${days.map(x => `<span style="flex:${x.n}">${x.n / fc.length < 0.1 ? "" : x.d === today() ? "Today" : wkday(x.t)}</span>`).join("")}</div>
    <p class="note">Solid bars are measured, faded bars are forecast. Kp 5+ is a geomagnetic storm.</p>
    <h3 class="sub">Aurora oval now</h3><div id="ovalMap"></div>
    <p class="note">NOAA SWPC OVATION model. Green to purple = rising chance of aurora overhead. Updated ${d.ov ? clock(d.ov.obs) : "--"}.</p>${d.errs.length ? `<p class="note">Couldn't load ${esc(d.errs.join(", "))}.</p>` : ""}`;
  drawOval();
}
function drawOval() {
  const d = AUR.data,
    L = window.L,
    p = S.place;
  if (!d?.ov || !L) return;
  AUR.map?.remove();
  const north = p.lat >= 0,
    s0 = north ? 10 : -84,
    n0 = north ? 84 : -10,
    w0 = p.lon - 170,
    e0 = p.lon + 170;
  // Frame your place at the bottom and the auroral zone above it, centered on your longitude.
  const top = north ? Math.min(78, Math.max(p.lat + 20, 68)) : Math.max(-78, Math.min(p.lat - 20, -68)),
    bot = north ? p.lat - 6 : p.lat + 6;
  AUR.map = L.map("ovalMap", { zoomControl: true, attributionControl: true, scrollWheelZoom: false, zoomSnap: 0.25 }).fitBounds([
    [Math.min(top, bot), p.lon - 35],
    [Math.max(top, bot), p.lon + 35],
  ]);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 8,
    className: "base",
    attribution: "© OpenStreetMap contributors · NOAA SWPC",
  }).addTo(AUR.map);
  // Paint the probability grid in Mercator rows so it lines up with the map.
  const W = 520,
    H = 260,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d"),
    img = g.createImageData(W, H);
  const merc = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
    m0 = merc(n0),
    m1 = merc(s0);
  for (let y = 0; y < H; y++) {
    const m = m0 + ((m1 - m0) * (y + 0.5)) / H,
      lat = ((2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180) / Math.PI;
    for (let x = 0; x < W; x++) {
      const lon = w0 + ((e0 - w0) * (x + 0.5)) / W,
        v = ovAt(d.ov, lat, lon);
      if (v < 3) continue;
      const c = v >= 50 ? [176, 124, 255] : v >= 25 ? [63, 211, 201] : [91, 242, 162];
      img.data.set([...c, Math.min(230, 60 + v * 3)], (y * W + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  L.imageOverlay(
    cv.toDataURL(),
    [
      [s0, w0],
      [n0, e0],
    ],
    { opacity: 0.85 },
  ).addTo(AUR.map);
  L.circleMarker([p.lat, p.lon], { radius: 6, color: "#1B2633", weight: 2, fillColor: "#E9D99A", fillOpacity: 1 }).addTo(AUR.map);
  AUR.map.on("click", e =>
    L.popup()
      .setLatLng(e.latlng)
      .setContent(
        `<b>${e.latlng.lat.toFixed(1)}, ${e.latlng.lng.toFixed(1)}</b><br>Aurora chance overhead: <b>${ovAt(d.ov, e.latlng.lat, e.latlng.lng)}%</b><br><small>NOAA 30-minute forecast for ${clock(d.ov.fc)}</small>`,
      )
      .openOn(AUR.map),
  );
}

// ---------- tap any map for that point's details ----------
const PT = { cache: new Map(), last: 0 };
async function pointData(lat, lon) {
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
async function pointAir(lat, lon) {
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
const tzClock = (ms, tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(ms));
function moonFree(lat, lon, from, to) {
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
const bearing = (a, b, c, d) => {
  const y = Math.sin((d - b) * RAD) * Math.cos(c * RAD),
    x = Math.cos(a * RAD) * Math.sin(c * RAD) - Math.sin(a * RAD) * Math.cos(c * RAD) * Math.cos((d - b) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
};
async function tapPoint(map, ll) {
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
  lines.push(`<button class="mini" data-save-pt="${lat.toFixed(4)},${lon.toFixed(4)}">☆ Save place</button>`);
  pop.setContent(`<div class="pt">${lines.map(x => `<p>${x}</p>`).join("")}</div>`);
}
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

// ---------- Other: CAPE, freezing level, pressure, fog, cloud base, wind confidence, tides and waves ----------
const OT = { kind: store.get("other", "cape"), cache: {} };
async function otherData(src) {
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
// Simple 48-hour bar chart; colorOf picks each bar's color.
function bars(t, vals, max, colorOf, label) {
  const days = [];
  t.forEach(x => {
    const dn = dayOf(x, zone());
    if (!days.length || days[days.length - 1].d !== dn) days.push({ d: dn, n: 0, t: x });
    days[days.length - 1].n++;
  });
  return `<div class="ochart" aria-label="${esc(label)}">${vals.map((v, i) => `<i style="height:${v == null ? 0 : Math.max(1, Math.min(100, (v / max) * 100))}%;background:${colorOf(v)}" title="${wkday(t[i])} ${hourOnly(t[i])}: ${esc(label)} ${v == null ? "--" : Math.round(v)}"></i>`).join("")}</div>
    <div class="oaxis">${days.map(x => `<span style="flex:${x.n}">${x.n / t.length < 0.1 ? "" : x.d === today() ? "Today" : wkday(x.t)}</span>`).join("")}</div>`;
}
const ft = m => (m == null ? "--" : F() ? Math.round(m * 3.281).toLocaleString() + " ft" : Math.round(m).toLocaleString() + " m");
const nowIdx = t =>
  Math.max(
    0,
    t.findIndex(x => x + HOUR > Date.now()),
  );
async function renderOther() {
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
        <svg class="band" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Wind forecast range"><polygon points="${band}" fill="rgba(138,180,255,.35)"/><polyline points="${stats.map((x, i) => `${X(i).toFixed(1)},${Y(x.mid).toFixed(1)}`).join(" ")}" fill="none" stroke="#E9D99A" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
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
        <h3 class="sub">Wave height, next 48 hours</h3>${bars(d.t, h.wave_height ?? [], Math.max(1, ...(h.wave_height ?? []).filter(x => x != null)) * 1.1, () => "#4FC3F7", "Wave height")}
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
          ${bars(d.t, v, 11, x => uvCat(x ?? 0)[1], "UV index")}
          <p class="note">UV index: 0–2 low, 3–5 moderate, 6–7 high, 8–10 very high, 11+ extreme. Use sun protection at 3 and above. Includes clouds; snow and high elevation like Roan raise it.</p>`;
      } else if (k === "cape") {
        const v = h.cape,
          lab = x =>
            x == null ? "--" : x < 300 ? "Very little" : x < 1000 ? "Weak" : x < 2500 ? "Moderate" : x < 4000 ? "Strong" : "Extreme",
          col = x => (x < 300 ? "#5CD67A" : x < 1000 ? "#F4D35E" : x < 2500 ? "#FF8A3D" : "#E5383B");
        const peak = v.reduce((m, x, i) => (x > v[m] ? i : m), i0);
        box.innerHTML = `<div class="onow"><b>${Math.round(v[i0] ?? 0)} J/kg</b><span>${lab(v[i0])} storm energy now · peak ${Math.round(v[peak] ?? 0)} (${lab(v[peak]).toLowerCase()}) ${wkday(d.t[peak])} ${hourOnly(d.t[peak])}</span></div>
          ${bars(d.t, v, Math.max(1000, ...v.filter(x => x != null)) * 1.05, col, "CAPE J/kg")}
          <p class="note">CAPE is how much energy rising air has. Under 300 means storms are unlikely; over 1,000 means storms can grow strong if something sets them off. It doesn't say whether storms will actually form.</p>`;
      } else if (k === "frz") {
        const v = h.freezing_level_height,
          site = S.place.elev ?? d.elev;
        box.innerHTML = `<div class="onow"><b>${ft(v[i0])}</b><span>freezing level now (above sea level)${site != null ? " · this place is at " + ft(site) : ""}</span></div>
          ${bars(d.t, v, Math.max(...v.filter(x => x != null), 1) * 1.05, x => (site != null && x <= site ? "#4FC3F7" : "#8FA0B3"), "Freezing level")}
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
          )}
          <p class="note">Taller, lighter bars = higher fog risk. Fog forms when the temperature drops to the dew point with light wind; valleys fog first while summits often stay clear above it.</p>`;
      } else if (k === "base") {
        const est = i => Math.max(0, (h.temperature_2m[i] - h.dew_point_2m[i]) * 125),
          v = d.t.map((_, i) => est(i)),
          site = S.place.elev ?? d.elev ?? 0;
        box.innerHTML = `<div class="onow"><b>${ft(v[i0])}</b><span>estimated cloud base above ground${site ? " · about " + ft(v[i0] + site) + " above sea level" : ""} · low clouds ${Math.round(h.cloud_cover_low[i0] ?? 0)}%</span></div>
          ${bars(d.t, v, Math.max(...v, 500) * 1.05, x => (x < 300 ? "#C3CDD8" : "#4FC3F7"), "Cloud base")}
          <p class="note">Estimate from the gap between temperature and dew point (about 125 m per °C, or 228 ft per °F, the pilot's rule of thumb). It's the height where rising air would form cloud; it only matters if there are clouds. If it's below a summit's height, that summit is likely in the cloud.</p>`;
      }
    }
  } catch (e) {
    box.innerHTML = `<p class="note">Couldn't load this: ${esc(e.message)}</p>`;
  }
}

// ---------- Other maps: the same views drawn on a map, tap for exact values ----------
const OM = { map: null, layer: null, hr: 0, loaded: false };
const ORAMP = {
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
const OVAL = {
  // value per grid point and hour, in the units the legend uses
  cape: (x, h) => x.cape?.[h],
  frz: (x, h) => (x.freezing_level_height?.[h] == null ? null : x.freezing_level_height[h] * 3.281),
  pres: (x, h) => x.pressure_msl?.[h],
  uv: (x, h) => x.uv_index?.[h],
  fog: (x, h) => x.visibility?.[h],
  base: (x, h) => (x.temperature_2m?.[h] == null ? null : Math.max(0, (x.temperature_2m[h] - x.dew_point_2m[h]) * 125 * 3.281)),
  sea: (x, h) => x.wave_height?.[h],
};
function omLegend(k) {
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
async function renderOtherMap() {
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
function isobars(vals, g, group) {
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
async function omTap(ll) {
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

// ---------- places ----------
function setPlace(p) {
  S.place = p;
  store.set("place", p);
  S.src = null;
  store.set("src", null);
  S.rate = null;
  moveMap();
  render();
  loadAll();
}
function renderSaved() {
  $("savedList").innerHTML = S.saved
    .map(
      (p, i) =>
        `<div class="pl${p.id === S.place.id || (p.lat === S.place.lat && p.lon === S.place.lon) ? " cur" : ""}"><button type="button" data-go="${i}">${esc(placeLabel(p))}${p.elev ? ` <small>${Math.round(p.elev * 3.281).toLocaleString()} ft</small>` : ""}</button>${p.id === "home" ? "" : `<button type="button" data-del="${i}" aria-label="Remove ${esc(p.name)}">✕</button>`}</div>`,
    )
    .join("");
}
async function findPlaces() {
  const q = $("placeIn").value.trim();
  if (!q) return;
  if (/jane\s*bald|roan/i.test(q)) {
    showResults([JANE]);
    return;
  }
  $("placeMsg").textContent = "Searching…";
  try {
    const r = await searchPlaces(q);
    showResults(r);
    $("placeMsg").textContent = r.length ? "" : "No town found for " + q + ". Try adding the state, like Boone, NC.";
  } catch (e) {
    $("placeMsg").textContent = "Search failed: " + e.message;
  }
}
let found = [];
function showResults(list) {
  found = list;
  $("results").innerHTML = list
    .map(
      (p, i) =>
        `<div class="pl"><button type="button" data-pick="${i}">${esc(placeLabel(p))}${p.cc && p.cc !== "US" ? " <small>" + esc(p.cc) + "</small>" : ""}</button><button type="button" data-save="${i}" aria-label="Save ${esc(p.name)}">☆ Save</button></div>`,
    )
    .join("");
}
function useGps() {
  if (!navigator.geolocation) {
    $("placeMsg").textContent = "This browser can't share your location.";
    return;
  }
  $("placeMsg").textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const lat = +pos.coords.latitude.toFixed(4),
        lon = +pos.coords.longitude.toFixed(4),
        n = await nameSpot(lat, lon);
      const p = { id: "gps", ...n, lat, lon };
      $("placeMsg").textContent = "";
      showResults([p]);
      setPlace(p);
      $("placeDlg").close();
    },
    err => {
      $("placeMsg").textContent =
        err.code === 1 ? "Location permission was denied. Allow it in your browser settings." : "Couldn't get your location.";
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 },
  );
}

// ---------- wiring ----------
function render() {
  if (OT.seen) renderOther();
  renderNow();
  if (S.aur) renderAurora();
  else renderTonight();
  renderHourly();
  renderDaily();
  renderAir();
  renderNext();
  renderEvents();
}
{
  $("placeBtn").addEventListener("click", () => {
    renderSaved();
    $("placeMsg").textContent = "";
    $("placeDlg").showModal();
  });
  $("findBtn").addEventListener("click", findPlaces);
  $("placeIn").addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      findPlaces();
    }
  });
  $("gpsBtn").addEventListener("click", useGps);
  $("placeForm").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.go != null) {
      setPlace(S.saved[+b.dataset.go]);
      $("placeDlg").close();
    }
    if (b.dataset.del != null) {
      S.saved.splice(+b.dataset.del, 1);
      store.set("saved", S.saved);
      renderSaved();
    }
    if (b.dataset.pick != null) {
      setPlace(found[+b.dataset.pick]);
      $("placeDlg").close();
    }
    if (b.dataset.save != null) {
      const p = found[+b.dataset.save];
      if (!S.saved.some(x => x.lat === p.lat && x.lon === p.lon)) {
        S.saved.push(p.id === "gps" ? { ...p, id: "s" + Date.now() } : p);
        store.set("saved", S.saved);
      }
      b.textContent = "★ Saved";
      renderSaved();
    }
  });
  $("srcSel").addEventListener("change", async e => {
    S.src = e.target.value;
    store.set("src", S.src);
    status("Updating…");
    const errs = [];
    await loadSource(errs);
    render();
    status(errs.length ? "Couldn't load " + errs.join(", ") : "", errs.length > 0);
  });
  // Desktop layout only on wide screens (1100 px and up); everything narrower keeps the single column.
  // Width comes from the page's own layout width, and is re-checked shortly after launch, because a Home screen app on a
  // Fold can report a wrong (desktop-sized) width for a moment while it opens.
  // Chrome's "Desktop site" mode (on by default for big screens like an unfolded Fold) lays the page out ~1000 px wide and
  // shrinks it to fit, making everything tiny. On touch screens, scale the app back up to the screen's real width.
  const fitDesktopSite = () => {
    const el = document.documentElement;
    el.style.zoom = "";
    if (!matchMedia("(pointer: coarse)").matches) return 1;
    // Two signs of a shrunk page: Chrome zoomed the view out to fit (scale under 1), or the layout is wider than the screen.
    const sc = window.visualViewport?.scale ?? 1,
      lay = el.clientWidth,
      real = screen.width;
    const z = Math.max(sc < 0.95 ? 1 / sc : 1, real && lay > real * 1.08 ? lay / real : 1);
    if (z > 1.05) {
      el.style.zoom = z.toFixed(3);
      return z;
    }
    return 1;
  };
  const applyLayout = () => {
    const z = fitDesktopSite(),
      w = Math.min(window.innerWidth || 9999, document.documentElement.clientWidth || 9999, window.visualViewport?.width || 9999) / z,
      desk = w >= 1100;
    if (document.documentElement.classList.contains("desk") === desk) return;
    document.documentElement.classList.toggle("desk", desk);
    document.documentElement.classList.remove("desk2");
    setTimeout(() => {
      MAP.map?.invalidateSize();
      OM.map?.invalidateSize();
      AUR.map?.invalidateSize();
    }, 50);
  };
  addEventListener("resize", () => {
    clearTimeout(S.rz);
    S.rz = setTimeout(applyLayout, 150);
  });
  window.visualViewport?.addEventListener("resize", () => {
    clearTimeout(S.rz);
    S.rz = setTimeout(applyLayout, 150);
  });
  addEventListener("orientationchange", () => setTimeout(applyLayout, 300));
  document.addEventListener("fullscreenchange", () => {
    for (const ms of [100, 400, 1000]) setTimeout(applyLayout, ms);
  });
  addEventListener("load", applyLayout);
  addEventListener("pageshow", applyLayout);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) setTimeout(applyLayout, 100);
  });
  applyLayout();
  for (const ms of [250, 800, 2000]) setTimeout(applyLayout, ms);
  // Red mode also goes fully fullscreen (hiding the status and navigation bars). Browsers only allow that right after a tap,
  // so turning red mode on does it; if the app reopens already in red mode, the first tap does it.
  const goFull = () => {
    if (!document.documentElement.classList.contains("red") || document.fullscreenElement || !document.documentElement.requestFullscreen)
      return;
    document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  };
  addEventListener("pointerup", goFull, { passive: true });
  const setRed = on => {
    document.documentElement.classList.toggle("red", on);
    $("redBtn").classList.toggle("on", on);
    $("redBtn").setAttribute("aria-pressed", on);
    document.querySelector('meta[name="theme-color"]').content = on ? "#000000" : "#1B2633";
    store.set("red", on);
  };
  setRed(store.get("red", false));
  $("redBtn").addEventListener("click", () => {
    const on = !document.documentElement.classList.contains("red");
    setRed(on);
    if (on) goFull();
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  });
  $("unitBtn").addEventListener("click", () => {
    S.unit = F() ? "C" : "F";
    store.set("unit", S.unit);
    render();
  });
  $("refreshBtn").addEventListener("click", loadAll);
  $("otherSel").addEventListener("change", e => {
    OT.kind = e.target.value;
    store.set("other", OT.kind);
    renderOther();
  });
  $("omLoad").addEventListener("click", () => {
    OM.force = true;
    const src = OT.kind === "sea" ? "sea" : "wx";
    if (GRID[src] && !inside(GRID[src], OM.map.getBounds())) GRID[src] = null;
    renderOtherMap();
  });
  $("omPrev").addEventListener("click", () => {
    OM.hr--;
    renderOtherMap();
  });
  $("omNext").addEventListener("click", () => {
    OM.hr++;
    renderOtherMap();
  });
  new IntersectionObserver(
    (es, o) => {
      if (es.some(x => x.isIntersecting)) {
        o.disconnect();
        OT.seen = true;
        renderOther();
      }
    },
    { rootMargin: "200px" },
  ).observe($("other"));
  $("auroraBtn").addEventListener("click", () => showAurora(!S.aur));
  $("twPrev").addEventListener("click", () => {
    S.twOff = (S.twOff ?? 0) - 1;
    renderTonight();
  });
  $("twNext").addEventListener("click", () => {
    S.twOff = (S.twOff ?? 0) + 1;
    renderTonight();
  });
  $("twToday").addEventListener("click", () => {
    S.twOff = 0;
    renderTonight();
  });
  $("twMode").addEventListener("click", () => {
    S.tw = S.tw === "split" ? "one" : "split";
    store.set("tw", S.tw);
    renderTonight();
    renderEvents();
  });
  $("nextEvent").addEventListener("click", () => {
    const k = $("nextEvent").dataset.key;
    S.evMode = "up";
    S.open.add(k);
    document.querySelectorAll("[data-ev]").forEach(x => x.classList.toggle("on", x.dataset.ev === "up"));
    renderEvents();
    $("events").scrollIntoView({ behavior: "smooth" });
  });
  document.querySelectorAll("[data-ev]").forEach(b =>
    b.addEventListener("click", () => {
      S.evMode = b.dataset.ev;
      document.querySelectorAll("[data-ev]").forEach(x => x.classList.toggle("on", x === b));
      renderEvents();
    }),
  );
  $("evList").addEventListener("click", e => {
    const b = e.target.closest("button[data-key]");
    if (!b) return;
    const k = b.dataset.key;
    S.open.has(k) ? S.open.delete(k) : S.open.add(k);
    renderEvents();
  });
  document.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => toggleLayer(b.dataset.layer)));
  $("playBtn").addEventListener("click", playRadar);
  $("loopBtn").addEventListener("click", playLoop);
  $("extraSel").addEventListener("change", e => {
    EX.kind = e.target.value;
    EX.hr = 0;
    store.set("extra", EX.kind);
    showExtra();
  });
  $("hrPrev").addEventListener("click", () => {
    EX.hr += EX.kind === "smoke" ? 1 : -1;
    showExtra();
  });
  $("hrNext").addEventListener("click", () => {
    EX.hr += EX.kind === "smoke" ? -1 : 1;
    showExtra();
  });
  $("extraLeg").addEventListener("click", e => {
    if (e.target.closest("#gridBtn")) {
      EX.force = true;
      if (!inside(GRID.wx, MAP.map.getBounds())) GRID.wx = null;
      showExtra();
    }
  });
  document.querySelectorAll("[data-h],[data-fc]").forEach(b => b.addEventListener("click", () => setLoopOpt(b)));
  setLoopOpt({ dataset: {} });
  const io = new IntersectionObserver(
    es => {
      if (es.some(x => x.isIntersecting)) {
        io.disconnect();
        initMap();
      }
    },
    { rootMargin: "300px" },
  );
  io.observe($("mapBox"));
  const letGo = () => {
    if (LOOP.timer) stopLoop();
    if (MAP.timer) playRadar();
    clearMem();
  };
  addEventListener("pagehide", letGo);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) letGo();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && S.lastLoad && Date.now() - S.lastLoad > 15 * 60000) {
      S.lastLoad = Date.now();
      loadAll();
    }
  });
  setInterval(() => {
    if (!document.hidden) {
      S.lastLoad = Date.now();
      loadAll();
    }
  }, 30 * 60000);
  setInterval(() => {
    if (!document.hidden && MAP.map) refreshMap();
  }, 10 * 60000);
  setInterval(() => {
    if (!document.hidden && !S.loading) (renderNow(), renderTonight());
  }, 60000);
  S.lastLoad = Date.now();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith("sky.fc:")) localStorage.removeItem(k);
    }
  } catch {}
  window.SKYDEBUG = { S, MAP, AUR };
  render();
  loadAll();
}
