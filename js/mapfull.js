// Also keeps each flat map sized to its box (see addFull).
// Full screen for the flat maps (radar and clouds, Other, aurora): a ⛶ button on the map fills the screen with the map's
// whole card, so its controls (layers, play, times) come along. ✕ or Esc goes back.
export function addFull(map) {
  const L = window.L;
  // Keep the map's idea of its own size current. A map that was drawn while its card was hidden, narrower, or
  // being moved between layout columns otherwise fills only part of its box (one corner of tiles) until reloaded.
  if (window.ResizeObserver) {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    }).observe(map.getContainer());
  }
  const c = L.control({ position: "topright" });
  c.onAdd = () => {
    const b = L.DomUtil.create("button", "mapfullbtn");
    b.type = "button";
    b.textContent = "⛶";
    b.title = "Full screen";
    b.setAttribute("aria-label", "Full screen");
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, "click", e => {
      L.DomEvent.preventDefault(e);
      toggle(map, b);
    });
    return b;
  };
  c.addTo(map);
}
let OPEN = null;
function toggle(map, b, force) {
  const card = map.getContainer().closest(".card") || map.getContainer(),
    on = force ?? !card.classList.contains("mapfull");
  card.classList.toggle("mapfull", on);
  document.documentElement.classList.toggle("mapfull-on", on);
  b.textContent = on ? "✕" : "⛶";
  b.title = on ? "Exit full screen" : "Full screen";
  OPEN = on ? { map, b, card } : null;
  if (on) {
    slim(card, map.getContainer());
    fit();
  } else {
    for (const el of card.querySelectorAll(".mfhide")) el.classList.remove("mfhide");
    card.removeAttribute("style");
    map.getContainer().style.removeProperty("height");
  }
  setTimeout(() => map.invalidateSize({ pan: false }), 60);
  if (on) card.scrollTop = 0;
}
// Full screen is for the map: hide the card's charts, readouts and notes around it (at every level from the map up to
// the card), keeping the card's title row and the rows with controls (layers, load, play) and colour legends.
function slim(card, mapEl) {
  for (let el = mapEl; el && el !== card; el = el.parentElement)
    for (const sib of el.parentElement.children) {
      if (sib === el || sib.classList.contains("head") || sib.querySelector(".leaflet-control-container")) continue;
      // Keep rows with controls (buttons, menus) and colour legends; hide everything else (charts, readouts, notes).
      const controls = sib.matches("button, select, input, .legend") || sib.querySelector("button, select, input, .legend");
      if (!controls || sib.matches("p.note")) sib.classList.add("mfhide");
    }
}
// On a page the app has CSS-zoomed (big touch screens), a fixed box measured in CSS pixels comes out zoom× too big,
// hiding the card's controls off the screen. Size the card to exactly the visible screen, and give the map whatever
// height is left after the card's own controls, so everything fits without scrolling.
function fit() {
  if (!OPEN) return;
  const { card, map } = OPEN,
    el = map.getContainer(),
    z = parseFloat(document.documentElement.style.zoom) || 1,
    vv = window.visualViewport;
  const vw = Math.min(innerWidth, vv?.width ?? innerWidth) / z,
    vh = Math.min(innerHeight, vv?.height ?? innerHeight) / z;
  Object.assign(card.style, { left: "0px", top: "0px", right: "auto", bottom: "auto", width: vw + "px", height: "auto" });
  el.style.setProperty("height", "300px", "important");
  const rest = card.offsetHeight - el.offsetHeight; // everything in the card except the map
  card.style.height = vh + "px";
  el.style.setProperty("height", Math.max(240, vh - rest - 8) + "px", "important");
  map.invalidateSize({ pan: false });
}
addEventListener("resize", () => requestAnimationFrame(fit));
window.visualViewport?.addEventListener("resize", () => requestAnimationFrame(fit));
addEventListener("keydown", e => {
  if (e.key === "Escape" && OPEN) toggle(OPEN.map, OPEN.b, false);
});
