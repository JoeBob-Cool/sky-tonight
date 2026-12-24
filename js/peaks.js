// Named mountain peaks around a place, from OpenStreetMap (Overpass API, © OpenStreetMap contributors, ODbL),
// placed on the sky view by their real elevation, distance and bearing, with Earth's curvature and normal refraction
// (the same model as the terrain skyline). Cached on the phone per place.
const R_EFF = 6371000 / (1 - 0.13),
  D2R = Math.PI / 180;
const MEM = new Map(); // successful lookups only, so a failed one is retried next time
// OSM "ele" is meters, sometimes written "1916 m", "1,916" or in feet ("6286 ft").
function eleOf(v) {
  let t = String(v ?? "").trim();
  if (!t) return NaN;
  const ft = /ft|feet|'/i.test(t);
  t = t.replace(/(\d),(\d{3})(?!\d)/g, "$1$2").replace(",", ".");
  const n = parseFloat(t);
  return ft ? n * 0.3048 : n;
}
// USGS summit names (public domain), refreshed monthly by a GitHub job. Loaded once, then filtered by distance.
let SUMMITS = null;
async function usgsNear(p, km) {
  SUMMITS ??= Promise.all(
    ["data/summits.json?v=1798132789"].map(u =>
      fetch(u)
        .then(r => (r.ok ? r.json() : []))
        .catch(() => []),
    ),
  ).then(([a]) => a);
  const all = await SUMMITS,
    dLat = km / 111.32,
    dLon = km / (111.32 * Math.cos(p.lat * D2R));
  return all
    .filter(a => Math.abs(a[1] - p.lat) < dLat && Math.abs(a[2] - p.lon) < dLon)
    .map(a => ({ name: a[0], lat: a[1], lon: a[2], ele: a[3] ?? NaN, src: a[4] ?? "USGS" }));
}
const near = (a, b) => Math.abs(a.lat - b.lat) < 0.004 && Math.abs(a.lon - b.lon) < 0.005; // ~450 m
const same = (a, b) =>
  near(a, b) &&
  (a.name
    .toLowerCase()
    .replace(/\b(mountain|mtn|mt)\b/g, "")
    .trim() ===
    b.name
      .toLowerCase()
      .replace(/\b(mountain|mtn|mt)\b/g, "")
      .trim() ||
    Math.abs(a.lat - b.lat) < 0.0015);
