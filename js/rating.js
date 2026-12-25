import { horizonProfile, horizonProfilePrecise, horizonAt } from "./terrain.js?v=1798181746";
// Location-based event ratings. Sky math by Astronomy Engine (window.Astronomy, MIT license).
// Everything here is computed for the selected place; nothing comes from the sheet's old rating columns.
const HOUR = 3600e3,
  DAY = 24 * HOUR,
  D2R = Math.PI / 180;
const AE = () => globalThis.Astronomy;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = v => Math.round(v * 10) / 10;

// ---------- reading the sheet's new columns ----------
// Compass Target: "Sun", "Moon" or "Radiant 271.4 +33.6 (Lyra)" (RA and Dec in degrees).
export function eventKind(e) {
  const t = (e.target || "").trim(),
    n = (e.n || "").toLowerCase();
  const m = t.match(/^radiant\s+(-?[\d.]+)\s+([+-]?[\d.]+)\s*(?:\((.*)\))?/i);
  if (m) return { kind: "meteor", ra: +m[1], dec: +m[2], con: m[3] || "" };
  if (/^sun/i.test(t)) return { kind: /eclipse/.test(n) ? "solar" : "season" };
  if (/^moon/i.test(t)) return { kind: /eclipse/.test(n) ? "lunar" : "moon" };
  return { kind: "none" };
}
const peakOf = e => {
  const v = Date.parse(e.peakU || "");
  return isNaN(v) ? null : v;
};

// ---------- sky brightness ----------
const fluxOf = mag => Math.pow(10, -0.4 * mag);
const magOf = f => -2.5 * Math.log10(f);
// Airmass for a zenith distance (degrees), Krisciunas & Schaefer form.
const airmass = z => 1 / Math.sqrt(1 - 0.96 * Math.pow(Math.sin(z * D2R), 2));
// Moonlight at the zenith in mag/arcsec² (Krisciunas & Schaefer 1991). k = extinction per airmass.
function moonSky(moonAlt, phaseAngle, k) {
  if (moonAlt <= 0) return 99;
  const a = Math.abs(phaseAngle),
    I = Math.pow(10, -0.4 * (3.84 + 0.026 * a + 4e-9 * Math.pow(a, 4)));
  const rho = 90 - moonAlt,
    f = Math.pow(10, 5.36) * (1.06 + Math.pow(Math.cos(rho * D2R), 2)) + Math.pow(10, 6.15 - rho / 40);
  const B = f * I * Math.pow(10, -0.4 * k * airmass(90 - moonAlt)) * (1 - Math.pow(10, -0.4 * k)); // nanoLamberts
  return B > 0 ? (20.7233 - Math.log(B / 34.08)) / 0.92104 : 99;
}
// Twilight glow at the zenith, mag/arcsec² (rough fit: negligible at -18°, ~17 at -12°).
const twilightSky = sunAlt => (sunAlt <= -18 ? 99 : 24.5 - 1.2 * (sunAlt + 18));
// Faintest naked-eye star for a sky brightness (Schaefer-style fit).
export const limitingMag = sb => 7.93 - 5 * Math.log10(Math.pow(10, 4.316 - sb / 5) + 1);
// Extinction from haze: clean air ~0.15 mag per airmass, more with aerosols.
const extinction = aod => 0.12 + 0.9 * (aod ?? 0.1);

// ---------- positions ----------
export function observer(p) {
  return new (AE().Observer)(p.lat, p.lon, p.elev ?? 0);
}
function altAz(body, ms, obs) {
  const A = AE(),
    t = A.MakeTime(new Date(ms)),
    eq = A.Equator(body, t, obs, true, true),
    h = A.Horizon(t, obs, eq.ra, eq.dec, "normal");
  return { alt: h.altitude, az: h.azimuth };
}
// J2000 catalog position → altitude/azimuth, after precessing to the date (about 0.35° of drift by 2026).
const ROT = new Map();
function eqjToEqd(ms) {
  let r = ROT.get(ms);
  if (!r) {
    if (ROT.size > 4000) ROT.clear();
    r = AE().Rotation_EQJ_EQD(AE().MakeTime(new Date(ms)));
    ROT.set(ms, r);
  }
  return r;
}
export function starAltAz(raDeg, dec, ms, obs) {
  const A = AE(),
    t = A.MakeTime(new Date(ms)),
    v = A.VectorFromSphere(new A.Spherical(dec, raDeg, 1), t),
    eq = A.EquatorFromVector(A.RotateVector(eqjToEqd(ms), v)),
    h = A.Horizon(t, obs, eq.ra, eq.dec, "normal");
  return { alt: h.altitude, az: h.azimuth };
}
const moonPhaseAngle = ms => AE().Illumination("Moon", AE().MakeTime(new Date(ms))).phase_angle;
const moonLit = ms => AE().Illumination("Moon", AE().MakeTime(new Date(ms))).phase_fraction;
function riseSet(body, dir, fromMs, obs, days = 1.5) {
  const r = AE().SearchRiseSet(body, obs, dir, AE().MakeTime(new Date(fromMs)), days);
  return r ? r.date.getTime() : null;
}
const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compassOf = az => COMPASS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];

// ---------- terrain ----------
// Height of the land (deg) in a direction; negative skylines (from summits) count as level, to stay conservative.
export const terrainAt = (env, az) => (env.hz ? Math.max(0, horizonAt(env.hz, az)) : 0);
// First time from t0 (stepping forward, or backward with step < 0) that a body is above the terrain, within limit ms.
function clearsTerrain(body, t0, step, limit, obs, env) {
  for (let t = t0; Math.abs(t - t0) <= limit; t += step) {
    const a = altAz(body, t, obs);
    // Visible once the top edge (about a quarter degree above the center) is over the skyline, as with sunrise/moonrise times.
    if (a.alt + 0.27 > terrainAt(env, a.az)) return t;
  }
  return null;
}
// The whole arc a body makes across the sky: from its last rise before `around` to the next set.
function fullArc(body, around, obs) {
  let r = riseSet(body, +1, around - 26 * HOUR, obs, 1.2);
  for (let i = 0; i < 3 && r; i++) {
    const r2 = riseSet(body, +1, r + HOUR, obs, 1.1);
    if (r2 && r2 <= around) r = r2;
    else break;
  }
  if (!r || r > around) return null;
  const st = riseSet(body, -1, r, obs, 1.2);
  return st ? pathOf(body, r - 10 * 60e3, st + 10 * 60e3, 10 * 60e3, obs) : null;
}
// A star-like point (meteor radiant) across a span.
function starPath(ra, dec, from, to, step, obs) {
  const out = [];
  for (let t = from; t <= to; t += step) {
    const a = starAltAz(ra, dec, t, obs);
    out.push({ ms: t, az: a.az, alt: a.alt });
  }
  return out;
}
const pointOf = (ms, a) => ({ ms, az: a.az, alt: a.alt });
function pathOf(body, from, to, step, obs) {
  const out = [];
  for (let t = from; t <= to; t += step) {
    const a = altAz(body, t, obs);
    out.push({ ms: t, az: a.az, alt: a.alt });
  }
  return out;
}

