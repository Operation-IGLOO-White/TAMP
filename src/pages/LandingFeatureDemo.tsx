import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";

// Illustrative journey along connected streets in central Pretoria.
const route: [number, number][] = [
  [-25.7465, 28.2105], [-25.7465, 28.212], [-25.7465, 28.214],
  [-25.7465, 28.216], [-25.7465, 28.218], [-25.7465, 28.220],
  [-25.745, 28.220], [-25.7435, 28.220], [-25.742, 28.220],
];

function TrackingDemo() {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void import("leaflet").then(L => {
      if (disposed || !container.current) return;
      const map = L.map(container.current, { zoomControl: false, scrollWheelZoom: false, dragging: false, touchZoom: false, doubleClickZoom: false, keyboard: false, attributionControl: true });
      L.tileLayer("https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      }).on("tileerror", () => setError(true)).addTo(map);
      L.polyline(route, { color: "#f2bf16", weight: 4 }).addTo(map);
      L.circleMarker(route[0]!, { radius: 5, color: "white", fillOpacity: 1 }).addTo(map);
      L.circleMarker(route[route.length - 1]!, { radius: 5, color: "#f2bf16", fillOpacity: 1 }).addTo(map);
      const vehicle = L.circleMarker(route[0]!, { radius: 8, color: "#fff", weight: 3, fillColor: "#f2bf16", fillOpacity: 1 }).addTo(map);
      map.fitBounds(L.latLngBounds(route), { padding: [35, 35] });
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const started = performance.now();
      let frame = 0;
      const animate = (now: number) => {
        const position = ((now - started) % 12000) / 12000 * (route.length - 1);
        const index = Math.min(Math.floor(position), route.length - 2);
        const from = route[index]!;
        const to = route[index + 1]!;
        const fraction = position - index;
        vehicle.setLatLng([from[0] + (to[0] - from[0]) * fraction, from[1] + (to[1] - from[1]) * fraction]);
        frame = requestAnimationFrame(animate);
      };
      if (!reduced) frame = requestAnimationFrame(animate);
      const resize = new ResizeObserver(() => map.invalidateSize());
      resize.observe(container.current);
      cleanup = () => { cancelAnimationFrame(frame); resize.disconnect(); map.remove(); };
    }).catch(() => { if (!disposed) setError(true); });
    return () => { disposed = true; cleanup(); };
  }, []);
  return <div className="lp-demo-map"><div ref={container} className="lp-map-canvas" aria-label="Demonstration vehicle travelling through Pretoria" /><span className="lp-map-label">Pretoria · Illustrative journey</span>{error && <p className="lp-map-error">Map imagery is unavailable. Please try again later.</p>}</div>;
}

export function LandingFeatureDemo({ feature }: { feature: number }) {
  return <div className={`lp-feature-demo lp-demo-type-${feature}`}>
    <span className="lp-demo-label">Platform demonstration</span>
    {feature === 0 && <div className="lp-radar" aria-label="Animated search finds a suitable match"><div className="lp-radar-sweep" /><div className="lp-radar-ring" /><div className="lp-radar-ring inner" /><span className="lp-radar-centre" /><span className="lp-radar-target" /><span className="lp-radar-target secondary" /><div className="lp-radar-caption">Searching for the right fit<span>Location · Capacity · Availability</span></div></div>}
    {feature === 1 && <div className="lp-dispatch-demo"><div className="lp-demo-job"><span>CONFIRMED JOB</span><strong>Pretoria to Johannesburg</strong><p>Vehicle ready for driver assignment</p></div><div className="lp-offer-trail"><span /><span /><span /></div><div className="lp-demo-driver"><div className="lp-driver-monogram">TM</div><div><strong>Thabo M.</strong><span>Organisation driver</span></div><span className="lp-driver-state">Assigned</span></div><div className="lp-dispatch-status"><span>Sending driver offer</span><span>Driver accepted · Ready to go</span></div></div>}
    {feature === 2 && <TrackingDemo />}
    {feature === 3 && <div className="lp-vetting-demo"><div className="lp-vetting-person"><div className="lp-driver-monogram">TM</div><div><strong>Driver verification</strong><span>Reviewing submitted documents</span></div></div>{["Identity document", "Driving licence", "Professional driving permit"].map((document, index) => <div className="lp-vetting-row" key={document} style={{ animationDelay: `${index * 1.3}s` }}><span>{document}</span><strong>Approved</strong><i /></div>)}<div className="lp-vetting-complete">Vetting complete · Expiry monitoring active</div></div>}
  </div>;
}
