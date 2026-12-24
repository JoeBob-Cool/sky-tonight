// ISS passes (SGP4 from CelesTrak elements, data/iss.json) and comets (Minor Planet Center orbits, data/comets.txt),
// both refreshed daily by the "Orbits (daily)" GitHub job. Everything is computed on the phone for the selected place.
import { twoline2satrec, propagate, gstime, eciToEcf, ecfToLookAngles, eciToGeodetic } from "./vendor/satellite.min.js?v=1798139825";
import { clearAt, limitingMag, observer, terrainAt } from "./rating.js?v=1798139825";

const AE = () => globalThis.Astronomy,
  D2R = Math.PI / 180,
  MIN = 60e3,
  HOUR = 3600e3,
  RE = 6371; // km
let ISS = null,
  COMETS = null;
export async function loadOrbits() {
  const get = async (u, kind) => {
    try {
      const r = await fetch(u, { cache: "no-cache" });
      return r.ok ? (kind === "json" ? r.json() : r.text()) : null;
    } catch {
      return null;
    }
  };
  [ISS, COMETS] = await Promise.all([ISS ?? get("data/iss.json", "json"), COMETS ?? get("data/comets.txt", "text")]);
  return { iss: !!ISS, comets: !!COMETS };
}

// ---------- ISS ----------
const sunAltAt = (ms, obs) => {
  const A = AE(),
    t = A.MakeTime(new Date(ms)),
    eq = A.Equator("Sun", t, obs, true, true);
  return A.Horizon(t, obs, eq.ra, eq.dec, "normal").altitude;
};
// In Earth's shadow? Cylinder model: behind Earth (relative to the sun) and within one Earth radius of the axis.
function inShadow(pos, ms) {
  const A = AE(),
    s = A.GeoVector("Sun", A.MakeTime(new Date(ms)), true),
    n = Math.hypot(s.x, s.y, s.z),
    u = [s.x / n, s.y / n, s.z / n],
    d = pos.x * u[0] + pos.y * u[1] + pos.z * u[2];
  if (d > 0) return false;
  const px = pos.x - d * u[0],
    py = pos.y - d * u[1],
    pz = pos.z - d * u[2];
  return Math.hypot(px, py, pz) < RE;
}
function lookAt(rec, gd, ms) {
  const d = new Date(ms),
    pv = propagate(rec, d);
  if (!pv || !pv.position) return null;
  const la = ecfToLookAngles(gd, eciToEcf(pv.position, gstime(d)));
  return { alt: la.elevation / D2R, az: (((la.azimuth / D2R) % 360) + 360) % 360, km: la.rangeSat, pos: pv.position };
}
export function issAge() {
  if (!ISS) return null;
  const rec = twoline2satrec(ISS.l1, ISS.l2);
  return (Date.now() - (rec.jdsatepoch - 2440587.5) * 86400e3) / 86400e3;
}
// Visible passes over the next `days` days: the station at least 10° up (and over the skyline), lit by the sun,
// with the sun at least 6° below the horizon at the observer.
export function issPasses(p, env, days = 3) {
  if (!ISS || !AE()) return [];
  const rec = twoline2satrec(ISS.l1, ISS.l2),
    gd = { latitude: p.lat * D2R, longitude: p.lon * D2R, height: (p.elev ?? 0) / 1000 },
    obs = observer(p),
    STEP = 10e3,
    t0 = Math.floor((Date.now() - 10 * MIN) / STEP) * STEP, // a fixed 10 s grid, so results don't shift between reloads
    t1 = t0 + days * 24 * HOUR,
    out = [];
  let cur = null;
  for (let ms = t0; ms <= t1; ms += STEP) {
    const L = lookAt(rec, gd, ms);
    if (!L) break;
    let vis = false;
    if (L.alt >= 10 && L.alt > terrainAt(env, L.az)) vis = sunAltAt(ms, obs) < -6 && !inShadow(L.pos, ms);
    if (vis) {
      cur ??= { pts: [] };
      cur.pts.push({ ms, az: L.az, alt: L.alt, km: L.km });
    } else if (cur) {
      if (cur.pts.length >= 3) out.push(cur);
      cur = null;
    }
  }
  if (cur && cur.pts.length >= 3) out.push(cur);
  return out.map((P, i) => {
    const pts = P.pts,
      hi = pts.reduce((a, b) => (b.alt > a.alt ? b : a)),
      a = pts[0],
      z = pts[pts.length - 1],
      cl = clearAt(env, hi.ms, "moon");
    // The path drawn on the skyline: every 10 s while it's visible.
    return {
      kind: "iss",
      key: "iss" + i,
      start: a.ms,
      end: z.ms,
      startPt: a,
      endPt: z,
      peakPt: hi,
      path: pts,
      pathName: "ISS",
      clear: cl.c,
      src: cl.src,
      fades: z.alt > 12, // ended high up = it slid into Earth's shadow
      night: { start: a.ms, end: z.ms },
      flags: [],
      posAt: ms => {
        const L = lookAt(rec, gd, ms);
        return L ? { az: L.az, alt: L.alt } : null;
      },
    };
  });
}

