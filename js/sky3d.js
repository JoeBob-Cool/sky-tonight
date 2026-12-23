// 3D sky: a draggable view of the dome over the selected place (stereographic projection on a canvas), with the
// real terrain skyline, the chosen objects at the chosen time, and the highlighted object's whole path.
const D2R = Math.PI / 180,
  vec = (az, alt) => [Math.cos(alt * D2R) * Math.sin(az * D2R), Math.cos(alt * D2R) * Math.cos(az * D2R), Math.sin(alt * D2R)],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export function makeView(canvas, opts) {
  const V = { az: opts.az ?? 180, alt: opts.alt ?? 35, fov: opts.fov ?? 100, ...opts };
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
  function proj(B, az, alt) {
    const v = vec(az, alt),
      d = dot(v, B.f);
    if (d < -0.2) return null;
    const k = 2 / (1 + d);
    return [W / 2 + k * dot(v, B.r) * B.scale, H / 2 - k * dot(v, B.u) * B.scale, d];
  }
  function line(B, pts, stroke, width, dash) {
    ctx.beginPath();
    let pen = false,
      prev = null;
    for (const [az, alt] of pts) {
      const p = proj(B, az, alt);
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
    const S = V.state(); // { items, hi, t, hz, sunAlt }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const B = basis(),
      night = S.sunAlt < -12;
    ctx.fillStyle = S.sunAlt > -0.8 ? "#2f4a86" : S.sunAlt > -6 ? "#1d2c55" : S.sunAlt > -12 ? "#132042" : "#070d1a";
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
    // Ground: the real skyline, filled down below the horizon.
    const hz = S.hz;
    ctx.fillStyle = ctx.strokeStyle = "#2c4a34";
    ctx.lineWidth = 1;
    const bot = Math.min(-5, Math.max(-80, V.alt - 95)); // deep enough to fill the screen, but never behind the camera
    for (let az = 0; az < 360; az += 2) {
      const h0 = hz ? Math.max(0, hz.alt[az % 360]) : 0,
        h1 = hz ? Math.max(0, hz.alt[(az + 2) % 360]) : 0;
      const q = [proj(B, az, h0), proj(B, az + 2, h1), proj(B, az + 2, bot), proj(B, az, bot)];
      if (q.some(p => !p)) continue;
      ctx.beginPath();
      q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.fill();
      ctx.stroke(); // covers hairline seams between slices
    }
    line(
      B,
      Array.from({ length: 181 }, (_, i) => [i * 2, hz ? Math.max(0, hz.alt[(i * 2) % 360]) : 0]),
      "#5f9a6c",
      1.2,
    );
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
        hi.path.map(q => [q.az, q.alt]),
        "#e9d99a",
        2,
      );
      const step = Math.max(1, Math.floor(hi.path.length / 6));
      for (let i = Math.floor(step / 2); i < hi.path.length - 1; i += step) {
        const a = proj(B, hi.path[i].az, hi.path[i].alt),
          b = proj(B, hi.path[i + 1].az, hi.path[i + 1].alt);
        if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) > W / 3) continue;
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
      ctx.arc(p[0], p[1], moon ? 8 : isHi ? 4.5 : 3, 0, 2 * Math.PI);
      ctx.fillStyle = moon ? "#e9d99a" : it.kind === "iss" ? "#c9a0ff" : "#ffffff";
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
      ctx.fillText(it.short, p[0] + (moon ? 11 : 8), p[1] - 6);
      V.hits.push({ key: it.key, x: p[0], y: p[1] });
    }
    if (!night) {
      ctx.fillStyle = "rgba(233,217,154,.9)";
      ctx.font = "12px system-ui, sans-serif";
      ctx.fillText(S.sunAlt > -0.8 ? "Sun is up at this time" : "Twilight at this time", 10, H - 10);
    }
  }
  // Drag to look around, pinch or wheel to zoom, tap an object to highlight it.
  const pts = new Map();
  let start = null,
    moved = false,
    pinch0 = null;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", e => {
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
      V.fov = Math.max(25, Math.min(150, (pinch0.fov * pinch0.d) / Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1]))));
      moved = true;
    } else if (start) {
      const dx = e.clientX - start.x,
        dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) > 4) moved = true;
      const k = V.fov / W;
      V.az = (((start.az - dx * k) % 360) + 360) % 360;
      V.alt = Math.max(-10, Math.min(90, start.alt + dy * k));
    }
    draw();
  });
  const up = e => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch0 = null;
    if (!moved && start && V.hits) {
      const r = canvas.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      const h = V.hits.map(p => ({ ...p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
      if (h && h.d < 28) V.onPick?.(h.key);
    }
    start = null;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener(
    "wheel",
    e => {
      e.preventDefault();
      V.fov = Math.max(25, Math.min(150, V.fov * (e.deltaY > 0 ? 1.1 : 0.9)));
      draw();
    },
    { passive: false },
  );
  V.zoom = f => {
    V.fov = Math.max(25, Math.min(150, V.fov * f));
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
