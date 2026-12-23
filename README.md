# Sky Tonight

Weather, sun and moon times, twilight, radar, infrared clouds, air quality and astro events (from the ASTRO sheet) for any place. Plain HTML, CSS and JavaScript, no build step, so it can be wrapped later as an Android app with Capacitor.

- `js/astro.js` – sun, moon and sheet math
- `js/data.js` – weather, air, places, sheet and radar loaders
- `js/app.js` – screens

## Code layout
- `js/app.js` — entry point: loading, rendering, wiring of controls, places.
- `js/core.js` — shared state, storage, formatting helpers, small drawings.
- `js/now.js`, `js/tonight.js`, `js/forecast.js` — Now, Tonight's sky, Hourly/Days/Air panels.
- `js/events.js` — astro events list and the per-place rating display.
- `js/rating.js` — rating engine (visible meteor rate, darkness, eclipses, weather, rarity).
- `js/map.js`, `js/tap.js`, `js/aurora.js`, `js/other.js` — map and layers, tap-for-details, aurora, Other section.
- `js/rating.js` also holds the Milky Way core night (`coreNight`) and the deep-sky naked-eye model (`deepNight`).
- `js/milkyway.js` — Milky Way view in Tonight's sky; `js/terrain.js` — terrain skyline from elevation tiles.
- `js/deepsky.js` — Deep Sky tab (Messier list, search, object pages, ISS and comet sections).
- `js/orbits.js` — ISS pass prediction (SGP4), ISS ground track, comet positions/brightness.
- `js/peaks.js` — named peaks from OpenStreetMap (Overpass API, © OpenStreetMap contributors, ODbL) for the 3D sky's detailed mode.
- `js/sky3d.js` — 3D sky view (draggable dome); `js/earth3d.js` — 3D Earth globe; `data/land.json` — Natural Earth 1:110m land (public domain); `data/constellations.json` and `data/stars-faint.json` — from d3-celestial by Olaf Frohn (BSD-3-Clause, see `data/d3-celestial.LICENSE.txt`); `js/vendor/geomag.min.js` — World Magnetic Model 2025 via the geomagnetism package (Apache-2.0), for compass true-north correction; `data/stars.json` — Yale Bright Star Catalogue, 5th ed. (J2000, 9,096 stars to mag 6.5).
- `js/astro.js` — sun/moon math; `js/data.js` — data loaders; `js/moon3d.js` — realistic moon.
- `js/vendor/astronomy.min.js` — Astronomy Engine (MIT); `js/vendor/satellite.min.js` — satellite.js SGP4 (MIT).
- `scripts/orbits.py` — daily ISS and comet orbit download (GitHub job "Orbits (daily)").
- `scripts/bump.sh` — run before each deploy so phones load the new code.

## Deep sky catalog

`data/messier.json` holds the 110 Messier objects (position, type, V magnitude, size) taken from
[OpenNGC](https://github.com/mattiaverga/OpenNGC), licensed CC-BY-SA-4.0; this file is shared under the same license.
M35's V magnitude (5.3) is from Wikipedia because OpenNGC lists only its B magnitude. M102 is not assigned in
OpenNGC; it is entered as NGC 5866, the usual identification. `js/deepsky.js` draws the tab; the naked-eye chance is
`deepNight` in `js/rating.js`.

## ISS and comets

`scripts/orbits.py` runs daily (GitHub job "Orbits (daily)") and saves `data/iss.json` (ISS two-line elements from
[CelesTrak](https://celestrak.org)) and `data/comets.txt` (comet orbits from the
[Minor Planet Center](https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt)). `js/orbits.js` predicts ISS passes
with SGP4 ([satellite.js](https://github.com/shashwatak/satellite-js), MIT, bundled in `js/vendor/satellite.min.js`)
and comet positions with a two-body orbit solver; comet brightness uses m = H + 5 log Δ + 2.5 n log r.