// ---------- weather lookups ----------
// env.wx: hourly forecast { t:[ms], cc, ccl, ccm, cch, temp, td, rh, wind, gust, vis }; env.aod: { t:[ms], v:[] };
// env.clim(ms) -> typical clear fraction for that date (10-year history), or null.
function hourIdx(series, ms) {
  if (!series || !series.t.length || ms < series.t[0] - HOUR || ms > series.t[series.t.length - 1] + HOUR) return -1;
  let i = Math.round((ms - series.t[0]) / HOUR);
  return clamp(i, 0, series.t.length - 1);
}
// Clouds that block stars: low and mid fully, high (thin cirrus) counts 40%.
// How much each cloud layer blocks, by how bright the target is: faint (stars, meteors), the moon, or the sun.
// Low cloud blocks everything; a bright moon or sun shows through thinner mid cloud and nearly all thin high cloud.
const CLOUD_W = { faint: [1, 1, 0.4], moon: [1, 0.5, 0.1], sun: [1, 0.7, 0.15] };
export function clearAt(env, ms, mode = "faint") {
  const i = hourIdx(env.wx, ms);
  if (i >= 0) {
    const w = env.wx,
      [wl, wm, wh] = CLOUD_W[mode] ?? CLOUD_W.faint,
      eff = Math.max(wl * (w.ccl[i] ?? w.cc[i]), wm * (w.ccm[i] ?? 0), wh * (w.cch[i] ?? 0));
    return { c: 1 - clamp(eff, 0, 100) / 100, src: "forecast" };
  }
  const c = env.clim ? env.clim(ms) : null;
  return c == null ? { c: null, src: "none" } : { c, src: "typical" };
}
// Average clear chance over a set of times (an eclipse's phases, the hours the moon is up).
function clearOver(env, times, mode) {
  const cs = times.map(t => clearAt(env, t, mode)),
    known = cs.filter(x => x.c != null);
  if (!known.length) return { c: null, src: "none", hrs: 0 };
  return {
    c: known.reduce((a, x) => a + x.c, 0) / known.length,
    src: known.some(x => x.src === "forecast") ? "forecast" : "typical",
    hrs: times.length > 1 ? (times[times.length - 1] - times[0]) / HOUR : 0,
  };
}
export const aodAt = (env, ms) => {
  const i = hourIdx(env.aod, ms);
  return i >= 0 ? env.aod.v[i] : null;
};

// Local conditions over a set of times: fog risk 0–1, strongest gust (m/s), dew/frost.
function conditions(env, times) {
  const w = env.wx;
  let fog = 0,
    gust = 0,
    dew = false,
    frost = false,
    n = 0;
  for (const ms of times) {
    const i = hourIdx(w, ms);
    if (i < 0) continue;
    n++;
    const spread = w.temp[i] - w.td[i];
    let f = 0;
    if ((w.rh[i] ?? 0) >= 97 || spread <= 1) f += 0.6;
    if (w.vis[i] != null && w.vis[i] < 1000) f += 0.6;
    if (f > 0 && (w.wind[i] ?? 9) < 2) f += 0.3;
    fog = Math.max(fog, Math.min(1, f));
    gust = Math.max(gust, w.gust[i] ?? 0);
    if (spread <= 2.5) {
      dew = true;
      if (w.temp[i] <= 0) frost = true;
    }
  }
  return n ? { fog, gust, dew, frost } : null;
}
function flagsFrom(cond, extra = []) {
  const f = [...extra];
  if (cond) {
    if (cond.fog >= 0.5) f.push({ k: "fog", t: cond.fog >= 0.9 ? "Fog likely" : "Fog risk" });
    if (cond.gust * 2.237 >= 15) f.push({ k: "wind", t: `Gusts ${Math.round(cond.gust * 2.237)} mph` });
    if (cond.frost) f.push({ k: "dew", t: "Frost on gear likely" });
    else if (cond.dew) f.push({ k: "dew", t: "Lens dew likely" });
  }
  return f;
}
// Conditions score: the rating here, less a fog penalty when the forecast covers it (wind is only a flag).
function conditionScore(score, cond) {
  if (!cond) return score;
  return r1(clamp(score - 1.5 * cond.fog, 1, 10));
}
// How far to trust the weather part: forecast within 3 days, forecast further out, or typical year only.
function confOf(src, ms) {
  if (src === "forecast") return ms - Date.now() <= 3 * DAY ? "high" : "mid";
  return src === "typical" ? "low" : "none";
}
const withWeather = (sky, clear) => (clear == null ? sky : 1 + (sky - 1) * clear);

