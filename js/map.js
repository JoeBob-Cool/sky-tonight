// Main map: radar, satellite, cloud loop and the More maps layers.
import { DAY, HOUR, dayOf } from "./astro.js?v=1798013196";
import { LP_YEAR, lpZones, radarFrames } from "./data.js?v=1798013196";
import { $, S, clock, esc, md, store, today, wkday, zone } from "./core.js?v=1798013196";
import { pct } from "./events.js?v=1798013196";
import { OM } from "./other.js?v=1798013196";
import { tapPoint } from "./tap.js?v=1798013196";

// ---------- map ----------
export const MAP = { map: null, radar: [], frame: 0, timer: null, sat: store.get("sat", "geo"), on: { radar: true } };
export async function initMap() {
  if (MAP.map || !window.L) return;
  const L = window.L,
    p = S.place;
  MAP.map = L.map("mapBox", { zoomControl: true, attributionControl: true }).setView([p.lat, p.lon], 6);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 12,
    className: "base",
    attribution: "© OpenStreetMap contributors",
  }).addTo(MAP.map);
  MAP.pin = L.circleMarker([p.lat, p.lon], { radius: 7, color: "#1B2633", weight: 2, fillColor: "#E9D99A", fillOpacity: 1 }).addTo(MAP.map);
  await Promise.allSettled([setupClouds(), setupRadar()]);
  showExtra();
  MAP.map.on("click", e => tapPoint(MAP.map, e.latlng));
  MAP.map.on("moveend", () => {
    if (["temp", "wind"].includes(EX.kind) && EX.layer && !inside(GRID.wx, MAP.map.getBounds()))
      $("gridBtn") || legendAppend('<button class="chip" id="gridBtn">Update map for this view</button>');
  });
  // Panning to a part of the world another satellite covers switches satellites.
  MAP.map.on("moveend", () => {
    const b = birdFor(MAP.map.getCenter().lng);
    if (b?.id !== MAP.bird?.id && !LOOP.timer) {
      for (const k of ["geo", "ir"]) {
        SAT[k].tl?.remove();
        SAT[k].tl = null;
      }
      setupClouds();
    }
  });
}
export async function setupRadar() {
  try {
    const { host, frames } = await radarFrames();
    if (!frames.length) throw new Error("no frames");
    MAP.radar = frames.map(f =>
      Object.assign(
        window.L.tileLayer(host + f.path + "/256/{z}/{x}/{y}/2/1_1.png", {
          maxNativeZoom: 7,
          maxZoom: 12,
          opacity: 0,
          zIndex: 20,
          attribution: "Radar © RainViewer",
        }),
        { tpl: host + f.path + "/256/{z}/{x}/{y}/2/1_1.png", nz: 7 },
      ),
    );
    MAP.radar.forEach(l => l.addTo(MAP.map));
    MAP.times = frames.map(f => f.time * 1000);
    showFrame(MAP.radar.length - 1);
  } catch (e) {
    $("mapNote").textContent = "Radar couldn't load (" + e.message + "). " + $("mapNote").textContent;
  }
}
export function showFrame(i) {
  MAP.frame = i;
  MAP.radar.forEach((l, k) => l.setOpacity(k === i && MAP.on.radar ? 0.75 : 0));
  $("frameTime").textContent = MAP.times?.[i] ? "Radar " + clock(MAP.times[i]) : "";
}
export const tryImg = src =>
  new Promise(res => {
    const im = new Image(),
      t = setTimeout(() => res(false), 8000);
    im.onload = () => {
      clearTimeout(t);
      res(true);
    };
    im.onerror = () => {
      clearTimeout(t);
      res(false);
    };
    im.src = src;
  });
