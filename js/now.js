// Current conditions panel (Now).
import { HOUR, dayOf, moonAt, moonTimes, sunDay } from "./astro.js?v=1798181928";
import { placeLabel } from "./data.js?v=1798181928";
import { $, CODES, F, S, arrow, clock, deg, dirName, esc, midnightOf, moonSvg, spd, store, today, zone } from "./core.js?v=1798181928";
// The realistic moon needs the panel on screen to know its size: drawn now, and again whenever the Weather view
// comes back (the app may have started in Deep sky, where the panel is hidden and the moon would get no size).
function drawNowMoon() {
  const cv = $("moon3d");
  if (!cv) return;
  drawMoon(cv, Date.now()).then(ok => {
    $("moonDisc").classList.toggle("real", ok);
    if (ok) $("moonDisc").dataset.real = "1";
  });
}
window.addEventListener("weather-shown", () => requestAnimationFrame(drawNowMoon));
import { drawMoon } from "./moon3d.js?v=1798181928";

// ---------- current conditions ----------
// NWS wind chill formula (°F, mph), used when a source gives temperature and wind but no feels-like.
export const chill = (c, kmh) => {
  if (c == null || kmh == null) return null;
  const t = c * 1.8 + 32,
    v = kmh / 1.609;
  if (t > 50 || v <= 3) return c;
  return (35.74 + 0.6215 * t - 35.75 * v ** 0.16 + 0.4275 * t * v ** 0.16 - 32) / 1.8;
};
export function current() {
  const w = S.w,
    n = w?.now;
  if ((S.src === "st" || S.src === "syn") && S.st?.t != null)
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
export function hiLoToday() {
  if (S.src === "nws" && S.nw?.days?.length) {
    const t = today(),
      d = S.nw.days.filter(x => dayOf(x.t, zone()) === t);
    const hi = d.find(x => x.day)?.T,
      lo = d.find(x => !x.day)?.T;
    if (hi != null || lo != null) return { hi: hi ?? S.w?.days?.[0]?.hi, lo: lo ?? S.w?.days?.[0]?.lo };
  }
  return { hi: S.w?.days?.[0]?.hi, lo: S.w?.days?.[0]?.lo };
}
export const miles = (a, b, c, d) => {
  const R = 3958.8,
    x = ((c - a) * Math.PI) / 180,
    y = ((d - b) * Math.PI) / 180,
    h = Math.sin(x / 2) ** 2 + Math.cos((a * Math.PI) / 180) * Math.cos((c * Math.PI) / 180) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export function renderNow() {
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
  $("nowFeel").textContent = feels;

  const hl = hiLoToday();
  // UV sits right after the high and low (gray; red when very high).
  $("nowHiLo").innerHTML =
    `<span class="hi">H ${deg(hl.hi)}</span> &nbsp;<span class="lo">L ${deg(hl.lo)}</span>` +
    (uvNow != null ? ` &nbsp;<span class="uvchip${uvNow >= 8 ? " uvhot" : ""}">UV ${Math.round(uvNow)}</span>` : "");
  const m = moonAt(Date.now(), zone());
  // Realistic moon when the phone can draw it; the simple drawing stays as the fallback underneath.
  if (!$("moonDisc").dataset.real) $("moonDisc").innerHTML = moonSvg(m) + '<canvas id="moon3d" aria-hidden="true"></canvas>';
  else $("moonDisc").querySelector("svg").outerHTML = moonSvg(m);
  drawNowMoon();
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
  if (S.src === "syn" && !store.get("synToken", "")) {
    line =
      `Unofficial stations come from <a href="https://synopticdata.com" target="_blank" rel="noopener">Synoptic Data</a> and need your own free token, kept on this device only. ` +
      `<span class="syntok"><input id="synTok" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="Paste your Synoptic public token" /><button class="chip" data-syntok="save">Save</button></span>`;
  } else if ((S.src === "st" || S.src === "syn") && S.st?.t != null) {
    const s = S.st,
      mi = s.lat != null ? miles(p.lat, p.lon, s.lat, s.lon) : null,
      el = s.elev != null && S.w?.elev != null ? (s.elev - S.w.elev) * 3.281 : null;
    line =
      `Station ${esc(s.name)} (${esc(s.id)})` +
      (mi != null ? ` · ${mi.toFixed(1)} mi away` : "") +
      (el != null
        ? ` · ${el >= 0 ? "+" : "−"}${Math.abs(el) >= 1000 ? (Math.abs(el) / 1000).toFixed(1) + "k" : Math.round(Math.abs(el))} ft`
        : "") +
      ` · reading at ${clock(s.at)}` +
      (S.src === "st" && s.of > 1
        ? ` · best match of ${s.of} nearby (distance and height${s.rank > 1 ? "; better matches had no recent reading" : ""})`
        : "") +
      (S.src === "syn"
        ? ` · ${s.backyard ? "backyard station (no professional one within 25 mi)" : esc(s.netLong || s.net || "network station")}` +
          ` · via Synoptic Data <button class="chip mini" data-syntok="clear" title="Forget the token on this device">forget token</button>`
        : "");
  } else if (S.src === "nws")
    line = S.nw ? `National Weather Service forecast · updated ${clock(S.nw.at)}` : "NWS unavailable, showing the forecast model";
  else
    line = S.w
      ? `Open-Meteo forecast model · ${clock(S.w.at)}` + (p.elev ? ` · at ${Math.round(p.elev * 3.281).toLocaleString()} ft` : "")
      : "";
  $("srcLine").innerHTML = line;
  $("srcSel").value = S.src ?? "model";
  for (const o of $("srcSel").options) o.disabled = o.value !== "model" && o.value !== "syn" && !S.us; // Synoptic also has stations outside the US
  $("unitBtn").textContent = F() ? "°F" : "°C";
}
