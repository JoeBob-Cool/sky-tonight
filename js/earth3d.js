// 3D Earth: a globe you can spin (orthographic view on a canvas) with land outlines (Natural Earth, public domain),
// day and night shading from the Sun's true position, your location, and the ISS with its ground track.
const D2R = Math.PI / 180;
let LAND = null;
export async function loadLand() {
  if (LAND) return LAND;
  try {
    LAND = (await (await fetch("data/land.json?v=1798058932")).json()).rings;
  } catch {
    LAND = [];
  }
  return LAND;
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
export function makeGlobe(canvas, opts) {
  const V = { lon: opts.lon ?? -82, lat: opts.lat ?? 30, zoom: opts.zoom ?? 1, ...opts };
  const ctx = canvas.getContext("2d"),
    shade = document.createElement("canvas");
  let W = 0,
    H = 0,
    dpr = 1;
  const size = () => {
    dpr = window.devicePixelRatio || 1;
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
    if (!W) size();
    V.onZoom?.(V.zoom);
    const S = V.state(); // { t, home:{lat,lon}, track:[{lat,lon,ms}], now:{lat,lon}|null, sun:{lat,lon} }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#05080f";
    ctx.fillRect(0, 0, W, H);
    const R = (Math.min(W, H) / 2 - 14) * V.zoom;
    // Ocean.
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, R, 0, 2 * Math.PI);
    ctx.fillStyle = "#16365c";
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Graticule every 30°.
    ctx.strokeStyle = "rgba(160,190,230,.18)";
    ctx.lineWidth = 1;
    const gl = pts => {
      ctx.beginPath();
      let pen = false;
      for (const [lo, la] of pts) {
        const q = proj(lo, la, R, false);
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
    // Land.
    ctx.fillStyle = "#3e6b45";
    ctx.strokeStyle = "#6fa577";
    for (const ring of LAND || []) {
      if (!ring.some(([lo, la]) => proj(lo, la, R, false))) continue;
      ctx.beginPath();
      ring.forEach(([lo, la], i) => {
        const q = proj(lo, la, R, true);
        i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Night side: each pixel of a small shading image, darker where the Sun is below the horizon.
    const N = 140,
      sun = S.sun;
    shade.width = shade.height = N;
    const sx = shade.getContext("2d"),
      img = sx.createImageData(N, N),
      s0 = [Math.cos(sun.lat * D2R) * Math.cos(sun.lon * D2R), Math.cos(sun.lat * D2R) * Math.sin(sun.lon * D2R), Math.sin(sun.lat * D2R)];
    const l0 = V.lon * D2R,
      p0 = V.lat * D2R;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N) * 2 - 1,
          y = 1 - ((j + 0.5) / N) * 2,
          rho = Math.hypot(x, y);
        if (rho > 1) continue;
        const c = Math.asin(rho),
          lat = Math.asin(Math.cos(c) * Math.sin(p0) + (rho ? (y * Math.sin(c) * Math.cos(p0)) / rho : 0)),
          lon = l0 + Math.atan2(x * Math.sin(c), rho * Math.cos(p0) * Math.cos(c) - y * Math.sin(p0) * Math.sin(c));
        const d = Math.cos(lat) * Math.cos(lon) * s0[0] + Math.cos(lat) * Math.sin(lon) * s0[1] + Math.sin(lat) * s0[2];
        // d < 0 = night; soft edge across twilight (sun 0° to 18° down ≈ d 0 to −0.31).
        const a = d >= 0 ? 0 : Math.min(1, -d / 0.31) * 0.75;
        const k = (j * N + i) * 4;
        img.data[k] = 2;
        img.data[k + 1] = 4;
        img.data[k + 2] = 12;
        img.data[k + 3] = Math.round(a * 255);
      }
    sx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(shade, W / 2 - R, H / 2 - R, 2 * R, 2 * R);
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
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    start = { x: e.clientX, y: e.clientY, lon: V.lon, lat: V.lat };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: V.zoom };
    }
  });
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
    draw();
  });
  const up = e => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch0 = null;
    start = null;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener(
    "wheel",
    e => {
      e.preventDefault();
      V.zoom = Math.max(0.6, Math.min(4, V.zoom * (e.deltaY > 0 ? 0.9 : 1.1)));
      draw();
    },
    { passive: false },
  );
  V.zoomBy = f => {
    V.zoom = Math.max(0.6, Math.min(4, V.zoom / f));
    if (Math.abs(V.zoom - 1) < 0.02) V.zoom = 1;
    draw();
  };
  V.draw = draw;
  V.resize = () => {
    size();
    draw();
  };
  return V;
}