// NASA GIBS satellite layers. The newest frames lag (GeoColor about 40 minutes), so try a few recent times;
// the zoom set and file type are probed too, so a change on NASA's side doesn't break the layer.
export const SAT = {
  geo: { suffix: "GeoColor", lag: 40, opacity: 0.85, className: "geo", label: "GeoColor (CIRA/NOAA)" },
  ir: { suffix: "Band13_Clean_Infrared", lag: 30, opacity: 0.9, className: "ir", label: "infrared" },
};
// Which weather satellite sees a longitude. NASA's map service has no satellite for Europe, Africa or the Middle East.
export const BIRDS = [
  { id: "GOES-East_ABI", name: "GOES-East", from: -110, to: -20 },
  { id: "GOES-West_ABI", name: "GOES-West", from: -180, to: -110 },
  { id: "Himawari_AHI", name: "Himawari", from: 80, to: 180 },
];
export const birdFor = lon => {
  const x = ((lon + 540) % 360) - 180;
  return BIRDS.find(b => x >= b.from && x < b.to) ?? null;
};
export async function findSat(k) {
  const c = SAT[k],
    base = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/" + MAP.bird.id + "_" + c.suffix + "/default/",
    t0 = Math.floor((Date.now() - c.lag * 60000) / 600000) * 600000;
  for (const back of [0, 20, 60, 120]) {
    const ts = new Date(t0 - back * 60000).toISOString().slice(0, 19) + "Z",
      tries = [];
    for (const lv of [7, 6, 8])
      for (const ext of ["png", "jpg"]) {
        const url = base + ts + "/GoogleMapsCompatible_Level" + lv + "/{z}/{y}/{x}." + ext;
        tries.push(
          tryImg(url.replace("{z}", 3).replace("{y}", 3).replace("{x}", 2)).then(ok =>
            ok ? { url, lv, at: Date.parse(ts) } : Promise.reject(),
          ),
        );
      }
    try {
      return await Promise.any(tries);
    } catch {}
  }
  return null;
}
export async function setupClouds() {
  MAP.bird = birdFor(MAP.map.getCenter().lng);
  if (!MAP.bird) {
    for (const k of ["geo", "ir"]) SAT[k].tl = null;
    showSat();
    return;
  }
  for (const k of ["geo", "ir"]) {
    const hit = await findSat(k),
      c = SAT[k];
    if (hit) {
      c.tl = window.L.tileLayer(hit.url, {
        maxNativeZoom: hit.lv,
        maxZoom: 12,
        opacity: c.opacity,
        zIndex: 10,
        className: c.className,
        attribution: (k === "geo" ? "GeoColor: CIRA/NOAA" : "Infrared: " + MAP.bird.name) + ", NASA GIBS",
      });
      c.at = hit.at;
      c.hit = hit;
    }
    if (k === "geo" && !hit && MAP.sat === "geo") MAP.sat = "ir";
  }
  showSat();
}
// New satellite picture and radar frames, without rebuilding the map.
export async function refreshMap() {
  if (LOOP.timer) return;
  for (const k of ["geo", "ir"]) {
    SAT[k].tl?.remove();
    SAT[k].tl = null;
  }
  if (MAP.timer) playRadar();
  MAP.radar.forEach(l => l.remove());
  MAP.radar = [];
  await Promise.allSettled([setupClouds(), setupRadar()]);
}
export function showSat() {
  for (const k of ["geo", "ir"]) {
    const c = SAT[k];
    if (!c.tl) continue;
    if (MAP.sat === k) c.tl.addTo(MAP.map);
    else c.tl.remove();
  }
  document
    .querySelectorAll("[data-layer]")
    .forEach(b => b.classList.toggle("on", b.dataset.layer === "radar" ? MAP.on.radar : MAP.sat === b.dataset.layer));
  const c = SAT[MAP.sat],
    miss = MAP.bird ? ["geo", "ir"].filter(k => !SAT[k].tl).map(k => SAT[k].label) : [];
  if (!MAP.bird) {
    $("mapNote").textContent =
      "Radar: RainViewer, past 2 hours. No satellite pictures for this part of the world (NASA's map service covers the Americas, the Pacific, Asia and Australia). The cloud loop still shows the forecast.";
    return;
  }
  $("mapNote").textContent =
    "Radar: RainViewer, past 2 hours. " +
    (c?.tl
      ? "Clouds: " +
        MAP.bird.name +
        " " +
        c.label +
        " at " +
        clock(c.at) +
        (MAP.sat === "geo"
          ? ", true color by day, infrared with fog at night."
          : ", colored = cloud, red = coldest tops (tall storms), clear sky shows through.")
      : "Clouds hidden.") +
    (miss.length ? " Couldn't load " + miss.join(" or ") + "." : "");
}
export function toggleLayer(name) {
  if (name === "radar") {
    MAP.on.radar = !MAP.on.radar;
    showFrame(MAP.frame);
    showSat();
    return;
  }
  MAP.sat = MAP.sat === name ? null : name;
  store.set("sat", MAP.sat);
  if (LOOP.timer) {
    stopLoop();
    playLoop();
  } else showSat();
}
export async function playRadar() {
  const b = $("playBtn");
  if (MAP.timer) {
    clearInterval(MAP.timer);
    MAP.timer = null;
    b.textContent = "▶ Play radar";
    b.classList.remove("on");
    showFrame(MAP.radar.length - 1);
    clearMem();
    return;
  }
  if (!MAP.radar.length || MAP.radarLoading) return;
  if (!MAP.on.radar) {
    MAP.on.radar = true;
    showSat();
  }
  b.textContent = "Loading…";
  MAP.radarLoading = true;
  // Radar frames sit on the map invisibly, so their tiles may not have been fetched; nudge each one, then wait.
  await download(
    MAP.radar.flatMap(l => tileUrls(l.tpl, l.nz)),
    "Downloading radar frames",
  );
  const wait = preload(MAP.radar, "Drawing radar frames");
  MAP.radar.forEach(l => l.redraw());
  await wait;
  MAP.radarLoading = false;
  $("loopNote").textContent = "";
  b.textContent = "■ Stop radar";
  b.classList.add("on");
  let i = 0;
  MAP.timer = setInterval(() => {
    showFrame(i);
    i = (i + 1) % MAP.radar.length;
  }, 500);
}
export function moveMap() {
  if (OM.map) {
    OM.map.setView([S.place.lat, S.place.lon], OM.map.getZoom());
    OM.pin.setLatLng([S.place.lat, S.place.lon]);
  }
  if (!MAP.map) return;
  const p = S.place;
  MAP.map.setView([p.lat, p.lon], MAP.map.getZoom());
  MAP.pin.setLatLng([p.lat, p.lon]);
}

