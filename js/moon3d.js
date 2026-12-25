// Realistic moon: NASA's LRO color map and elevation map on a sphere, lit from the Sun's true direction,
// turned to the Moon's true orientation (optical libration and position angle of its axis, Meeus ch. 53).
// Drawn with WebGL on the phone; the two maps (about 0.55 MB) download once and are then cached.
import { DAY } from "./astro.js?v=1798157233";

const RAD = Math.PI / 180,
  sin = x => Math.sin(x * RAD),
  cos = x => Math.cos(x * RAD),
  norm = x => ((x % 360) + 360) % 360;

// Moon and Sun positions (same series as astro.js, keeping ecliptic longitude, latitude and distance).
function moonPos(ms) {
  const jd = ms / DAY + 2440587.5,
    T = (jd - 2451545) / 36525;
  const L = 218.3164477 + 481267.88123421 * T,
    D = 297.8501921 + 445267.1114034 * T,
    S = 357.5291092 + 35999.0502909 * T,
    A = 134.9633964 + 477198.8675055 * T,
    F = 93.272095 + 483202.0175233 * T;
  const lon =
    L +
    6.288774 * sin(A) +
    1.274027 * sin(2 * D - A) +
    0.658314 * sin(2 * D) +
    0.213618 * sin(2 * A) -
    0.185116 * sin(S) -
    0.114332 * sin(2 * F) +
    0.058793 * sin(2 * D - 2 * A) +
    0.057066 * sin(2 * D - S - A) +
    0.053322 * sin(2 * D + A) +
    0.045758 * sin(2 * D - S) -
    0.040923 * sin(S - A) -
    0.03472 * sin(D) -
    0.030383 * sin(S + A) +
    0.015327 * sin(2 * D - 2 * F) -
    0.012528 * sin(A + 2 * F) +
    0.01098 * sin(A - 2 * F) +
    0.010675 * sin(4 * D - A) +
    0.010034 * sin(3 * A) +
    0.008548 * sin(4 * D - 2 * A);
  const lat =
    5.128122 * sin(F) +
    0.280602 * sin(A + F) +
    0.277693 * sin(A - F) +
    0.173237 * sin(2 * D - F) +
    0.055413 * sin(2 * D - A + F) +
    0.046271 * sin(2 * D - A - F) +
    0.032573 * sin(2 * D + F) +
    0.017198 * sin(2 * A + F);
  const km = 385000.56 - 20905.355 * cos(A) - 3699.111 * cos(2 * D - A) - 2955.968 * cos(2 * D) - 569.925 * cos(2 * A);
  return { T, lon: norm(lon), lat, km, F: norm(F), e: 23.4393 - 0.013 * T };
}
function sunLon(T) {
  const M = 357.52911 + 35999.05029 * T,
    C = (1.914602 - 0.004817 * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  return norm(280.46646 + 36000.76983 * T + C - 0.00569);
}
const toEq = (lon, lat, e) => ({
  ra: Math.atan2(sin(lon) * cos(e) - Math.tan(lat * RAD) * sin(e), cos(lon)) / RAD,
  dec: Math.asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon)) / RAD,
});

