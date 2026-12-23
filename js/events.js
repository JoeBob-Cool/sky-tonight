// Astro events list and the location-based ratings shown with each event (math in rating.js).
import { DAY, HOUR, RAD, dayOf } from "./astro.js?v=1798013710";
import { HOME, lpAt } from "./data.js?v=1798013710";
import { $, CODES, F, S, clock, deg, dirName, esc, fmt, md, midnightOf, rateBox, span, spd, today, zone } from "./core.js?v=1798013710";
import { drawMoonCopy } from "./moon3d.js?v=1798013710";
import { compassOf, moonInfo, rateEvent, ratingEnv } from "./rating.js?v=1798013710";
import { horizonAt } from "./terrain.js?v=1798013710";
import { darkHtml, sky, twHtml } from "./tonight.js?v=1798013710";

// ---------- location-based ratings (js/rating.js) ----------
export const evKey = e => e.d + e.n;
export const locRate = e => S.rate?.get(evKey(e)) ?? null;
// The day shown for an event: the computed night or moment when there is one, else the sheet's date.
export const evDay = e => {
  const R = locRate(e);
  if (!R) return e.d;
  if (R.night) return dayOf(R.night.start, zone());
  const M = keyMoment(R);
  return M ? dayOf(M.start + (R.kind === "moon" || R.kind === "season" ? 30 * 60e3 : 0), zone()) : e.d;
};
export async function computeRatings() {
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
export const dtShort = ms => fmt(ms, { weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
export const pct = v => Math.round(v * 100) + "%";
export const md2y = ms => fmt(ms, { month: "numeric", day: "numeric", year: "numeric" });
export const posTxt = (alt, az) => `${Math.round(az)}° ${compassOf(az)}, ${Math.round(alt)}° high`;
export const awayFromHome = () => {
  const p = S.place,
    dLat = (p.lat - HOME.lat) * 111,
    dLon = (p.lon - HOME.lon) * 111 * Math.cos(HOME.lat * RAD);
  return Math.hypot(dLat, dLon) > 150;
};
// The event's key time span, from the computed result (not the sheet's date).
export function keyMoment(R) {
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
export function liveWx(m) {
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
export const TAG_ICON = {
  fog: '<path d="M3 6h14M1 10h16M4 14h12" />',
  wind: '<path d="M2 7h10a3 3 0 1 0-3-3M2 11h14a3 3 0 1 1-3 3M2 15h6" />',
  dew: '<path d="M10 2c3 4.5 5 7.5 5 10a5 5 0 0 1-10 0c0-2.5 2-5.5 5-10z" />',
  frost: '<path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9M7 2.5l3 2 3-2M7 17.5l3-2 3 2" />',
  burst: '<path d="M10 1l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />',
  rare: '<path d="M5 2h10M5 18h10M6 2c0 5 8 5 8 8s-8 3-8 8M14 2c0 5-8 5-8 8s8 3 8 8" />',
};
export const tagKind = f => (f.k === "dew" && /frost/i.test(f.t) ? "frost" : f.k);
export const tagSvg = k => `<svg viewBox="0 0 20 20" aria-hidden="true">${TAG_ICON[k] ?? ""}</svg>`;
export const tagsHtml = (R, open) =>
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
export function tilesHtml(R) {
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
export function skyRows(R) {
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
          .map(
            c =>
              `<li><b>${esc(c.label)}</b> ${dtShort(c.ms)} · ${c.alt > 0 ? posTxt(c.alt, c.az) + (c.hz != null && c.alt <= c.hz ? " · behind terrain" : "") : "below the horizon"}</li>`,
          )
          .join("") +
        "</ul>",
    );
  if (R.kind === "season" && R.sun)
    R.sun.forEach(
      x => x.c != null && add(x.what + " sky", `${pct(x.c)} clear <small>(${x.src === "forecast" ? "forecast" : "typical year"})</small>`),
    );
  const T = R.terrain,
    hz = S.rateEnv?.hz;
  if (T && hz) {
    if (R.kind === "meteor")
      add(
        "Terrain",
        T.blockedAll
          ? "the radiant stays behind the terrain all night"
          : `radiant clears the skyline at ${clock(T.clears)} <small>(skyline ${T.hzAtBest.toFixed(1)}° in its direction at best)</small>`,
      );
    if (R.kind === "moon" && R.pick)
      add(
        "Terrain",
        R.pick.clear
          ? `${R.pick.what === "Moonrise" ? "clears the skyline" : "last above the skyline"} at ${clock(R.pick.clear)} <small>(${R.pick.what.toLowerCase()} ${clock(R.pick.ms)})</small>`
          : "stays behind the terrain",
      );
    if (R.kind === "season" && R.sun)
      R.sun.forEach(
        x => x.clear && add(x.what + " over terrain", `${clock(x.clear)} <small>(${x.what.toLowerCase()} ${clock(x.ms)})</small>`),
      );
  }
  if (R.rarity)
    add(
      "Rarity",
      `${esc(R.rarity.what)} seen from here: last ${R.rarity.last ? md2y(R.rarity.last) : "none in 25+ years"}, next ${R.rarity.next ? md2y(R.rarity.next) : "none in 20+ years"} <small>(not in the rating)</small>`,
    );
  return rows.length ? `<h3 class="sub">Sky</h3>${skylineSvg(R, hz)}<dl>${rows.join("")}</dl>` : "";
}
// A 360° strip of the terrain skyline with the event's object path drawn across it.
function skylineSvg(R, hz) {
  if (!hz) return "";
  const W = 360,
    H = 84,
    path = (R.path || []).filter(Boolean),
    top = Math.max(12, Math.ceil(Math.max(...hz.alt) + 4), Math.min(45, Math.ceil(Math.max(0, ...path.map(q => q.alt)) + 3)));
  const y = a => H - 14 - (Math.max(-2, Math.min(top, a)) / top) * (H - 22);
  const land =
    "M0," +
    (H - 14) +
    " " +
    hz.alt.map((a, i) => `L${i},${y(Math.max(0, a)).toFixed(1)}`).join(" ") +
    ` L${W},${y(Math.max(0, hz.alt[0])).toFixed(1)} L${W},${H - 14} Z`;
  let d = "",
    prev = null;
  for (const q of R.path || []) {
    if (!q) {
      prev = null;
      continue;
    }
    d += (prev == null || Math.abs(q.az - prev) > 180 ? "M" : "L") + q.az.toFixed(1) + "," + y(q.alt).toFixed(1) + " ";
    prev = q.az;
  }
  const keyMs = R.best?.ms ?? R.pick?.clear ?? R.pick?.ms ?? R.contacts?.find(c => /Maximum/.test(c.label))?.ms;
  const key = keyMs != null ? path.reduce((a, b) => (Math.abs(b.ms - keyMs) < Math.abs(a.ms - keyMs) ? b : a), path[0]) : null;
  const ticks = ["N", "E", "S", "W", "N"]
    .map((t, i) => `<text x="${Math.min(W - 4, Math.max(4, i * 90))}" y="${H - 2}">${t}</text>`)
    .join("");
  const hi = hz.alt.reduce((a, v, i) => (v > hz.alt[a] ? i : a), 0);
  return `<figure class="skyline"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Terrain skyline with the ${esc(R.pathName || "object")} path">
    <line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="hz0"/><path d="${land}" class="land"/>${d ? `<path d="${d}" class="obj"/>` : ""}${key ? `<circle cx="${key.az.toFixed(1)}" cy="${y(key.alt).toFixed(1)}" r="3.5" class="key"/>` : ""}${ticks}</svg>
    <figcaption>${esc(R.pathName || "Path")} (gold) over the terrain skyline. Highest land ${hz.alt[hi].toFixed(1)}° at ${hi}° ${compassOf(hi)}, ${hz.dist[hi]} km away. From elevation data; trees and buildings aren't included.</figcaption></figure>`;
}
// The realistic moon as it looks at the event's key moment (not for solar eclipses or equinox/solstice).
function moonMoment(R) {
  if (R.kind === "meteor" && R.best) return R.best.ms;
  if (R.kind === "moon" && R.pick) return R.pick.ms;
  if (R.kind === "lunar") return R.peak;
  return null;
}
const PHASE_NAME = a =>
  a < 10 || a > 350
    ? "New moon"
    : a < 80
      ? "Waxing crescent"
      : a < 100
        ? "First quarter"
        : a < 170
          ? "Waxing gibbous"
          : a < 190
            ? "Full moon"
            : a < 260
              ? "Waning gibbous"
              : a < 280
                ? "Last quarter"
                : "Waning crescent";
function moonHtml(R) {
  const ms = moonMoment(R);
  if (ms == null || !window.Astronomy) return "";
  const m = moonInfo(ms, S.place);
  const where = m.alt > 0 ? `${Math.round(m.alt)}° high, ${Math.round(m.az)}° ${compassOf(m.az)}` : "below the horizon";
  return `<div class="evmoon"><canvas data-ms="${ms}" width="1" height="1" aria-hidden="true"></canvas><div><b>${PHASE_NAME(m.phase)}, ${Math.round(m.lit * 100)}% lit</b><br>At ${dtShort(ms)} · ${where}${R.kind === "lunar" ? "<br><small>Eclipse shading isn't drawn on the picture.</small>" : ""}</div></div>`;
}
// Draw the moons of opened events after the list is on the page.
function drawEventMoons() {
  document.querySelectorAll(".evmoon canvas[data-ms]").forEach(c =>
    drawMoonCopy(c, +c.dataset.ms).then(ok => {
      if (!ok) c.closest(".evmoon")?.classList.add("nomoon");
    }),
  );
}
export function evDetail(e, R, M, wx, skyDay) {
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
  return `${top}${wxBox}${R ? moonHtml(R) : ""}${R ? skyRows(R) : ""}${evSky(e, skyDay)}<h3 class="sub">About</h3><dl>${about}</dl>`;
}

// ---------- events ----------
export const evMs = e => midnightOf(e.d) || e.d * DAY;
export function nightWx(e) {
  const start = midnightOf(e.d),
    d = S.w?.days?.find(x => dayOf(x.at, zone()) === e.d);
  if (!d) return e.d >= today() ? "Forecast not available yet (it reaches 16 days out)." : null;
  const hrs = S.w.hr.filter(h => h.t >= start + 20 * HOUR && h.t < start + 29 * HOUR),
    cl = hrs.length ? Math.round(hrs.reduce((s, h) => s + h.cl, 0) / hrs.length) : null;
  return `<b>${deg(d.hi)} / ${deg(d.lo)}</b> · ${esc(CODES[d.code] ?? "")} · ${d.cloud != null ? Math.round(d.cloud) + "% clouds (day avg)" : ""}${cl != null ? " · " + cl + "% clouds 8 PM–5 AM" : ""}${d.pop ? " · " + Math.round(d.pop) + "% precip" : ""} · wind to ${spd(d.w)} ${dirName(d.dir)}`;
}
export function evSky(e, day = e.d) {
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
export function renderNext() {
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
export const sayDay = d =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", month: "numeric", day: "numeric", timeZone: "UTC" }).format(new Date(d * DAY));
export function renderEvents() {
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
  drawEventMoons();
}