// ---------- more maps: light pollution, smoke, wildfires, temperature, wind ----------
export const EX = { kind: store.get("extra", ""), hr: 0, layer: null, grid: {} };
export const RAMPS = {
  temp: [
    [-10, "#7B3FB8"],
    [10, "#3D5BD9"],
    [32, "#4FC3F7"],
    [50, "#5CD67A"],
    [68, "#F4D35E"],
    [85, "#FF8A3D"],
    [100, "#E5383B"],
  ],
  smoke: [
    [0.1, "#C9B79C"],
    [0.25, "#D9A55B"],
    [0.5, "#C8682E"],
    [1, "#7A2E1F"],
  ],
  wind: [
    [0, "#7FD1FF"],
    [10, "#5CD67A"],
    [20, "#F4D35E"],
    [30, "#FF8A3D"],
    [45, "#E5383B"],
  ],
};
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const rampAt = (r, v) => {
  if (v <= r[0][0]) return hex(r[0][1]);
  for (let i = 1; i < r.length; i++)
    if (v <= r[i][0]) {
      const [a, ca] = r[i - 1],
        [b, cb] = r[i],
        k = (v - a) / (b - a),
        x = hex(ca),
        y = hex(cb);
      return x.map((c, j) => Math.round(c + (y[j] - c) * k));
    }
  return hex(r[r.length - 1][1]);
};
export const rampCss = r => "linear-gradient(90deg," + r.map(([, c]) => c).join(",") + ")";
// One shared forecast grid per data source, reused while the view stays inside it, so Open-Meteo isn't asked over and over.
// "wx" holds clouds, temperature and wind for both the cloud loop and the forecast maps; "aq" holds smoke.
export const GRID = { wx: store.get("grid.wx", null), aq: store.get("grid.aq", null), wait: 0 };
export const inside = (g, bb) => g && bb.getSouth() >= g.b[0] && bb.getNorth() <= g.b[1] && bb.getWest() >= g.b[2] && bb.getEast() <= g.b[3];
export async function grid(src, map = MAP.map) {
  const view = map.getBounds(),
    old = GRID[src];
  if (old && Date.now() - old.at < HOUR && inside(old, view)) return old;
  if (Date.now() < GRID.wait) throw new Error("Open-Meteo asked us to slow down; try again in a minute");
  const bb = view.pad(0.4),
    N = 11,
    b = [bb.getSouth(), bb.getNorth(), bb.getWest(), bb.getEast()],
    lats = [],
    lons = [];
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      lats.push((b[1] - ((b[1] - b[0]) * r) / (N - 1)).toFixed(2));
      lons.push((b[2] + ((b[3] - b[2]) * c) / (N - 1)).toFixed(2));
    }
  const q = "latitude=" + lats.join(",") + "&longitude=" + lons.join(",") + "&forecast_hours=9&timezone=GMT&timeformat=unixtime";
  const url =
    src === "aq"
      ? "https://air-quality-api.open-meteo.com/v1/air-quality?hourly=aerosol_optical_depth&" + q
      : src === "sea"
        ? "https://marine-api.open-meteo.com/v1/marine?hourly=wave_height,wave_period,wave_direction&" + q
        : "https://api.open-meteo.com/v1/forecast?hourly=cloud_cover,temperature_2m,wind_speed_10m,wind_direction_10m,cape,freezing_level_height,pressure_msl,visibility,dew_point_2m,uv_index&wind_speed_unit=mph&" +
          q;
  const r = await fetch(url);
  if (r.status === 429) {
    GRID.wait = Date.now() + 60000;
    throw new Error("Open-Meteo's free limit was hit; try again in a minute");
  }
  if (!r.ok) throw new Error("Open-Meteo answered " + r.status);
  const j = await r.json(),
    arr = Array.isArray(j) ? j : [j];
  GRID[src] = { at: Date.now(), N, b, times: arr[0].hourly.time.map(t => t * 1000), h: arr.map(x => x.hourly) };
  store.set("grid." + src, GRID[src]);
  return GRID[src];
}
export const gridData = () => grid("wx");
export function legend(html) {
  $("extraLeg").innerHTML = html;
  $("extraLeg").hidden = !html;
}
export function legendAppend(html) {
  $("extraLeg").insertAdjacentHTML("beforeend", " " + html);
  $("extraLeg").hidden = false;
}
export async function showExtra() {
  EX.layer?.remove();
  EX.layer = null;
  legend("");
  const k = EX.kind,
    step = ["smoke", "temp", "wind"].includes(k),
    force = EX.force;
  EX.force = false;
  $("hrStep").hidden = !step;
  $("extraSel").value = k;
  if (!k || !MAP.map) return;
  const L = window.L;
  try {
    if (k === "light") {
      EX.layer = L.tileLayer("https://djlorenz.github.io/astronomy/image_tiles/tiles" + LP_YEAR + "/tile_{z}_{x}_{y}.png", {
        minZoom: 2,
        maxNativeZoom: 8,
        maxZoom: 12,
        tileSize: 1024,
        zoomOffset: -2,
        opacity: 0.6,
        zIndex: 15,
        attribution:
          'Light pollution: <a href="https://djlorenz.github.io/astronomy/lp/" target="_blank" rel="noopener">D. Lorenz atlas ' +
          LP_YEAR +
          "</a>",
      }).addTo(MAP.map);
      legend(
        `<span>${lpZones()
          .filter((z, i) => i % 2 === 0 || z.z === "7b")
          .map(
            z =>
              `<span style="white-space:nowrap"><i style="background:${z.c};outline:1px solid var(--track)"></i>${z.z}${isFinite(z.mag) ? " ≥" + z.mag.toFixed(1) : ""}</span>`,
          )
          .join(
            " ",
          )}</span><br>Atlas zone and sky brightness in mag/arcsec² (higher = darker; 22.0 is a natural sky). Tap anywhere for the exact reading. Lorenz atlas ${LP_YEAR}.`,
      );
    } else if (k === "fire") {
      // NASA's fire layers are vector data, so ask NASA's map server (WMS) to draw them as pictures.
      const WMS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi",
        day = new Date(Date.now() - DAY).toISOString().slice(0, 10);
      const probe = name =>
        WMS +
        "?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:3857&BBOX=-10018754,2504688,-7514065,5009377&WIDTH=64&HEIGHT=64&FORMAT=image/png&TRANSPARENT=true&STYLES=&LAYERS=" +
        name +
        "&TIME=" +
        day;
      let name = null;
      for (const n of [
        "VIIRS_NOAA20_Thermal_Anomalies_375m_All",
        "VIIRS_SNPP_Thermal_Anomalies_375m_All",
        "MODIS_Combined_Thermal_Anomalies_All",
      ])
        if (await tryImg(probe(n))) {
          name = n;
          break;
        }
      const group = L.layerGroup();
      if (name)
        L.tileLayer
          .wms(WMS, {
            layers: name,
            format: "image/png",
            transparent: true,
            version: "1.1.1",
            styles: "",
            TIME: day,
            zIndex: 15,
            attribution: "Fire hot spots: NASA FIRMS / GIBS",
          })
          .addTo(group);
      // Named US wildfires from the National Interagency Fire Center, with size and containment.
      let named = 0;
      EX.fires = [];
      try {
        const r = await fetch(
          "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query?where=1%3D1&outFields=*&resultRecordCount=2000&f=geojson",
        );
        if (r.ok) {
          const gj = await r.json();
          for (const f of gj.features ?? []) {
            const q = f.properties ?? {},
              c = f.geometry?.coordinates;
            if (!c) continue;
            const acres = q.IncidentSize ?? q.DailyAcres ?? q.CalculatedAcres ?? null,
              pct = q.PercentContained ?? null,
              nm = q.IncidentName ?? q.POOName ?? "Wildfire";
            if (acres != null && acres < 10) continue;
            named++;
            (EX.fires ??= []).push({ name: nm, lat: c[1], lon: c[0] });
            L.circleMarker([c[1], c[0]], {
              radius: Math.max(4, Math.min(14, 3 + Math.log10((acres ?? 10) + 1) * 2.5)),
              color: "#2A0E05",
              weight: 1,
              bubblingMouseEvents: false,
              fillColor: pct >= 90 ? "#C9B79C" : "#FF7A1A",
              fillOpacity: 0.9,
            })
              .bindPopup(
                `<b>${esc(nm)}</b><br>${acres != null ? Math.round(acres).toLocaleString() + " acres" : "Size unknown"}${pct != null ? " · " + pct + "% contained" : ""}`,
              )
              .addTo(group);
          }
        }
      } catch {}
      if (!name && !named) throw new Error("NASA and NIFC fire data didn't answer");
      EX.layer = group.addTo(MAP.map);
      legend(
        `${name ? "Small red dots = hot spots NASA satellites saw since " + md(Date.now() - DAY) + "." : "NASA hot spots couldn't load."} ${named ? "Orange circles = " + named + " named US wildfires (10+ acres) from NIFC; tap one for size and containment. Tan = 90%+ contained." : ""}`,
      );
    } else if (k === "smoke") {
      // NASA's daily satellite measurement of haze and smoke (aerosol optical depth). Observed, not a forecast.
      const WMS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi",
        base = Date.now() - 18 * HOUR,
        day = new Date(base - EX.hr * DAY).toISOString().slice(0, 10);
      $("hrLabel").textContent = "Loading…";
      const probe = n =>
        WMS +
        "?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:3857&BBOX=-10018754,2504688,-7514065,5009377&WIDTH=64&HEIGHT=64&FORMAT=image/png&TRANSPARENT=true&STYLES=&LAYERS=" +
        n +
        "&TIME=" +
        day;
      let name = null;
      for (const n of [
        "MODIS_Combined_Value_Added_AOD",
        "MODIS_Terra_Aerosol_Optical_Depth",
        "MODIS_Aqua_Aerosol_Optical_Depth",
        "MODIS_Terra_Aerosol",
        "MODIS_Aqua_Aerosol",
      ])
        if (await tryImg(probe(n))) {
          name = n;
          break;
        }
      if (!name) throw new Error("NASA haze layer didn't answer");
      EX.layer = L.tileLayer
        .wms(WMS, {
          layers: name,
          format: "image/png",
          transparent: true,
          version: "1.1.1",
          styles: "",
          TIME: day,
          opacity: 0.75,
          zIndex: 15,
          attribution: "Haze and smoke: NASA MODIS / GIBS",
        })
        .addTo(MAP.map);
      $("hrLabel").textContent = EX.hr === 0 ? "Latest day" : md(base - EX.hr * DAY);
      $("hrPrev").disabled = false;
      $("hrNext").disabled = EX.hr === 0;
      legend(
        `Satellite-measured haze and smoke for ${md(base - EX.hr * DAY)} (aerosol optical depth). Yellow to red = more haze; above about 0.2 dims faint stars. Blank patches are where clouds blocked the view. Use ‹ to see earlier days.`,
      );
    } else {
      const ready = GRID.wx && Date.now() - GRID.wx.at < HOUR && inside(GRID.wx, MAP.map.getBounds());
      if (!ready && !force) {
        $("hrStep").hidden = true;
        legend(
          `<button class="chip on" id="gridBtn">Load ${k === "temp" ? "temperature" : "wind"} map for this view</button> <span>Loads on tap to stay within Open-Meteo's free limits.</span>`,
        );
        return;
      }
      $("hrLabel").textContent = "Loading…";
      const G = await gridData(k),
        hrs = G.times.filter(t => t > Date.now() - HOUR).length,
        i0 = G.times.length - hrs;
      EX.hr = Math.max(0, Math.min(hrs - 1, EX.hr));
      const h = i0 + EX.hr,
        t = G.times[h];
      $("hrLabel").textContent = EX.hr === 0 ? "Now" : (dayOf(t, zone()) !== today() ? wkday(t) + " " : "") + clock(t);
      $("hrPrev").disabled = EX.hr === 0;
      $("hrNext").disabled = EX.hr >= hrs - 1;
      const [s0, n0, w0, e0] = G.b,
        dy = (n0 - s0) / (G.N - 1) / 2,
        dx = (e0 - w0) / (G.N - 1) / 2;
      if (k === "wind") {
        EX.layer = L.layerGroup(
          G.h.map((x, n) => {
            const v = x.wind_speed_10m[h] ?? 0,
              dir = x.wind_direction_10m[h] ?? 0,
              [r, g2, b2] = rampAt(RAMPS.wind, v),
              r0 = Math.floor(n / G.N),
              c0 = n % G.N;
            return L.marker([n0 - ((n0 - s0) * r0) / (G.N - 1), w0 + ((e0 - w0) * c0) / (G.N - 1)], {
              interactive: false,
              icon: L.divIcon({
                className: "windarrow",
                iconSize: [22, 22],
                html: `<svg viewBox="0 0 20 20" style="transform:rotate(${dir + 180}deg)"><path d="M10 1.5l5 14-5-3.5-5 3.5z" fill="rgb(${r},${g2},${b2})" stroke="#0B1220" stroke-width=".8"/></svg>`,
              }),
            });
          }),
        ).addTo(MAP.map);
        legend(
          `Wind 10 m above ground, mph <span class="ramp" style="background:${rampCss(RAMPS.wind)}"></span> 0 · 10 · 20 · 30 · 45+. Arrows point where the wind is blowing.`,
        );
      } else {
        const cv = document.createElement("canvas");
        cv.width = cv.height = G.N;
        const g = cv.getContext("2d"),
          img = g.createImageData(G.N, G.N);
        G.h.forEach((x, n) => {
          if (n >= G.N * G.N) return;
          if (k === "temp") {
            const f = (x.temperature_2m[h] ?? 0) * 1.8 + 32;
            img.data.set([...rampAt(RAMPS.temp, f), 150], n * 4);
          } else {
            const a = x.aerosol_optical_depth[h] ?? 0;
            if (a >= 0.1) img.data.set([...rampAt(RAMPS.smoke, a), Math.min(210, 80 + a * 200)], n * 4);
          }
        });
        g.putImageData(img, 0, 0);
        EX.layer = L.imageOverlay(
          cv.toDataURL(),
          [
            [s0 - dy, w0 - dx],
            [n0 + dy, e0 + dx],
          ],
          { zIndex: 15, className: "fc" },
        ).addTo(MAP.map);
        legend(
          k === "temp"
            ? `Temperature forecast, °F <span class="ramp" style="background:${rampCss(RAMPS.temp)}"></span> −10 · 32 · 68 · 100. One square per forecast point.`
            : `Smoke and haze (aerosol depth) <span class="ramp" style="background:${rampCss(RAMPS.smoke)}"></span> 0.1 · 0.25 · 0.5 · 1+. Clear below 0.1; above 0.2 dims faint stars.`,
        );
      }
    }
  } catch (e) {
    legend("Couldn't load this map: " + esc(e.message));
    $("hrLabel").textContent = "--";
  }
}

