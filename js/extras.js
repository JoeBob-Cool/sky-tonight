// Display extras.
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const R = (a, b) => a + Math.random() * (b - a);
const COLS = ["#ff4d6d", "#ffb347", "#ffe156", "#5ee27a", "#4fc3ff", "#a77bff"];
let on = false,
  taps = [],
  anims = [],
  P = [],
  raf = 0,
  crits = [],
  craf = 0,
  tmr = null,
  cv = null,
  layer = null,
  offBtn = null,
  tagged = [];

// ---------- creatures (each app icon redrawn as an animal in its own colours and style) ----------
const star = (x, y, s, c) =>
  `<path d="M${x} ${y - 2 * s}l${0.6 * s} ${1.4 * s} ${1.4 * s} ${0.6 * s}-${1.4 * s} ${0.6 * s}-${0.6 * s} ${1.4 * s}-${0.6 * s}-${1.4 * s}-${1.4 * s}-${0.6 * s} ${1.4 * s}-${0.6 * s}z" fill="${c}"/>`;
const SK = {
  pin: {
    o: 1,
    m: (x, y) =>
      `<path d="M${x} ${y + 5}c0 0-4.6-4-4.6-7.2a4.6 4.6 0 1 1 9.2 0c0 3.2-4.6 7.2-4.6 7.2z" fill="#1b2633" stroke="#fff" stroke-width="1.5"/><circle cx="${x}" cy="${y - 2.2}" r="1.7" fill="none" stroke="#fff" stroke-width="1.3"/>`,
  },
  eye: {
    o: 1,
    m: (x, y) =>
      `<path d="M${x - 6} ${y}s2.4-3.8 6-3.8 6 3.8 6 3.8-2.4 3.8-6 3.8-6-3.8-6-3.8z" fill="#1b2633" stroke="#fff" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="1.7" fill="#fff"/>`,
  },
  ref: {
    o: 1,
    m: (x, y) =>
      `<circle cx="${x}" cy="${y}" r="6" fill="#1b2633"/><path d="M${x + 4.5} ${y}a4.5 4.5 0 1 1-1.35-3.2M${x + 4.5} ${y - 5}v2.6h-2.6" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>`,
  },
  aur: {
    f: "#3FD3C9",
    s: "#22a89f",
    a: "#5BF2A2",
    m: (x, y) =>
      `<path d="M${x - 7} ${y + 3}C${x - 6} ${y - 2} ${x - 4} ${y} ${x - 3} ${y - 5}C${x - 1.5} ${y - 1} ${x} ${y - 2} ${x + 1} ${y - 6}C${x + 2.5} ${y - 1} ${x + 4} ${y - 2} ${x + 5} ${y - 4}C${x + 6} ${y} ${x + 7} ${y + 1} ${x + 7} ${y + 3}Z" fill="#5BF2A2"/><path d="M0 39.5h48" stroke="#E9D99A" stroke-width="1.8"/>`,
  },
  mw: {
    f: "#7F77DD",
    s: "#5a52b8",
    a: "#a99cf0",
    op: 0.8,
    m: (x, y) =>
      `<ellipse cx="${x}" cy="${y}" rx="6" ry="2.8" transform="rotate(-25 ${x} ${y})" fill="#C9B8FF" opacity=".75"/><circle cx="${x}" cy="${y}" r="2.3" fill="#FFF4C2"/>${star(4, 6, 0.8, "#E9D99A")}${star(44, 34, 0.7, "#E9D99A")}`,
  },
  wx: {
    f: "#dfe7f1",
    s: "#aab8c8",
    a: "#c3cdd8",
    m: (x, y) =>
      `<circle cx="${x}" cy="${y}" r="3.4" fill="#ffc857"/><path d="M${x} ${y - 6.2}v1.6M${x - 6.2} ${y}h1.6M${x + 4.6} ${y}h1.6M${x - 4.4} ${y - 4.4}l1.1 1.1M${x + 4.4} ${y - 4.4}l-1.1 1.1" stroke="#ffc857" stroke-width="1.4" stroke-linecap="round"/>`,
  },
  ds: {
    f: "#c9a0ff",
    s: "#9d6fe0",
    a: "#e9d99a",
    m: (x, y) =>
      `<ellipse cx="${x}" cy="${y}" rx="12" ry="3.2" transform="rotate(-14 ${x} ${y})" fill="none" stroke="#e9d99a" stroke-width="1.6"/>${star(5, 5, 1, "#e9d99a")}${star(44, 35, 0.8, "#e9d99a")}`,
  },
};
const ink = (S, a, b) => (S.o ? a : b);
const A = {
  duck: {
    body: "M6.5 24.5 L1 18.5 L9 21.5Z M19 16.5 A13 8.5 0 1 1 18.99 16.5Z M32 7 A6 6 0 1 1 31.99 7Z",
    acc: "M11.5 24.5 Q18.5 19.5 26.5 23.5 Q19.5 28.5 11.5 24.5Z",
    xtra: S =>
      `<path d="M37.4 11.6 L44 13.4 L37.6 15.4Z" fill="${ink(S, "none", "#f0a030")}" stroke="${ink(S, "#fff", "none")}" stroke-width="1.5" stroke-linejoin="round"/><path d="M16 33.2 v3.3 h3.2 M23 33.4 v3.3 h3.2" stroke="${ink(S, "#fff", "#f0a030")}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`,
    eyes: [[33.6, 11.4]],
    m: [18, 25],
  },
  shark: {
    body: "M5 21.5 Q13 15.2 26 14.2 Q38 13.6 47 19 Q44.5 21.4 40.5 22.8 Q34 25.6 26 26.2 Q14 27 5 21.5Z M5.5 21.5 Q2.5 15 0.5 8 Q4.5 14 8.5 19.4Z M5.5 21.8 Q3 26.5 1.5 30.5 Q5.5 27 8.6 23.2Z",
    acc: "M19.5 14.7 Q22.5 9 28.5 2.8 Q27.4 9 30.5 14.2Z M24.5 25.8 Q21 30.5 16.5 33.5 Q24 31.2 30 26.2Z M10.5 18 L12.5 14.8 L14.2 17.4Z",
    xtra: S =>
      `<path d="M33.6 17.6v4.6M35.6 17.2v5M37.6 17v5M38.5 23.6 Q41 24.6 43.4 22.6" stroke="${ink(S, "#fff", S.s)}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`,
    eyes: [[40.6, 18.4]],
    m: [18, 20.5],
  },
  squid: {
    arms: "M18.5 25.5 Q16.5 30.5 15.5 35 M21 26.3 Q20.2 31 19.8 36 M24 26.6 Q24 31.5 24 36.5 M27 26.3 Q27.8 31 28.2 36 M29.5 25.5 Q31.5 30.5 32.5 35",
    tent: "M20 26 Q14 32.5 9.5 36.5 Q7 39.2 10 39.5 Q11.5 39 10.8 37.6 M28 26 Q34 32.5 38.5 36.5 Q41 39.2 38 39.5 Q36.5 39 37.2 37.6",
    body: "M24 1.5 Q31.5 8 31.5 17 L31.5 22 Q31.5 26 24 26.8 Q16.5 26 16.5 22 L16.5 17 Q16.5 8 24 1.5Z",
    acc: "M24 1.6 L33.5 7.5 L31.2 12Z M24 1.6 L14.5 7.5 L16.8 12Z",
    xtra: S => `<path d="M17 20.5 Q24 22.8 31 20.5" stroke="${ink(S, "#fff", S.s)}" stroke-width="1.1" fill="none"/>`,
    eyes: [
      [20.5, 23.4],
      [27.5, 23.4],
    ],
    m: [24, 12.5],
  },
  liz: {
    tail: "M12 25.5 Q4.5 26.5 2.5 22.5 Q1 18.5 4.5 17.5",
    legs: "M17 26.5 L15 32 L12.5 33 M21.5 26.8 L23.5 32 L26 33 M29.5 25 L27.5 31 L25 32 M33.5 24.3 L35.5 30.5 L38 31.5",
    body: "M11 24.5 Q15 18.5 24 18.5 L32 18.5 Q36 16.5 40.5 17 Q46.5 18 46.5 21 Q45.5 23.5 40.5 23.5 Q36 24.5 32 25.5 Q22 27.5 12.5 26.5Z",
    acc: "M18 18.6 L19.5 15.5 L21 18.5 M23 18.5 L24.5 15.3 L26 18.5 M28 18.5 L29.5 15.6 L31 18.5",
    xtra: () => "",
    eyes: [[41.5, 19.6]],
    m: [24, 22.5],
  },
  manta: {
    body: "M24 10 Q34.5 12 46.5 22.5 Q36.5 22.5 30.5 25.5 L24 31 L17.5 25.5 Q11.5 22.5 1.5 22.5 Q13.5 12 24 10Z",
    acc: "M20 11 Q17.5 7 19.5 4.5 Q21 6.5 21.5 10.5Z M28 11 Q30.5 7 28.5 4.5 Q27 6.5 26.5 10.5Z",
    xtra: S =>
      `<path d="M24 31 Q24 35.5 27.5 39" stroke="${ink(S, "#fff", S.s)}" stroke-width="1.5" fill="none" stroke-linecap="round"/><path d="M20.5 16.5 Q24 18 27.5 16.5" stroke="${ink(S, "#fff", "#1b2633")}" stroke-width="1.1" fill="none"/>`,
    eyes: [
      [19.5, 13.6],
      [28.5, 13.6],
    ],
    m: [24, 22],
  },
  steg: {
    legs: "M14 30.5 v5.5 M19 31 v5.5 M28 30.5 v5.5 M33.5 29.3 v5.5",
    plates:
      "M12.5 19.5 L12.5 11.5 L17.5 17.6Z M17.5 16.9 L20.8 6.8 L24.6 16.4Z M24.6 16.4 L28.5 8 L31.5 17.4Z M31.5 18 L35.5 12 L36.5 21Z M4 21.8 L1.5 15.5 L5.6 21.4Z M6.5 23.4 L5 17 L8 23Z M3 20.6 L-2.5 19.2 L3.4 21.8Z M5 22.8 L0 25.2 L5.6 24Z",
    body: "M8.5 27.5 Q11 16.5 24 16.5 Q34 16.5 38 22 L43 22 Q47 23 46.5 26 Q44.5 28.5 40 27.5 L34 28.5 Q24 31.5 13 30.5 Q10.5 30 9 29 Q5 26.5 1.5 20.5 Q6 24 9.5 25.2Z",
    xtra: () => "",
    eyes: [[42.3, 23.6]],
    m: [23, 24.5],
  },
  ele: {
    tailp: "M7.4 20.5 Q4.5 22.5 4 27",
    legs: "M11.5 28.5 v7.5 M17 29 v7.5 M27 29 v7.5 M32 28 v7.5",
    trunk: "M42.4 19.5 Q44.8 23.5 44.2 27.5 Q43.9 30 45.4 31",
    body: "M7 21.5 Q7 13 18 12.5 L28.5 12.5 Q36 13 36 20.5 Q36 29 28.5 29.8 L14 29.8 Q7 29 7 21.5Z M37 11 A6.5 6.5 0 1 1 36.99 11Z",
    acc: "M33.5 12.4 Q26.5 12.2 26.5 19.2 Q26.5 25.4 33.2 24.2 Q36 19 33.5 12.4Z",
    xtra: S =>
      `<path d="M41.6 22.6 Q43.2 25.2 41.3 26.8" stroke="${ink(S, "#fff", "#fff4d6")}" stroke-width="1.7" fill="none" stroke-linecap="round"/><path d="M4 27 l-1 2 M4 27 l.4 2.2 M4 27 l1.2 1.8" stroke="${ink(S, "#fff", S.s)}" stroke-width="1.1" stroke-linecap="round"/>`,
    eyes: [[38.6, 16]],
    m: [18, 21],
  },
};
function art(k, s) {
  const a = A[k],
    S = SK[s],
    op = S.op || 1;
  let h = "";
  if (a.tail)
    h += `<path d="${a.tail}" fill="none" stroke="${ink(S, "#fff", S.f)}" stroke-width="${S.o ? 1.7 : 2.8}" stroke-linecap="round" opacity="${op}"/>`;
  if (a.tailp) h += `<path d="${a.tailp}" fill="none" stroke="${ink(S, "#fff", S.s)}" stroke-width="1.5" stroke-linecap="round"/>`;
  if (a.legs)
    h += `<path d="${a.legs}" fill="none" stroke="${ink(S, "#fff", S.s)}" stroke-width="${S.o ? 1.7 : k === "liz" ? 2 : 3.4}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (a.plates)
    h += `<path d="${a.plates}" fill="${ink(S, "none", S.a)}" stroke="${ink(S, "#fff", "none")}" stroke-width="1.3" stroke-linejoin="round"/>`;
  if (a.tent)
    h += `<path d="${a.tent}" fill="none" stroke="${ink(S, "#fff", S.f)}" stroke-width="${S.o ? 1.5 : 2.2}" stroke-linecap="round" opacity="${op}"/>`;
  if (a.arms)
    h += `<path d="${a.arms}" fill="none" stroke="${ink(S, "#fff", S.f)}" stroke-width="${S.o ? 1.6 : 2.8}" stroke-linecap="round" opacity="${op}"/>`;
  if (a.trunk)
    h += `<path d="${a.trunk}" fill="none" stroke="${ink(S, "#fff", S.f)}" stroke-width="${S.o ? 1.6 : 3}" stroke-linecap="round" opacity="${op}"/>`;
  h += `<path d="${a.body}" fill="${ink(S, "none", S.f)}" stroke="${ink(S, "#fff", S.s)}" stroke-width="${S.o ? 1.7 : 1}" stroke-linejoin="round" opacity="${op}"/>`;
  if (a.acc)
    h += `<path d="${a.acc}" fill="${ink(S, "none", S.a)}" stroke="${ink(S, "#fff", "none")}" stroke-width="1.5" stroke-linejoin="round"/>`;
  h += a.xtra(S) + S.m(a.m[0], a.m[1]);
  for (const [x, y] of a.eyes)
    h += S.o
      ? `<circle cx="${x}" cy="${y}" r="1.3" fill="#fff"/>`
      : `<circle cx="${x}" cy="${y}" r="1.5" fill="#1b2633"/><circle cx="${x + 0.5}" cy="${y - 0.5}" r=".45" fill="#fff"/>`;
  return `<svg viewBox="0 0 48 40" width="44" height="37" style="overflow:visible">${h}</svg>`;
}
// The app's own icons and which style each becomes.
const ICONS = [
  ["#placeBtn > svg", "pin"],
  ["#redBtn svg", "eye"],
  ["#refreshBtn svg", "ref"],
  ["#auroraBtn svg", "aur"],
  ["#mwBtn svg", "mw"],
  ['#modebar [data-mode="weather"] svg', "wx"],
  ['#modebar [data-mode="deep"] svg', "ds"],
];