// ---------- meteor showers ----------
const STEP = 15 * 60e3;
function rateMeteor(e, k, p, env) {
  const peak = peakOf(e),
    zhr = parseFloat(e.zhrN),
    hw = parseFloat(e.hw) || 12,
    r = parseFloat(e.pop) || 2.4;
  if (peak == null || !(zhr > 0)) return null;
  const obs = observer(p),
    siteSB = env.sqm ?? 21.9;
  // Sample 36 h either side of the peak; group dark samples into nights; keep the best night.
  const nights = [];
  let cur = null;
  for (let ms = peak - 36 * HOUR; ms <= peak + 36 * HOUR; ms += STEP) {
    const sun = altAz("Sun", ms, obs);
    if (sun.alt > -12) {
      if (cur) {
        nights.push(cur);
        cur = null;
      }
      continue;
    }
    const rad = starAltAz(k.ra, k.dec, ms, obs),
      moon = altAz("Moon", ms, obs);
    const aod = aodAt(env, ms),
      kx = extinction(aod);
    const sb = magOf(fluxOf(siteSB) + fluxOf(moonSky(moon.alt, moonPhaseAngle(ms), kx)) + fluxOf(twilightSky(sun.alt)));
    const lm = Math.min(6.5, limitingMag(sb));
    const act = zhr * Math.pow(10, (-0.301 * Math.abs(ms - peak)) / (hw * HOUR));
    // Terrain: a radiant behind a ridge counts as lower by the ridge's height in that direction.
    const hzA = terrainAt(env, rad.az),
      eff = rad.alt - hzA;
    const dim = eff > 0 ? Math.pow(r, -kx * (airmass(90 - rad.alt) - 1)) : 0;
    const vr = eff > 0 ? act * Math.sin(eff * D2R) * Math.pow(r, lm - 6.5) * dim : 0;
    // The same with typical haze, for the weather-free sky score.
    const k0 = extinction(null),
      sb0 = magOf(fluxOf(siteSB) + fluxOf(moonSky(moon.alt, moonPhaseAngle(ms), k0)) + fluxOf(twilightSky(sun.alt)));
    const vr0 =
      eff > 0
        ? act * Math.sin(eff * D2R) * Math.pow(r, Math.min(6.5, limitingMag(sb0)) - 6.5) * Math.pow(r, -k0 * (airmass(90 - rad.alt) - 1))
        : 0;
    (cur ??= { s: [] }).s.push({ ms, vr, vr0, rad, hzA, moon, sun: sun.alt, sb, lm, act, aod });
  }
  if (cur) nights.push(cur);
  if (!nights.length)
    return { kind: "meteor", sky: 1, score: 1, cond2: null, note: "No true dark near the peak at this place.", flags: [] };
  for (const n of nights) n.sum = n.s.reduce((a, x) => a + x.vr, 0);
  const night = nights.reduce((a, b) => (b.sum > a.sum ? b : a));
  const best = night.s.reduce((a, b) => (b.vr > a.vr ? b : a));
  const good = night.s.filter(x => x.vr >= 0.5 * best.vr && best.vr > 0);
  const hrs = (good.length * STEP) / HOUR;
  const base = 1 + 4.3 * Math.log10(Math.max(best.vr, 1));
  const raw = good.length ? clamp((hrs - 2.5) / 1.5, -1, 1) : -1;
  // A long window only helps when there's something to see.
  const bonus = raw > 0 ? raw * clamp((base - 1) / 3, 0, 1) : raw;
  const sky = r1(clamp(base + bonus, 1, 10));
  const best0 = night.s.reduce((a, b) => (b.vr0 > a.vr0 ? b : a)),
    good0 = night.s.filter(x => x.vr0 >= 0.5 * best0.vr0 && best0.vr0 > 0),
    hrs0 = (good0.length * STEP) / HOUR;
  const base0 = 1 + 4.3 * Math.log10(Math.max(best0.vr0, 1)),
    raw0 = good0.length ? clamp((hrs0 - 2.5) / 1.5, -1, 1) : -1;
  const skyPure = r1(clamp(base0 + (raw0 > 0 ? raw0 * clamp((base0 - 1) / 3, 0, 1) : raw0), 1, 10));
  // Weather over the good window.
  const cl = good.map(x => clearAt(env, x.ms)),
    known = cl.filter(x => x.c != null);
  const clear = known.length ? known.reduce((a, x) => a + x.c, 0) / known.length : null;
  const src = known.some(x => x.src === "forecast") ? "forecast" : known.length ? "typical" : "none";
  const score = r1(clamp(withWeather(sky, clear), 1, 10));
  const cond = conditions(
    env,
    good.map(x => x.ms),
  );
  const extra = /^yes/i.test(e.outb || "") ? [{ k: "burst", t: "Outbursts possible" }] : [];
  // Moon over the night: lit fraction and rise/set inside the dark hours.
  const n0 = night.s[0].ms,
    n1 = night.s[night.s.length - 1].ms;
  const mRise = riseSet("Moon", +1, n0 - HOUR, obs, (n1 - n0) / DAY + 0.1),
    mSet = riseSet("Moon", -1, n0 - HOUR, obs, (n1 - n0) / DAY + 0.1);
  const upAll = night.s.every(x => x.moon.alt > 0),
    downAll = night.s.every(x => x.moon.alt <= 0);
  return {
    kind: "meteor",
    terrain: env.hz
      ? { hzAtBest: best.hzA, clears: night.s.find(x => x.rad.alt > x.hzA)?.ms ?? null, blockedAll: night.s.every(x => x.rad.alt <= x.hzA) }
      : null,
    path: (() => {
      const ss = riseSet("Sun", -1, n0 - 8 * HOUR, obs, 1) ?? n0,
        sr = riseSet("Sun", +1, n1 - HOUR, obs, 1) ?? n1;
      return starPath(k.ra, k.dec, ss, sr, 15 * 60e3, obs);
    })(),
    peakPt: pointOf(peak, starAltAz(k.ra, k.dec, peak, obs)),
    pathName: "Radiant",
    radUp: (() => {
      const up = night.s.filter(x => x.rad.alt > (x.hzA ?? 0));
      return up.length ? { start: up[0].ms, end: up[up.length - 1].ms, hrs: (up.length * STEP) / HOUR } : null;
    })(),
    sky,
    skyPure,
    score,
    cond2: conditionScore(score, cond),
    conf: confOf(src, good.length ? good[0].ms : peak),
    clear,
    src,
    flags: flagsFrom(cond, extra),
    night: { start: n0, end: n1 },
    win: good.length ? { start: good[0].ms, end: good[good.length - 1].ms, hrs } : null,
    best: { ms: best.ms, vr: best.vr, alt: best.rad.alt, az: best.rad.az, lm: best.lm, sb: best.sb, actPct: best.act / zhr },
    moon: { lit: moonLit(best.ms), upAll, downAll, rise: mRise && mRise < n1 ? mRise : null, set: mSet && mSet < n1 ? mSet : null },
    peak,
    zhr,
    siteSB: env.sqm,
    aod: best.aod,
    rad: k,
  };
}

