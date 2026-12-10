import { useEffect, useRef } from "react";
import type { Map as LeafletMap } from "leaflet";
import type { SharedPlan } from "@/fns/shared-loads";
import "leaflet/dist/leaflet.css";

export function SharedPlanMap({ plan }: { plan: SharedPlan }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    let map: LeafletMap | undefined;
    void import("leaflet").then(({ default: L }) => {
      if (!active || !container.current) return;
      map = L.map(container.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors" }).addTo(map);
      const bounds: [number, number][] = [];
      plan.routes?.forEach(route => {
        const points = route.geometry.coordinates.map(([lng, lat]): [number, number] => [lat, lng]);
        bounds.push(...points);
        L.polyline(points, { color: "#eab308", weight: 5, opacity: 0.9 }).addTo(map!);
      });
      plan.stops.forEach((stop, index) => {
        const point: [number, number] = [stop.place.lat, stop.place.lng];
        bounds.push(point);
        const tooltip = document.createElement("span");
        tooltip.textContent = `${index + 1}. ${stop.kind === "PICKUP" ? "Collect" : "Deliver"} · ${stop.place.label}`;
        L.circleMarker(point, { radius: 7, color: stop.kind === "PICKUP" ? "#eab308" : "#111827", fillColor: "#fff", fillOpacity: 1, weight: 3 })
          .addTo(map!).bindTooltip(tooltip);
      });
      if (bounds.length) map.fitBounds(L.latLngBounds(bounds), { padding: [30, 30], maxZoom: 14 });
      const resize = new ResizeObserver(() => map?.invalidateSize());
      resize.observe(container.current);
      map.on("unload", () => resize.disconnect());
    });
    return () => { active = false; map?.remove(); };
  }, [plan]);
  return <div ref={container} role="img" aria-label="Road-validated shared collection and delivery map" className="relative z-0 h-64 w-full overflow-hidden rounded-xl border border-border bg-muted" />;
}
