// Sun, moon and sheet math, carried over unchanged from the Sky Tonight Plus widget.
const HOUR = 3600000,
  DAY = 86400000;

const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(),
  formatOf = (locale, options) => {
    const key = locale + JSON.stringify(options);
    if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options));
    return FORMATS.get(key);
  };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when))
    return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : (when ?? NaN)),
    p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(
    date,
  ))
    p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) =>
  formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const daysUntil = (when, now, zone) => dayOf(when, zone) - dayOf(now, zone);
const midnights = (now, n = 3) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(now);
    return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} };
  });
const moonPhase = k => {
  const T = k / 1236.85,
    E = 1 - 0.002516 * T,
    r = Math.PI / 180,
    q = Math.round((((k % 1) + 1) % 1) * 4);
  const M = (2.5534 + 29.1053567 * k) * r,
    A = (201.5643 + 385.81693528 * k + 0.0107582 * T * T) * r,
    F = (160.7108 + 390.67050284 * k - 0.0016118 * T * T) * r,
    O = (124.7746 - 1.56375588 * k) * r,
    s = Math.sin,
    c = Math.cos;
  const fix =
    q % 2 === 0
      ? (q ? -0.40614 : -0.4072) * s(A) +
        (q ? 0.17302 : 0.17241) * E * s(M) +
        (q ? 0.01614 : 0.01608) * s(2 * A) +
        (q ? 0.01043 : 0.01039) * s(2 * F) +
        (q ? 0.00734 : 0.00739) * E * s(A - M) -
        (q ? 0.00515 : 0.00514) * E * s(A + M) +
        (q ? 0.00209 : 0.00208) * E * E * s(2 * M) -
        0.00111 * s(A - 2 * F) -
        0.00057 * s(A + 2 * F) +
        0.00056 * E * s(2 * A + M) -
        0.00042 * s(3 * A) +
        0.00042 * E * s(M + 2 * F) +
        0.00038 * E * s(M - 2 * F) -
        0.00024 * E * s(2 * A - M) -
        0.00017 * s(O)
      : -0.62801 * s(A) +
        0.17172 * E * s(M) -
        0.01183 * E * s(A + M) +
        0.00862 * s(2 * A) +
        0.00804 * s(2 * F) +
        0.00454 * E * s(A - M) +
        0.00204 * E * E * s(2 * M) -
        0.0018 * s(A - 2 * F) -
        0.0007 * s(A + 2 * F) -
        0.0004 * s(3 * A) -
        0.00034 * E * s(2 * A - M) +
        0.00032 * E * s(M + 2 * F) +
        0.00032 * E * s(M - 2 * F) -
        0.00028 * E * E * s(A + 2 * M) +
        0.00027 * E * s(2 * A + M) -
        0.00017 * s(O) +
        (q === 1 ? 1 : -1) * (0.00306 - 0.00038 * E * c(M) + 0.00026 * c(A));
  return (2451550.09766 + 29.530588861 * k + 0.00015437 * T * T + fix - 2440587.5) * DAY - 70000;
};
const MOON_0 = 10962.76,
  MOON_MONTH = 29.530588861;
const MOON_NAMES = [
  "New Moon",
  "Waxing Crescent",
  "First Quarter",
  "Waxing Gibbous",
  "Full Moon",
  "Waning Gibbous",
  "Last Quarter",
  "Waning Crescent",
];
const nextMoonPhases = (now, n = 4) => {
  let k = Math.floor(((now / DAY - MOON_0) / MOON_MONTH) * 4) / 4 - 0.5;
  while (moonPhase(k) <= now) k += 0.25;
  return Array.from({ length: n }, (_, i) => ({
    at: moonPhase(k + i / 4),
    name: MOON_NAMES[(Math.round(((((k + i / 4) % 1) + 1) % 1) * 4) % 4) * 2],
  }));
};
const moonAt = (now, zone) => {
  const next = nextMoonPhases(now, 1)[0],
    q = MOON_NAMES.indexOf(next.name) / 2,
    k = Math.round(((next.at / DAY - MOON_0) / MOON_MONTH) * 4) / 4,
    before = moonPhase(k - 0.25);
  const turn = ((((q - 1 + (now - before) / (next.at - before)) / 4) % 1) + 1) % 1,
    today = dayOf(now, zone);
  const name =
    dayOf(next.at, zone) === today
      ? next.name
      : dayOf(before, zone) === today
        ? MOON_NAMES[((q + 3) % 4) * 2]
        : MOON_NAMES[Math.floor(turn * 4) * 2 + 1];
  return { turn, lit: (1 - Math.cos(turn * 2 * Math.PI)) / 2, waxing: turn < 0.5, name };
};