// ---------- lunar eclipses ----------
function rateLunar(e, p, env) {
  const A = AE(),
    peak = peakOf(e);
  if (peak == null) return null;
  const ecl = A.SearchLunarEclipse(A.MakeTime(new Date(peak - 2 * DAY))),
    obs = observer(p),
    pk = ecl.peak.date.getTime();
  const half = (ecl.sd_total || ecl.sd_partial || ecl.sd_penum) * 60e3;
  let vis = 0,
    n = 0;
  const seenTimes = [];
  for (let ms = pk - half; ms <= pk + half; ms += 5 * 60e3) {
    n++;
    const mo = altAz("Moon", ms, obs);
    if (mo.alt > terrainAt(env, mo.az) && altAz("Sun", ms, obs).alt < -6) {
      vis++;
      seenTimes.push(ms);
    }
  }
  const visFrac = n ? vis / n : 0;
  const depth = ecl.kind === "total" ? 10 : ecl.kind === "partial" ? 4 + 4 * (ecl.obscuration ?? 0.5) : 3;
  const sky = r1(clamp(1 + (depth - 1) * visFrac, 1, 10));
  // Clouds averaged over the part of the eclipse you can see; a totally eclipsed moon is dim, so clouds count as for faint objects.
  const c = seenTimes.length ? clearOver(env, seenTimes, ecl.kind === "total" ? "faint" : "moon") : { ...clearAt(env, pk, "moon"), hrs: 0 },
    score = r1(clamp(withWeather(sky, c.c), 1, 10)),
    cond = conditions(env, seenTimes.length ? seenTimes.filter((_, i) => i % 6 === 0) : [pk]);
  const at = (label, ms) => {
    const a = altAz("Moon", ms, obs);
    return { label, ms, ...a, hz: env.hz ? terrainAt(env, a.az) : null };
  };
  const contacts = [at("Penumbra begins", pk - ecl.sd_penum * 60e3)];
  if (ecl.sd_partial) contacts.push(at("Partial begins", pk - ecl.sd_partial * 60e3));
  if (ecl.sd_total) contacts.push(at("Total begins", pk - ecl.sd_total * 60e3));
  contacts.push(at("Maximum", pk));
  if (ecl.sd_total) contacts.push(at("Total ends", pk + ecl.sd_total * 60e3));
  if (ecl.sd_partial) contacts.push(at("Partial ends", pk + ecl.sd_partial * 60e3));
  contacts.push(at("Penumbra ends", pk + ecl.sd_penum * 60e3));
  return {
    kind: "lunar",
    clearHrs: c.hrs,
    path: fullArc("Moon", pk, obs) ?? pathOf("Moon", contacts[0].ms, contacts[contacts.length - 1].ms, 15 * 60e3, obs),
    peakPt: pointOf(pk, altAz("Moon", pk, obs)),
    pathName: "Moon",
    terrain: env.hz ? {} : null,
    sky,
    skyPure: sky,
    score,
    cond2: conditionScore(score, cond),
    conf: confOf(c.src, pk),
    clear: c.c,
    src: c.src,
    flags: flagsFrom(cond),
    eclKind: ecl.kind,
    visFrac,
    contacts,
    peak: pk,
  };
}

// ---------- solar eclipses ----------
function rateSolar(e, p, env) {
  const A = AE(),
    peak = peakOf(e);
  if (peak == null) return null;
  const obs = observer(p);
  let ecl;
  try {
    ecl = A.SearchLocalSolarEclipse(A.MakeTime(new Date(peak - 2 * DAY)), obs);
  } catch {
    ecl = null;
  }
  if (!ecl || Math.abs(ecl.peak.time.date.getTime() - peak) > DAY)
    return { kind: "solar", sky: 1, score: 1, cond2: null, note: "This eclipse can't be seen from here.", flags: [], contacts: [] };
  const pk = ecl.peak.time.date.getTime(),
    sunPk = altAz("Sun", pk, obs),
    sunUp = ecl.peak.altitude > 0 && sunPk.alt > terrainAt(env, sunPk.az);
  const sky = r1(sunUp ? clamp(1 + 9 * Math.pow(ecl.obscuration, 0.7), 1, 10) : 1);
  // Clouds averaged over the partial phases while the sun is above the skyline (bright target: lighter weighting).
  const seenTimes = [];
  for (let t = ecl.partial_begin.time.date.getTime(); t <= ecl.partial_end.time.date.getTime(); t += 10 * 60e3) {
    const su = altAz("Sun", t, obs);
    if (su.alt > terrainAt(env, su.az)) seenTimes.push(t);
  }
  const c = seenTimes.length ? clearOver(env, seenTimes, "sun") : { ...clearAt(env, pk, "sun"), hrs: 0 },
    score = r1(clamp(withWeather(sky, c.c), 1, 10)),
    cond = conditions(env, seenTimes.length ? seenTimes.filter((_, i) => i % 6 === 0) : [pk]);
  const at = (label, ev) => {
    if (!ev) return null;
    const t = ev.time.date.getTime(),
      a = altAz("Sun", t, obs);
    return { label, ms: t, ...a, hz: env.hz ? terrainAt(env, a.az) : null };
  };
  const contacts = [
    at("Partial begins", ecl.partial_begin),
    at("Total begins", ecl.total_begin),
    at("Maximum", ecl.peak),
    at("Total ends", ecl.total_end),
    at("Partial ends", ecl.partial_end),
  ].filter(Boolean);
  return {
    kind: "solar",
    clearHrs: c.hrs,
    path: fullArc("Sun", pk, obs) ?? pathOf("Sun", contacts[0].ms, contacts[contacts.length - 1].ms, 10 * 60e3, obs),
    peakPt: pointOf(pk, altAz("Sun", pk, obs)),
    pathName: "Sun",
    terrain: env.hz ? {} : null,
    sky,
    skyPure: sky,
    score,
    cond2: conditionScore(score, cond),
    conf: confOf(c.src, pk),
    clear: c.c,
    src: c.src,
    flags: flagsFrom(cond),
    eclKind: ecl.kind,
    obscuration: ecl.obscuration,
    contacts,
    peak: pk,
  };
}

