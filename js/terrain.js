// Terrain horizon: how high the land rises in every direction from a place, from free elevation tiles
// (AWS Terrain Tiles, "terrarium" PNGs: height in meters = R*256 + G + B/256 - 32768).
// Near terrain (5 km) uses finer tiles (~60 m pixels at mid latitudes), farther terrain (to 30 km) coarser ones (~120 m).
// Earth's curvature and normal refraction are included. Trees and buildings are not in the data.
const R_EARTH = 6371000,
  K_REFRACT = 0.13,
  R_EFF = R_EARTH / (1 - K_REFRACT);
const NEAR_Z = 11,
  FAR_Z = 10,
  NEAR_KM = 5,
  FAR_KM = 30,
  EYE_M = 2;
const tileUrl = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const TILES = new Map();
// Connection check for "rough skyline first": the browser's own estimate (Chrome/Android: type, round-trip time,
// speed, data saver) plus how long elevation tiles have actually been taking to arrive.
export const NET = { tileMs: 0 };
export function slowNet() {
  const c = navigator.connection;
  if (c?.saveData) return true;
  if (c && ["slow-2g", "2g", "3g"].includes(c.effectiveType)) return true;
  if (c?.rtt > 500 || (c?.downlink && c.downlink < 1.5)) return true;
  return NET.tileMs > 1500;
}

