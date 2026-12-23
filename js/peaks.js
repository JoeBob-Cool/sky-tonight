// Named mountain peaks around a place, from OpenStreetMap (Overpass API, © OpenStreetMap contributors, ODbL),
// placed on the sky view by their real elevation, distance and bearing, with Earth's curvature and normal refraction
// (the same model as the terrain skyline). Cached on the phone per place.
const R_EFF = 6371000 / (1 - 0.13),
  D2R = Math.PI / 180;
const MEM = new Map();
export async function loadPeaks(p, radiusKm = 40) {
  const key = "sky.peaks.v1." + p.lat.toFixed(3) + "," + p.lon.toFixed(3);
  if (MEM.has(key)) return MEM.get(key);
  try {
    const hit = JSON.parse(localStorage.getItem(key) || "null");
    if (hit && Date.now() - hit.at < 30 * 86400e3) return MEM.set(key, hit.list).get(key);
  } catch {}
  const q = `[out:json][timeout:25];node["natural"="peak"]["name"](around:${radiusKm * 1000},${p.lat},${p.lon});out body;`;
  try {
    const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: "data=" + encodeURIComponent(q) });
    if (!r.ok) throw new Error(r.status);
    const list = (await r.json()).elements
      .map(e => ({ name: e.tags.name, lat: e.lat, lon: e.lon, ele: parseFloat(String(e.tags.ele ?? "").replace(",", ".")) }))
      .filter(x => x.name && isFinite(x.ele));
    try {
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), list }));
    } catch {}
    MEM.set(key, list);
    return list;
  } catch {
    MEM.set(key, null);
    return null;
  }
}
// Where each peak appears from the place: bearing, apparent altitude, distance. Only peaks that stand on the
// skyline (not hidden behind nearer ground) are kept, highest first.
export function peaksInView(p, list, hz) {
  if (!list?.length) return [];
  const h0 = hz?.h0 ?? (p.elev ?? 0) + 2;
  return list
    .map(k => {
      const f1 = p.lat * D2R,
        f2 = k.lat * D2R,
        dl = (k.lon - p.lon) * D2R;
      const a = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2,
        d = 2 * 6371000 * Math.asin(Math.sqrt(a));
      if (d < 300) return null; // standing on it
      const az =
          (Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / D2R + 360) %
          360,
        alt = Math.atan2(k.ele - h0 - (d * d) / (2 * R_EFF), d) / D2R;
      return { ...k, az, alt, km: d / 1000 };
    })
    .filter(k => k && (!hz || k.alt >= (hz.alt[Math.round(k.az) % 360] ?? -90) - 0.35))
    .sort((a, b) => b.alt - a.alt)
    .slice(0, 30);
}