export const lpHtml = v =>
  `<b>${v.mpsas.toFixed(2)} mag/arcsec²</b> <span style="display:inline-block;width:10px;height:10px;background:${v.color};outline:1px solid #888"></span> zone ${v.zone}<br>Artificial light = ${v.ratio < 0.1 ? v.ratio.toFixed(3) : v.ratio.toFixed(2)}× the natural sky<br><small>Sky brightness straight overhead (Lorenz atlas ${LP_YEAR}).</small>`;
// ---------- cloud loop: past satellite pictures, then the model's forecast cloud cover ----------
export const LOOP = { hours: store.get("loopH", 6), fc: store.get("loopFc", true), frames: [], i: 0, timer: null, fcLayers: [] };
export const STEP = { 3: 30, 6: 30, 12: 30 };
export function satFrames(k) {
  const c = SAT[k];
  if (!c?.hit) return [];
  const iso = t => new Date(t).toISOString().slice(0, 19) + "Z",
    latest = c.hit.at,
    step = STEP[LOOP.hours] * 60000,
    out = [];
  for (let t = latest - LOOP.hours * HOUR; t <= latest; t += step) {
    const url = c.hit.url.replace(iso(latest), iso(t));
    out.push({
      at: t,
      kind: "sat",
      tpl: url,
      nz: c.hit.lv,
      layer: window.L.tileLayer(url, { maxNativeZoom: c.hit.lv, maxZoom: 12, opacity: 0, zIndex: 11, className: c.className }),
    });
  }
  return out;
}
// Forecast clouds: one Open-Meteo request for a grid of points around the map, drawn as soft white shading.
export async function forecastFrames() {
  const G = await grid("wx"),
    grd = { N: G.N, b: G.b, times: G.times, v: G.h.map(x => x.cloud_cover) };
  const [s0, n0, w0, e0] = grd.b,
    half = [(n0 - s0) / (grd.N - 1) / 2, (e0 - w0) / (grd.N - 1) / 2],
    out = [];
  // No smoothing: each grid point is drawn as one square of its own forecast value.
  const bounds = [
    [s0 - half[0], w0 - half[1]],
    [n0 + half[0], e0 + half[1]],
  ];
  grd.times.forEach((t, h) => {
    if (t < Date.now() - HOUR / 2 || t > Date.now() + 8.5 * HOUR) return;
    const cv = document.createElement("canvas");
    cv.width = cv.height = grd.N;
    const g = cv.getContext("2d"),
      img = g.createImageData(grd.N, grd.N);
    grd.v.forEach((series, k) => {
      if (k >= grd.N * grd.N) return;
      const a = Math.max(0, Math.min(100, series[h] ?? 0));
      img.data.set([235, 240, 248, Math.round((a / 100) * 190)], k * 4);
    });
    g.putImageData(img, 0, 0);
    out.push({ at: t, kind: "fc", layer: window.L.imageOverlay(cv.toDataURL(), bounds, { opacity: 0, zIndex: 12, className: "fc" }) });
  });
  return out;
}
// ---------- frame downloads ----------
// Frames are downloaded into memory first (held as decoded pictures), then drawn, so playback doesn't wait on the network.
// The memory is let go when a loop stops, when the app goes to the background, and when it's closed.
export const MEM = { imgs: [] };
export function tileUrls(tpl, nativeZoom) {
  const z = Math.min(Math.round(MAP.map.getZoom()), nativeZoom),
    b = MAP.map.getBounds(),
    n = 2 ** z,
    out = [];
  const a = MAP.map.project(b.getNorthWest(), z).divideBy(256).floor(),
    c = MAP.map.project(b.getSouthEast(), z).divideBy(256).floor();
  for (let y = Math.max(0, a.y); y <= Math.min(n - 1, c.y); y++)
    for (let x = a.x; x <= c.x; x++)
      out.push(
        tpl
          .replace("{z}", z)
          .replace("{y}", y)
          .replace("{x}", ((x % n) + n) % n),
      );
  return out;
}
export async function download(urls, label) {
  const n = urls.length;
  let done = 0,
    next = 0;
  $("loopNote").textContent = label + " 0/" + n + "…";
  const one = url =>
    new Promise(res => {
      const im = new Image(),
        t = setTimeout(res, 12000);
      im.onload = im.onerror = () => {
        clearTimeout(t);
        res();
      };
      im.src = url;
      MEM.imgs.push(im);
    });
  const worker = async () => {
    while (next < n) {
      await one(urls[next++]);
      done++;
      if (done % 4 === 0 || done === n) $("loopNote").textContent = label + " " + done + "/" + n + "…";
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
}
export function clearMem() {
  MEM.imgs.forEach(im => {
    im.onload = im.onerror = null;
    im.src = "";
  });
  MEM.imgs = [];
}
// Resolves once a layer's pictures have loaded (or after 12 seconds, so one slow tile can't stall the loop).
export const loaded = layer =>
  new Promise(res => {
    const t = setTimeout(res, 12000);
    layer.once("load", () => {
      clearTimeout(t);
      res();
    });
  });
export async function preload(layers, label) {
  let done = 0;
  const n = layers.length;
  $("loopNote").textContent = label + " 0/" + n + "…";
  await Promise.all(
    layers.map(l =>
      loaded(l).then(() => {
        done++;
        $("loopNote").textContent = label + " " + done + "/" + n + "…";
      }),
    ),
  );
}
export async function buildLoop() {
  stopLoop(true);
  $("loopNote").textContent = "Loading frames…";
  LOOP.frames.forEach(f => f.layer.remove());
  const k = MAP.sat ?? "ir",
    past = satFrames(k);
  let fut = [];
  if (LOOP.fc) {
    try {
      fut = await forecastFrames();
    } catch (e) {
      $("loopNote").textContent = "Forecast clouds couldn't load (" + e.message + "). ";
    }
  }
  LOOP.frames = [...past, ...fut];
  await download(
    past.flatMap(f => tileUrls(f.tpl, f.nz)),
    "Downloading cloud frames",
  );
  const wait = preload(
    LOOP.frames.map(f => f.layer),
    "Drawing cloud frames",
  );
  LOOP.frames.forEach(f => f.layer.addTo(MAP.map));
  await wait;
  return LOOP.frames.length;
}
export function showLoop(i) {
  LOOP.i = i;
  LOOP.frames.forEach((f, n) => f.layer.setOpacity(n === i ? (f.kind === "fc" ? 1 : SAT[MAP.sat ?? "ir"].opacity) : 0));
  const f = LOOP.frames[i];
  if (!f) return;
  const day = dayOf(f.at, zone()) !== today() ? wkday(f.at) + " " : "";
  $("loopTime").textContent = (f.kind === "fc" ? "Forecast " : "Satellite ") + day + clock(f.at);
  $("loopTime").classList.toggle("fcnow", f.kind === "fc");
}
export function stopLoop(quiet) {
  if (LOOP.timer) clearInterval(LOOP.timer);
  LOOP.timer = null;
  LOOP.frames.forEach(f => f.layer.remove());
  LOOP.frames = [];
  clearMem();
  $("loopBtn").textContent = "▶ Play clouds";
  $("loopBtn").classList.remove("on");
  if (!quiet) {
    $("loopTime").textContent = "";
    showSat();
  }
}
export async function playLoop() {
  if (LOOP.timer) {
    stopLoop();
    return;
  }
  if (!MAP.map) return;
  $("loopBtn").textContent = "■ Stop clouds";
  $("loopBtn").classList.add("on");
  const n = await buildLoop();
  if (!n) {
    $("loopNote").textContent += "No cloud frames to play.";
    stopLoop();
    return;
  }
  for (const c of Object.values(SAT)) c.tl?.remove();
  const past = LOOP.frames.filter(f => f.kind === "sat").length,
    fut = n - past;
  $("loopNote").textContent =
    `${past} satellite pictures over the last ${LOOP.hours} hours` +
    (fut ? `, then ${fut} hours of forecast cloud cover (weather model, one square per forecast point)` : "") +
    ".";
  let i = 0;
  showLoop(0);
  LOOP.timer = setInterval(
    () => {
      i = (i + 1) % n;
      showLoop(i);
    },
    LOOP.frames[i]?.kind === "fc" ? 700 : 450,
  );
}
export function setLoopOpt(b) {
  if (b.dataset.h) {
    LOOP.hours = +b.dataset.h;
    store.set("loopH", LOOP.hours);
  }
  if (b.dataset.fc != null) {
    LOOP.fc = !LOOP.fc;
    store.set("loopFc", LOOP.fc);
  }
  document.querySelectorAll("[data-h]").forEach(x => x.classList.toggle("on", +x.dataset.h === LOOP.hours));
  $("fcBtn").classList.toggle("on", LOOP.fc);
  if (LOOP.timer) {
    stopLoop();
    playLoop();
  }
}
