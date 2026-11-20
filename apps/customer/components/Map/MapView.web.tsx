/**
 * Web map via Leaflet (loaded from CDN in app/+html.tsx; OpenStreetMap tiles, no
 * API key). Renders themed kit-bag markers and reports selection back to the
 * screen. This is a web-only DOM component (it returns a <div>), resolved by
 * Metro for the web target.
 */
import React, { useEffect, useRef } from "react";
import type { MapViewProps } from "./MapView";

declare global {
  interface Window {
    L?: any;
  }
}

function markerHtml(tint: string, selected: boolean): string {
  const size = selected ? 42 : 32;
  const bg = selected ? tint : "#FFFFFF";
  const fg = selected ? "#FFFFFF" : tint;
  const border = selected ? "#FFFFFF" : tint;
  return `
  <div style="width:${size}px;height:${size}px;border-radius:999px;background:${bg};
    border:2px solid ${border};display:flex;align-items:center;justify-content:center;
    box-shadow:0 3px 10px rgba(22,22,26,.30);transform:translate(0,0);">
    <svg width="${size * 0.5}" height="${size * 0.5}" viewBox="0 0 24 24" fill="${fg}">
      <path d="M10 2h4a2 2 0 0 1 2 2v2h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3V4a2 2 0 0 1 2-2zm0 4h4V4h-4v2z"/>
    </svg>
  </div>`;
}

export default function MapView({
  center,
  zoom = 13,
  markers,
  selectedId,
  onSelectMarker,
  onPressMap,
  tint = "#4F46E5",
}: MapViewProps) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const selectRef = useRef(onSelectMarker);
  selectRef.current = onSelectMarker;
  const pressRef = useRef(onPressMap);
  pressRef.current = onPressMap;

  // Initialise the map once Leaflet's global is available.
  useEffect(() => {
    let cancelled = false;
    function init() {
      const L = window.L;
      if (!L || !elRef.current) {
        if (!cancelled) setTimeout(init, 80);
        return;
      }
      if (mapRef.current) return;
      const map = L.map(elRef.current, {
        zoomControl: false,
        attributionControl: true,
        scrollWheelZoom: true,
      }).setView([center.lat, center.lng], zoom);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap",
      }).addTo(map);
      map.on("click", (event: { latlng: { lat: number; lng: number } }) => {
        pressRef.current?.({ lat: event.latlng.lat, lng: event.latlng.lng });
      });
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      draw();
      // Container may settle after first paint; recompute tile layout.
      setTimeout(() => map.invalidateSize(), 250);
      setTimeout(() => map.invalidateSize(), 1200);
    }
    init();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter when the region changes.
  useEffect(() => {
    if (mapRef.current) mapRef.current.setView([center.lat, center.lng], zoom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lng, zoom]);

  // Redraw markers on data/selection change.
  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, selectedId, tint]);

  function draw() {
    const L = window.L;
    const layer = layerRef.current;
    if (!L || !layer) return;
    layer.clearLayers();
    for (const m of markers) {
      const selected = m.id === selectedId;
      const size = selected ? 42 : 32;
      const icon = L.divIcon({
        html: markerHtml(tint, selected),
        className: "",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
      const marker = L.marker([m.lat, m.lng], { icon, zIndexOffset: selected ? 1000 : 0 }).addTo(layer);
      marker.on("click", () => selectRef.current?.(m.id));
    }
  }

  return <div ref={elRef} style={{ width: "100%", height: "100%" }} />;
}
