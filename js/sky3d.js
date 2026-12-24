// 3D sky: a draggable view of the dome over the selected place (stereographic projection on a canvas), with the
// real terrain skyline, the chosen objects at the chosen time, and the highlighted object's whole path.
import { unpackShade } from "./terrain.js?v=1798094762";
const D2R = Math.PI / 180,
  vec = (az, alt) => [Math.cos(alt * D2R) * Math.sin(az * D2R), Math.cos(alt * D2R) * Math.cos(az * D2R), Math.sin(alt * D2R)],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const NATURAL_FOV = 60;
const PHASES = [
  { from: -0.833, name: "Daylight", col: "#5a7fb8" },
  { from: -6, name: "Civil twilight", col: "#3d5f9e" },
  { from: -12, name: "Nautical twilight", col: "#24396e" },
  { from: -18, name: "Astronomical twilight", col: "#152147" },
  { from: -90, name: "True dark", col: "#070d1a" },
];
// Ground shading picture: one pixel per (1° of azimuth, ½° of height) cell, coloured by how the real slope there
// faces the light, softly blurred so neighbouring cells blend, then drawn into the view in thin strips.
// Light: the Sun by day and early twilight; else the Moon when up (brighter when fuller); else a faint light from the
// northwest so the land's shape still reads. True slopes (no exaggeration). Farther land fades toward the sky's
// colour, up to 40% on hazy days (less in clear air, from the aerosol forecast), when distance haze is on.
// Close below you (under −10°) it fades into plain ground, where the data says least.
let SHADE_MEMO = null;
function shadeTexture(hz, L) {
  const sh = hz._sh ?? (hz._sh = unpackShade(hz.shade));
  if (!sh) return null;
  const sunUp = L.sunAlt > -6,
    moonUp = !sunUp && L.moonAlt > 0;
  const src = sunUp ? { az: L.sunAz, alt: L.sunAlt } : moonUp ? { az: L.moonAz, alt: L.moonAlt } : { az: 315, alt: 40 };
  const day = Math.max(0, Math.min(1, (L.sunAlt + 12) / 14)); // 0 at −12°, 1 at +2°
  const direct = sunUp ? Math.max(0.35, Math.min(1, (L.sunAlt + 6) / 12)) : moonUp ? 0.35 + 0.45 * L.moonLit : 0.35;
  // Haze takes the colour of the sky at that time (a touch lighter, as the sky is near the horizon).
  const ph = PHASES.find(p => L.sunAlt >= p.from) ?? PHASES[PHASES.length - 1],
    skyRgb = [1, 3, 5].map(i => Math.min(255, parseInt(ph.col.slice(i, i + 2), 16) * 1.15 + 8)),
    hazeMax = L.haze ?? 0;
  const key = [
    hz.at,
    Math.round(src.az / 2),
    Math.round(Math.max(2, src.alt) / 2),
    day.toFixed(2),
    direct.toFixed(2),
    ph.col,
    hazeMax.toFixed(2),
  ].join("|");
  if (SHADE_MEMO?.key === key) return SHADE_MEMO;
  const la = Math.max(2, src.alt) * D2R,
    lz = Math.sin(la),
    lx = Math.cos(la) * Math.sin(src.az * D2R),
    ly = Math.cos(la) * Math.cos(src.az * D2R);
  const B = 0.62 + 0.95 * day,
    plain = [44, 74, 52].map(c => c * (0.85 + 0.6 * day));
  // Columns 0…360 (360 repeats 0 so the strip at north wraps); row 0 = lowest height.
  const W = 361,
    Hn = sh.n,
    img = new ImageData(W, Hn);
  for (let x = 0; x < W; x++) {
    const az = x % 360;
    for (let b = 0; b < Hn; b++) {
      const i = az * Hn + b,
        o = (b * W + x) * 4;
      if (sh.dist[i] === 255) continue; // above the skyline: transparent
      // Detailed terrain shading off: every cell treated as level ground (lit evenly, haze still applies).
      const flat = L.slopes === false,
        nx = flat ? 0 : sh.nx[i] / 127,
        ny = flat ? 0 : sh.ny[i] / 127,
        nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const dif = Math.max(0, nx * lx + ny * ly + nz * lz),
        k = B * (0.38 + direct * 0.85 * dif + 0.1 * nz);
      const f = hazeMax * Math.min(1, sh.dist[i] / 13), // 0 close by, full by about 10 km
        alt = sh.a0 + (b + 0.5) * sh.step,
        near = Math.max(0, Math.min(1, (-alt - 10) / 10)); // 0 above −10°, 1 by −20°
      const rgb = [62, 98, 66].map((c, j) => c * k * (1 - f) + skyRgb[j] * f);
      img.data[o] = rgb[0] * (1 - near) + plain[0] * near;
      img.data[o + 1] = rgb[1] * (1 - near) + plain[1] * near;
      img.data[o + 2] = rgb[2] * (1 - near) + plain[2] * near;
      img.data[o + 3] = 255;
    }
  }
  const raw = new OffscreenCanvas(W, Hn);
  raw.getContext("2d").putImageData(img, 0, 0);
  const soft = new OffscreenCanvas(W, Hn),
    g = soft.getContext("2d");
  g.filter = "blur(0.8px)";
  g.drawImage(raw, 0, 0);
  g.filter = "none";
  g.globalCompositeOperation = "destination-over"; // keep blurred edges solid against the skyline
  g.drawImage(raw, 0, 0);
  SHADE_MEMO = { key, tex: soft, sh, plain: `rgb(${plain.map(c => c | 0).join(",")})` };
  return SHADE_MEMO;
}
// Galactic equator (b = 0) and the core, as J2000 RA/Dec, for the Milky Way band.
const GAL = (() => {
  // Rows of the standard galactic→equatorial (J2000) rotation.
  const M = [
    [-0.0548755604, 0.4941094279, -0.867666149],
    [-0.8734370902, -0.44482963, -0.1980763734],
    [-0.4838350155, 0.7469822445, 0.4559837762],
  ];
  const out = [];
  for (let l = 0; l <= 360; l += 4) {
    const g = [Math.cos(l * D2R), Math.sin(l * D2R), 0],
      e = [0, 1, 2].map(i => M[i][0] * g[0] + M[i][1] * g[1] + M[i][2] * g[2]); // l = 0 → RA 266.4°, Dec −28.9° (the core)
    out.push({ ra: (Math.atan2(e[1], e[0]) / D2R + 360) % 360, dec: Math.asin(e[2]) / D2R });
  }
  return out;
})();
export const galacticPlane = () => GAL;

