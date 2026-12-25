// Sky Tonight web app: entry point. Loads data, renders every panel, wires up the controls.
// Features live in their own files (core, now, tonight, forecast, events, map, aurora, tap, other).
import {
  JANE,
  loadAir,
  loadAirNow,
  loadEvents,
  loadModel,
  loadNws,
  loadStation,
  loadSynoptic,
  nameSpot,
  nwsPoint,
  placeLabel,
  searchPlaces,
} from "./data.js?v=1798181928";
import "./extras.js?v=1798181928";
import { $, F, S, esc, store } from "./core.js?v=1798181928";
import { showMilkyWay } from "./milkyway.js?v=1798181928";
import { AUR, renderAurora, showAurora } from "./aurora.js?v=1798181928";
import { computeRatings, renderEvents, renderNext } from "./events.js?v=1798181928";
import { renderAir, renderDaily, renderHourly } from "./forecast.js?v=1798181928";
import {
  EX,
  GRID,
  LOOP,
  MAP,
  clearMem,
  initMap,
  inside,
  moveMap,
  playLoop,
  playRadar,
  refreshMap,
  setLoopOpt,
  showExtra,
  stopLoop,
  toggleLayer,
} from "./map.js?v=1798181928";
import { renderNow } from "./now.js?v=1798181928";
import { OM, OT, renderOther, renderOtherMap } from "./other.js?v=1798181928";
import { renderTonight } from "./tonight.js?v=1798181928";
import "./tap.js?v=1798181928"; // tap-for-details listener
import { showDeep } from "./deepsky.js?v=1798181928";

// ---------- loading ----------
function status(text, err) {
  const el = $("status");
  el.textContent = text ?? "";
  el.className = "status" + (err ? " err" : "");
}

async function loadAll() {
  if (S.loading) return;
  S.loading = true;
  status("Updating…");
  const p = S.place;
  const [w, aq, ev, pt, an] = await Promise.allSettled([loadModel(p), loadAir(p), loadEvents(), nwsPoint(p), loadAirNow()]);
  S.an = an.status === "fulfilled" ? an.value : null;
  const errs = [];
  if (w.status === "fulfilled") S.w = w.value;
  else {
    S.w = null;
    errs.push("weather");
  }
  S.aq = aq.status === "fulfilled" ? aq.value : null;
  if (ev.status === "fulfilled") S.ev = ev.value;
  else errs.push("the ASTRO sheet");
  S.us = pt.status === "fulfilled" && !!pt.value;
  if (!S.us && S.src !== "model") S.src = "model";
  if (S.src === "syn") S.src = null; // Unofficial stations (Synoptic) is on the back burner; its option is hidden
  if (S.src == null) S.src = S.us ? "nws" : "model";
  await loadSource(errs);
  S.loading = false;
  render();
  computeRatings();
  status(errs.length ? "Couldn't load " + errs.join(" and ") + ". Pull to refresh or tap ↻." : "", errs.length > 0);
}
async function loadSource(errs = []) {
  S.nw = S.st = null;
  if (S.src === "nws") {
    try {
      S.nw = await loadNws(S.place);
    } catch (e) {
      errs.push("NWS (" + e.message + ")");
    }
  }
  if (S.src === "st") {
    try {
      S.st = await loadStation(S.place);
    } catch (e) {
      errs.push("the station (" + e.message + ")");
    }
  }
  if (S.src === "syn") {
    const tok = store.get("synToken", "");
    if (tok)
      try {
        S.st = await loadSynoptic(S.place, tok);
      } catch (e) {
        errs.push("unofficial stations (" + e.message + ")");
      }
  }
}