// ---------- full moons ----------
// Best moment: moonrise near sunset, or moonset near sunrise.
function rateMoon(e, p, env) {
  const peak = peakOf(e);
  if (peak == null) return null;
  const obs = observer(p),
    from = peak - 1.5 * DAY,
    opts = [];
  for (let t = from; t < peak + 1.5 * DAY;) {
    const mr = riseSet("Moon", +1, t, obs, 1.2);
    if (!mr) break;
    const ss = riseSet("Sun", -1, mr - 12 * HOUR, obs, 1);
    if (ss) opts.push({ what: "Moonrise", ms: mr, gap: (mr - ss) / 60e3, sunMs: ss, az: altAz("Moon", mr, obs).az });
    t = mr + HOUR;
  }
  for (let t = from; t < peak + 1.5 * DAY;) {
    const ms_ = riseSet("Moon", -1, t, obs, 1.2);
    if (!ms_) break;
    const sr = riseSet("Sun", +1, ms_ - 12 * HOUR, obs, 1);
    if (sr) opts.push({ what: "Moonset", ms: ms_, gap: (ms_ - sr) / 60e3, sunMs: sr, az: altAz("Moon", ms_, obs).az });
    t = ms_ + HOUR;
  }
  if (!opts.length)
    return { kind: "moon", sky: 1, score: 1, cond2: null, note: "The moon doesn't rise or set near the peak here.", flags: [] };
  // Closest to twilight, with a small nudge toward the moment nearest the peak (2 min per hour away).
  const cost = o => Math.abs(o.gap) + (2 * Math.abs(o.ms - peak)) / HOUR;
  const pick0 = opts.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  // Terrain: when the moon actually clears the ridge (after moonrise) or last shows above it (before moonset).
  const clear = env.hz ? clearsTerrain("Moon", pick0.ms, pick0.what === "Moonrise" ? 2 * 60e3 : -2 * 60e3, 4 * HOUR, obs, env) : null;
  const pick = { ...pick0, clear, gap: clear ? pick0.gap + (clear - pick0.ms) / 60e3 : pick0.gap },
    g = Math.abs(pick.gap);
  // Visibility over the whole night nearest the peak: every 30 min while the sun is down (below -6°) and the moon is
  // above the skyline. No extra weight for moonrise or moonset; their times are shown for information only.
  const sunsets = [riseSet("Sun", -1, peak - DAY, obs, 1), riseSet("Sun", -1, peak, obs, 1)].filter(Boolean);
  const nightStart = sunsets.reduce(
    (a, b) => (Math.abs(b + 6 * HOUR - peak) < Math.abs(a + 6 * HOUR - peak) ? b : a),
    sunsets[0] ?? peak - 6 * HOUR,
  );
  const nightEnd = riseSet("Sun", +1, nightStart, obs, 1) ?? nightStart + 12 * HOUR;
  const seenTimes = [];
  let maxAlt = -90;
  for (let t = nightStart; t <= nightEnd; t += 30 * 60e3) {
    const mo = altAz("Moon", t, obs);
    if (altAz("Sun", t, obs).alt < -6 && mo.alt > terrainAt(env, mo.az)) {
      seenTimes.push(t);
      maxAlt = Math.max(maxAlt, mo.alt);
    }
  }
  const upHrs = (seenTimes.length * 30) / 60;
  // Sky: hours the moon is up in the dark (8 h or more = full marks), a little less if it never gets above 15°.
  const sky = r1(clamp(1 + 8 * Math.min(1, upHrs / 8) * (maxAlt < 15 ? 0.8 : 1), 1, 10));
  const c = seenTimes.length ? clearOver(env, seenTimes, "moon") : { c: null, src: "none", hrs: 0 },
    score = r1(clamp(withWeather(sky, c.c), 1, 10)),
    cond = conditions(
      env,
      seenTimes.filter((_, i) => i % 4 === 0),
    );
  const rise = pick.what === "Moonrise";
  return {
    kind: "moon",
    path:
      fullArc("Moon", peak, obs) ??
      pathOf("Moon", rise ? pick.ms - 30 * 60e3 : pick.ms - 3 * HOUR, rise ? pick.ms + 3 * HOUR : pick.ms + 30 * 60e3, 10 * 60e3, obs),
    peakPt: pointOf(peak, altAz("Moon", peak, obs)),
    pathName: "Moon",
    terrain: env.hz ? {} : null,
    sky,
    skyPure: sky,
    score,
    cond2: conditionScore(score, cond),
    conf: confOf(c.src, seenTimes[0] ?? pick.ms),
    clear: c.c,
    src: c.src,
    flags: flagsFrom(cond),
    pick,
    peak,
    lit: moonLit(peak),
    upHrs,
    maxAlt,
    clearHrs: c.hrs,
  };
}

// ---------- equinox / solstice: weather only ----------
function rateSeason(e, p, env) {
  const peak = peakOf(e);
  if (peak == null) return null;
  const obs = observer(p),
    day0 = peak - 12 * HOUR;
  const sr = riseSet("Sun", +1, day0, obs, 1),
    ss = riseSet("Sun", -1, day0, obs, 1);
  // Terrain: when the sun actually clears the ridge after sunrise, and last shows above it before sunset.
  const seen = (t, dir) => (env.hz && t ? clearsTerrain("Sun", t, dir * 2 * 60e3, 4 * HOUR, obs, env) : null);
  const srC = seen(sr, 1),
    ssC = seen(ss, -1);
  const cs = [
    sr && { what: "Sunrise", ms: sr, clear: srC, ...clearAt(env, srC ?? sr, "sun"), az: altAz("Sun", sr, obs).az },
    ss && { what: "Sunset", ms: ss, clear: ssC, ...clearAt(env, ssC ?? ss, "sun"), az: altAz("Sun", ss, obs).az },
  ].filter(Boolean);
  const known = cs.filter(x => x.c != null),
    pick = known.length ? known.reduce((a, b) => (b.c > a.c ? b : a)) : cs[0];
  const score = r1(pick && pick.c != null ? clamp(1 + 9 * pick.c, 1, 10) : 5),
    cond = pick ? conditions(env, [pick.ms]) : null;
  return {
    kind: "season",
    sky: null,
    skyPure: null,
    score,
    cond2: conditionScore(score, cond),
    conf: confOf(pick?.src, pick?.ms ?? peak),
    clear: pick?.c ?? null,
    src: pick?.src ?? "none",
    flags: flagsFrom(cond),
    sun: cs,
    peak,
    terrain: env.hz ? {} : null,
    // Sunset and sunrise can fall on different days: two short pieces, split by null.
    // The sun's whole arc on the day of its sunrise here; the peak dot only shows if the sun is up at that moment.
    path: sr
      ? (() => {
          const st = riseSet("Sun", -1, sr, obs, 1);
          return st ? pathOf("Sun", sr - 10 * 60e3, st + 10 * 60e3, 10 * 60e3, obs) : null;
        })()
      : null,
    peakPt: pointOf(peak, altAz("Sun", peak, obs)),
    pathName: "Sun",
  };
}