// ---------- the effect ----------
const seen = el => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
};
function banner() {
  const b = document.createElement("div");
  b.className = "pmx-ban";
  b.textContent = "SPAAAAAAACE PARTY";
  layer.appendChild(b);
  b.animate(
    [
      { transform: `translateX(${innerWidth}px) scaleX(2.4) scaleY(1.15)` },
      { transform: `translateX(${-b.offsetWidth * 2.6}px) scaleX(2.4) scaleY(1.15)` },
    ],
    { duration: reduce() ? 1 : 4000, easing: "linear" },
  ).onfinish = () => b.remove();
}
// Elements dance and get rainbow borders; re-checked every second so whatever comes on screen later (scrolling,
// switching between Weather and Deep sky, lists redrawn) joins in, up to 120 at a time.
const PICK =
  ".chip, .card, button, #modebar, .fact, .uvchip, .pl, .dsitem, .dsrow, .tile, .evrow, .chip3, .card3, .pklist, details, select, input[type=search]";
let tagTimer = null;
function tag(el) {
  el.classList.add("pmx");
  el.style.setProperty("--pmd", R(1.8, 3.2).toFixed(2) + "s");
  el.style.setProperty("--pml", (-R(0, 3)).toFixed(2) + "s");
  tagged.push(el);
  if (reduce() || el.id === "modebar") return;
  const k = [];
  for (let i = 0; i < 5; i++)
    k.push({
      transform: `translate(${R(-4, 4).toFixed(1)}px,${R(-4, 3.2).toFixed(1)}px) rotate(${R(-2, 2).toFixed(1)}deg) scale(${(1 + R(-0.024, 0.032)).toFixed(3)})`,
    });
  k.push(k[0]);
  const a = el.animate(k, {
    duration: R(900, 1700),
    iterations: Infinity,
    easing: "ease-in-out",
    delay: -R(0, 1500),
    direction: Math.random() < 0.5 ? "normal" : "reverse",
    composite: "add",
  });
  a._el = el;
  anims.push(a);
}
function dance() {
  // Drop what left the page or the screen, then add what's newly visible.
  anims = anims.filter(a => (a._el.isConnected && seen(a._el)) || (a.cancel(), a._el.classList.remove("pmx"), false));
  tagged = tagged.filter(el => el.isConnected && el.classList.contains("pmx"));
  const room = 120 - tagged.length;
  if (room > 0)
    [...document.querySelectorAll(PICK)]
      .filter(el => !el.classList.contains("pmx") && !el.classList.contains("pmx-off") && seen(el) && !el.closest(".pmx-layer"))
      .slice(0, room)
      .forEach(tag);
}
function confetti() {
  cv.width = innerWidth;
  cv.height = innerHeight;
  P = Array.from({ length: 120 }, () => ({
    x: Math.random() * cv.width,
    y: Math.random() * -cv.height,
    v: 0.8 + Math.random() * 1.6,
    r: Math.random() * 6,
    s: (Math.random() - 0.5) * 0.2,
    c: COLS[(Math.random() * 6) | 0],
    w: 4 + Math.random() * 4,
  }));
  const ctx = cv.getContext("2d");
  const tick = () => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of P) {
      p.y += p.v;
      p.x += Math.sin(p.y / 40) * 0.6;
      p.r += p.s;
      if (p.y > cv.height + 20) ((p.y = -20), (p.x = Math.random() * cv.width));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2);
      ctx.restore();
    }
    raf = on ? requestAnimationFrame(tick) : 0;
  };
  tick();
}
function morph() {
  // One of each animal: shuffled, then dealt to the icons in order (no animal twice).
  const kinds = Object.keys(A);
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  let deal = 0;
  ICONS.forEach(([sel, sk], i) => {
    const ic = document.querySelector(sel);
    if (!ic || !seen(ic) || deal >= kinds.length) return;
    const r = ic.getBoundingClientRect(),
      x = r.left + r.width / 2 - 22,
      y = r.top + r.height / 2 - 18;
    ic.classList.add("pmx-gone");
    const d = document.createElement("div");
    d.className = "pmx-crit";
    d.innerHTML = art(kinds[deal++], sk);
    layer.appendChild(d);
    d.style.transform = `translate(${x}px,${y}px)`;
    d.animate(
      [
        { transform: `translate(${x}px,${y}px) scale(.2,1.6)`, opacity: 0 },
        { transform: `translate(${x}px,${y}px) scale(1.25,.8)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${x}px,${y}px) scale(1)` },
      ],
      { duration: 500, delay: i * 60, fill: "backwards" },
    );
    crits.push({
      el: d,
      ic,
      x,
      y,
      vx: R(-1.4, 1.4),
      vy: R(-1, 1),
      ph: R(0, 6.28),
      dir: Math.random() < 0.5 ? 1 : -1,
      go: performance.now() + 900 + i * 60,
    });
  });
  if (!reduce()) step();
}
function step() {
  const W = innerWidth - 44,
    H = innerHeight - 37,
    now = performance.now();
  for (const C of crits) {
    C.ph += 0.15;
    if (now > C.go) {
      C.x += C.vx * 1.2;
      C.y += C.vy * 0.8;
      if (C.x < 0 || C.x > W) ((C.vx *= -1), (C.x = Math.max(0, Math.min(W, C.x))));
      if (C.y < 0 || C.y > H) ((C.vy *= -1), (C.y = Math.max(0, Math.min(H, C.y))));
      if (Math.random() < 0.012) ((C.vx = R(-1.5, 1.5)), (C.vy = R(-1, 1)));
    }
    const hop = Math.abs(Math.sin(C.ph)) * -7;
    C.el.style.transform = `translate(${C.x}px,${C.y + hop}px) scaleX(${C.vx < 0 ? -1 : 1}) rotate(${(Math.sin(C.ph) * 14 * C.dir).toFixed(1)}deg)`;
  }
  craf = on && crits.length ? requestAnimationFrame(step) : 0;
}

