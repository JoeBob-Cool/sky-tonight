// 3D Earth: a globe you can spin (orthographic view on a canvas) with land outlines (Natural Earth, public domain),
// day and night shading from the Sun's true position, your location, and the ISS with its ground track.
const D2R = Math.PI / 180;
let LAND = null;
let MASK = null; // land/water lookup on a 2048×1024 longitude–latitude grid (about 20 km per pixel, sharp enough for big screens)
export async function loadLand() {
  if (LAND) return LAND;
  try {
    LAND = (await (await fetch("data/land.json?v=1798157233")).json()).rings;
  } catch {
    LAND = [];
  }
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  for (const ring of LAND) {
    g.beginPath();
    ring.forEach(([lo, la], i) => {
      const x = ((lo + 180) / 360) * 2048,
        y = ((90 - la) / 180) * 1024;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.closePath();
    g.fill();
  }
  const d = g.getImageData(0, 0, 2048, 1024).data;
  MASK = new Uint8Array(2048 * 1024);
  for (let i = 0; i < MASK.length; i++) MASK[i] = d[i * 4] > 127 ? 1 : 0;
  return LAND;
}
// Detailed Earth pictures (all NASA, public domain), built by the Imagery job on GitHub:
// Blue Marble for the current month (2048×1024), Black Marble night lights, and yesterday's clouds (1024×512).
export const TEX = { day: null, lights: null, clouds: null, cloudsDate: "", month: 0 };
const pix = (url, grey) =>
  new Promise(res => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      const c = document.createElement("canvas");
      c.width = im.width;
      c.height = im.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let out = d;
      if (grey) {
        out = new Uint8Array(c.width * c.height);
        for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
      }
      res({ w: c.width, h: c.height, d: out });
    };
    im.onerror = () => res(null);
    im.src = url;
  });
