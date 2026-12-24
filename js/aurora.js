// Aurora view (NOAA SWPC).
import { addFull } from "./mapfull.js?v=1798155558";
import { HOUR, dayOf } from "./astro.js?v=1798155558";
import { loadAurora, ovAt } from "./data.js?v=1798155558";
import { $, S, clock, esc, today, wkday, zone } from "./core.js?v=1798155558";
import { renderTonight } from "./tonight.js?v=1798155558";

// ---------- aurora (NOAA SWPC) ----------
export const AUR = { data: null, at: 0, map: null, overlay: null };
export const kpColor = v => (v >= 7 ? "#B07CFF" : v >= 6 ? "#FF5A5A" : v >= 5 ? "#FF9B3D" : v >= 4 ? "#F4D35E" : "#5BF2A2");
export const kpWord = v =>
  v >= 9
    ? "Extreme storm (G5)"
    : v >= 8
      ? "Severe storm (G4)"
      : v >= 7
        ? "Strong storm (G3)"
        : v >= 6
          ? "Moderate storm (G2)"
          : v >= 5
            ? "Minor storm (G1)"
            : v >= 4
              ? "Active"
              : "Quiet";
// Rough rule of thumb for North America: the Kp at which a camera can catch aurora low on the northern horizon.
export const kpNeeded = lat => {
  const a = Math.abs(lat);
  return a >= 60 ? 2 : a >= 55 ? 3 : a >= 50 ? 5 : a >= 47 ? 6 : a >= 44 ? 7 : a >= 39 ? 8 : 9;
};
export async function showAurora(on) {
  S.aur = on;
  if (on && S.mw) {
    // Only one special view at a time.
    S.mw = false;
    $("mwView").hidden = true;
    $("mwBtn").classList.remove("on");
    $("mwBtn").setAttribute("aria-pressed", "false");
  }
  $("auroraView").hidden = !on;
  $("skyView").hidden = on;
  $("auroraBtn").classList.toggle("on", on);
  $("auroraBtn").setAttribute("aria-pressed", on);
  $("auroraBtn").querySelector("span").textContent = on ? "Sky" : "Aurora";
  $("twMode").hidden = on;
  $("twTitle").textContent = on ? "Aurora" : $("twTitle").textContent;
  if (!on) {
    renderTonight();
    return;
  }
  if (!AUR.data || Date.now() - AUR.at > 10 * 60000) {
    try {
      AUR.data = await loadAurora();
      AUR.at = Date.now();
    } catch (e) {
      $("auroraView").innerHTML = '<p class="note">NOAA space weather couldn\'t load (' + esc(e.message) + ").</p>";
      return;
    }
  }
  renderAurora();
}
export function renderAurora() {
  const d = AUR.data,
    p = S.place,
    na = p.lon < -50 && p.lon > -170,
    need = kpNeeded(p.lat);
  if (!d) return;
  const now = d.kp?.v,
    fc = d.fc.filter(r => r.t > Date.now() - 24 * HOUR).slice(0, 32),
    peak = fc.filter(r => r.t > Date.now()).reduce((m, r) => (r.v > m.v ? r : m), { v: -1 });
  // Chance at the place, and the best chance within ~9° north (aurora that high up can show low on the horizon).
  let here = null,
    horizon = null;
  if (d.ov) {
    here = ovAt(d.ov, p.lat, p.lon);
    horizon = 0;
    const dir = p.lat >= 0 ? 1 : -1;
    for (let k = 0; k <= 9; k++) for (let dl = -3; dl <= 3; dl++) horizon = Math.max(horizon, ovAt(d.ov, p.lat + dir * k, p.lon + dl));
  }
  const days = [];
  fc.forEach(r => {
    const dn = dayOf(r.t, zone());
    if (!days.length || days[days.length - 1].d !== dn) days.push({ d: dn, n: 0, t: r.t });
    days[days.length - 1].n++;
  });
  const top = 9,
    lineAt = (need / top) * 100;
  $("auroraView").innerHTML = `
    <div class="kpnow"><div class="num" style="background:${kpColor(now ?? 0)}">${now != null ? now.toFixed(1) : "--"}</div><div><b>Kp ${now != null ? now.toFixed(1) : "--"} · ${now != null ? kpWord(now) : ""}</b>
      <p>${d.kp ? "Measured at " + clock(d.kp.t) : ""}${peak.v >= 0 ? " · forecast peak Kp " + peak.v.toFixed(1) + " " + wkday(peak.t) + " " + clock(peak.t) : ""}</p></div></div>
    <div class="chance">${
      d.ov
        ? `<b>${horizon >= 10 ? horizon + "% chance low on the northern horizon" : here >= 3 ? here + "% chance overhead" : "No aurora expected here right now"}</b>
      <p>NOAA 30-minute forecast for ${clock(d.ov.fc)}: ${here}% overhead, ${horizon}% within view to the north.${na ? " Here a camera usually needs about Kp " + need + " or higher (rough rule for North America)." : ""}</p>`
        : "<b>Aurora map unavailable</b>"
    }</div>
    <h3 class="sub">Kp, last day and next 3 days</h3>
    <div class="kpbars">${fc.map(r => `<i class="${r.kind === "observed" ? "" : "est"}" style="height:${Math.max(2, (r.v / top) * 100)}%;background:${kpColor(r.v)}" title="${wkday(r.t)} ${clock(r.t)}: Kp ${r.v.toFixed(2)} (${esc(r.kind)})"></i>`).join("")}
      ${na ? `<div class="kpline" style="bottom:${lineAt}%"><span>Kp ${need} for here</span></div>` : ""}</div>
    <div class="kpdays">${days.map(x => `<span style="flex:${x.n}">${x.n / fc.length < 0.1 ? "" : x.d === today() ? "Today" : wkday(x.t)}</span>`).join("")}</div>
    <p class="note">Solid bars are measured, faded bars are forecast. Kp 5+ is a geomagnetic storm.</p>
    <h3 class="sub">Aurora oval now</h3><div id="ovalMap"></div>
    <p class="note">NOAA SWPC OVATION model. Green to purple = rising chance of aurora overhead. Updated ${d.ov ? clock(d.ov.obs) : "--"}.</p>${d.errs.length ? `<p class="note">Couldn't load ${esc(d.errs.join(", "))}.</p>` : ""}`;
  drawOval();
}
export function drawOval() {
  const d = AUR.data,
    L = window.L,
    p = S.place;
  if (!d?.ov || !L) return;
  AUR.map?.remove();
  // Paint the whole globe (both auroral zones, all 360° of longitude) so the map wraps when zoomed out.
  const north = p.lat >= 0,
    s0 = -84,
    n0 = 84,
    w0 = p.lon - 180,
    e0 = p.lon + 180;
  // Frame your place at the bottom and the auroral zone above it, centered on your longitude.
  const top = north ? Math.min(78, Math.max(p.lat + 20, 68)) : Math.max(-78, Math.min(p.lat - 20, -68)),
    bot = north ? p.lat - 6 : p.lat + 6;
  AUR.map = L.map("ovalMap", {
    zoomControl: true,
    attributionControl: true,
    scrollWheelZoom: false,
    zoomSnap: 0.25,
    worldCopyJump: true,
  }).fitBounds([
    [Math.min(top, bot), p.lon - 35],
    [Math.max(top, bot), p.lon + 35],
  ]);
  addFull(AUR.map);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 8,
    className: "base",
    attribution: "© OpenStreetMap contributors · NOAA SWPC",
  }).addTo(AUR.map);
  // Paint the probability grid in Mercator rows so it lines up with the map.
  const W = 720,
    H = 480,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d"),
    img = g.createImageData(W, H);
  const merc = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
    m0 = merc(n0),
    m1 = merc(s0);
  for (let y = 0; y < H; y++) {
    const m = m0 + ((m1 - m0) * (y + 0.5)) / H,
      lat = ((2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180) / Math.PI;
    for (let x = 0; x < W; x++) {
      const lon = w0 + ((e0 - w0) * (x + 0.5)) / W,
        v = ovAt(d.ov, lat, lon);
      if (v < 3) continue;
      const c = v >= 50 ? [176, 124, 255] : v >= 25 ? [63, 211, 201] : [91, 242, 162];
      img.data.set([...c, Math.min(230, 60 + v * 3)], (y * W + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  // One copy per world the map can show side by side.
  const url = cv.toDataURL();
  for (const k of [-360, 0, 360])
    L.imageOverlay(
      url,
      [
        [s0, w0 + k],
        [n0, e0 + k],
      ],
      { opacity: 0.85 },
    ).addTo(AUR.map);
  L.circleMarker([p.lat, p.lon], { radius: 6, color: "#1B2633", weight: 2, fillColor: "#E9D99A", fillOpacity: 1 }).addTo(AUR.map);
  AUR.map.on("click", e =>
    L.popup()
      .setLatLng(e.latlng)
      .setContent(
        `<b>${e.latlng.lat.toFixed(1)}, ${e.latlng.lng.toFixed(1)}</b><br>Aurora chance overhead: <b>${ovAt(d.ov, e.latlng.lat, e.latlng.lng)}%</b><br><small>NOAA 30-minute forecast for ${clock(d.ov.fc)}</small>`,
      )
      .openOn(AUR.map),
  );
}