// ---------- sound: an original electro-house loop made on the phone (no files) ----------
let ac = null,
  timer = null,
  master = null,
  duck = null;
const S16 = 60 / 130 / 4;
function env(g, t, a, d) {
  g.gain.setValueAtTime(a, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
}
function kick(t) {
  const o = ac.createOscillator(),
    g = ac.createGain();
  o.frequency.setValueAtTime(170, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.1);
  env(g, t, 1, 0.3);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.32);
  duck.gain.cancelScheduledValues(t);
  duck.gain.setValueAtTime(0.12, t);
  duck.gain.linearRampToValueAtTime(1, t + S16 * 3.2);
}
let NOISE = null;
function noise(t, dur, type, freq, vol) {
  NOISE ??= (() => {
    const b = ac.createBuffer(1, 44100, 44100),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })();
  const s = ac.createBufferSource(),
    f = ac.createBiquadFilter(),
    g = ac.createGain();
  f.type = type;
  f.frequency.value = freq;
  s.buffer = NOISE;
  env(g, t, vol, dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.5, dur + 0.02);
}
function stab(t, root, len) {
  for (const iv of [0, 3, 7, 12])
    for (const det of [-14, 0, 14]) {
      const o = ac.createOscillator(),
        g = ac.createGain(),
        f = ac.createBiquadFilter();
      o.type = "sawtooth";
      o.frequency.value = root * Math.pow(2, iv / 12);
      o.detune.value = det;
      f.type = "lowpass";
      f.Q.value = 8;
      f.frequency.setValueAtTime(4500, t);
      f.frequency.exponentialRampToValueAtTime(380, t + len);
      env(g, t, 0.028, len);
      o.connect(f).connect(g).connect(duck);
      o.start(t);
      o.stop(t + len + 0.02);
    }
}
function bass(t, n, len) {
  const o = ac.createOscillator(),
    g = ac.createGain(),
    f = ac.createBiquadFilter();
  o.type = "sawtooth";
  o.frequency.value = n;
  f.type = "lowpass";
  f.Q.value = 6;
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(150, t + len);
  env(g, t, 0.16, len);
  o.connect(f).connect(g).connect(duck);
  o.start(t);
  o.stop(t + len + 0.02);
}
const PROG = [49, 49, 58.27, 43.65],
  HITS = [0, 2, 3, 6, 8, 10, 11, 14];