// Everything the picture needs for one moment.
export function moonGeometry(ms) {
  const m = moonPos(ms),
    ls = sunLon(m.T),
    mq = toEq(m.lon, m.lat, m.e),
    sq = toEq(ls, 0, m.e);
  // Optical libration and position angle of the axis (Meeus 53.1–53.2, without the small physical libration).
  const I = 1.54242,
    Om = 125.0445479 - 1934.1362891 * m.T,
    W = m.lon - Om;
  const Aang = Math.atan2(sin(W) * cos(m.lat) * cos(I) - sin(m.lat) * sin(I), cos(W) * cos(m.lat)) / RAD;
  const libL = ((((Aang - m.F) % 360) + 540) % 360) - 180,
    libB = Math.asin(-sin(W) * cos(m.lat) * sin(I) - sin(m.lat) * cos(I)) / RAD;
  const X = sin(I) * sin(Om),
    Y = sin(I) * cos(Om) * cos(m.e) - cos(I) * sin(m.e),
    w = Math.atan2(X, Y) / RAD;
  const P = Math.asin((Math.sqrt(X * X + Y * Y) * cos(mq.ra - w)) / cos(libB)) / RAD;
  // Phase angle and position angle of the bright limb (Meeus 48.2–48.5).
  const psi = Math.acos(sin(sq.dec) * sin(mq.dec) + cos(sq.dec) * cos(mq.dec) * cos(sq.ra - mq.ra)) / RAD,
    R = 149597870.7;
  const phase = Math.atan2(R * sin(psi), m.km - R * cos(psi)) / RAD;
  const chi =
    Math.atan2(cos(sq.dec) * sin(sq.ra - mq.ra), sin(sq.dec) * cos(mq.dec) - cos(sq.dec) * sin(mq.dec) * cos(sq.ra - mq.ra)) / RAD;
  return { libL, libB, P, phase, chi, lit: (1 + cos(phase)) / 2, km: m.km };
}

const VS = "attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0.0, 1.0); }";
const FS = `precision highp float;
varying vec2 v; uniform sampler2D col, hgt; uniform vec3 sunB, viewB; uniform float rotP, libB, libL, hasH;
const float PI = 3.14159265;
void main(){
  vec2 q = v * 1.02; float r2 = dot(q, q); if (r2 > 1.0) { gl_FragColor = vec4(0.0); return; }
  vec3 n = vec3(q, sqrt(1.0 - r2));
  // view frame -> frame A (pole in the y-z plane) -> frame B (pole = +y)
  float c = cos(-rotP), s = sin(-rotP); vec3 a = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
  float cb = cos(-libB), sb = sin(-libB); vec3 b = vec3(a.x, cb * a.y - sb * a.z, sb * a.y + cb * a.z);
  float lon = atan(b.x, b.z) + libL, lat = asin(clamp(b.y, -1.0, 1.0));
  vec2 uv = vec2(fract(0.5 + lon / (2.0 * PI)), 0.5 - lat / PI);
  vec3 nb = b;
  if (hasH > 0.5) {  // crater relief from the elevation map
    float du = 1.0 / 1024.0, dv = 1.0 / 512.0;
    float hE = texture2D(hgt, uv + vec2(du, 0.0)).r, hW = texture2D(hgt, uv - vec2(du, 0.0)).r, hN = texture2D(hgt, uv - vec2(0.0, dv)).r, hS = texture2D(hgt, uv + vec2(0.0, dv)).r;
    float lb = atan(b.x, b.z); vec3 e = vec3(cos(lb), 0.0, -sin(lb)), t = vec3(-sin(lat) * sin(lb), cos(lat), -sin(lat) * cos(lb));
    nb = normalize(b - 2.2 * smoothstep(0.0, 0.35, n.z) * ((hE - hW) * e + (hN - hS) * t));
  }
  float mu0 = dot(nb, sunB), mu = max(dot(nb, viewB), 0.05);
  float lit = mu0 > 0.0 ? 2.0 * mu0 / (mu0 + mu) : 0.0;           // Lommel-Seeliger: how the real Moon reflects light
  float edge = smoothstep(-0.02, 0.06, dot(b, sunB));              // soft terminator
  vec3 albedo = texture2D(col, uv).rgb;
  vec3 colr = albedo * (lit * edge * 1.05 + 0.025);                // + faint earthshine on the dark side
  float limb = smoothstep(1.0, 0.985, sqrt(r2));                    // anti-aliased edge
  gl_FragColor = vec4(colr * limb, limb);
}`;

const img = src =>
  new Promise((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => bad(new Error("no " + src));
    i.src = src;
  });