// Both lists together: a USGS summit already in OpenStreetMap is kept once (OSM position, the higher listed height).
function merge(osm, usgs) {
  const out = [...osm];
  for (const u of usgs) {
    const m = out.find(o => same(o, u));
    if (m) {
      if (!isFinite(m.ele) || (isFinite(u.ele) && u.ele > m.ele)) m.ele = u.ele;
      m.src = "OSM + USGS";
    } else out.push(u);
  }
  return out;
}
export async function loadPeaks(p, radiusKm = 30) {
  const osm = await loadOsm(p, radiusKm),
    usgs = await usgsNear(p, radiusKm);
  if (osm == null && !usgs.length) return null;
  return merge(
    (osm ?? []).map(o => ({ ...o, src: o.src ?? "OSM" })),
    usgs,
  );
}
// How the last OpenStreetMap lookup went (shown in the peak check list).
export const OSM_STATUS = { state: "", at: 0, server: "", count: 0 };
const kmBetween = (a, b) => {
  const f1 = a.lat * D2R,
    f2 = b.lat * D2R,
    dl = (b.lon - a.lon) * D2R;
  return 2 * 6371 * Math.asin(Math.sqrt(Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2));
};
// OpenStreetMap peaks, cached by area (a ~5 km grid cell, fetched 6 km wider than needed) so small moves of your
// location reuse the same answer instead of asking the busy servers again. A failed lookup falls back to an older
// saved answer for the area, however old, rather than to nothing.
async function loadOsm(p, radiusKm) {
  const cell = { lat: Math.round(p.lat / 0.05) * 0.05, lon: Math.round(p.lon / 0.05) * 0.05 },
    reach = radiusKm + 6,
    key = "sky.peaks.v3." + cell.lat.toFixed(2) + "," + cell.lon.toFixed(2);
  const near = list => list.filter(k => kmBetween(p, k) <= radiusKm);
  let saved = null;
  if (MEM.has(key)) return near(MEM.get(key));
  try {
    saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && Date.now() - saved.at < 10 * 86400e3) {
      Object.assign(OSM_STATUS, { state: "saved", at: saved.at, server: saved.server ?? "", count: saved.list.length });
      return near(MEM.set(key, saved.list).get(key));
    }
  } catch {}
  const q = `[out:json][timeout:25];node["natural"="peak"]["name"](around:${reach * 1000},${cell.lat},${cell.lon});out body;`;
  // Several public Overpass servers are asked at once; the first complete answer wins. A busy server can answer
  // "OK" with an error note and an empty or cut-short list; those count as failures, not as "no peaks here".
  const ask = url =>
    fetch(url + "?data=" + encodeURIComponent(q), { signal: AbortSignal.timeout(30000) })
      .then(r => {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then(j => {
        if (!Array.isArray(j.elements) || /error|timed out|timeout|out of memory/i.test(j.remark ?? ""))
          throw new Error(j.remark || "bad answer");
        return { j, server: new URL(url).hostname };
      });
  try {
    const { j, server } = await Promise.any(
      [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
      ].map(ask),
    );
    const list = j.elements.map(e => ({ name: e.tags.name, lat: e.lat, lon: e.lon, ele: eleOf(e.tags.ele) })).filter(x => x.name); // height may be missing; filled from terrain
    try {
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), server, list }));
    } catch {}
    MEM.set(key, list);
    Object.assign(OSM_STATUS, { state: "fresh", at: Date.now(), server, count: list.length });
    return near(list);
  } catch {
    if (saved?.list) {
      Object.assign(OSM_STATUS, { state: "old", at: saved.at, server: saved.server ?? "", count: saved.list.length });
      MEM.set(key, saved.list);
      return near(saved.list);
    }
    Object.assign(OSM_STATUS, { state: "failed", at: Date.now(), server: "", count: 0 });
    return null;
  }
}
// Where each peak appears from the place: bearing, apparent altitude, distance. Only peaks that stand on the
// skyline (not hidden behind nearer ground) are kept, highest first.
export function peaksInView(p, list, hz) {
  if (!list?.length) return [];
  const h0 = hz?.h0 ?? (p.elev ?? 0) + (p.eye ?? 2);
  return (
    list
      .map(k => {
        const f1 = p.lat * D2R,
          f2 = k.lat * D2R,
          dl = (k.lon - p.lon) * D2R;
        const a = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2,
          d = 2 * 6371000 * Math.asin(Math.sqrt(a));
        if (d < 300) return null; // standing on it
        if (k.vis !== undefined) return k.vis ? { ...k } : null; // already checked against the ground
        const az =
            (Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / D2R +
              360) %
            360,
          alt = Math.atan2(k.ele - h0 - (d * d) / (2 * R_EFF), d) / D2R;
        return { ...k, az, alt, km: d / 1000 };
      })
      // Keep peaks that form the skyline (the ridge blocking your view in that direction) or stand above it:
      // within 0.6° of the highest skyline point in a ±1° window, and not far beyond the blocking ridge.
      .filter(k => {
        if (!k) return false;
        if (!hz) return true;
        const i = Math.round(k.az),
          sky = Math.max(...[-1, 0, 1].map(o => hz.alt[(i + o + 360) % 360] ?? -90)),
          dist = hz.dist?.[i % 360] ?? 0;
        k.blocking = Math.abs(k.alt - sky) <= 0.6 && (!dist || k.km <= dist * 1.35 + 1.5);
        // Line-of-sight checked peaks stay even when a farther, higher ridge rises behind them (you still see them).
        if (k.vis) return k.alt >= sky - 4 || k.km < 12;
        return k.alt >= sky - 0.6;
      })
      // Peaks forming your skyline first, then the rest by how high they stand; marks are small, so up to 40.
      .sort((a, b) => b.blocking - a.blocking || b.alt - a.alt)
      .slice(0, 40)
  );
}