// ISS ground track for the globe: latitude/longitude (degrees) every `step` ms from `from` to `to`.
export function issTrack(from, to, step = 30e3) {
  if (!ISS) return [];
  const rec = twoline2satrec(ISS.l1, ISS.l2),
    out = [];
  for (let ms = from; ms <= to; ms += step) {
    const d = new Date(ms),
      pv = propagate(rec, d);
    if (!pv || !pv.position) continue;
    const g = eciToGeodetic(pv.position, gstime(d));
    out.push({ ms, lat: g.latitude / D2R, lon: ((((g.longitude / D2R + 180) % 360) + 360) % 360) - 180, km: g.height });
  }
  return out;
}

// ---------- comets ----------
const col = (l, a, b) => l.slice(a - 1, b).trim();
function parseComets(txt) {
  return txt
    .split("\n")
    .filter(l => l.length > 100)
    .map(l => {
      const y = +col(l, 15, 18),
        mo = +col(l, 20, 21),
        d = +col(l, 23, 29);
      return {
        T: Date.UTC(y, mo - 1, 1) + (d - 1) * 86400e3 - 69e3, // TT → UTC (about 69 s)
        q: +col(l, 31, 39),
        e: +col(l, 42, 49),
        w: +col(l, 52, 59),
        node: +col(l, 62, 69),
        i: +col(l, 72, 79),
        H: col(l, 92, 95) === "" ? null : +col(l, 92, 95),
        G: col(l, 97, 100) === "" ? 4 : +col(l, 97, 100),
        name: col(l, 103, 158),
      };
    })
    .filter(c => c.q > 0 && c.H != null && isFinite(c.T));
}
// Stumpff functions for the universal-variable Kepler solver (works for ellipses, parabolas and hyperbolas).
const stC = z => (z > 1e-6 ? (1 - Math.cos(Math.sqrt(z))) / z : z < -1e-6 ? (Math.cosh(Math.sqrt(-z)) - 1) / -z : 1 / 2 - z / 24),
  stS = z =>
    z > 1e-6
      ? (Math.sqrt(z) - Math.sin(Math.sqrt(z))) / Math.pow(z, 1.5)
      : z < -1e-6
        ? (Math.sinh(Math.sqrt(-z)) - Math.sqrt(-z)) / Math.pow(-z, 1.5)
        : 1 / 6 - z / 120;
const K = 0.01720209895, // Gaussian gravitational constant (AU, days)
  MU = K * K,
  OBL = 23.4392911 * D2R; // J2000 obliquity
// Heliocentric position (AU, J2000 equatorial) at time ms.
function cometHelio(c, ms) {
  const dt = (ms - c.T) / 86400e3,
    q = c.q,
    e = c.e,
    alpha = (1 - e) / q,
    v0 = Math.sqrt((MU * (1 + e)) / q),
    sm = Math.sqrt(MU);
  let x = (sm * dt) / q; // first guess
  if (Math.abs(alpha) > 1e-9 && alpha > 0) x = sm * alpha * dt;
  for (let it = 0; it < 60; it++) {
    const z = alpha * x * x,
      C = stC(z),
      S = stS(z),
      F = e * x * x * x * S + q * x - sm * dt,
      r = x * x * C + q * (1 - z * C);
    const dx = F / r;
    x -= dx;
    if (Math.abs(dx) < 1e-12) break;
  }
  const z = alpha * x * x,
    f = 1 - (x * x * stC(z)) / q,
    g = dt - (x * x * x * stS(z)) / sm,
    px = f * q,
    py = g * v0;
  // Perifocal → ecliptic (ω, Ω, i), then ecliptic → equatorial J2000.
  const cw = Math.cos(c.w * D2R),
    sw = Math.sin(c.w * D2R),
    cO = Math.cos(c.node * D2R),
    sO = Math.sin(c.node * D2R),
    ci = Math.cos(c.i * D2R),
    si = Math.sin(c.i * D2R);
  const xe = (cO * cw - sO * sw * ci) * px + (-cO * sw - sO * cw * ci) * py,
    ye = (sO * cw + cO * sw * ci) * px + (-sO * sw + cO * cw * ci) * py,
    ze = sw * si * px + cw * si * py;
  return { x: xe, y: ye * Math.cos(OBL) - ze * Math.sin(OBL), z: ye * Math.sin(OBL) + ze * Math.cos(OBL), r: Math.hypot(px, py) };
}
// Geocentric J2000 direction, distances and the standard total-magnitude formula m = H + 5 log Δ + 2.5 n log r.
export function cometAt(c, ms) {
  const A = AE(),
    t = A.MakeTime(new Date(ms)),
    E = A.HelioVector("Earth", t);
  let h = cometHelio(c, ms),
    dx = h.x - E.x,
    dy = h.y - E.y,
    dz = h.z - E.z,
    dist = Math.hypot(dx, dy, dz);
  h = cometHelio(c, ms - (dist / 173.1446) * 86400e3); // light-time
  dx = h.x - E.x;
  dy = h.y - E.y;
  dz = h.z - E.z;
  dist = Math.hypot(dx, dy, dz);
  return {
    vec: new A.Vector(dx, dy, dz, t),
    delta: dist,
    r: h.r,
    mag: c.H + 5 * Math.log10(dist) + 2.5 * c.G * Math.log10(h.r),
  };
}
function altAzOf(vec, ms, obs) {
  const A = AE(),
    t = A.MakeTime(new Date(ms)),
    eq = A.EquatorFromVector(A.RotateVector(A.Rotation_EQJ_EQD(t), new A.Vector(vec.x, vec.y, vec.z, t)));
  const hz = A.Horizon(t, obs, eq.ra, eq.dec, "normal");
  return { alt: hz.altitude, az: hz.azimuth, ra: eq.ra, dec: eq.dec };
}
// Comets brighter than `limit` (predicted) tonight, with their path from sunset to sunrise.
// Parsed once per download (the file has about 1,000 comets).
let PARSED = null,
  PARSED_SRC = null;
