import { useEffect, useRef, useState } from "react";
import type { SharedJourney } from "@/fns/shared-journeys";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";

const time = (value?: string) => value ? new Date(value).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", hour12: true, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Awaiting departure";

export function SharedTracking({ job }: { job: SharedJourney }) {
  const [show, setShow] = useState(false);
  const active = job.allocations.filter(a => !["DELIVERED", "CANCELLED"].includes(a.status));
  if (!active.length) return null;
  return <section aria-label="Shared shipment tracking" className="mt-3 space-y-3 rounded-xl border border-border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">Shipment tracking</h3><button type="button" onClick={() => setShow(!show)} className="min-h-11 rounded-lg border border-border px-3 text-xs font-semibold">{show ? "Hide tracking map" : "Show tracking map"}</button></div>
    <div className="grid gap-3 sm:grid-cols-2">{active.map(a => {
      const tracking = job.tracking?.[a.loadId];
      return <div key={a.loadId} className="min-w-0 rounded-lg bg-muted/30 p-3 text-xs"><p className="break-all font-mono">{a.waybillNumber}</p><p className="mt-2 font-bold">{tracking?.paused ? "Paused — operations reviewing" : tracking?.locationStatus === "LIVE" ? "GPS updated within two minutes" : tracking?.locationStatus === "STALE" ? "GPS update delayed" : "Waiting for driver GPS"}</p><p className="mt-2">Estimated pickup: {a.pickupProof ? "Collected" : time(tracking?.pickupEta)}</p><p>Estimated delivery: {time(tracking?.deliveryEta)}</p>{!!tracking?.delayMinutes && <p className="mt-2 font-semibold text-warning">Approximately {tracking.delayMinutes} min behind schedule</p>}<p className="mt-2 text-muted-foreground">{tracking?.etaBasis ?? "Estimates appear when the journey is available."}</p></div>;
    })}</div>
    {show && <TrackingMap job={job} />}
  </section>;
}

function TrackingMap({ job }: { job: SharedJourney }) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const [failed, setFailed] = useState(false);
  const points = job.stops.filter(s => s.place && s.status === "PENDING").map(s => s.place!);
  const signature = JSON.stringify([points, job.livePosition]);
  useEffect(() => {
    let disposed = false;
    void import("leaflet").then(({ default: L }) => {
      if (disposed || !element.current) return;
      const instance = L.map(element.current, { scrollWheelZoom: false });
      map.current = instance;
      L.tileLayer("https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors © CARTO" }).on("tileerror", () => { if (!disposed) setFailed(true); }).addTo(instance);
      const bounds: [number, number][] = [];
      points.forEach((p, index) => {
        const label = document.createElement("span"); label.textContent = p.label;
        L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: `<span style="display:grid;place-items:center;background:#f2b900;color:#111;border:2px solid white;border-radius:50%;width:26px;height:26px;font-weight:700">${index + 1}</span>` }) }).bindTooltip(label).addTo(instance);
        bounds.push([p.lat, p.lng]);
      });
      if (job.livePosition) {
        const p = job.livePosition;
        L.circleMarker([p.lat, p.lng], { radius: 9, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }).bindTooltip("Last reported driver location").addTo(instance);
        bounds.push([p.lat, p.lng]);
      }
      if (bounds.length) instance.fitBounds(bounds, { padding: [35, 35], maxZoom: 15 });
      else instance.setView([-28.5, 25], 5);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; map.current?.remove(); map.current = null; };
  // Each refresh replaces map layers without moving unrelated page content.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  return <div className="relative isolate overflow-hidden rounded-xl border border-border"><div ref={element} aria-label="Driver location and your remaining shipment stops" className="h-64 w-full" />{failed && <p role="status" className="bg-background p-3 text-xs">Map tiles are unavailable. Your shipment status and estimated times remain available above.</p>}<p className="bg-background p-2 text-[10px] text-muted-foreground">Blue: last reported driver position · Yellow: visible shipment stops. Other customers’ stops are private.</p></div>;
}