// ---------- rarity: last and next time it happens (not counted in the score) ----------
const my = ms => {
  const d = new Date(ms);
  return d.getUTCMonth() + 1 + "/" + d.getUTCFullYear();
};
function lunarSeenHere(ecl, obs) {
  const A = AE(),
    pk = ecl.peak.date.getTime(),
    half = (ecl.sd_total || ecl.sd_partial || ecl.sd_penum) * 60e3;
  for (let ms = pk - half; ms <= pk + half; ms += 10 * 60e3)
    if (altAz("Moon", ms, obs).alt > 0 && altAz("Sun", ms, obs).alt < -6) return true;
  return false;
}
function lunarRarity(peak, kind, obs) {
  const A = AE();
  let last = null,
    next = null;
  let ecl = A.SearchLunarEclipse(A.MakeTime(new Date(peak - 25 * 365.25 * DAY)));
  for (let i = 0; i < 200; i++) {
    const t = ecl.peak.date.getTime();
    if (t > peak + 20 * 365.25 * DAY) break;
    if (ecl.kind === kind && Math.abs(t - peak) > 2 * DAY && lunarSeenHere(ecl, obs)) {
      if (t < peak) last = t;
      else {
        next = t;
        break;
      }
    }
    ecl = A.NextLunarEclipse(ecl.peak);
  }
  return { last, next, what: kind + " lunar eclipse" };
}
function solarRarity(peak, obs) {
  const A = AE();
  let last = null,
    next = null;
  let ecl = A.SearchLocalSolarEclipse(A.MakeTime(new Date(peak - 40 * 365.25 * DAY)), obs);
  for (let i = 0; i < 100; i++) {
    const t = ecl.peak.time.date.getTime();
    if (t > peak + 40 * 365.25 * DAY) break;
    if (Math.abs(t - peak) > 2 * DAY) {
      if (t < peak) last = t;
      else {
        next = t;
        break;
      }
    }
    ecl = A.NextLocalSolarEclipse(ecl.peak.time, obs);
  }
  return { last, next, what: "solar eclipse" };
}
// Full moons near a time, as ms. Month/season boundaries use the place's rough local time (longitude / 15 h).
function fullMoons(fromMs, toMs) {
  const A = AE(),
    out = [];
  let t = A.MakeTime(new Date(fromMs));
  while (true) {
    const f = A.SearchMoonPhase(180, t, 40);
    if (!f || f.date.getTime() > toMs) break;
    out.push(f.date.getTime());
    t = f.AddDays(1);
  }
  return out;
}
function blueRarity(peak, seasonal, lon) {
  const off = (lon / 15) * HOUR,
    span = 12 * 365.25 * DAY,
    fm = fullMoons(peak - span, peak + span),
    blues = [];
  if (!seasonal) {
    for (let i = 1; i < fm.length; i++) {
      const a = new Date(fm[i - 1] + off),
        b = new Date(fm[i] + off);
      if (a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()) blues.push(fm[i]);
    }
  } else {
    const A = AE(),
      y0 = new Date(peak - span).getUTCFullYear(),
      y1 = new Date(peak + span).getUTCFullYear(),
      marks = [];
    for (let y = y0 - 1; y <= y1 + 1; y++) {
      const q = A.Seasons(y);
      marks.push(q.mar_equinox, q.jun_solstice, q.sep_equinox, q.dec_solstice);
    }
    const ms = marks.map(m => m.date.getTime()).sort((a, b) => a - b);
    for (let i = 1; i < ms.length; i++) {
      const inS = fm.filter(f => f >= ms[i - 1] && f < ms[i]);
      if (inS.length === 4) blues.push(inS[2]);
    }
  }
  const last = blues.filter(b => b < peak - 2 * DAY).pop() ?? null,
    next = blues.find(b => b > peak + 2 * DAY) ?? null;
  return { last, next, what: seasonal ? "seasonal blue moon" : "blue moon" };
}
function rarityOf(e, k, p) {
  const peak = peakOf(e);
  if (peak == null) return null;
  const obs = observer(p),
    n = (e.n || "").toLowerCase();
  try {
    if (k.kind === "lunar") {
      const ecl = AE().SearchLunarEclipse(AE().MakeTime(new Date(peak - 2 * DAY)));
      return lunarSeenHere(ecl, obs) ? lunarRarity(ecl.peak.date.getTime(), ecl.kind, obs) : null;
    }
    if (k.kind === "solar") return solarRarity(peak, obs);
    if (k.kind === "moon" && /blue/.test(n)) return blueRarity(peak, /seasonal/.test(n), p.lon);
  } catch (err) {
    console.warn("rarity failed for", e.n, err);
  }
  return null;
}
const rareTag = r =>
  r && (r.last || r.next)
    ? { k: "rare", t: "Rare · " + [r.last && "last " + my(r.last), r.next && "next " + my(r.next)].filter(Boolean).join(" · ") }
    : null;

// Moon facts for one moment at a place: lit fraction, phase angle and position.
export function moonInfo(ms, p) {
  const obs = observer(p),
    il = AE().Illumination("Moon", AE().MakeTime(new Date(ms))),
    pos = altAz("Moon", ms, obs);
  const el = AE().MoonPhase(AE().MakeTime(new Date(ms))); // 0 new, 90 first quarter, 180 full, 270 last quarter
  return { lit: il.phase_fraction, phase: el, alt: pos.alt, az: pos.az };
}

export function rateEvent(e, place, env) {
  if (!AE()) return null;
  const k = eventKind(e);
  let R = null;
  try {
    if (k.kind === "meteor") R = rateMeteor(e, k, place, env);
    else if (k.kind === "lunar") R = rateLunar(e, place, env);
    else if (k.kind === "solar") R = rateSolar(e, place, env);
    else if (k.kind === "moon") R = rateMoon(e, place, env);
    else if (k.kind === "season") R = rateSeason(e, place, env);
  } catch (err) {
    console.warn("rating failed for", e.n, err);
  }
  if (R && !R.note) {
    const rr = rarityOf(e, k, place),
      tag = rareTag(rr);
    if (tag) {
      R.rarity = rr;
      R.flags = [tag, ...(R.flags || [])];
    }
  }
  return R;
}