let stp = 0,
  next = 0;
function schedule() {
  while (next < ac.currentTime + 0.15) {
    const bar = Math.floor(stp / 16),
      s = stp % 16,
      t = next;
    if (s % 4 === 0) kick(t);
    if (s === 4 || s === 12) (noise(t, 0.2, "bandpass", 1300, 0.55), noise(t + 0.01, 0.14, "bandpass", 1700, 0.4));
    noise(t, s % 4 === 2 ? 0.18 : 0.04, "highpass", 8500, s % 4 === 2 ? 0.25 : 0.1);
    const r = PROG[bar % 4];
    if (HITS.includes(s)) stab(t, r * 4, S16 * 1.3);
    if (s % 4 >= 2) bass(t, r, S16 * 0.9);
    stp++;
    next += S16;
  }
}
function music(play) {
  try {
    if (play) {
      ac ??= new (window.AudioContext || window.webkitAudioContext)();
      ac.resume();
      master = ac.createGain();
      master.gain.value = 0.7;
      master.connect(ac.destination);
      duck = ac.createGain();
      duck.connect(master);
      stp = 0;
      next = ac.currentTime + 0.08;
      timer = setInterval(schedule, 40);
    } else if (timer) {
      clearInterval(timer);
      timer = null;
      master.gain.setTargetAtTime(0, ac.currentTime, 0.05);
    }
  } catch {}
}