async function tileHeights(z, x, y) {
  const key = z + "/" + x + "/" + y;
  if (!TILES.has(key))
    TILES.set(
      key,
      (async () => {
        const t0 = performance.now();
        const r = await fetch(tileUrl(z, x, y));
        if (!r.ok) throw new Error("elevation tile " + r.status);
        const blob = await r.blob();
        NET.tileMs = NET.tileMs ? NET.tileMs * 0.7 + (performance.now() - t0) * 0.3 : performance.now() - t0;
        const bmp = await createImageBitmap(blob);
        const c = document.createElement("canvas");
        c.width = c.height = 256;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(bmp, 0, 0);
        const px = g.getImageData(0, 0, 256, 256).data,
          h = new Float32Array(256 * 256);
        for (let i = 0; i < h.length; i++) h[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
        return h;
      })().catch(e => {
        TILES.delete(key);
        throw e;
      }),
    );
  return TILES.get(key);
}
// Web Mercator tile coordinates (fractional) for a point.
function tileXY(lat, lon, z) {
  const n = 2 ** z,
    la = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n];
}
// Loads every tile a radius needs, then answers heights synchronously (bilinear between pixels).
async function sampler(lat, lon, z, km) {
  const dLat = km / 111.32,
    dLon = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const [x0, y0] = tileXY(lat + dLat, lon - dLon, z),
    [x1, y1] = tileXY(lat - dLat, lon + dLon, z);
  const want = [];
  for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let y = Math.floor(y0); y <= Math.floor(y1); y++) want.push([x, y]);
  const got = new Map();
  await Promise.all(want.map(async ([x, y]) => got.set(x + "," + y, await tileHeights(z, x, y))));
  const px = (tx, ty, ix, iy) => {
    // ix/iy may step off the tile edge: move to the neighbour tile
    if (ix > 255) {
      tx++;
      ix -= 256;
    }
    if (iy > 255) {
      ty++;
      iy -= 256;
    }
    const t = got.get(tx + "," + ty);
    return t ? t[iy * 256 + ix] : NaN;
  };
  return (la, lo) => {
    const [fx, fy] = tileXY(la, lo, z),
      tx = Math.floor(fx),
      ty = Math.floor(fy);
    const u = (fx - tx) * 256 - 0.5,
      v = (fy - ty) * 256 - 0.5,
      ix = Math.max(0, Math.floor(u)),
      iy = Math.max(0, Math.floor(v));
    const a = u - ix,
      b = v - iy;
    const h00 = px(tx, ty, ix, iy),
      h10 = px(tx, ty, ix + 1, iy),
      h01 = px(tx, ty, ix, iy + 1),
      h11 = px(tx, ty, ix + 1, iy + 1);
    return (h00 * (1 - a) + h10 * a) * (1 - b) + (h01 * (1 - a) + h11 * a) * b;
  };
}
// Point at distance d (m) and azimuth az (deg) from lat/lon (spherical, fine at these distances).
function dest(lat, lon, az, d) {
  const la = (lat * Math.PI) / 180,
    lo = (lon * Math.PI) / 180,
    br = (az * Math.PI) / 180,
    dr = d / R_EARTH;
  const la2 = Math.asin(Math.sin(la) * Math.cos(dr) + Math.cos(la) * Math.sin(dr) * Math.cos(br));
  const lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(dr) * Math.cos(la), Math.cos(dr) - Math.sin(la) * Math.sin(la2));
  return [(la2 * 180) / Math.PI, (lo2 * 180) / Math.PI];
}
// Named peaks checked against the real ground: fills in a summit height the map data lacks (or got wrong) from the
// elevation tiles, then walks the line of sight from the eye to each summit. vis=false means nearer ground hides it.
// Tiles: zoom 12 (~30 m) within 15 km, zoom 11 beyond (most are already cached from the skyline).
export async function sightPeaks(p, h0, list) {
  if (!list?.length) return [];
  const [fine, coarse] = await Promise.all([sampler(p.lat, p.lon, 12, 15), sampler(p.lat, p.lon, 11, 30)]);
  const H = (la, lo, d) => {
    const h = d < 15000 ? fine(la, lo) : coarse(la, lo);
    return isNaN(h) ? coarse(la, lo) : h;
  };
  // Eye height: the passed skyline value when known, else the ground under the place (same rule as the skyline).
  if (!(h0 > -500)) {
    const g = fine(p.lat, p.lon);
    h0 = Math.max(isNaN(g) ? -1e9 : g, p.elev ?? -1e9) + EYE_M;
  }
  if (!(h0 > -500)) throw new Error("no ground height here");
  const out = [];
  for (const k of list) {
    const f1 = p.lat * D2R_T,
      f2 = k.lat * D2R_T,
      dl = (k.lon - p.lon) * D2R_T;
    const d = 2 * R_EARTH * Math.asin(Math.sqrt(Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2));
    if (d < 300 || d > 32000) continue;
    const az =
      (Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / D2R_T + 360) %
      360;
    // Summit height: the map's value, or the highest ground within ~60 m of the marked point if that's higher/missing.
    let dem = -1e9;
    for (const [dy, dx] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const h = H(k.lat + dy * 0.00055, k.lon + dx * 0.00068, d);
      if (h > dem) dem = h;
    }
    const ele = !isFinite(k.ele)
      ? dem
      : dem > -1e8 && k.ele > dem + 150 && Math.abs(k.ele * 0.3048 - dem) < 150
        ? Math.max(k.ele * 0.3048, dem) // height typed in feet as if meters
        : Math.max(k.ele, dem);
    if (!(ele > -1e8)) continue;
    const altOf = (h, dd) => Math.atan2(h - h0 - (dd * dd) / (2 * R_EFF), dd) / D2R_T;
    const alt = altOf(ele, d);
    let block = -90,
      blockD = 0;
    for (let dd = 120; dd < d - 120; dd += dd < 3000 ? 30 : Math.max(60, dd * 0.006)) {
      const [la, lo] = dest(p.lat, p.lon, az, dd),
        h = H(la, lo, dd);
      if (!isNaN(h)) {
        const b = altOf(h, dd);
        if (b > block) ((block = b), (blockD = dd));
      }
    }
    const vis = alt >= block - 0.15;
    out.push({
      ...k,
      ele: Math.round(ele),
      eleFromMap: !isFinite(k.ele),
      az,
      alt,
      km: d / 1000,
      vis,
      blockKm: vis ? 0 : blockD / 1000,
      blockBy: vis ? 0 : block - alt,
    });
  }
  return out;
}
const D2R_T = Math.PI / 180;
// Nearer ridges for drawing the ground in layers: for each band, the highest land within that distance (deg above
// the eye's horizontal). The full skyline is the farthest layer.
export const BANDS_KM = [0.7, 2, 5, 12];
const bandRows = () => BANDS_KM.map(() => new Array(360).fill(-90));
// Ground shading (3D look): for each whole degree of azimuth and each ½° of height from −30° to +25°, the
// direction the land faces where that line of sight lands (its surface normal), and how far away it is. The slope is
// measured across the patch of land the cell covers (wider when farther away), so distant cells aren't speckled by
// single noisy pixels. Stored as two signed bytes (east and north tilt) plus a distance class: about 120 KB a place.
export const SHADE_A0 = -30,
  SHADE_STEP = 0.5,
  SHADE_N = 110;
