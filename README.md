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
- `js/astro.js` — sun/moon math; `js/data.js` — data loaders; `js/moon3d.js` — realistic moon.
- `js/vendor/astronomy.min.js` — Astronomy Engine (MIT).
- `scripts/bump.sh` — run before each deploy so phones load the new code.
