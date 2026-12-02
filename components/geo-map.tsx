"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

/** Small OpenStreetMap view (Leaflet, no API key) with a marker at the capture position. */
export function GeoMap({ lat, lng }: { lat: number; lng: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let map: import("leaflet").Map | null = null;
    import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof mod }).default ?? mod;
      if (cancelled || !ref.current) return;
      map = L.map(ref.current, { scrollWheelZoom: false }).setView([lat, lng], 15);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
      L.circleMarker([lat, lng], { radius: 9, color: "#0f1e3d", weight: 3, fillColor: "#f59e0b", fillOpacity: 0.9 }).addTo(map);
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng]);
  return <div ref={ref} role="region" aria-label="Capture location map" className="h-48 w-full overflow-hidden rounded-lg border" />;
}