// ---------- data for the ratings (fetched once per place, cached) ----------
const CACHE = new Map();
const keyOf = p => p.lat.toFixed(2) + "," + p.lon.toFixed(2) + (p.eye != null ? "|e" + p.eye.toFixed(1) : "");
async function getJSON(u) {
  const r = await fetch(u);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function loadWx(p) {
  const u =
    "https://api.open-meteo.com/v1/forecast?latitude=" +
    p.lat.toFixed(4) +
    "&longitude=" +
    p.lon.toFixed(4) +
    "&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,temperature_2m,dew_point_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,visibility" +
    "&forecast_days=16&timeformat=unixtime&wind_speed_unit=ms" +
    (p.elev != null ? "&elevation=" + p.elev : "");
  const h = (await getJSON(u)).hourly;
  return {
    t: h.time.map(x => x * 1000),
    cc: h.cloud_cover,
    ccl: h.cloud_cover_low,
    ccm: h.cloud_cover_mid,
    cch: h.cloud_cover_high,
    temp: h.temperature_2m,
    td: h.dew_point_2m,
    rh: h.relative_humidity_2m,
    wind: h.wind_speed_10m,
    gust: h.wind_gusts_10m,
    vis: h.visibility,
  };
}
async function loadAod(p) {
  const u =
    "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" +
    p.lat.toFixed(4) +
    "&longitude=" +
    p.lon.toFixed(4) +
    "&hourly=aerosol_optical_depth&forecast_days=5&timeformat=unixtime";
  const h = (await getJSON(u)).hourly;
  return { t: h.time.map(x => x * 1000), v: h.aerosol_optical_depth };
}
// 10 years of daily cloud cover; saved in the browser per place (it never changes).
async function loadClim(p) {
  const key = "sky.clim." + p.lat.toFixed(1) + "," + p.lon.toFixed(1);
  let days = null;
  try {
    days = JSON.parse(localStorage.getItem(key) || "null");
  } catch {}
  if (!days) {
    const u =
      "https://archive-api.open-meteo.com/v1/archive?latitude=" +
      p.lat.toFixed(2) +
      "&longitude=" +
      p.lon.toFixed(2) +
      "&start_date=2016-01-01&end_date=2025-12-31&daily=cloud_cover_mean&timezone=GMT";
    const d = (await getJSON(u)).daily,
      byDoy = Array.from({ length: 366 }, () => []);
    d.time.forEach((t, i) => {
      const v = d.cloud_cover_mean[i];
      if (v == null) return;
      const dt = new Date(t + "T00:00Z"),
        doy = Math.floor((dt - Date.UTC(dt.getUTCFullYear(), 0, 1)) / DAY);
      byDoy[Math.min(365, doy)].push(v);
    });
    days = byDoy.map(a => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null));
    try {
      localStorage.setItem(key, JSON.stringify(days));
    } catch {}
  }
  // Typical clear fraction for a date: average of the 15 days around it.
  return ms => {
    const dt = new Date(ms),
      doy = Math.floor((dt - Date.UTC(dt.getUTCFullYear(), 0, 1)) / DAY);
    let s = 0,
      n = 0;
    for (let k = -7; k <= 7; k++) {
      const v = days[(((doy + k) % 366) + 366) % 366];
      if (v != null) {
        s += v;
        n++;
      }
    }
    return n ? 1 - s / n / 100 : null;
  };
}
// A rough skyline (weak signal) was replaced by the full one: swap it into the saved conditions for that place.
window.addEventListener("skyline-upgraded", e => {
  const k = keyOf(e.detail),
    hit = CACHE.get(k);
  if (hit) hit.env = { ...hit.env, hz: e.detail.prof };
});
// Light pollution comes in from the app (its Lorenz reader) as mag/arcsec².
export async function ratingEnv(p, lpAt) {
  const precise = localStorage.getItem("sky.hzPrecise") === "true",
    key = keyOf(p) + (precise ? "|p" : ""),
    hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < HOUR) return hit.env;
  const [wx, aod, clim, lp, hz] = await Promise.all([
    loadWx(p).catch(() => null),
    loadAod(p).catch(() => null),
    loadClim(p).catch(() => null),
    lpAt(p.lat, p.lon).catch(() => null),
    (precise ? horizonProfilePrecise(p) : horizonProfile(p)).catch(e => (console.warn("terrain unavailable:", e.message), null)),
  ]);
  const env = { wx, aod, clim, sqm: lp?.mpsas ?? null, hz };
  CACHE.set(key, { at: Date.now(), env });
  return env;
}

