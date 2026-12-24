import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

import { NSW, wrapped, type Point } from "./geo";
import { PLAIN_ICON } from "./pinTypes";

/** Something on the map: a plain pin, or a circle with an icon or a person's initials. */
export interface MapMarker extends Point {
  readonly id: string;
  readonly title: string;
  readonly color: string;
  readonly icon?: string;
  readonly label?: string;
  readonly selected?: boolean;
  /** The pin being placed. The others can't be clicked meanwhile. */
  readonly placing?: boolean;
}

/** A shaded circle: how accurate a position is, in metres. */
export interface MapCircle extends Point {
  readonly radius: number;
  readonly color: string;
}

export interface MapHandle {
  centre: () => Point;
  /** Go to a place, no further out than street level. */
  show: (point: Point) => void;
  /** Show all of these at once. */
  fit: (points: readonly Point[]) => void;
}

const STREET_ZOOM = 16;

function fit(map: L.Map, points: readonly Point[], animate: boolean) {
  if (points.length === 0)
    return map.setView([NSW.latitude, NSW.longitude], NSW.zoom, { animate });
  map.fitBounds(L.latLngBounds(points.map((p) => [p.latitude, p.longitude])), {
    padding: [48, 48],
    maxZoom: STREET_ZOOM,
    animate,
  });
}

const toPoint = (at: L.LatLng): Point =>
  wrapped({ latitude: at.lat, longitude: at.lng });

function look(m: MapMarker): L.DivIcon {
  // Built as elements, never as HTML: names and titles are what people typed.
  const el = document.createElement("div");
  el.className = "map-marker";
  el.style.setProperty("--marker", m.color);
  if (m.selected || m.placing) el.dataset.selected = "";
  const plain = !m.icon && !m.label;
  if (plain) el.dataset.plain = "";
  if (m.label) el.textContent = m.label;
  else {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", m.icon ?? PLAIN_ICON);
    path.setAttribute("fill-rule", "evenodd");
    svg.append(path);
    el.append(svg);
  }
  const size = plain ? 40 : 32;
  return L.divIcon({
    html: el,
    className: "",
    iconSize: [size, size],
    // A plain pin points at its place; a circle sits on it.
    iconAnchor: [size / 2, plain ? 38 : size / 2],
  });
}

const lookKey = (m: MapMarker) =>
  JSON.stringify([m.title, m.color, m.icon, m.label, m.selected, m.placing]);

interface Drawn {
  readonly marker: L.Marker;
  spec: MapMarker;
  readonly clickable: boolean;
}

/**
 * The map: OpenStreetMap's, drawn by Leaflet, which keeps its own elements. The effects here
 * bring those up to date with the props, leaving alone what hasn't changed so that a pin
 * being dragged, or focused, isn't disturbed when the unit's pins are read again.
 */
export default function MapCanvas({
  ref,
  initial,
  markers,
  circles,
  onMarkerClick,
  onPlace,
}: {
  ref?: Ref<MapHandle>;
  /** What to show to begin with. Later, use the handle. */
  initial: readonly Point[];
  markers: readonly MapMarker[];
  circles: readonly MapCircle[];
  onMarkerClick: (id: string) => void;
  /** While a pin is being placed: a click on the map, or where it was dragged to. */
  onPlace: ((point: Point) => void) | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const drawn = useRef(new Map<string, Drawn>());
  const shading = useRef<L.LayerGroup | null>(null);
  const start = useRef(initial);
  const latest = useRef({ onMarkerClick, onPlace });
  useEffect(() => {
    latest.current = { onMarkerClick, onPlace };
  });

  useEffect(() => {
    if (!box.current) return;
    const made = L.map(box.current, { worldCopyJump: true });
    map.current = made;
    made.attributionControl.setPrefix(false);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(made);
    L.control.scale({ imperial: false }).addTo(made);
    shading.current = L.layerGroup().addTo(made);
    fit(made, start.current, false);
    made.on("click", (e) => latest.current.onPlace?.(toPoint(e.latlng)));

    const markersDrawn = drawn.current;
    const resized =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => made.invalidateSize());
    resized?.observe(box.current);
    return () => {
      resized?.disconnect();
      markersDrawn.clear();
      made.remove();
      map.current = null;
      shading.current = null;
    };
  }, []);

  const placing = onPlace !== null;
  useEffect(() => {
    const on = map.current;
    if (!on) return;
    const wanted = new Set(markers.map((m) => m.id));
    for (const [id, d] of drawn.current)
      if (!wanted.has(id)) {
        d.marker.remove();
        drawn.current.delete(id);
      }
    for (const m of markers) {
      const clickable = !placing;
      let d = drawn.current.get(m.id);
      // What Leaflet only takes when a marker is made.
      if (d && (d.clickable !== clickable || d.spec.placing !== m.placing)) {
        d.marker.remove();
        d = undefined;
      }
      if (!d) {
        const marker = L.marker([m.latitude, m.longitude], {
          icon: look(m),
          interactive: clickable || !!m.placing,
          keyboard: clickable,
          draggable: !!m.placing,
          opacity: clickable || m.placing ? 1 : 0.5,
        });
        const id = m.id;
        const choose = () => latest.current.onMarkerClick(id);
        if (clickable) {
          marker.on("click", choose);
          marker.on("keypress", (e) => {
            if (e.originalEvent.key === "Enter") choose();
          });
        }
        marker.on("dragend", () =>
          latest.current.onPlace?.(toPoint(marker.getLatLng())),
        );
        marker.addTo(on);
        d = { marker, spec: m, clickable };
        drawn.current.set(m.id, d);
      } else {
        if (lookKey(d.spec) !== lookKey(m)) d.marker.setIcon(look(m));
        if (d.spec.latitude !== m.latitude || d.spec.longitude !== m.longitude)
          d.marker.setLatLng([m.latitude, m.longitude]);
        d.spec = m;
      }
      d.marker.setZIndexOffset(m.selected || m.placing ? 10_000 : 0);
      const el = d.marker.getElement();
      el?.setAttribute("title", m.title);
      el?.setAttribute("aria-label", m.title);
    }
  }, [markers, placing]);

  useEffect(() => {
    const group = shading.current;
    if (!group) return;
    group.clearLayers();
    for (const c of circles)
      L.circle([c.latitude, c.longitude], {
        radius: c.radius,
        color: c.color,
        weight: 1,
        fillOpacity: 0.13,
        interactive: false,
      }).addTo(group);
  }, [circles]);

  useImperativeHandle(ref, () => ({
    centre: () => (map.current ? toPoint(map.current.getCenter()) : NSW),
    show: ({ latitude, longitude }) =>
      map.current?.setView(
        [latitude, longitude],
        Math.max(map.current.getZoom(), STREET_ZOOM),
      ),
    fit: (points) => {
      if (map.current) fit(map.current, points, true);
    },
  }));

  // isolate: Leaflet's z-indexes go up to 1000.
  return (
    <div
      ref={box}
      role="region"
      aria-label="Map"
      className="map-canvas isolate size-full bg-surface-sunken"
      style={placing ? { cursor: "crosshair" } : undefined}
    />
  );
}