function shadeGrid() {
  return { nx: new Int8Array(360 * SHADE_N), ny: new Int8Array(360 * SHADE_N), dist: new Uint8Array(360 * SHADE_N).fill(255) };
}
// Fill the bins a ray newly reveals (between the old and new highest angles) with the land at this point.
function shadeFill(G, az, prev, a, d, la, lo, H, base) {
  const b0 = Math.max(0, Math.ceil((prev - SHADE_A0) / SHADE_STEP - 0.5)),
    b1 = Math.min(SHADE_N - 1, Math.floor((a - SHADE_A0) / SHADE_STEP - 0.5));
  if (b1 < b0) return;
  // Half a cell's width at this distance (½° ≈ 0.0087 rad), never finer than the tiles themselves.
  const e = Math.max(base, d * 0.0044);
  const [la1, lo1] = dest(la, lo, 90, e),
    [la2, lo2] = dest(la, lo, 270, e),
    [la3, lo3] = dest(la, lo, 0, e),
    [la4, lo4] = dest(la, lo, 180, e);
  const gx = (H(la1, lo1) - H(la2, lo2)) / (2 * e),
    gy = (H(la3, lo3) - H(la4, lo4)) / (2 * e);
  let nx = 0,
    ny = 0;
  if (isFinite(gx) && isFinite(gy)) {
    const m = Math.hypot(gx, gy, 1);
    nx = Math.round((-gx / m) * 127);
    ny = Math.round((-gy / m) * 127);
  }
  const dc = Math.max(0, Math.min(15, Math.round(Math.log2(Math.max(100, d) / 100) * 2)));
  for (let b = b0; b <= b1; b++) {
    G.nx[az * SHADE_N + b] = nx;
    G.ny[az * SHADE_N + b] = ny;
    G.dist[az * SHADE_N + b] = dc;
  }
}
const pack = u8 => {
  let s = "";
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return btoa(s);
};
function packShade(G) {
  return { v: 2, a0: SHADE_A0, step: SHADE_STEP, n: SHADE_N, nx: pack(new Uint8Array(G.nx.buffer)), ny: pack(new Uint8Array(G.ny.buffer)), dist: pack(G.dist) };
}
export function unpackShade(sh) {
  if (sh?.v !== 2) return null;
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  return { a0: sh.a0, step: sh.step, n: sh.n, nx: new Int8Array(un(sh.nx).buffer), ny: new Int8Array(un(sh.ny).buffer), dist: un(sh.dist) };
}
// The skyline: for each whole degree of azimuth, the highest angle (deg) of the land above the eye's horizontal.
// On a weak connection a rough skyline comes first from fewer, coarser tiles (about a third of the download),
// then the full one is built in the background once the signal allows, and the app updates itself.
const UPGRADING = new Set();
export async function horizonProfile(p) {
  const tag = p.lat.toFixed(3) + "," + p.lon.toFixed(3),
    key = "sky.hz.v5." + tag,
    qkey = "sky.hz.q5." + tag;
  const saved = k => {
    try {
      return JSON.parse(localStorage.getItem(k) || "null");
    } catch {
      return null;
    }
  };
  const full = saved(key);
  if (full) return full;
  if (slowNet()) {
    let rough = saved(qkey);
    if (!rough) {
      const [near, far] = await Promise.all([sampler(p.lat, p.lon, 10, NEAR_KM), sampler(p.lat, p.lon, 9, FAR_KM)]);
      rough = { ...profileFrom(p, near, far), quick: true };
      store(qkey, rough);
    }
    upgradeLater(p, key, qkey);
    return rough;
  }
  const [near, far] = await Promise.all([sampler(p.lat, p.lon, NEAR_Z, NEAR_KM), sampler(p.lat, p.lon, FAR_Z, FAR_KM)]);
  const prof = profileFrom(p, near, far);
  store(key, prof);
  return prof;
}
function store(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    // Storage full: drop older saved skylines (keep the newest 12) and try once more.
    const ks = Object.keys(localStorage).filter(x => x.startsWith("sky.hz."));
    ks.map(x => [x, JSON.parse(localStorage.getItem(x) || "{}").at || 0])
      .sort((a, b) => a[1] - b[1])
      .slice(0, Math.max(0, ks.length - 12))
      .forEach(([x]) => localStorage.removeItem(x));
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  }
}
function upgradeLater(p, key, qkey) {
  if (UPGRADING.has(key)) return;
  UPGRADING.add(key);
  const started = Date.now();
  const tryNow = async () => {
    if (Date.now() - started > 45 * 60e3) return UPGRADING.delete(key); // give up for this visit
    if (slowNet() && NET.tileMs > 1500) NET.tileMs *= 0.6; // let an old slow reading fade so we try again
    if (slowNet()) return setTimeout(tryNow, 60e3);
    try {
      const [near, far] = await Promise.all([sampler(p.lat, p.lon, NEAR_Z, NEAR_KM), sampler(p.lat, p.lon, FAR_Z, FAR_KM)]);
      const prof = profileFrom(p, near, far);
      store(key, prof);
      localStorage.removeItem(qkey);
      UPGRADING.delete(key);
      window.dispatchEvent(new CustomEvent("skyline-upgraded", { detail: { lat: p.lat, lon: p.lon, prof } }));
    } catch {
      setTimeout(tryNow, 60e3);
    }
  };
  setTimeout(tryNow, 15e3);
  navigator.connection?.addEventListener?.("change", () => UPGRADING.has(key) && setTimeout(tryNow, 2000), { once: true });
}
// The ray march itself, given height lookups (kept separate so it can be checked without network).
export function profileFrom(p, near, far) {
  const ground = near(p.lat, p.lon);
  // A summit can sit higher than the averaged pixel; trust a known elevation when the place has one.
  const h0 = Math.max(isNaN(ground) ? -1e9 : ground, p.elev ?? -1e9) + EYE_M;
  const alt = new Array(360),
    dist = new Array(360),
    bands = bandRows(),
    G = shadeGrid();
  for (let az = 0; az < 360; az++) {
    let best = -90,
      bestD = 0,
      bi = 0;
    for (let d = 150; d <= FAR_KM * 1000; d += d < NEAR_KM * 1000 ? 60 : Math.max(120, d * 0.012)) {
      while (bi < BANDS_KM.length && d > BANDS_KM[bi] * 1000) bands[bi++][az] = Math.round(best * 100) / 100;
      const isNear = d < NEAR_KM * 1000,
        H = isNear ? near : far;
      const [la, lo] = dest(p.lat, p.lon, az, d),
        h = H(la, lo);
      if (isNaN(h)) continue;
      const a = (Math.atan2(h - h0 - (d * d) / (2 * R_EFF), d) * 180) / Math.PI;
      if (a > best) {
        shadeFill(G, az, best, a, d, la, lo, H, isNear ? 45 : 90);
        best = a;
        bestD = d;
      }
    }
    alt[az] = Math.round(best * 100) / 100;
    dist[az] = Math.round(bestD / 100) / 10; // km to the highest point
    while (bi < BANDS_KM.length) bands[bi++][az] = alt[az];
  }
  return { alt, dist, bands, shade: packShade(G), h0: Math.round(h0), at: Date.now() };
}
// Precise skyline (optional mode): finer tiles and a longer reach. About 15 m pixels to 5 km (zoom 13), about 30 m to
// 30 km (zoom 12) and about 120 m out to 80 km (zoom 10) for distant ranges; each whole degree takes the highest of
// three rays (−⅓°, 0, +⅓°) so narrow summits between degrees aren't missed. Roughly 8–12 MB of tiles the first time
// per place (then cached as 360 numbers, like the standard skyline) and a second or two of work on the phone.
export async function horizonProfilePrecise(p) {
  const key = "sky.hz.p5." + p.lat.toFixed(3) + "," + p.lon.toFixed(3);
  try {
    const hit = JSON.parse(localStorage.getItem(key) || "null");
    if (hit) return hit;
  } catch {}
  const [s13, s12, s10] = await Promise.all([sampler(p.lat, p.lon, 13, 5), sampler(p.lat, p.lon, 12, 30), sampler(p.lat, p.lon, 10, 80)]);
  const ground = s13(p.lat, p.lon),
    h0 = Math.max(isNaN(ground) ? -1e9 : ground, p.elev ?? -1e9) + EYE_M,
    alt = new Array(360),
    dist = new Array(360),
    bands = bandRows(),
    G = shadeGrid();
  for (let az = 0; az < 360; az++) {
    let best = -90,
      bestD = 0;
    for (const sub of [0, -1 / 3, 1 / 3]) {
      let bi = 0,
        sbest = -90; // this ray's own highest so far (bands need it per ray)
      for (let d = 60; d <= 80000; d += d < 5000 ? 15 : d < 30000 ? Math.max(30, d * 0.004) : d * 0.01) {
        while (bi < BANDS_KM.length && d > BANDS_KM[bi] * 1000) {
          bands[bi][az] = Math.max(bands[bi][az], Math.round(sbest * 100) / 100);
          bi++;
        }
        const [la, lo] = dest(p.lat, p.lon, az + sub, d),
          h = d < 5000 ? s13(la, lo) : d < 30000 ? s12(la, lo) : s10(la, lo);
        if (isNaN(h)) continue;
        const a = (Math.atan2(h - h0 - (d * d) / (2 * R_EFF), d) * 180) / Math.PI;
        if (a > sbest) {
          if (sub === 0)
            shadeFill(G, az, sbest, a, d, la, lo, d < 5000 ? s13 : d < 30000 ? s12 : s10, d < 5000 ? 25 : d < 30000 ? 45 : 150);
          sbest = a;
        }
        if (a > best) {
          best = a;
          bestD = d;
        }
      }
    }
    alt[az] = Math.round(best * 100) / 100;
    dist[az] = Math.round(bestD / 100) / 10;
    for (const row of bands) row[az] = Math.min(row[az] > -90 ? row[az] : alt[az], alt[az]);
    if (az % 30 === 29) await new Promise(r => setTimeout(r, 0)); // stay responsive
  }
  const prof = { alt, dist, bands, shade: packShade(G), h0: Math.round(h0), at: Date.now(), precise: true };
  store(key, prof);
  return prof;
}
// Height of the skyline at any azimuth (linear between whole degrees).
export function horizonAt(prof, az) {
  if (!prof) return 0;
  const a = ((az % 360) + 360) % 360,
    i = Math.floor(a),
    f = a - i;
  return prof.alt[i] * (1 - f) + prof.alt[(i + 1) % 360] * f;
}