export function makeView(canvas, opts) {
  // 60° across is the natural, undistorted view (no fisheye); zooming out widens it up to 120°.
  const V = { az: opts.az ?? 180, alt: opts.alt ?? 35, ...opts, fov: opts.fov ?? NATURAL_FOV };
  const ctx = canvas.getContext("2d");
  let W = 0,
    H = 0,
    dpr = 1;
  function size() {
    dpr = window.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  // Camera basis and projection (stereographic keeps shapes natural even at wide angles).
  function basis() {
    const f = vec(V.az, V.alt),
      r = [Math.cos(V.az * D2R), -Math.sin(V.az * D2R), 0],
      u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const scale = W / 2 / (2 * Math.tan((V.fov * D2R) / 4));
    return { f, r, u, scale };
  }
  function proj(B, az, alt, cut = -0.2) {
    const v = vec(az, alt),
      d = dot(v, B.f);
    if (d < cut) return null;
    const k = 2 / (1 + d);
    return [W / 2 + k * dot(v, B.r) * B.scale, H / 2 - k * dot(v, B.u) * B.scale, d];
  }
  function line(B, pts, stroke, width, dash) {
    ctx.beginPath();
    let pen = false,
      prev = null;
    for (const [az, alt] of pts) {
      const p = isNaN(alt) ? null : proj(B, az, alt);
      if (!p || (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > W)) {
        pen = false;
        prev = p;
        continue;
      }
      pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
      pen = true;
      prev = p;
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dash || []);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function draw() {
    if (!W) size();
    V.onZoom?.(V.fov);
    const S = V.state(); // { items, hi, t, hz, sunAlt }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const B = basis();
    // Sky colour by twilight phase (same colours as the Tonight's sky bar), with a label.
    const ph = PHASES.find(p => S.sunAlt >= p.from) ?? PHASES[PHASES.length - 1];
    ctx.fillStyle = ph.col;
    ctx.fillRect(0, 0, W, H);
    // Grid: altitude rings and compass lines.
    for (const a of [30, 60])
      line(
        B,
        Array.from({ length: 73 }, (_, i) => [i * 5, a]),
        "rgba(140,160,190,.28)",
        1,
        [3, 4],
      );
    for (let az = 0; az < 360; az += 45)
      line(
        B,
        Array.from({ length: 19 }, (_, i) => [az, i * 5]),
        "rgba(140,160,190,.2)",
        1,
        [3, 4],
      );
    // Milky Way band (when chosen): a soft wide line along the galactic equator.
    if (S.band?.length) {
      line(
        B,
        S.band.map(p => [p.az, p.alt]),
        "rgba(200,190,255,.16)",
        26,
      );
      line(
        B,
        S.band.map(p => [p.az, p.alt]),
        "rgba(200,190,255,.22)",
        9,
      );
    }
    // Constellation lines and names (option).
    if (S.cons) {
      for (const seg of S.cons.lines) line(B, seg, "rgba(127,149,191,.42)", 1);
      ctx.font = "italic 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(150,170,205,.6)";
      for (const c of S.cons.names) {
        if (c.aa[1] < 2) continue;
        const p = proj(B, c.aa[0], c.aa[1]);
        if (p && p[2] > 0.2) ctx.fillText(c.n.toUpperCase(), p[0], p[1]);
      }
      ctx.textAlign = "left";
    }
    // Deep sky pictures (option): each photo placed at the object's position, scaled to its true size on the sky
    // and turned so its north points to the celestial pole from here. Added as light, so the sky colour shows through;
    // faded out in twilight like the real objects.
    if (S.pics?.length) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const P of S.pics) {
        if (!P.img.complete || !P.img.naturalWidth) continue;
        const c = proj(B, P.az, P.alt),
          n = proj(B, P.nAz, P.nAlt);
        if (!c || !n) continue;
        const half = Math.hypot(n[0] - c[0], n[1] - c[1]); // screen px from centre to the picture's top edge
        if (half < 4 || half > 3 * W) continue;
        ctx.globalAlpha = P.alpha;
        ctx.translate(c[0], c[1]);
        ctx.rotate(Math.atan2(n[0] - c[0], -(n[1] - c[1])));
        ctx.drawImage(P.img, -half, -half, 2 * half, 2 * half);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      ctx.restore();
    }
    // Stars: size by brightness, tint by temperature.
    if (S.stars?.length) {
      const zoomK = Math.min(1.6, Math.max(0.8, 100 / V.fov));
      for (const st of S.stars) {
        const p = proj(B, st.az, st.alt);
        if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
        const r = Math.max(0.55, (2.9 - 0.42 * st.m) * zoomK),
          a = Math.min(1, Math.max(0.35, 1.1 - st.m * 0.12));
        ctx.fillStyle =
          st.k > 9000
            ? `rgba(200,215,255,${a})`
            : st.k > 6500
              ? `rgba(240,244,255,${a})`
              : st.k > 5000
                ? `rgba(255,244,220,${a})`
                : `rgba(255,214,170,${a})`;
        ctx.beginPath();
        ctx.arc(p[0], p[1], r, 0, 2 * Math.PI);
        ctx.fill();
        if (st.name && st.m < 1.6 && V.fov < 110) {
          ctx.font = "11px system-ui, sans-serif";
          ctx.fillStyle = "rgba(180,195,220,.7)";
          ctx.fillText(st.name, p[0] + 5, p[1] + 12);
        }
      }
    }
    // Ground: the real skyline, filled down below the horizon, then the nearer ridges in front of it as darker layers
    // (aerial perspective: farther land is lighter), from the same elevation data as the skyline.
    const hz = S.hz;
    const bot = Math.min(-5, Math.max(-89, V.alt - 112)); // deep enough to fill the screen corners, never behind the camera
    const sky = az => (hz ? Math.max(0, hz.alt[((az % 360) + 360) % 360]) : 0);
    const fillProfile = (h, color) => {
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      for (let az = 0; az < 360; az += 2) {
        const q = [proj(B, az, h(az), -0.5), proj(B, az + 2, h(az + 2), -0.5), proj(B, az + 2, bot, -0.5), proj(B, az, bot, -0.5)];
        if (q.some(p => !p)) continue;
        ctx.beginPath();
        q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.closePath();
        ctx.fill();
        ctx.stroke(); // covers hairline seams between slices
      }
    };
    // Underlay: everything below the level horizon that's on screen, so wide views have no empty corners.
    {
      const pts = [];
      for (let k = -90; k <= 90; k += 2) {
        // the front half of the horizon only; the back half curves over the top
        const p = proj(B, V.az + k, 0, -0.5);
        if (p) pts.push(p);
      }
      if (pts.length > 1) {
        // Same tone as the nearest shaded ground when shading is on, so wide views show no lighter corners.
        const sc = S.light && hz?.shade ? shadeTexture(hz, S.light) : null;
        ctx.fillStyle = sc?.plain || "#2c4a34";
        ctx.beginPath();
        ctx.moveTo(pts[0][0], H + 10);
        pts.forEach(p => ctx.lineTo(p[0], p[1]));
        ctx.lineTo(pts[pts.length - 1][0], H + 10);
        ctx.closePath();
        ctx.fill();
      }
    }
    const shaded = S.light && hz?.shade && shadeTexture(hz, S.light);
    if (shaded) {
      // Plain ground first, then the shading picture over it, in strips of 1° of
      // azimuth × 6° of height (each strip mapped onto its projected shape, so it follows the curved view).
      fillProfile(sky, shaded.plain);
      const { tex, sh } = shaded;
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      const lo = Math.max(sh.a0, bot);
      const wide = Math.abs(V.alt) > 55; // looking far up or down: every direction can be on screen
      for (let az = 0; az < 360; az++) {
        if (!wide && Math.abs(((az + 0.5 - V.az + 540) % 360) - 180) > V.fov * 0.8 + 6) continue; // off screen
        // Up to the lower of the two edge skylines, so nothing pokes above the land; the plain fill covers the rest.
        const top = Math.min(sh.a0 + sh.n * sh.step, Math.min(sky(az), sky(az + 1)));
        for (let a0 = lo; a0 < top; a0 += 6) {
          const a1 = Math.min(top, a0 + 6),
            P00 = proj(B, az, a0, -0.5),
            P10 = proj(B, az + 1, a0, -0.5),
            P01 = proj(B, az, a1, -0.5);
          if (!P00 || !P10 || !P01) continue;
          if (Math.max(P00[0], P10[0], P01[0]) < -20 || Math.min(P00[0], P10[0], P01[0]) > W + 20) continue;
          if (Math.max(P00[1], P10[1], P01[1]) < -20 || Math.min(P00[1], P10[1], P01[1]) > H + 20) continue;
          const r0 = (a0 - sh.a0) / sh.step,
            rn = (a1 - a0) / sh.step;
          // Affine map: texture x (1 column) → P00→P10, texture rows → P00→P01; slight overlap hides seams.
          ctx.setTransform(
            dpr * (P10[0] - P00[0]) * 1.08,
            dpr * (P10[1] - P00[1]) * 1.08,
            (dpr * (P01[0] - P00[0])) / rn,
            (dpr * (P01[1] - P00[1])) / rn,
            dpr * P00[0],
            dpr * P00[1],
          );
          ctx.drawImage(tex, az, r0, 1, rn, 0, a0 === lo ? 0 : -0.04 * rn, 1, a1 === top ? rn : rn * 1.04);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.restore();
    } else fillProfile(sky, "#33543d");
    if (hz?.bands && S.layers !== false) {
      const cols = ["#1f3526", "#243d2c", "#294532", "#2e4d37"]; // nearest (0.7 km) … 12 km
      for (let b = hz.bands.length - 1; b >= 0; b--) {
        const row = hz.bands[b],
          h = az => Math.max(bot + 1, Math.min(row[((az % 360) + 360) % 360], sky(az)));
        if (!shaded) fillProfile(h, cols[b]);
        // A faint edge on each ridge so the layers read as shapes.
        line(
          B,
          Array.from({ length: 181 }, (_, i) => [i * 2, h(i * 2)]),
          "rgba(150,200,160,.16)",
          1,
        );
      }
    }
    line(
      B,
      Array.from({ length: 181 }, (_, i) => [i * 2, hz ? Math.max(0, hz.alt[(i * 2) % 360]) : 0]),
      "#5f9a6c",
      1.2,
    );
    // True level horizon (0°), faint, separate from the land's skyline.
    line(
      B,
      Array.from({ length: 181 }, (_, i) => [i * 2, 0]),
      "rgba(200,215,235,.28)",
      1,
      [2, 5],
    );
    // Detailed mode: bearing ticks every 10° (numbers every 30°), altitude ring labels, and named peaks.
    // Bearing ticks every 10° along the horizon (numbers every 30°), always shown.
    {
      ctx.font = "10px system-ui, sans-serif";
      ctx.textAlign = "center";
      for (let az = 0; az < 360; az += 10) {
        const a = proj(B, az, 0),
          b = proj(B, az, az % 30 ? 0.8 : 1.6);
        if (!a || !b || a[2] < 0) continue;
        ctx.strokeStyle = "rgba(200,215,235,.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        if (az % 30 === 0 && az % 45) {
          ctx.fillStyle = "rgba(200,215,235,.7)";
          ctx.fillText(az + "°", a[0], a[1] + 24);
        }
      }
    }
    // Detailed mode: altitude labels and the names of the peaks on (or above) your skyline.
    if (S.detail) {
      ctx.font = "10px system-ui, sans-serif";
      ctx.textAlign = "center";
      for (const a of [10, 20, 30, 45, 60, 75]) {
        const p = proj(B, V.az, a);
        if (p && p[2] > 0) {
          ctx.fillStyle = "rgba(170,185,210,.6)";
          ctx.fillText(a + "°", p[0] + 14, p[1] + 3);
        }
      }
      ctx.textAlign = "left";
      // Peaks: a small mountain mark on each one; tap a mark to see its name, height and distance (or turn on
      // "always show peak names" to label them all, closer peaks first, farther ones in the same line stacked above).
      const placed = [];
      V.peakHits = [];
      const label = (k, top, tier) => {
        const ty = top[1] - 22 - tier * 68; // room for the slanted label below it
        ctx.strokeStyle = "rgba(233,217,154,.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(top[0], top[1] - 7);
        ctx.lineTo(top[0], ty);
        ctx.stroke();
        ctx.save();
        ctx.translate(top[0], ty);
        ctx.rotate(-Math.PI / 3);
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.fillStyle = "rgba(240,228,180,.92)";
        ctx.fillText(k.name + (k.blocking ? "" : " (beyond)"), 2, 0);
        ctx.font = "9px system-ui, sans-serif";
        ctx.fillStyle = "rgba(200,210,225,.75)";
        ctx.fillText(`${Math.round(k.ele * 3.281).toLocaleString()} ft · ${k.km.toFixed(0)} km`, 2, 11);
        ctx.restore();
      };
      const card = (k, top) => {
        const l1 = k.name,
          l2 = `${Math.round(k.ele * 3.281).toLocaleString()} ft · ${(k.km / 1.609).toFixed(1)} mi · ${Math.round(k.az)}°`,
          l3 = k.blocking ? "On your skyline" : "Behind the skyline (its top shows above nearer land)";
        ctx.font = "600 12px system-ui, sans-serif";
        const w1 = ctx.measureText(l1).width;
        ctx.font = "11px system-ui, sans-serif";
        const w = Math.max(w1, ctx.measureText(l2).width, ctx.measureText(l3).width) + 16,
          h = 50;
        let x = Math.max(6, Math.min(W - w - 54, top[0] - w / 2)), // clear of the zoom buttons
          y = top[1] - 14 - h;
        if (y < 6) y = top[1] + 12;
        ctx.fillStyle = "rgba(15,22,34,.92)";
        ctx.strokeStyle = "rgba(233,217,154,.7)";
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(x, y, w, h, 8) : ctx.rect(x, y, w, h);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f0e4b4";
        ctx.font = "600 12px system-ui, sans-serif";
        ctx.fillText(l1, x + 8, y + 16);
        ctx.font = "11px system-ui, sans-serif";
        ctx.fillStyle = "rgba(210,220,235,.9)";
        ctx.fillText(l2, x + 8, y + 31);
        ctx.fillStyle = "rgba(180,195,215,.75)";
        ctx.fillText(l3, x + 8, y + 44);
      };
      let sel = null;
      for (const k of [...(S.peaks || [])].sort((a, b) => a.km - b.km)) {
        const top = proj(B, k.az, k.alt);
        if (!top || top[2] < 0.1) continue;
        const id = k.name + k.lat;
        V.peakHits.push({ x: top[0], y: top[1] - 4, id });
        const on = V.peakSel === id;
        // The mark: a tiny filled mountain on the summit (brighter when picked).
        ctx.beginPath();
        ctx.moveTo(top[0] - 5, top[1] + 1);
        ctx.lineTo(top[0], top[1] - 7);
        ctx.lineTo(top[0] + 5, top[1] + 1);
        ctx.closePath();
        ctx.fillStyle = on ? "#f3dc8a" : k.blocking ? "rgba(233,217,154,.85)" : "rgba(233,217,154,.5)";
        ctx.fill();
        ctx.strokeStyle = "rgba(10,16,26,.8)";
        ctx.lineWidth = 1;
        ctx.stroke();
        if (S.peakNames) {
          let tier = 0;
          while (placed.some(q => q.tier === tier && Math.abs(q.x - top[0]) < 26)) tier++;
          placed.push({ x: top[0], tier });
          label(k, top, tier);
        }
        if (on) sel = [k, top];
      }
      if (sel) card(sel[0], sel[1]); // drawn last so it sits on top
    }
    // Compass labels on the horizon.
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    COMPASS.forEach((c, i) => {
      const p = proj(B, i * 45, -4);
      if (p && p[2] > 0) {
        ctx.fillStyle = "#c3cdd8";
        ctx.fillText(c, p[0], p[1] + 12);
      }
    });
    // Highlighted object's path with direction arrows.
    const hi = S.items.find(x => x.key === S.hi);
    if (hi && hi.path?.length > 1) {
      line(
        B,
        hi.path.map(q => [q.az, q.alt < -0.5 ? NaN : q.alt]), // only the part above the horizon
        "#e9d99a",
        2,
      );
      const step = Math.max(1, Math.floor(hi.path.length / 6));
      for (let i = Math.floor(step / 2); i < hi.path.length - 1; i += step) {
        const a = proj(B, hi.path[i].az, hi.path[i].alt),
          b = proj(B, hi.path[i + 1].az, hi.path[i + 1].alt);
        if (!a || !b || hi.path[i].alt < 0 || Math.hypot(b[0] - a[0], b[1] - a[1]) > W / 3) continue;
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        ctx.save();
        ctx.translate(a[0], a[1]);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(-4, 3.5);
        ctx.lineTo(-4, -3.5);
        ctx.closePath();
        ctx.fillStyle = "#e9d99a";
        ctx.fill();
        ctx.restore();
      }
    }
    // Objects at the chosen time.
    V.hits = [];
    ctx.textAlign = "left";
    for (const it of S.items) {
      const pos = it.pos;
      if (!pos || pos.alt < -1) continue;
      const p = proj(B, pos.az, pos.alt);
      if (!p || p[0] < -20 || p[0] > W + 20 || p[1] < -20 || p[1] > H + 20) continue;
      const isHi = it.key === S.hi,
        moon = it.kind === "moon";
      ctx.beginPath();
      const sunI = it.kind === "sun",
        core = it.kind === "mw";
      ctx.arc(p[0], p[1], sunI ? 10 : moon ? 8 : core ? 5 : isHi ? 4.5 : 3, 0, 2 * Math.PI);
      ctx.fillStyle = sunI
        ? "#ffc857"
        : moon
          ? "#e9d99a"
          : core || it.kind === "iss"
            ? "#c9a0ff"
            : it.kind === "planet"
              ? "#ffd9a0"
              : it.kind === "radiant"
                ? "#7fd3ff"
                : "#ffffff";
      ctx.fill();
      if (isHi) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], 10, 0, 2 * Math.PI);
        ctx.strokeStyle = "#e9d99a";
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.font = `${isHi ? "600 " : ""}12px system-ui, sans-serif`;
      ctx.fillStyle = isHi ? "#e9d99a" : "#aebbd0";
      ctx.fillText(it.short, p[0] + (sunI ? 13 : moon ? 11 : 8), p[1] - 6);
      V.hits.push({ key: it.key, x: p[0], y: p[1] });
    }
    // Detailed mode status (finding peak names / how many found), top left.
    if (S.peakStatus) {
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "left";
      const w = ctx.measureText(S.peakStatus).width + 16;
      ctx.fillStyle = "rgba(15,22,34,.8)";
      ctx.fillRect(8, 8, w, 24);
      ctx.fillStyle = S.peakStatus.startsWith("Finding") ? "#e9d99a" : "#c3cdd8";
      ctx.fillText(S.peakStatus, 16, 24);
    }
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(233,217,154,.95)";
    ctx.fillText(
      `${ph.name} · sun ${Math.round(S.sunAlt)}°${S.stars ? ` · stars to mag ${(S.starLm ?? 0).toFixed(1)}${S.binoc ? " (binoculars)" : ""}` : ""}`,
      10,
      H - 10,
    );
    if (S.compass) {
      ctx.font = "11px system-ui, sans-serif";
      const w = Math.min(W - 16, ctx.measureText(S.compass).width + 14);
      ctx.fillStyle = "rgba(15,22,34,.82)";
      ctx.fillRect(8, H - 44, w, 20);
      ctx.fillStyle = "#e9d99a";
      ctx.fillText(S.compass, 15, H - 30, W - 30);
    }
  }
  // Drag to look around, pinch or wheel to zoom, tap an object to highlight it.
  const pts = new Map();
  let raf = 0,
    start = null,
    moved = false,
    pinch0 = null;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", e => {
    if (e.isPrimary) pts.clear(); // a first finger down means no others are; drop any lost pointers (they caused false pinches)
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    start = { x: e.clientX, y: e.clientY, az: V.az, alt: V.alt };
    moved = false;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), fov: V.fov };
    }
  });
  canvas.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && pinch0) {
      const [a, b] = [...pts.values()];
      V.fov = Math.max(25, Math.min(120, (pinch0.fov * pinch0.d) / Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1]))));
      moved = true;
    } else if (start) {
      const dx = e.clientX - start.x,
        dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) > 4) moved = true;
      const k = V.fov / W;
      V.az = (((start.az - dx * k) % 360) + 360) % 360;
      V.alt = Math.max(-10, Math.min(90, start.alt + dy * k));
    }
    if (!raf) raf = requestAnimationFrame(() => ((raf = 0), draw())); // at most one draw per screen frame
  });
  const up = e => {
    if (pinch0 && Math.abs(V.fov / NATURAL_FOV - 1) < 0.08) ((V.fov = NATURAL_FOV), draw()); // a pinch that ends near the natural view snaps to it
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch0 = null;
    if (!moved && start && V.hits) {
      const r = canvas.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      // A peak mark within reach is picked first (tap again to hide its card); otherwise objects as before.
      const pk = (V.peakHits || []).map(p => ({ ...p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
      if (pk && pk.d < 22) {
        V.peakSel = V.peakSel === pk.id ? null : pk.id;
        draw();
      } else {
        const had = V.peakSel;
        V.peakSel = null;
        const h = V.hits.map(p => ({ ...p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
        if (h && h.d < 28) V.onPick?.(h.key);
        else if (had) draw();
      }
    }
    start = null;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("lostpointercapture", up);
  canvas.addEventListener(
    "wheel",
    e => {
      e.preventDefault();
      V.fov = Math.max(25, Math.min(120, V.fov * (e.deltaY > 0 ? 1.1 : 0.9)));
      draw();
    },
    { passive: false },
  );
  V.zoom = f => {
    const was = V.fov;
    V.fov = Math.max(25, Math.min(120, V.fov * f));
    // A step that reaches or crosses the natural view stops exactly on it (so both buttons go dark there).
    if (Math.abs(V.fov - NATURAL_FOV) < 1 || (was - NATURAL_FOV) * (V.fov - NATURAL_FOV) < 0) V.fov = NATURAL_FOV;
    draw();
  };
  V.lookAt = (az, alt) => {
    V.az = az;
    V.alt = Math.max(5, Math.min(80, alt));
    draw();
  };
  V.draw = draw;
  V.resize = () => {
    size();
    draw();
  };
  return V;
}