const RAD = Math.PI / 180,
  sin = x => Math.sin(x * RAD),
  cos = x => Math.cos(x * RAD);
const moonSky = ms => {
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
  const km = 385000.56 - 20905.355 * cos(A) - 3699.111 * cos(2 * D - A) - 2955.968 * cos(2 * D) - 569.925 * cos(2 * A),
    e = 23.4393 - 0.013 * T;
  const ra = Math.atan2(sin(lon) * cos(e) - Math.tan(lat * RAD) * sin(e), cos(lon)) / RAD,
    dec = Math.asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon)) / RAD;
  return { ra, dec, gmst: 280.46061837 + 360.98564736629 * (jd - 2451545), par: Math.asin(6378.14 / km) / RAD };
};
const moonUp = (ms, lat, lon) => {
  const m = moonSky(ms),
    alt = Math.asin(sin(lat) * sin(m.dec) + cos(lat) * cos(m.dec) * cos(m.gmst + lon - m.ra)) / RAD;
  return alt - (0.7275 * m.par - 0.5667);
};
const moonTimes = (start, lat, lon) => {
  const out = { rise: null, set: null },
    f = t => moonUp(t, lat, lon);
  let a = start,
    fa = f(a);
  for (let i = 1; i <= 144; i++) {
    const b = start + i * 600000,
      fb = f(b);
    if (fa < 0 !== fb < 0) {
      let lo = a,
        hi = b,
        flo = fa;
      for (let j = 0; j < 12; j++) {
        const mid = (lo + hi) / 2,
          fm = f(mid);
        if (fm < 0 === flo < 0) {
          lo = mid;
          flo = fm;
        } else hi = mid;
      }
      out[fb >= 0 ? "rise" : "set"] ??= (lo + hi) / 2;
    }
    a = b;
    fa = fb;
  }
  return out;
};
const sunSky = ms => {
  const jd = ms / DAY + 2440587.5,
    T = (jd - 2451545) / 36525,
    M0 = 357.52911 + 35999.05029 * T - 0.0001537 * T * T,
    om = 125.04 - 1934.136 * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M0) + (0.019993 - 0.000101 * T) * sin(2 * M0) + 0.000289 * sin(3 * M0);
  const l = 280.46646 + 36000.76983 * T + 0.0003032 * T * T + C - 0.00569 - 0.00478 * sin(om),
    e = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - 0.001813 * T))) / 60) / 60 + 0.00256 * cos(om);
  return {
    ra: Math.atan2(cos(e) * sin(l), cos(l)) / RAD,
    dec: Math.asin(sin(e) * sin(l)) / RAD,
    gmst: 280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * T * T,
  };
};
const sunAlt = (ms, lat, lon) => {
  const s = sunSky(ms);
  return Math.asin(sin(lat) * sin(s.dec) + cos(lat) * cos(s.dec) * cos(s.gmst + lon - s.ra)) / RAD;
};
const crossings = (start, f) => {
  const out = { up: null, down: null };
  let a = start,
    fa = f(a);
  for (let i = 1; i <= 144; i++) {
    const b = start + i * 600000,
      fb = f(b);
    if (fa < 0 !== fb < 0) {
      let lo = a,
        hi = b,
        flo = fa;
      for (let j = 0; j < 12; j++) {
        const mid = (lo + hi) / 2,
          fm = f(mid);
        if (fm < 0 === flo < 0) {
          lo = mid;
          flo = fm;
        } else hi = mid;
      }
      out[fb >= 0 ? "up" : "down"] ??= (lo + hi) / 2;
    }
    a = b;
    fa = fb;
  }
  return out;
};
const sunDay = (start, lat, lon) => {
  const at = h => crossings(start, t => sunAlt(t, lat, lon) + h);
  const ha = t => {
    const s = sunSky(t);
    return ((((s.gmst + lon - s.ra) % 360) + 540) % 360) - 180;
  };
  let noon = null,
    a = start,
    fa = ha(a);
  for (let i = 1; i <= 144 && noon == null; i++) {
    const b = start + i * 600000,
      fb = ha(b);
    if (fa < 0 && fb >= 0) noon = a + (b - a) * (-fa / (fb - fa));
    a = b;
    fa = fb;
  }
  return { sun: at(0.8333), civil: at(6), nautical: at(12), astro: at(18), noon };
};