const allComets = () => (PARSED_SRC === COMETS ? PARSED : ((PARSED_SRC = COMETS), (PARSED = parseComets(COMETS))));
// A stable key per comet (its designation), so picks and hidden auto-adds survive the daily list changing order.
export const cometKey = c =>
  "c-" +
  c.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
function cometItem(c, p, env, night) {
  const obs = observer(p),
    mid = (night.start + night.end) / 2,
    now = cometAt(c, mid);
  const path = [];
  let hi = null,
    best = null;
  for (const s of night.steps) {
    const a = altAzOf(cometAt(c, s.ms).vec, s.ms, obs),
      pt = { ms: s.ms, az: a.az, alt: a.alt };
    path.push(pt);
    const up = a.alt > terrainAt(env, a.az);
    if (up && (!hi || a.alt > hi.alt)) hi = pt;
    if (up && a.alt >= terrainAt(env, a.az) + 3 && s.sun < -12 && (!best || a.alt > best.alt))
      best = { ...pt, lm: s.lm, clear: s.clear, src: s.src };
  }
  const eq = altAzOf(now.vec, mid, obs);
  return {
    kind: "comet",
    key: cometKey(c),
    c,
    mag: now.mag,
    delta: now.delta,
    r: now.r,
    con: AE().Constellation(eq.ra, eq.dec).name,
    path,
    pathName: c.name.split("(")[0].trim() || c.name,
    peakPt: hi,
    best,
    night: { start: night.start, end: night.end },
    flags: [],
    posAt: ms => altAzOf(cometAt(c, ms).vec, ms, obs),
  };
}
// Tonight's list: comets predicted brighter than the limit (12 by default: magnitude 12 is about the faintest a
// tracked camera picks out from a dark site), brightest first, at most 12.
export function cometsTonight(p, env, night, limit = 12) {
  if (!COMETS || !AE() || !night) return [];
  const mid = (night.start + night.end) / 2;
  return allComets()
    .map(c => ({ c, m: cometAt(c, mid).mag }))
    .filter(x => isFinite(x.m) && x.m <= limit)
    .sort((a, b) => a.m - b.m)
    .slice(0, 12)
    .map(x => cometItem(x.c, p, env, night));
}
// Any comet by name or designation (search) or by key (a pick kept from an earlier night), however faint.
export function findComets(q, p, env, night, max = 6) {
  if (!COMETS || !AE() || !night || !q) return [];
  const t = q.toLowerCase();
  return allComets()
    .filter(c => c.name.toLowerCase().includes(t) || cometKey(c) === t)
    .slice(0, max)
    .map(c => cometItem(c, p, env, night));
}
// Rough "what you need" for a comet: diffuse, so it needs more than a star of the same magnitude.
export function cometNeeds(R) {
  if (!R.best) return "not up in a dark sky tonight";
  const lm = R.best.lm;
  // Comets are spread out, so each step needs more than a star of the same magnitude would.
  return R.mag <= lm - 1.5
    ? "naked eye (maybe)"
    : R.mag <= lm + 3
      ? "binoculars"
      : R.mag <= lm + 5.5
        ? "small telescope"
        : R.mag <= 14
          ? "camera only (long exposures, ideally on a tracker)"
          : "too faint for most gear";
}
export { limitingMag };
