// Full screen for the flat maps (radar and clouds, Other, aurora): a ⛶ button on the map fills the screen with the map's
// whole card, so its controls (layers, play, times) come along. ✕ or Esc goes back.
export function addFull(map) {
  const L = window.L;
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
  OPEN = on ? { map, b } : null;
  setTimeout(() => map.invalidateSize(), 60);
  if (on) card.scrollTop = 0;
}
addEventListener("keydown", e => {
  if (e.key === "Escape" && OPEN) toggle(OPEN.map, OPEN.b, false);
});