// ---------- on / off ----------
function start() {
  on = true;
  layer = document.createElement("div");
  layer.className = "pmx-layer";
  cv = document.createElement("canvas");
  layer.appendChild(cv);
  offBtn = document.createElement("button");
  offBtn.className = "pmx-off";
  offBtn.textContent = "🎉";
  offBtn.setAttribute("aria-label", "Stop");
  offBtn.onclick = stop;
  document.body.append(layer, offBtn);
  document.body.classList.add("pmx-on");
  banner();
  dance();
  tagTimer = setInterval(dance, 1000);
  if (!reduce()) confetti();
  music(true);
  tmr = setTimeout(morph, 7000);
}
function stop() {
  on = false;
  clearTimeout(tmr);
  clearInterval(tagTimer);
  cancelAnimationFrame(raf);
  cancelAnimationFrame(craf);
  anims.forEach(a => a.cancel());
  anims = [];
  tagged.forEach(el => el.classList.remove("pmx"));
  tagged = [];
  crits.forEach(C => C.ic.classList.remove("pmx-gone"));
  crits = [];
  layer?.remove();
  offBtn?.remove();
  document.body.classList.remove("pmx-on");
  music(false);
}
// Seven quick taps on the Aurora button (Weather) or the Deep sky button in the bottom bar (works from either side).
document.addEventListener(
  "click",
  e => {
    if (!e.target.closest('#auroraBtn, #modebar [data-mode="deep"]')) return;
    const now = Date.now();
    taps = taps.filter(t => now - t < 3000);
    taps.push(now);
    if (taps.length >= 7) {
      taps = [];
      on ? stop() : start();
    }
  },
  true,
);
