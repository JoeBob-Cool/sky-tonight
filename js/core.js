// Shared state, storage, formatting helpers and small drawings used across the app.
import { DAY, dayOf } from "./astro.js?v=1798093962";
import { COMPASS, HOME, JANE } from "./data.js?v=1798093962";

export const $ = id => document.getElementById(id);
export const esc = v =>
  String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const store = {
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

export const S = {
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
export const F = () => S.unit === "F";
export const deg = c => (c == null || isNaN(c) ? "--" : Math.round(F() ? c * 1.8 + 32 : c)) + "°";
export const spd = k => (k == null ? "--" : Math.round(F() ? k / 1.609 : k) + (F() ? " mph" : " km/h"));
export const zone = () => S.w?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
export const fmt = (ms, o) =>
  ms == null || isNaN(ms) ? "--" : new Intl.DateTimeFormat("en-US", { timeZone: zone(), ...o }).format(new Date(ms));
export const clock = ms => fmt(ms, { hour: "numeric", minute: "2-digit" });
export const hourOnly = ms => fmt(ms, { hour: "numeric" });
export const wkday = ms => fmt(ms, { weekday: "short" });
export const md = ms => fmt(ms, { month: "numeric", day: "numeric" });
export const dirName = d => (d == null ? "" : COMPASS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16]);
export const span = ms => {
  const m = Math.round(ms / 60000);
  return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " m";
};
export const today = () => dayOf(Date.now(), zone());
export const midnightOf = day => {
  const d0 = S.w?.days?.[0];
  if (d0) {
    const i = day - dayOf(d0.at, zone());
    return S.w.days[i]?.at ?? d0.at + i * DAY;
  }
  return day * DAY + new Date().getTimezoneOffset() * 60000;
};

// ---------- little pictures ----------
export const arrow = d =>
  `<svg class="arrow" viewBox="0 0 20 20" style="transform:rotate(${(d ?? 0) + 180}deg)"><path d="M10 2l4.5 13L10 12l-4.5 3z" fill="var(--accent)"/></svg>`;
export const SKY = {
  sun: '<circle cx="16" cy="16" r="6" fill="#F6CF57"/><g stroke="#F6CF57" stroke-width="2" stroke-linecap="round"><path d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1"/></g>',
  moon: '<path d="M20.5 5.5a11 11 0 1 0 6 16.2A9 9 0 0 1 20.5 5.5z" fill="#E9D99A"/>',
  cloud: '<path d="M9 25h14.5a5.5 5.5 0 0 0 .6-11 7.5 7.5 0 0 0-14.3 2A4.5 4.5 0 0 0 9 25z" fill="#C3CDD8"/>',
};
export const skyIcon = (code, day, cloudPct) => {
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
export const CODES = {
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
export const moonSvg = m => {
  const r = 46,
    c = 50,
    k = Math.cos(m.turn * 2 * Math.PI),
    rx = Math.abs(k) * r;
  const gibbous = m.lit > 0.5,
    path = `M${c} ${c - r} A${r} ${r} 0 0 1 ${c} ${c + r} A${rx.toFixed(2)} ${r} 0 0 ${gibbous ? 1 : 0} ${c} ${c - r}Z`;
  return `<svg viewBox="0 0 100 100" role="img" aria-label="${esc(m.name)}, ${Math.round(m.lit * 100)}% lit"><circle cx="${c}" cy="${c}" r="${r}" fill="#2C3A4E"/><path d="${path}" fill="#F1E6B8" ${m.waxing ? "" : `transform="translate(100 0) scale(-1 1)"`}/><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#5E7590" stroke-width="1"/></svg>`;
};
export const rateBox = r =>
  r == null ? "" : `<span class="rate${r <= 3 ? " lo3" : ""}" aria-label="Rating ${r} of 10 here">${r}<small>/10</small></span>`;