const ST = { gl: null };
async function setup(canvas, base) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: true });
  if (!gl) throw new Error("WebGL unavailable");
  const sh = (t, src) => {
    const s = gl.createShader(t);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  gl.useProgram(pr);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = (unit, image) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  };
  const [c, h] = await Promise.allSettled([img(base + "assets/moon-color.jpg"), img(base + "assets/moon-height.jpg")]);
  if (c.status !== "fulfilled") throw new Error("moon map missing");
  tex(0, c.value);
  if (h.status === "fulfilled") tex(1, h.value);
  const U = n => gl.getUniformLocation(pr, n);
  gl.uniform1i(U("col"), 0);
  gl.uniform1i(U("hgt"), 1);
  gl.uniform1f(U("hasH"), h.status === "fulfilled" ? 1 : 0);
  return { gl, U };
}
// Draws the Moon for time ms into canvas at px pixels square. One GL setup per canvas, kept in ST.
async function render(canvas, ms, px, st, base, after) {
  if (canvas.width !== px) canvas.width = canvas.height = px;
  if (!st.ctx || st.canvas !== canvas) {
    st.canvas = canvas;
    st.ctx = await setup(canvas, base);
  }
  const { gl, U } = st.ctx,
    g = moonGeometry(ms);
  // Sun direction in the view frame (x right, y up = celestial north, z toward you; east is left as seen in the sky).
  const s = [-sin(g.chi) * sin(g.phase), cos(g.chi) * sin(g.phase), cos(g.phase)];
  const rot = vct => {
    const c = Math.cos(-g.P * RAD),
      si = Math.sin(-g.P * RAD),
      a = [c * vct[0] - si * vct[1], si * vct[0] + c * vct[1], vct[2]];
    const cb = Math.cos(-g.libB * RAD),
      sb = Math.sin(-g.libB * RAD);
    return [a[0], cb * a[1] - sb * a[2], sb * a[1] + cb * a[2]];
  };
  gl.viewport(0, 0, px, px);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform3fv(U("sunB"), rot(s));
  gl.uniform3fv(U("viewB"), rot([0, 0, 1]));
  gl.uniform1f(U("rotP"), g.P * RAD);
  gl.uniform1f(U("libB"), g.libB * RAD);
  gl.uniform1f(U("libL"), g.libL * RAD);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  if (after) after(); // runs in the same task as the draw, before the picture can be cleared
}
// Draws the Moon for time ms into canvas. Resolves true when drawn, false if this phone can't (the caller keeps the simple moon).
export async function drawMoon(canvas, ms, base = "") {
  try {
    const px = Math.round(
      canvas.clientWidth * Math.min(4, (window.devicePixelRatio || 1) * (parseFloat(document.documentElement.style.zoom) || 1)),
    );
    if (!px) return false;
    await render(canvas, ms, px, ST, base);
    return true;
  } catch (e) {
    console.warn("Realistic moon unavailable:", e.message);
    ST.ctx = null;
    return false;
  }
}
// Event moons: drawn by one shared offscreen renderer, then copied into a plain 2D canvas, so opening many events never
// creates many WebGL contexts. The moon maps are the same files the Now panel already loaded (browser-cached).
const OFF = { ctx: null, canvas: null, q: Promise.resolve() };
let offCanvas = null;
export function drawMoonCopy(target, ms) {
  // One at a time: the offscreen renderer is shared, so draws must not interleave.
  const job = OFF.q.then(async () => {
    try {
      const px = Math.round(
        (target.clientWidth || 96) * Math.min(4, (window.devicePixelRatio || 1) * (parseFloat(document.documentElement.style.zoom) || 1)),
      );
      offCanvas ??= document.createElement("canvas");
      await render(offCanvas, ms, px, OFF, "", () => {
        target.width = target.height = px;
        const c2 = target.getContext("2d");
        c2.clearRect(0, 0, px, px);
        c2.drawImage(offCanvas, 0, 0);
      });
      return true;
    } catch (e) {
      console.warn("Event moon unavailable:", e.message);
      OFF.ctx = null;
      return false;
    }
  });
  OFF.q = job.then(
    () => {},
    () => {},
  );
  return job;
}
