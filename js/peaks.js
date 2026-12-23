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
export async function loadPeaks(p, radiusKm = 30) {
  const key = "sky.peaks.v2." + p.lat.toFixed(3) + "," + p.lon.toFixed(3);
  if (MEM.has(key)) return MEM.get(key);
  try {
    const hit = JSON.parse(localStorage.getItem(key) || "null");
    if (hit && Date.now() - hit.at < 10 * 86400e3) return MEM.set(key, hit.list).get(key);
  } catch {}
  const q = `[out:json][timeout:25];node["natural"="peak"]["name"](around:${radiusKm * 1000},${p.lat},${p.lon});out body;`;
  // Several public Overpass servers are asked at once; the first good answer wins (they're often busy).
  const ask = url =>
    fetch(url + "?data=" + encodeURIComponent(q), { signal: AbortSignal.timeout(30000) }).then(r => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
  try {
    const j = await Promise.any(
      [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
      ].map(ask),
    );
    const list = j.elements.map(e => ({ name: e.tags.name, lat: e.lat, lon: e.lon, ele: eleOf(e.tags.ele) })).filter(x => x.name); // height may be missing; filled from terrain
    try {
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), list }));
    } catch {}
    MEM.set(key, list);
    return list;
  } catch {
    return null;
  }
}
// Where each peak appears from the place: bearing, apparent altitude, distance. Only peaks that stand on the
// skyline (not hidden behind nearer ground) are kept, highest first.
export function peaksInView(p, list, hz) {
  if (!list?.length) return [];
  const h0 = hz?.h0 ?? (p.elev ?? 0) + 2;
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
      .sort((a, b) => b.alt - a.alt)
      .slice(0, 30)
  );
}
