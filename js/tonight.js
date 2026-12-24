// Tonight's sky: twilight chart, dark window, moon.
import { DAY, HOUR, moonTimes, moonUp, sunAlt, sunDay } from "./astro.js?v=1798127273";
import { lpAt } from "./data.js?v=1798127273";
import { $, S, clock, midnightOf, span, today } from "./core.js?v=1798127273";
import { coreStateAt } from "./rating.js?v=1798127273";
import { bars } from "./other.js?v=1798127273";

// ---------- tonight ----------
export const ZONES = [
  ["True dark", "var(--dark0)", -90],
  ["Astronomical", "var(--astro)", -18],
  ["Nautical", "var(--naut)", -12],
  ["Civil", "var(--civil)", -6],
  ["Daylight", "var(--day)", -0.833],
];
export const zoneOf = alt => (alt < -18 ? 0 : alt < -12 ? 1 : alt < -6 ? 2 : alt < -0.833 ? 3 : 4);
// Twilight for one day, in either layout: "one" (all zones on one line) or "split" (each zone on its own line, like the widget).
export function sky(day) {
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
export const pctOf = (X, n) => ((n / X.total) * 100).toFixed(3) + "%";
export const posOf = (X, t) => (t == null ? null : Math.max(0, Math.min(100, ((t - X.start) / X.len) * 100)));
export const axis = '<div class="twaxis"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>12a</span></div>';
// Milky Way core bar (10-minute steps): dark purple while the core is above the skyline, light purple when that is
// also moon-free true dark.
const CORE_COL = ["transparent", "#56398A", "#C9A0FF"];
function coreSegs(X) {
  if (!window.Astronomy) return null;
  const step = 10 * 60000,
    segs = [];
  for (let t = X.start; t < X.end; t += step) {
    const up = coreStateAt(t + step / 2, S.place, S.rateEnv?.hz);
    const l = segs[segs.length - 1];
    if (l && l.up === up) l.n++;
    else segs.push({ up, n: 1 });
  }
  return segs.some(x => x.up) ? segs : [];
}
export function twOne(X, now) {
  const nowPct = posOf(X, Date.now()),
    showNow = now && Date.now() >= X.start && Date.now() < X.end;
  return `<div class="tw"><div class="twline">${X.segs.map(s => `<i style="width:${pctOf(X, s.n)};background:${ZONES[s.z][1]}" title="${ZONES[s.z][0]}"></i>`).join("")}</div>
    <div class="moonline">${X.moonSegs.map(s => `<i style="width:${pctOf(X, s.n)};background:${s.up ? "var(--accent)" : "transparent"}"></i>`).join("")}</div>
    ${(() => {
      const cs = coreSegs(X);
      if (cs == null) return "";
      const tot = cs.reduce((a, x) => a + x.n, 0) || 1;
      return `<div class="moonline coreline">${cs.map(s => `<i style="width:${((s.n / tot) * 100).toFixed(3)}%;background:${CORE_COL[s.up]}"></i>`).join("")}</div>`;
    })()}
    ${showNow ? `<span class="nowmark" style="left:calc(${nowPct.toFixed(2)}% - 1px)"></span>` : ""}${axis}
    <div class="legend">${ZONES.map(([n, col]) => `<span><i style="background:${col};${n === "True dark" ? "outline:1px solid var(--track)" : ""}"></i>${n}</span>`).join("")}<span><i style="background:var(--accent)"></i>Moon up</span><span><i style="background:${CORE_COL[1]}"></i>Milky Way core up</span><span><i style="background:${CORE_COL[2]}"></i>Core up in true dark, no moon</span></div></div>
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
export function twSplit(X) {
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
export const twHtml = (X, now) => (S.tw === "split" ? twSplit(X) : twOne(X, now));
export function darkHtml(day) {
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
export async function placeLp() {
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
  renderLp();
}
function renderLp() {
  const el = $("lpLine");
  if (!el) return;
  el.innerHTML = S.lp
    ? `Sky here: <b>${S.lp.mpsas.toFixed(2)} mag/arcsec²</b><button class="lpi${S.lpInfo ? " on" : ""}" aria-label="What sky brightness means" aria-expanded="${!!S.lpInfo}">i</button> · zone ${S.lp.zone} (light pollution atlas)${S.lpInfo ? lpInfoHtml(S.lp.mpsas) : ""}`
    : "";
}
// Bortle classes with their approximate sky-meter (SQM) ranges and Milky Way notes, from Bortle's 2001 Sky & Telescope
// scale as summarized on Wikipedia's "Bortle scale" page.
const BORTLE = [
  [1, 21.76, "Excellent dark site: Milky Way casts shadows"],
  [2, 21.6, "Truly dark: summer Milky Way highly structured"],
  [3, 21.3, "Rural: summer Milky Way still complex"],
  [4, 20.8, "Brighter rural: impressive overhead, little detail"],
  [4.5, 20.3, "Transition: vague below 10–15°, rift clear overhead"],
  [5, 19.25, "Suburban: washed out overhead, gone near horizon"],
  [6, 18.5, "Bright suburban: visible only near straight up"],
  [7, 18.0, "Suburban/urban: nearly or totally invisible"],
  [8, 0, "City or inner-city sky"],
];
function lpInfoHtml(v) {
  const here = BORTLE.findIndex(b => v >= b[1]);
  const rows = BORTLE.map(
    (b, i) =>
      `<span class="${i === here ? "here" : ""}">${b[1] ? b[1].toFixed(2) + "+" : "< 18.00"}</span><span class="${i === here ? "here" : ""}">${i === here ? "Here · " : ""}Class ${b[0]}${b[0] === 8 ? "–9" : ""} · ${b[2]}</span>`,
  );
  return `<div class="lpinfo"><p>How brightly the night sky glows from light pollution alone, straight up, with no moon. Higher numbers mean a darker sky; each step of 1 is about 2.5× brighter.</p><div class="lpscale">${rows.join("")}</div><p class="dim">Rough match to the Bortle dark-sky scale. This value comes from a light pollution model, not a meter reading on site.</p></div>`;
}
document.addEventListener("click", e => {
  if (!e.target.closest(".lpi:not([data-maginfo])")) return;
  S.lpInfo = !S.lpInfo;
  renderLp();
});
export function renderTonight() {
  if (S.aur) return;
  if (S.mw) return document.dispatchEvent(new Event("mw-render"));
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
  // Full words in the desktop layout, short ones on phones (CSS picks which shows).
  $("twMode").innerHTML =
    S.tw === "split"
      ? '<span class="lg">One line</span><span class="sm">Line</span>'
      : '<span class="lg">Split by zone</span><span class="sm">Split</span>';
  $("twMode").setAttribute("aria-label", S.tw === "split" ? "Show one line" : "Split by zone");
}