// ---------- places ----------
function setPlace(p) {
  S.place = p;
  store.set("place", p);
  S.src = null;
  store.set("src", null);
  S.rate = null;
  moveMap();
  render();
  loadAll();
}
function renderSaved() {
  $("savedList").innerHTML = S.saved
    .map(
      (p, i) =>
        `<div class="pl${p.id === S.place.id || (p.lat === S.place.lat && p.lon === S.place.lon) ? " cur" : ""}"><button type="button" data-go="${i}">${esc(placeLabel(p))}${p.elev ? ` <small>${Math.round(p.elev * 3.281).toLocaleString()} ft</small>` : ""}</button>${p.id === "home" ? "" : `<button type="button" data-del="${i}" aria-label="Remove ${esc(p.name)}">✕</button>`}</div>`,
    )
    .join("");
}
async function findPlaces() {
  const q = $("placeIn").value.trim();
  if (!q) return;
  const ll = parseLatLon(q);
  if (ll) {
    $("placeMsg").textContent = "";
    const n = await nameSpot(ll.lat, ll.lon).catch(() => ({ name: "My location" }));
    const name = n.name === "My location" || !n.name ? ll.lat.toFixed(4) + ", " + ll.lon.toFixed(4) : "Near " + n.name;
    showResults([{ id: "c" + Date.now(), ...n, name, lat: ll.lat, lon: ll.lon }]);
    return;
  }
  if (/jane\s*bald|roan/i.test(q)) {
    showResults([JANE]);
    return;
  }
  $("placeMsg").textContent = "Searching…";
  try {
    const r = await searchPlaces(q);
    showResults(r);
    $("placeMsg").textContent = r.length ? "" : "No town found for " + q + ". Try adding the state, like Boone, NC.";
  } catch (e) {
    $("placeMsg").textContent = "Search failed: " + e.message;
  }
}
// Coordinates typed as decimals ("36.1048, -82.1206") or degrees-minutes-seconds ("36°06'17"N 82°07'14"W").
function parseLatLon(q) {
  const t = q.trim().toUpperCase();
  let m = t.match(/^([-+]?\d{1,2}(?:\.\d+)?)\s*[°]?\s*([NS])?[\s,;]+([-+]?\d{1,3}(?:\.\d+)?)\s*[°]?\s*([EW])?$/);
  let lat, lon;
  if (m) {
    // A letter (N/S/E/W) decides the side even if a minus sign is typed too ("-82.37° W" is still west).
    lat = m[2] ? Math.abs(+m[1]) * (m[2] === "S" ? -1 : 1) : +m[1];
    lon = m[4] ? Math.abs(+m[3]) * (m[4] === "W" ? -1 : 1) : +m[3];
  } else {
    const parts = [...t.matchAll(/(\d{1,3})\s*[°D\s]\s*(\d{1,2}(?:\.\d+)?)?\s*['′M]?\s*(\d{1,2}(?:\.\d+)?)?\s*["″S]?\s*([NSEW])/g)];
    if (parts.length !== 2) return null;
    const dms = x => (+x[1] + (+x[2] || 0) / 60 + (+x[3] || 0) / 3600) * (/[SW]/.test(x[4]) ? -1 : 1);
    const a = parts.find(x => /[NS]/.test(x[4])),
      b = parts.find(x => /[EW]/.test(x[4]));
    if (!a || !b) return null;
    lat = dms(a);
    lon = dms(b);
  }
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  return { lat: +lat.toFixed(5), lon: +lon.toFixed(5) };
}
let found = [];
function showResults(list) {
  found = list;
  $("results").innerHTML = list
    .map(
      (p, i) =>
        `<div class="pl"><button type="button" data-pick="${i}">${esc(placeLabel(p))}${p.cc && p.cc !== "US" ? " <small>" + esc(p.cc) + "</small>" : ""}</button><button type="button" data-save="${i}" aria-label="Save ${esc(p.name)}">☆ Save</button></div>`,
    )
    .join("");
}
function useGps() {
  if (!navigator.geolocation) {
    $("placeMsg").textContent = "This browser can't share your location.";
    return;
  }
  $("placeMsg").textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const lat = +pos.coords.latitude.toFixed(4),
        lon = +pos.coords.longitude.toFixed(4),
        n = await nameSpot(lat, lon);
      const p = { id: "gps", ...n, lat, lon };
      $("placeMsg").textContent = "";
      showResults([p]);
      setPlace(p);
      $("placeDlg").close();
    },
    err => {
      $("placeMsg").textContent =
        err.code === 1 ? "Location permission was denied. Allow it in your browser settings." : "Couldn't get your location.";
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 },
  );
}

// Follow my location: keep the selected place on the phone's position as you move (re-centres after about 1 km).
let followId = null;
function setFollow(on) {
  store.set("followLoc", on);
  const box = $("followLoc");
  if (box) box.checked = on;
  if (followId != null) navigator.geolocation?.clearWatch(followId);
  followId = null;
  if (!on || !navigator.geolocation) return;
  followId = navigator.geolocation.watchPosition(
    async pos => {
      const lat = +pos.coords.latitude.toFixed(4),
        lon = +pos.coords.longitude.toFixed(4),
        p0 = S.place;
      const km = Math.hypot((lat - p0.lat) * 111.32, (lon - p0.lon) * 111.32 * Math.cos((lat * Math.PI) / 180));
      if (p0.id === "gps" && km < 1) return;
      const n = await nameSpot(lat, lon);
      setPlace({ id: "gps", ...n, lat, lon });
    },
    err => {
      if (err.code === 1) {
        $("placeMsg").textContent = "Location permission was denied. Allow it in your browser settings.";
        setFollow(false);
      }
    },
    { enableHighAccuracy: true, maximumAge: 60000, timeout: 30000 },
  );
}

// ---------- wiring ----------
function render() {
  if (OT.seen) renderOther();
  renderNow();
  if (S.aur) renderAurora();
  else renderTonight();
  renderHourly();
  renderDaily();
  renderAir();
  renderNext();
  renderEvents();
}
{
  $("placeBtn").addEventListener("click", () => {
    renderSaved();
    $("eyeIn").value = Math.round((S.place.eye ?? 2) * 3.281);
    $("placeMsg").textContent = "";
    $("placeDlg").showModal();
  });
  $("findBtn").addEventListener("click", findPlaces);
  $("placeIn").addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      findPlaces();
    }
  });
  $("gpsBtn").addEventListener("click", useGps);
  $("eyeBtn").addEventListener("click", () => {
    const ft = parseFloat($("eyeIn").value);
    if (!(ft >= 0 && ft <= 2000)) {
      $("placeMsg").textContent = "Enter a height from 0 to 2,000 ft.";
      return;
    }
    const eye = +(ft / 3.281).toFixed(1),
      p = { ...S.place, eye };
    const i = S.saved.findIndex(x => x.lat === p.lat && x.lon === p.lon);
    if (i >= 0) {
      S.saved[i] = { ...S.saved[i], eye };
      store.set("saved", S.saved);
    }
    setPlace(p);
    $("placeMsg").textContent = `Eye height set to ${Math.round(ft)} ft above the ground here. The skyline and peaks will update.`;
  });
  // Pick a spot on a map inside the Places menu.
  const PK = { map: null, pin: null, ll: null };
  $("pickBtn").addEventListener("click", () => {
    const w = $("pickWrap"),
      open = w.hidden;
    w.hidden = !open;
    $("pickBtn").textContent = open ? "Hide the map" : "Pick a spot on the map";
    if (!open || !window.L) return;
    const L = window.L,
      p = S.place;
    if (!PK.map) {
      PK.map = L.map("pickMap", { zoomControl: true }).setView([p.lat, p.lon], 12);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(
        PK.map,
      );
      PK.map.on("click", e => {
        const lat = +e.latlng.lat.toFixed(5),
          lon = +(((e.latlng.lng + 540) % 360) - 180).toFixed(5);
        PK.ll = { lat, lon };
        if (PK.pin) PK.pin.setLatLng(e.latlng);
        else
          PK.pin = L.circleMarker(e.latlng, { radius: 8, color: "#1B2633", weight: 2, fillColor: "#E9D99A", fillOpacity: 1 }).addTo(PK.map);
        $("pickNote").textContent =
          `${lat.toFixed(5)}, ${lon.toFixed(5)} · accurate to about ${PK.map.getZoom() >= 16 ? "a few" : PK.map.getZoom() >= 13 ? "tens of" : "hundreds of"} meters at this zoom`;
        $("pickUse").disabled = false;
      });
    } else PK.map.setView([p.lat, p.lon], Math.max(PK.map.getZoom(), 12));
    setTimeout(() => PK.map.invalidateSize(), 50);
  });
  $("pickUse").addEventListener("click", async () => {
    if (!PK.ll) return;
    const { lat, lon } = PK.ll;
    $("pickUse").disabled = true;
    $("pickUse").textContent = "Moving here…";
    const n = await nameSpot(lat, lon).catch(() => ({ name: "My location" }));
    const name = n.name === "My location" || !n.name ? lat.toFixed(4) + ", " + lon.toFixed(4) : "Near " + n.name;
    const pl = { id: "c" + Date.now(), ...n, name, lat, lon };
    showResults([pl]); // so it can be starred / saved
    setPlace(pl);
    $("pickUse").textContent = "Use this spot";
    $("placeMsg").textContent = "Moved to the picked spot. Tap ☆ Save to keep it in your places.";
  });
  $("followLoc").addEventListener("change", e => setFollow(e.target.checked));
  if (store.get("followLoc", false)) setFollow(true);
  $("placeForm").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.go != null) {
      setPlace(S.saved[+b.dataset.go]);
      $("placeDlg").close();
    }
    if (b.dataset.del != null) {
      S.saved.splice(+b.dataset.del, 1);
      store.set("saved", S.saved);
      renderSaved();
    }
    if (b.dataset.pick != null) {
      setPlace(found[+b.dataset.pick]);
      $("placeDlg").close();
    }
    if (b.dataset.save != null) {
      const p = found[+b.dataset.save];
      if (!S.saved.some(x => x.lat === p.lat && x.lon === p.lon)) {
        S.saved.push(p.id === "gps" ? { ...p, id: "s" + Date.now() } : p);
        store.set("saved", S.saved);
      }
      b.textContent = "★ Saved";
      renderSaved();
    }
  });
  // Synoptic token: typed once, kept only in this browser.
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-syntok]");
    if (!b) return;
    const v = ($("synTok")?.value || "").trim();
    if (b.dataset.syntok === "clear") store.set("synToken", "");
    else if (v) store.set("synToken", v);
    status("Updating…");
    const errs = [];
    await loadSource(errs);
    render();
    status(errs.length ? "Couldn't load " + errs.join(", ") : "", errs.length > 0);
  });
  $("srcSel").addEventListener("change", async e => {
    S.src = e.target.value;
    store.set("src", S.src);
    status("Updating…");
    const errs = [];
    await loadSource(errs);
    render();
    status(errs.length ? "Couldn't load " + errs.join(", ") : "", errs.length > 0);
  });
  // Wide layout: only when switched on at the bottom of the page, and only on screens 900 px and wider.
  // Width comes from the page's own layout width, and is re-checked shortly after launch, because a Home screen app on a
  // Fold can report a wrong (desktop-sized) width for a moment while it opens.
  // Chrome's "Desktop site" mode (on by default for big screens like an unfolded Fold) lays the page out ~1000 px wide and
  // shrinks it to fit, making everything tiny. On touch screens, scale the app back up to the screen's real width.
  const fitDesktopSite = () => {
    const el = document.documentElement;
    el.style.zoom = "";
    if (!matchMedia("(pointer: coarse)").matches) return 1;
    // Two signs of a shrunk page: Chrome zoomed the view out to fit (scale under 1), or the layout is wider than the screen.
    const sc = window.visualViewport?.scale ?? 1,
      lay = el.clientWidth,
      real = screen.width;
    const z = Math.max(sc < 0.95 ? 1 / sc : 1, real && lay > real * 1.08 ? lay / real : 1);
    if (z > 1.05) {
      el.style.zoom = z.toFixed(3);
      return z;
    }
    return 1;
  };
  // Wide layout cards go in independent columns (each stacks on its own), so a tall card never leaves a gap beside it.
  // Columns are chosen to come out roughly the same height. Leaving the wide layout puts every card back in order.
  const COLS = {
    2: [
      ["tonight", "map", "events"],
      ["nextEvent", "hourly", "daily", "air", "other"],
    ],
    3: [
      ["tonight", "other"],
      ["map", "events"],
      ["nextEvent", "hourly", "daily", "air"],
    ],
  };
  const ORDER = [...document.querySelectorAll("main > *")];
  let COLS_N = 0;
  const arrangeCols = n => {
    if (n === COLS_N) return;
    COLS_N = n;
    const main = document.querySelector("main");
    const old = document.querySelector(".dcols");
    if (old) {
      const foot = main.querySelector(":scope > footer");
      for (const el of ORDER) if (el.tagName !== "FOOTER") main.insertBefore(el, foot);
      old.remove();
    }
    if (!n) return;
    const wrap = document.createElement("div");
    wrap.className = "dcols c" + n;
    for (const ids of COLS[n]) {
      const col = document.createElement("div");
      col.className = "dcol";
      for (const id of ids) if ($(id)) col.append($(id));
      wrap.append(col);
    }
    $("now").after(wrap);
  };
  const applyLayout = () => {
    const z = fitDesktopSite(),
      w = Math.min(window.innerWidth || 9999, document.documentElement.clientWidth || 9999, window.visualViewport?.width || 9999) / z,
      desk = !!store.get("wide", false) && w >= 900; // wide layout only when switched on (bottom of the page)
    const n = desk ? (w >= 1300 ? 3 : 2) : 0;
    if (document.documentElement.classList.contains("desk") === desk && n === COLS_N) return;
    document.documentElement.classList.toggle("desk", desk);
    document.documentElement.classList.remove("desk2");
    arrangeCols(n);
    setTimeout(() => {
      MAP.map?.invalidateSize();
      OM.map?.invalidateSize();
      AUR.map?.invalidateSize();
    }, 50);
  };
  const syncSw = () => {
    const on = !!store.get("wide", false);
    $("layoutSw").setAttribute("aria-pressed", on);
    $("layoutSw").textContent = on ? "Phone layout" : "Wide layout";
  };
  $("layoutSw").addEventListener("click", () => {
    store.set("wide", !store.get("wide", false));
    syncSw();
    applyLayout();
    if (document.documentElement.classList.contains("desk")) scrollTo({ top: 0 });
  });
  syncSw();
  addEventListener("resize", () => {
    clearTimeout(S.rz);
    S.rz = setTimeout(applyLayout, 150);
  });
  window.visualViewport?.addEventListener("resize", () => {
    clearTimeout(S.rz);
    S.rz = setTimeout(applyLayout, 150);
  });
  addEventListener("orientationchange", () => setTimeout(applyLayout, 300));
  document.addEventListener("fullscreenchange", () => {
    for (const ms of [100, 400, 1000]) setTimeout(applyLayout, ms);
  });
  addEventListener("load", applyLayout);
  addEventListener("pageshow", applyLayout);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) setTimeout(applyLayout, 100);
  });
  applyLayout();
  for (const ms of [250, 800, 2000]) setTimeout(applyLayout, ms);
  // Red mode also goes fully fullscreen (hiding the status and navigation bars). Browsers only allow that right after a tap,
  // so turning red mode on does it; if the app reopens already in red mode, the first tap does it.
  const goFull = () => {
    if (!document.documentElement.classList.contains("red") || document.fullscreenElement || !document.documentElement.requestFullscreen)
      return;
    document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  };
  addEventListener("pointerup", goFull, { passive: true });
  const setRed = on => {
    document.documentElement.classList.toggle("red", on);
    $("redBtn").classList.toggle("on", on);
    $("redBtn").setAttribute("aria-pressed", on);
    document.querySelector('meta[name="theme-color"]').content = on ? "#000000" : "#1B2633";
    store.set("red", on);
  };
  setRed(store.get("red", false));
  $("redBtn").addEventListener("click", () => {
    const on = !document.documentElement.classList.contains("red");
    setRed(on);
    if (on) goFull();
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  });
  $("unitBtn").addEventListener("click", () => {
    S.unit = F() ? "C" : "F";
    store.set("unit", S.unit);
    render();
  });
  $("refreshBtn").addEventListener("click", loadAll);
  $("otherSel").addEventListener("change", e => {
    OT.kind = e.target.value;
    store.set("other", OT.kind);
    renderOther();
  });
  $("omLoad").addEventListener("click", () => {
    OM.force = true;
    const src = OT.kind === "sea" ? "sea" : "wx";
    if (GRID[src] && !inside(GRID[src], OM.map.getBounds())) GRID[src] = null;
    renderOtherMap();
  });
  $("omPrev").addEventListener("click", () => {
    OM.hr--;
    renderOtherMap();
  });
  $("omNext").addEventListener("click", () => {
    OM.hr++;
    renderOtherMap();
  });
  new IntersectionObserver(
    (es, o) => {
      if (es.some(x => x.isIntersecting)) {
        o.disconnect();
        OT.seen = true;
        renderOther();
      }
    },
    { rootMargin: "200px" },
  ).observe($("other"));
  $("auroraBtn").addEventListener("click", () => showAurora(!S.aur));
  $("mwBtn").addEventListener("click", () => showMilkyWay(!S.mw));
  $("days").addEventListener("click", e => {
    if (!e.target.closest("#daysMore")) return;
    S.daysAll = !S.daysAll;
    renderDaily();
  });
  $("twPrev").addEventListener("click", () => {
    S.twOff = (S.twOff ?? 0) - 1;
    renderTonight();
  });
  $("twNext").addEventListener("click", () => {
    S.twOff = (S.twOff ?? 0) + 1;
    renderTonight();
  });
  $("twToday").addEventListener("click", () => {
    S.twOff = 0;
    renderTonight();
  });
  $("twMode").addEventListener("click", () => {
    S.tw = S.tw === "split" ? "one" : "split";
    store.set("tw", S.tw);
    renderTonight();
    renderEvents();
  });
  $("nextEvent").addEventListener("click", () => {
    const k = $("nextEvent").dataset.key;
    S.evMode = "up";
    S.open.add(k);
    document.querySelectorAll("[data-ev]").forEach(x => x.classList.toggle("on", x.dataset.ev === "up"));
    renderEvents();
    $("events").scrollIntoView({ behavior: "smooth" });
  });
  document.querySelectorAll("[data-ev]").forEach(b =>
    b.addEventListener("click", () => {
      S.evMode = b.dataset.ev;
      document.querySelectorAll("[data-ev]").forEach(x => x.classList.toggle("on", x === b));
      renderEvents();
    }),
  );
  $("evList").addEventListener("click", e => {
    const b = e.target.closest("button[data-key]");
    if (!b) return;
    const k = b.dataset.key;
    S.open.has(k) ? S.open.delete(k) : S.open.add(k);
    renderEvents();
  });
  document.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => toggleLayer(b.dataset.layer)));
  $("playBtn").addEventListener("click", playRadar);
  $("loopBtn").addEventListener("click", playLoop);
  $("extraSel").addEventListener("change", e => {
    EX.kind = e.target.value;
    EX.hr = 0;
    store.set("extra", EX.kind);
    showExtra();
  });
  $("hrPrev").addEventListener("click", () => {
    EX.hr += EX.kind === "smoke" ? 1 : -1;
    showExtra();
  });
  $("hrNext").addEventListener("click", () => {
    EX.hr += EX.kind === "smoke" ? -1 : 1;
    showExtra();
  });
  $("extraLeg").addEventListener("click", e => {
    if (e.target.closest("#gridBtn")) {
      EX.force = true;
      if (!inside(GRID.wx, MAP.map.getBounds())) GRID.wx = null;
      showExtra();
    }
  });
  document.querySelectorAll("[data-h],[data-fc]").forEach(b => b.addEventListener("click", () => setLoopOpt(b)));
  setLoopOpt({ dataset: {} });
  const io = new IntersectionObserver(
    es => {
      if (es.some(x => x.isIntersecting)) {
        io.disconnect();
        initMap();
      }
    },
    { rootMargin: "300px" },
  );
  io.observe($("mapBox"));
  const letGo = () => {
    if (LOOP.timer) stopLoop();
    if (MAP.timer) playRadar();
    clearMem();
  };
  addEventListener("pagehide", letGo);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) letGo();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && S.lastLoad && Date.now() - S.lastLoad > 15 * 60000) {
      S.lastLoad = Date.now();
      loadAll();
    }
  });
  setInterval(() => {
    if (!document.hidden) {
      S.lastLoad = Date.now();
      loadAll();
    }
  }, 30 * 60000);
  setInterval(() => {
    if (!document.hidden && MAP.map) refreshMap();
  }, 10 * 60000);
  setInterval(() => {
    if (!document.hidden && !S.loading) (renderNow(), renderTonight());
  }, 60000);
  S.lastLoad = Date.now();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith("sky.fc:")) localStorage.removeItem(k);
    }
  } catch {}
  window.SKYDEBUG = { S, MAP, AUR };
  render();
  if (store.get("mode", "weather") === "deep") showDeep(true);
  loadAll();
}