const parseCSV = text => {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
};
const dayFrom = v => {
  let m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
  if (m) return dayAt(+m[3], +m[1], +m[2]);
  m = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? dayAt(+m[1], +m[2], +m[3]) : NaN;
};
const shortOf = name =>
  name
    .replace(/[⭐★]/g, "")
    .replace(/\s*\/.*$/, "")
    .replace(/penumbral\s+(lunar\s+)?eclipse/i, "eclipse")
    .replace(/^\s*supermoon\s*[—–-]\s*/i, "")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/\s*meteor shower\s*/i, " ")
    .replace(/\s+/g, " ")
    .trim() || name.trim();
const readSheet = text => {
  const rows = parseCSV(text),
    h = rows.findIndex(r => r.some(c => /^\s*date\s*$/i.test(c)));
  if (h < 0) throw new Error("No Date column in the sheet");
  const head = rows[h],
    col = test => head.findIndex(test),
    cDate = col(c => /^\s*date\s*$/i.test(c)),
    cName = col(c => /event/i.test(c)),
    cRate = col(c => /rating/i.test(c) && !/rationale/i.test(c));
  const get = (r, test) => {
    const i = col(test),
      v =
        i < 0
          ? ""
          : String(r[i] ?? "")
              .replace(/\s+/g, " ")
              .trim();
    return /^(n\/?a|[—–-])$/i.test(v) ? "" : v;
  };
  return rows
    .slice(h + 1)
    .map(r => ({
      d: dayFrom(r[cDate] ?? ""),
      s: shortOf((r[cName] ?? "").trim()),
      n: (r[cName] ?? "").replace(/\s+/g, " ").trim(),
      type: get(r, c => /^\s*type\s*$/i.test(c)),
      lens: get(r, c => /lens/i.test(c)),
      r: Math.round(parseFloat(r[cRate] ?? "")),
      x: {
        peak: get(r, c => /peak/i.test(c)),
        win: get(r, c => /window/i.test(c)),
        phase: get(r, c => /phase/i.test(c)),
        lit: get(r, c => /lit/i.test(c)),
        zhr: get(r, c => /zhr|intensity/i.test(c)),
        notes: get(r, c => /^\s*notes\s*$/i.test(c)),
        why: get(r, c => /rationale/i.test(c)),
      },
      target: get(r, c => /compass/i.test(c)),
      peakU: get(r, c => /peak\s*utc/i.test(c)),
      zhrN: get(r, c => /^\s*zhr\s*$/i.test(c)),
      hw: get(r, c => /half.?width/i.test(c)),
      pop: get(r, c => /pop/i.test(c)),
      outb: get(r, c => /outburst/i.test(c)),
    }))
    .filter(x => x.s && !isNaN(x.d))
    .map(x => ({ ...x, r: x.r >= 1 && x.r <= 10 ? x.r : null }))
    .sort((a, b) => a.d - b.d);
};

export {
  HOUR,
  DAY,
  dayAt,
  formatOf,
  dayOf,
  sayDay,
  daysUntil,
  moonPhase,
  MOON_NAMES,
  nextMoonPhases,
  moonAt,
  RAD,
  moonSky,
  moonUp,
  moonTimes,
  sunSky,
  sunAlt,
  crossings,
  sunDay,
  parseCSV,
  dayFrom,
  shortOf,
  readSheet,
};