export async function loadTextures(want, ms) {
  const m = new Date(ms).getMonth() + 1,
    jobs = [];
  if (want.day && (!TEX.day || TEX.month !== m))
    // This month's picture when the Imagery job has made it, otherwise the year-round Blue Marble.
    jobs.push(
      pix(`data/earth/day-${String(m).padStart(2, "0")}.jpg?v=1798157233`)
        .then(t => t ?? pix("data/earth/day.jpg?v=1798157233"))
        .then(t => ((TEX.day = t), (TEX.month = m))),
    );
  if (want.lights && !TEX.lights) jobs.push(pix("data/earth/lights.jpg?v=1798157233", true).then(t => (TEX.lights = t)));
  if (want.clouds && !TEX.clouds) {
    jobs.push(pix("data/earth/clouds.jpg?v=" + Math.floor(Date.now() / 36e5), true).then(t => (TEX.clouds = t)));
    jobs.push(
      fetch("data/earth/clouds.json?v=" + Math.floor(Date.now() / 36e5))
        .then(r => r.json())
        .then(j => (TEX.cloudsDate = j.date))
        .catch(() => {}),
    );
  }
  await Promise.all(jobs);
  return jobs.length > 0;
}
// Where the Sun is straight overhead (subsolar point) at time ms.
export function subsolar(ms) {
  const A = globalThis.Astronomy,
    t = A.MakeTime(new Date(ms)),
    eq = A.Equator("Sun", t, new A.Observer(0, 0, 0), true, true); // of date, to match sidereal time
  const gst = A.SiderealTime(t); // hours
  let lon = (eq.ra - gst) * 15;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { lat: eq.dec, lon };
}
// A J2000 direction (Astronomy Vector) turned into Earth-fixed coordinates at time ms
// (precession and nutation to the date, then Earth's rotation by Greenwich apparent sidereal time).
export function eqjToEcef(vec, ms) {
  const A = globalThis.Astronomy,
    t = A.MakeTime(new Date(ms)),
    v = A.RotateVector(A.Rotation_EQJ_EQD(t), new A.Vector(vec.x, vec.y, vec.z, t)),
    th = A.SiderealTime(t) * 15 * D2R,
    n = Math.hypot(v.x, v.y, v.z);
  return [(v.x * Math.cos(th) + v.y * Math.sin(th)) / n, (-v.x * Math.sin(th) + v.y * Math.cos(th)) / n, v.z / n];
}
export function makeGlobe(canvas, opts) {
  const V = { lon: opts.lon ?? -82, lat: opts.lat ?? 30, zoom: opts.zoom ?? 1, ...opts };
  const ctx = canvas.getContext("2d"),
    shade = document.createElement("canvas");
  let W = 0,
    H = 0,
    dpr = 1;
  const size = () => {
    dpr = (window.devicePixelRatio || 1) * (parseFloat(document.documentElement.style.zoom) || 1); // the page may be CSS-zoomed (big touch screens): count that too, or the picture is stretched and blurry
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  };
  // Orthographic projection; points on the far side are pulled to the edge so filled shapes stay closed.
  function proj(lon, lat, R, clamp) {
    const l0 = V.lon * D2R,
      p0 = V.lat * D2R,
      l = lon * D2R,
      p = lat * D2R;
    const cosc = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l - l0);
    let x = Math.cos(p) * Math.sin(l - l0),
      y = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l - l0);
    if (cosc < 0) {
      if (!clamp) return null;
      const n = Math.hypot(x, y) || 1;
      x /= n;
      y /= n;
    }
    return [W / 2 + x * R, H / 2 - y * R, cosc];
  }
  function draw() {
    const t0 = performance.now();
    drawNow();
    const dt = performance.now() - t0;
    const st = V.state();
    if (V.moving) {
      V.msMove = (V.msMove ?? dt) * 0.6 + dt * 0.4;
      if (V.msMove > 45) V.slow = true;
    } else {
      V.msStill = dt;
      if (V.wasSharp) {
        // A sharp still view that took too long: back to the plain globe for good (unless the person chose sharp).
        if (st.sharpAuto && dt > 220) {
          V.sharpOff = true;
          drawNow();
        }
      } else {
        if (dt > 90) V.slow = true;
        // Sharp globe left at its default starts plain, then upgrades once if this device could draw it in time:
        // the shading cost grows with the pixel count, so the plain view's timing predicts the sharp one.
        const predicted = dt - (V.loopMs ?? 0) + (V.loopMs ?? 0) * ((V.sharpN ?? 0) / (V.loopN || 1)) ** 2;
        if (st.sharp && st.sharpAuto && !V.sharpOk && !V.sharpOff && predicted < 220) {
          V.sharpOk = true;
          setTimeout(() => !V.moving && draw(), 0);
        }
      }
    }
  }
  function drawNow() {
    if (!W) size();
    if (W < 40 || H < 40) return; // hidden or not laid out yet: nothing to draw
    V.onZoom?.(V.zoom);
    const S = V.state(); // { t, home:{lat,lon}, track:[{lat,lon,ms}], now:{lat,lon}|null, sun:{lat,lon} }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#05080f";
    ctx.fillRect(0, 0, W, H);
    const R = (Math.min(W, H) / 2 - 14) * V.zoom;
    // Preview while dragging on a slow device: just the shaded globe (no background stars, guide lines or coastline
    // lines) so it keeps up with your finger; everything comes back the moment you let go.
    const preview = V.moving && V.slow;
    // Background sky: true directions of the stars, Sun, Moon and chosen objects as seen from a camera
    // 2.6 Earth radii out, looking at the globe (so Earth covers about 46° of the view). Drawn first;
    // the globe hides whatever is behind it.
    if (S.sky && !preview) {
      const l0 = V.lon * D2R,
        p0 = V.lat * D2R,
        f = [-Math.cos(p0) * Math.cos(l0), -Math.cos(p0) * Math.sin(l0), -Math.sin(p0)],
        e = [-Math.sin(l0), Math.cos(l0), 0],
        n = [-Math.sin(p0) * Math.cos(l0), -Math.sin(p0) * Math.sin(l0), Math.cos(p0)],
        K = R / Math.tan(Math.asin(1 / 2.58));
      // Faint guide lines first: the Milky Way band, the Sun's yearly path and the Moon's monthly path.
      const scr = d => {
        const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
        if (z <= 0.05) return null;
        return [W / 2 + ((d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / z) * K, H / 2 - ((d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / z) * K];
      };
      for (const L of S.lines || []) {
        ctx.beginPath();
        let pen = false,
          prev = null;
        for (const d of L.pts) {
          const q = scr(d);
          if (!q || (prev && Math.hypot(q[0] - prev[0], q[1] - prev[1]) > W)) {
            pen = false;
            prev = q;
            continue;
          }
          pen ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
          pen = true;
          prev = q;
        }
        ctx.strokeStyle = L.col;
        ctx.lineWidth = L.w;
        ctx.setLineDash(L.dash || []);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.textAlign = "left";
      for (const o of S.sky) {
        const d = o.d,
          z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
        if (z <= 0.05) continue;
        const x = W / 2 + ((d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / z) * K,
          y = H / 2 - ((d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / z) * K;
        if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
        ctx.beginPath();
        ctx.arc(x, y, o.r, 0, 2 * Math.PI);
        ctx.fillStyle = o.col;
        ctx.fill();
        if (o.label) {
          ctx.font = `${o.big ? "600 " : ""}11px system-ui, sans-serif`;
          ctx.fillStyle = o.big ? o.col : "rgba(180,195,220,.75)";
          ctx.fillText(o.label, x + o.r + 3, y - 3);
        }
      }
    }
    // Globe surface, pixel by pixel: land or water from the mask, darkened on the night side
    // (soft edge across twilight, sun 0° to 18° down). Doing it per pixel avoids polygons that wrap the
    // far side of the globe filling the whole disc.
    // Full detail when still; a quarter of the pixels while you're dragging (sharpens again on release).
    const day = S.tex?.day ?? null,
      lights = S.tex?.lights ?? null,
      clouds = S.tex?.clouds ?? null;
    // Pictures need more pixels to look sharp: up to 720 across when still (zoomed in), half while dragging.
    // "Sharp globe" (big screens): one shaded pixel per screen pixel, up to 1600 across, half while dragging.
    // Sharp globe left on by default turns itself off on a device too slow for it (a still redraw over 220 ms); one the
    // person switched on stays on. While moving, a slow device draws fewer pixels; every still view is full detail.
    const sharp = S.sharp && (!S.sharpAuto || (V.sharpOk && !V.sharpOff)),
      mv = V.moving ? ((V.msMove ?? 0) > 50 ? 0.3 : 0.5) : 1;
    V.wasSharp = sharp && !V.moving;
    const N = sharp
        ? Math.max(64, Math.round(Math.min(1600, 2 * R * Math.min(2, dpr)) * mv))
        : Math.max(64, Math.round(Math.min(day ? 720 : 420, 2 * R * (day ? Math.min(2, dpr) : 1)) * mv)),
      sun = S.sun;
    shade.width = shade.height = N;
    const tLoop = performance.now();
    V.sharpN = Math.max(64, Math.round(Math.min(1600, 2 * R * Math.min(2, dpr)))); // size a sharp view would need
    const sx = shade.getContext("2d"),
      img = sx.createImageData(N, N),
      s0 = [Math.cos(sun.lat * D2R) * Math.cos(sun.lon * D2R), Math.cos(sun.lat * D2R) * Math.sin(sun.lon * D2R), Math.sin(sun.lat * D2R)];
    const l0 = V.lon * D2R,
      p0 = V.lat * D2R,
      sp0 = Math.sin(p0),
      cp0 = Math.cos(p0);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N) * 2 - 1,
          y = 1 - ((j + 0.5) / N) * 2,
          rho = Math.hypot(x, y);
        if (rho > 1) continue;
        const c = Math.asin(rho),
          sc = Math.sin(c),
          cc = Math.cos(c),
          lat = Math.asin(cc * sp0 + (rho ? (y * sc * cp0) / rho : 0)),
          lon = l0 + Math.atan2(x * sc, rho * cp0 * cc - y * sp0 * sc);
        let lonD = ((((lon / D2R + 180) % 360) + 360) % 360) - 180;
        const mx = Math.min(2047, Math.floor(((lonD + 180) / 360) * 2048)),
          my = Math.min(1023, Math.max(0, Math.floor(((90 - lat / D2R) / 180) * 1024))),
          land = MASK ? MASK[my * 2048 + mx] : 0;
        const d = Math.cos(lat) * Math.cos(lon) * s0[0] + Math.cos(lat) * Math.sin(lon) * s0[1] + Math.sin(lat) * s0[2];
        const night = d >= 0 ? 0 : Math.min(1, -d / 0.31),
          f = 1 - 0.78 * night,
          limb = 0.75 + 0.25 * cc; // slightly darker toward the edge, for depth
        const k = (j * N + i) * 4;
        if (day) {
          // Satellite picture: daylight from the Sun's height (soft through twilight), city lights on the night side,
          // clouds white by day and faint grey by night (dimming the lights under them).
          const u = (lonD + 180) / 360,
            v = (90 - lat / D2R) / 180;
          const ti = (Math.min(day.h - 1, Math.floor(v * day.h)) * day.w + Math.min(day.w - 1, Math.floor(u * day.w))) * 4;
          let cl = clouds
            ? clouds.d[Math.min(clouds.h - 1, Math.floor(v * clouds.h)) * clouds.w + Math.min(clouds.w - 1, Math.floor(u * clouds.w))] / 255
            : 0;
          // Ice and snow look like cloud to the satellite: don't stack clouds on ground that's already white.
          if (cl) cl *= Math.max(0, Math.min(1, 1 - (Math.min(day.d[ti], day.d[ti + 1], day.d[ti + 2]) - 150) / 50));
          const lit = d > 0 ? 0.35 + 0.65 * Math.sqrt(d) : Math.max(0, 0.35 * (1 + d / 0.1)), // 0.1 ≈ 6° below
            dark = Math.min(1, night * 1.2);
          let r = day.d[ti] * lit,
            g = day.d[ti + 1] * lit,
            b = day.d[ti + 2] * lit;
          r += (255 * lit - r) * cl * 0.85;
          g += (255 * lit - g) * cl * 0.85;
          b += (255 * lit - b) * cl * 0.85;
          r += 18 * cl * dark;
          g += 20 * cl * dark;
          b += 26 * cl * dark;
          if (lights && dark > 0) {
            const L =
              (lights.d[Math.min(lights.h - 1, Math.floor(v * lights.h)) * lights.w + Math.min(lights.w - 1, Math.floor(u * lights.w))] /
                255) *
              dark *
              (1 - 0.7 * cl);
            r += 255 * L;
            g += 205 * L;
            b += 120 * L;
          }
          img.data[k] = r * limb;
          img.data[k + 1] = g * limb;
          img.data[k + 2] = b * limb;
        } else {
          img.data[k] = (land ? 62 : 22) * f * limb;
          img.data[k + 1] = (land ? 107 : 54) * f * limb;
          img.data[k + 2] = (land ? 69 : 92) * f * limb;
        }
        img.data[k + 3] = 255;
      }
    sx.putImageData(img, 0, 0);
    V.loopMs = performance.now() - tLoop;
    V.loopN = N;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(shade, W / 2 - R, H / 2 - R, 2 * R, 2 * R);
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, R, 0, 2 * Math.PI);
    ctx.clip();
    // Graticule every 30°, and coastlines as lines (only the near side is drawn).
    ctx.strokeStyle = "rgba(160,190,230,.18)";
    ctx.lineWidth = 1;
    const gl = pts => {
      ctx.beginPath();
      let pen = false;
      for (const [lo, la] of pts) {
        const q = isNaN(la) ? null : proj(lo, la, R, false);
        if (!q) {
          pen = false;
          continue;
        }
        pen ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
        pen = true;
      }
      ctx.stroke();
    };
    for (let la = -60; la <= 60; la += 30) gl(Array.from({ length: 73 }, (_, i) => [-180 + i * 5, la]));
    for (let lo = -180; lo < 180; lo += 30) gl(Array.from({ length: 37 }, (_, i) => [lo, -90 + i * 5]));
    ctx.strokeStyle = "rgba(140,200,150,.55)";
    if (!day && !preview)
      for (const ring of LAND || []) gl(ring.map(([lo, la]) => (Math.abs(lo) >= 179.9 || la <= -89.9 ? [lo, NaN] : [lo, la]))); // break at the map's seam edges
    // ISS ground track (next orbit and a half) and its position at the chosen time.
    if (S.track?.length) {
      ctx.strokeStyle = "#c9a0ff";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      gl(S.track.map(p => [p.lon, p.lat]));
      ctx.setLineDash([]);
    }
    ctx.restore();
    // Rim.
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, R, 0, 2 * Math.PI);
    ctx.strokeStyle = "rgba(140,180,230,.5)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Your spot.
    const h = proj(S.home.lon, S.home.lat, R, false);
    if (h) {
      ctx.beginPath();
      ctx.arc(h[0], h[1], 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = "#e08a72";
      ctx.fill();
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillStyle = "#f0b4a2";
      ctx.fillText("You", h[0] + 7, h[1] - 6);
    }
    if (S.now) {
      const q = proj(S.now.lon, S.now.lat, R, false);
      if (q) {
        ctx.beginPath();
        ctx.arc(q[0], q[1], 5, 0, 2 * Math.PI);
        ctx.fillStyle = "#c9a0ff";
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.font = "600 12px system-ui, sans-serif";
        ctx.fillStyle = "#dcc6ff";
        ctx.fillText("ISS", q[0] + 8, q[1] - 6);
      }
    }
  }
  // Drag to spin, pinch or wheel to zoom.
  const pts = new Map();
  let start = null,
    pinch0 = null;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", e => {
    if (e.isPrimary) pts.clear(); // a first finger down means no others are; drop any lost pointers (they caused false pinches)
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    start = { x: e.clientX, y: e.clientY, lon: V.lon, lat: V.lat };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: V.zoom };
    }
  });
  let raf = 0,
    still = 0;
  const redraw = () => {
    V.moving = true;
    clearTimeout(still);
    still = setTimeout(() => ((V.moving = false), draw()), 160);
    if (!raf) raf = requestAnimationFrame(() => ((raf = 0), draw()));
  };
  canvas.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && pinch0) {
      const [a, b] = [...pts.values()];
      V.zoom = Math.max(0.6, Math.min(4, (pinch0.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / Math.max(10, pinch0.d)));
    } else if (start) {
      const k = 180 / (Math.min(W, H) * V.zoom);
      V.lon = ((((start.lon - (e.clientX - start.x) * k + 180) % 360) + 360) % 360) - 180;
      V.lat = Math.max(-85, Math.min(85, start.lat + (e.clientY - start.y) * k));
    }
    redraw();
  });
  const up = e => {
    if (pinch0 && Math.abs(V.zoom - 1) < 0.08) ((V.zoom = 1), draw()); // pinch ending near the default size snaps to it
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch0 = null;
    start = null;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("lostpointercapture", up);
  canvas.addEventListener(
    "wheel",
    e => {
      e.preventDefault();
      V.zoom = Math.max(0.6, Math.min(4, V.zoom * (e.deltaY > 0 ? 0.9 : 1.1)));
      redraw();
    },
    { passive: false },
  );
  V.zoomBy = f => {
    const was = V.zoom;
    V.zoom = Math.max(0.6, Math.min(4, V.zoom / f));
    if (Math.abs(V.zoom - 1) < 0.02 || (was - 1) * (V.zoom - 1) < 0) V.zoom = 1; // stop exactly on the default size
    draw();
  };
  // Redraws asked for in quick succession (the time slider) are treated like dragging: one per screen frame, lighter
  // while it keeps moving, full detail as soon as it stops.
  let lastExt = 0;
  V.draw = () => {
    const now = performance.now();
    if (now - lastExt < 150) redraw();
    else draw();
    lastExt = now;
  };
  V.resize = () => {
    size();
    draw();
  };
  return V;
}