// ---------- Milky Way core ----------
// Galactic center (Sagittarius A*, J2000): RA 266.405°, Dec −29.008°. "Core up" = true dark (sun below −18°),
// moon below the horizon, and the core at least 2° above the terrain skyline.
export const CORE = { ra: 266.405, dec: -29.008 };
// 0 = core below the skyline, 1 = above the skyline (any sky), 2 = above it in moon-free true dark.
export function coreStateAt(ms, p, hz) {
  const obs = observer(p),
    c = starAltAz(CORE.ra, CORE.dec, ms, obs);
  if (c.alt <= (hz ? Math.max(0, horizonAt(hz, c.az)) : 0) + 2) return 0;
  if (altAz("Sun", ms, obs).alt >= -18) return 1;
  return altAz("Moon", ms, obs).alt <= 0 ? 2 : 1;
}
// One night's core rating, sunset after `noonMs` to the next sunrise, in the same shape as event results so the
// skyline view can draw it.
export function coreNight(p, env, noonMs) {
  if (!AE()) return null;
  const obs = observer(p),
    ss = riseSet("Sun", -1, noonMs, obs, 1) ?? noonMs + 6 * HOUR,
    sr = riseSet("Sun", +1, ss, obs, 1) ?? ss + 12 * HOUR,
    siteSB = env.sqm ?? 21.9,
    S10 = 10 * 60e3;
  const samples = [];
  for (let ms = ss; ms <= sr; ms += S10) {
    const sun = altAz("Sun", ms, obs).alt,
      moon = altAz("Moon", ms, obs),
      c = starAltAz(CORE.ra, CORE.dec, ms, obs),
      hzA = terrainAt(env, c.az);
    const kx = extinction(aodAt(env, ms)),
      sb = magOf(fluxOf(siteSB) + fluxOf(moonSky(moon.alt, moonPhaseAngle(ms), kx)) + fluxOf(twilightSky(sun))),
      lm = limitingMag(sb);
    samples.push({ ms, sun, moon: moon.alt, c, hzA, lm, up: sun < -18 && moon.alt <= 0 && c.alt > hzA + 2 });
  }
  const win = samples.filter(x => x.up),
    hrs = (win.length * S10) / HOUR,
    path = starPath(CORE.ra, CORE.dec, ss, sr, 15 * 60e3, obs),
    hi = samples.reduce((a, b) => (b.c.alt > a.c.alt ? b : a), samples[0]);
  const base = {
    kind: "core",
    rad: { ra: CORE.ra, dec: CORE.dec, con: "Sagittarius" },
    path,
    pathName: "Core",
    peakPt: hi.c.alt > 0 ? { ms: hi.ms, az: hi.c.az, alt: hi.c.alt } : null,
    night: { start: ss, end: sr },
    terrain: env.hz ? {} : null,
    flags: [],
  };
  if (!win.length) {
    const why =
      hi.c.alt <= 0
        ? "The core doesn't rise at night here this time of year (out of season)."
        : "The core isn't up during moon-free true dark this night.";
    return { ...base, sky: 1, skyPure: 1, score: 1, note: why, win: null, hrs: 0 };
  }
  const best = win.reduce((a, b) => (b.c.alt > a.c.alt ? b : a)),
    fH = Math.min(1, hrs / 3),
    fA = clamp((best.c.alt - 2) / 18, 0, 1),
    fD = clamp((best.lm - 4) / 2.3, 0, 1);
  // Sky score: hours of core window (3 h+ = full), how high it gets (20°+ = full), and how dark the sky is.
  const sky = r1(clamp(1 + 9 * Math.pow(fH, 0.7) * (0.35 + 0.65 * fA) * (0.25 + 0.75 * fD), 1, 10));
  const c = clearOver(
      env,
      win.map(x => x.ms),
      "faint",
    ),
    score = r1(clamp(withWeather(sky, c.c), 1, 10)),
    cond = conditions(
      env,
      win.filter((_, i) => i % 3 === 0).map(x => x.ms),
    );
  return {
    ...base,
    sky,
    skyPure: sky,
    score,
    cond2: conditionScore(score, cond),
    conf: confOf(c.src, win[0].ms),
    clear: c.c,
    src: c.src,
    clearHrs: c.hrs,
    flags: flagsFrom(cond),
    win: { start: win[0].ms, end: win[win.length - 1].ms + S10, hrs },
    best: { ms: best.ms, alt: best.c.alt, az: best.c.az, lm: best.lm },
    hrs,
  };
}

// ---------- Deep sky (Messier) ----------
// Naked-eye chance to see an object, from how bright and how spread out it is against the sky's darkness.
// d = (faintest star you can see) − (object magnitude after haze dimming) − (size penalty); chance = logistic(d).
// The size penalty (0.56·log10(size/14′), none under 14′) and the 0.3 mag spread were fitted to Bortle's own
// naked-eye notes: M33 a difficult averted-vision object in class 4 skies, M31's core barely seen in class 7–8,
// M4/M5/M15/M22 naked-eye in class 3, the Pleiades the only Messier object in class 9.
const DS_SIZE0 = 14,
  DS_SIZE_K = 0.56,
  DS_W = 0.3;
const dsPenalty = o => DS_SIZE_K * Math.log10(Math.max(1, Math.sqrt(o.maj * o.min) / DS_SIZE0));
const dsChance = d => 1 / (1 + Math.exp(-d / DS_W));
// One night (sunset after `noonMs` to the next sunrise), every object in `cat`, 10-minute steps.
export function deepNight(p, env, noonMs, cat) {
  if (!AE()) return null;
  const obs = observer(p),
    ss = riseSet("Sun", -1, noonMs, obs, 1) ?? noonMs + 6 * HOUR,
    sr = riseSet("Sun", +1, ss, obs, 1) ?? ss + 12 * HOUR,
    siteSB = env.sqm ?? 21.9,
    S10 = 10 * 60e3,
    steps = [];
  for (let ms = ss; ms <= sr; ms += S10) {
    const sun = altAz("Sun", ms, obs).alt,
      moon = altAz("Moon", ms, obs),
      k = extinction(aodAt(env, ms)),
      sb = magOf(fluxOf(siteSB) + fluxOf(moonSky(moon.alt, moonPhaseAngle(ms), k)) + fluxOf(twilightSky(sun))),
      cl = clearAt(env, ms, "faint");
    steps.push({ ms, sun, moon: moon.alt, k, sb, lm: limitingMag(sb), clear: cl.c, src: cl.src });
  }
  const objs = cat.map(o => {
    const pen = dsPenalty(o),
      path = [];
    let best = null,
      bestSky = null,
      hi = null,
      first = null,
      last = null;
    for (const s of steps) {
      const a = starAltAz(o.ra, o.dec, s.ms, obs),
        hzA = terrainAt(env, a.az),
        up = a.alt > hzA,
        pt = { ms: s.ms, az: a.az, alt: a.alt };
      path.push(pt);
      if (up) {
        first ??= s.ms;
        last = s.ms;
        if (!hi || a.alt > hi.alt) hi = pt;
      }
      // Counted only once the sun is 12° down and the object is 3° clear of the skyline.
      if (!up || a.alt < hzA + 3 || s.sun > -12) continue;
      const mExt = o.mag + s.k * (airmass(90 - a.alt) - 1),
        d = s.lm - mExt - pen,
        sky = dsChance(d),
        ch = sky * (s.clear ?? 1),
        r = { ms: s.ms, az: a.az, alt: a.alt, sky, chance: ch, clear: s.clear, src: s.src, lm: s.lm, mExt, pen, d };
      if (!best || ch > best.chance + 1e-6) best = r;
      if (!bestSky || sky > bestSky.sky + 1e-6) bestSky = r;
    }
    return {
      o,
      kind: "deep",
      rad: { ra: o.ra, dec: o.dec },
      path,
      pathName: "M" + o.m,
      peakPt: hi,
      best,
      bestSky,
      chance: best ? best.chance : 0,
      first,
      last,
      allNight: first === steps[0]?.ms && last === steps[steps.length - 1]?.ms,
      night: { start: ss, end: sr },
      terrain: env.hz ? {} : null,
      flags: [],
    };
  });
  return { start: ss, end: sr, steps, objs };
}
