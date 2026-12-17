import { Navigation, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap, Marker as MlMarker, GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { computeRoute, type RouteResult } from "@/fns/routes";
import { geoJsonLineToLatLng, type LatLng } from "@/lib/polyline";
import { angleDelta, hasStartedNavigation, metres, projectOnRoute } from "@/lib/navigation";
import type { Load, Trip } from "@/types/domain";
import { useLiveTripPosition, type DriverPosition } from "@/hooks/useLiveTracking";

const STYLE = import.meta.env["VITE_MAP_STYLE_URL"] || "https://tiles.openfreemap.org/styles/liberty";
function nextStop(load: Load, trip: Trip) {
  const stop = load.stops?.[trip.currentStopIndex ?? 0];
  if (stop) return stop.place;
  return ["SCHEDULED", "EN_ROUTE_PICKUP", "AT_PICKUP"].includes(trip.status) ? load.origin : load.destination;
}

export function NavMap({ load, trip, localPosition, className }: {
  load: Load; trip: Trip; localPosition?: DriverPosition | null; className?: string;
}) {
  const remote = useLiveTripPosition(trip.id);
  const serverPosition = remote ?? trip.livePosition;
  const position = localPosition && (!serverPosition || Date.parse(localPosition.recordedAt) >= Date.parse(serverPosition.recordedAt)) ? localPosition : serverPosition;
  return <NavigationMap tripId={trip.id} target={nextStop(load, trip)} position={position}
    started={hasStartedNavigation(trip.status)} className={className} />;
}

export function NavigationMap({ tripId, target, position, started, className }: {
  tripId: string;
  target: { lat: number; lng: number; label: string };
  position: DriverPosition | null | undefined;
  started: boolean;
  className?: string | undefined;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const truckMarker = useRef<MlMarker | null>(null);
  const destinationMarker = useRef<MlMarker | null>(null);
  const animation = useRef(0);
  const rendered = useRef<{ point: LatLng; bearing: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [follow, setFollow] = useState(true);
  const followRef = useRef(true);
  const [voice, setVoice] = useState(false);
  const spoken = useRef(new Set<string>());
  const positionRef = useRef(position);
  positionRef.current = position;

  const targetLat = target.lat; const targetLng = target.lng;
  const [leg, setLeg] = useState<RouteResult | null>(null);
  const legRef = useRef<RouteResult | null>(null);
  const [routeMessage, setRouteMessage] = useState("");
  const [routing, setRouting] = useState(false);
  const lastRoute = useRef(0);
  const inFlight = useRef(false);
  const generation = useRef(0);
  const offRoute = useRef<{ since: number; count: number; lastFix: string } | null>(null);
  const [clock, setClock] = useState(Date.now());

  const line = useMemo(() => leg ? geoJsonLineToLatLng(leg.geometry.coordinates) : [], [leg]);
  const fixValid = Boolean(position && Number.isFinite(position.lat) && Number.isFinite(position.lng) &&
    position.accuracyM != null && position.accuracyM <= 100 && clock - Date.parse(position.recordedAt) < 30_000);
  const projected = useMemo(() => position && line.length > 1 ? projectOnRoute([position.lat, position.lng], line) : null, [position, line]);
  const roadRoute = Boolean(leg && leg.provider !== "estimated");
  const nextManeuver = leg?.maneuvers?.find(item => item.beginShapeIndex > (projected?.index ?? -1));
  const turnDistance = nextManeuver && projected
    ? Math.max(0, line.slice(0, nextManeuver.beginShapeIndex + 1).reduce((sum, point, index, points) => index ? sum + metres(points[index - 1]!, point) : 0, 0) - projected.along)
    : null;
  const remainingRatio = projected?.total ? Math.max(0, 1 - projected.along / projected.total) : 1;

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Request a road route only on destination change, first GPS fix, or sustained
  // off-route movement. GPS ticks never clear/reload an otherwise valid route.
  useEffect(() => {
    generation.current++;
    inFlight.current = false;
    legRef.current = null;
    lastRoute.current = 0;
    offRoute.current = null;
    spoken.current.clear();
    setLeg(null);
    setRouteMessage("");
    setRouting(false);
  }, [tripId, targetLat, targetLng]);

  useEffect(() => {
    const fix = positionRef.current;
    if (!fixValid || !fix || inFlight.current || !started) return;
    const current = Date.now();
    const previous = legRef.current;
    const projection = previous ? projectOnRoute([fix.lat, fix.lng], geoJsonLineToLatLng(previous.geometry.coordinates)) : null;
    const outside = projection && projection.distance > Math.max(60, (fix.accuracyM ?? 100) * 2);
    if (outside && offRoute.current?.lastFix !== fix.recordedAt) offRoute.current = { since: offRoute.current?.since ?? current, count: (offRoute.current?.count ?? 0) + 1, lastFix: fix.recordedAt };
    else if (!outside) offRoute.current = null;
    const needsReroute = !previous || (offRoute.current && offRoute.current.count >= 3 && current - offRoute.current.since >= 10_000);
    if (!needsReroute || current - lastRoute.current < 30_000) return;
    const requestGeneration = generation.current;
    inFlight.current = true;
    lastRoute.current = current;
    setRouting(true);
    void computeRoute({ lat: fix.lat, lng: fix.lng }, { lat: targetLat, lng: targetLng }).then(result => {
      if (generation.current !== requestGeneration) return;
      if (!result || result.geometry.coordinates.length < 2) throw new Error("Road directions are unavailable. Retry or use your navigation app.");
      legRef.current = result;
      setLeg(result);
      spoken.current.clear();
      offRoute.current = null;
      setRouteMessage(result.provider === "estimated" ? "Estimated route only. Turn-by-turn directions are unavailable." : !result.maneuvers?.length ? "Road route loaded; spoken turn instructions are unavailable for this route." : "");
    }).catch(() => {
      if (generation.current === requestGeneration) setRouteMessage("Road directions could not be loaded. Retry when connected.");
    }).finally(() => {
      if (generation.current === requestGeneration) { inFlight.current = false; setRouting(false); }
    });
  }, [position, fixValid, started, targetLat, targetLng, clock]);

  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    setReady(false);
    void import("maplibre-gl").then(({ default: gl }) => {
      if (disposed || !container.current) return;
      try {
        const instance = new gl.Map({ container: container.current, style: STYLE,
          center: [targetLng, targetLat], zoom: 14, pitch: 45, attributionControl: false });
        map.current = instance;
        instance.addControl(new gl.AttributionControl({ compact: true }), "top-right");
        instance.on("load", () => { if (!disposed) { instance.resize(); setReady(true); setMapError(""); } });
        instance.on("error", () => { if (!disposed) setMapError("Some map tiles could not load. Check your connection."); });
        const stopFollowing = (event: { originalEvent?: unknown }) => { if (event.originalEvent) { followRef.current = false; setFollow(false); } };
        instance.on("dragstart", stopFollowing);
        instance.on("rotatestart", stopFollowing);
        instance.on("zoomstart", stopFollowing);
        const arrow = document.createElement("div");
        arrow.style.cssText = "width:32px;height:32px;border-radius:50%;background:#e0a800;border:3px solid white;box-shadow:0 2px 6px #0006;display:grid;place-items:center;color:#111;font-size:20px";
        arrow.textContent = "▲";
        truckMarker.current = new gl.Marker({ element: arrow, rotationAlignment: "map" });
        destinationMarker.current = new gl.Marker({ color: "#dc2626" }).setLngLat([targetLng, targetLat]).addTo(instance);
        observer = new ResizeObserver(() => instance.resize());
        observer.observe(container.current);
      } catch { setMapError("The map could not start on this device. Use Waze or Google Maps for navigation."); }
    }).catch(() => setMapError("Map files could not load. Check your connection."));
    return () => {
      disposed = true;
      // This is a request counter, not a DOM ref; invalidate pending requests on unmount.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
      cancelAnimationFrame(animation.current);
      observer?.disconnect();
      truckMarker.current?.remove(); destinationMarker.current?.remove();
      map.current?.remove(); map.current = null; rendered.current = null;
    };
    // Keep the WebGL map alive while the trip's destination/status changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    destinationMarker.current?.setLngLat([targetLng, targetLat]);
    const feature = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const,
      coordinates: line.map(([lat, lng]) => [lng, lat]) } };
    const source = instance.getSource("navigation-route") as GeoJSONSource | undefined;
    if (line.length < 2) { source?.setData({ type: "FeatureCollection", features: [] }); return; }
    if (source) source.setData(feature);
    else {
      instance.addSource("navigation-route", { type: "geojson", data: feature });
      instance.addLayer({ id: "navigation-line", type: "line", source: "navigation-route",
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#3b82f6", "line-width": 6 } });
    }
  }, [ready, line, targetLat, targetLng]);

  useEffect(() => {
    const instance = map.current; const marker = truckMarker.current;
    if (!ready || !instance || !marker || !position || !fixValid) return;
    const point: LatLng = projected && projected.distance < 35 && (position.accuracyM ?? 100) < 35 && roadRoute ? projected.point : [position.lat, position.lng];
    const bearing = position.heading != null && (position.speedKph ?? 0) > 4 ? position.heading : projected?.bearing ?? rendered.current?.bearing ?? 0;
    const previous = rendered.current ?? { point, bearing };
    if (rendered.current && metres(previous.point, point) < 1 && Math.abs(angleDelta(previous.bearing, bearing)) < 2) return;
    cancelAnimationFrame(animation.current);
    marker.setLngLat([previous.point[1], previous.point[0]]).addTo(instance);
    const startedAt = performance.now();
    const animate = (time: number) => {
      const t = Math.min(1, (time - startedAt) / 900);
      const next: LatLng = [previous.point[0] + (point[0] - previous.point[0]) * t, previous.point[1] + (point[1] - previous.point[1]) * t];
      const rotation = previous.bearing + angleDelta(previous.bearing, bearing) * t;
      marker.setLngLat([next[1], next[0]]).setRotation(rotation);
      rendered.current = { point: next, bearing: rotation };
      if (t < 1) animation.current = requestAnimationFrame(animate);
    };
    animation.current = requestAnimationFrame(animate);
    if (followRef.current) instance.easeTo({ center: [point[1], point[0]], bearing, zoom: 16, pitch: 55, duration: 1000 });
  }, [ready, position, fixValid, projected, roadRoute]);

  useEffect(() => {
    if (!voice || !started || !fixValid || !roadRoute || !projected || projected.distance > Math.max(40, (position?.accuracyM ?? 100) * 1.5) || !nextManeuver || turnDistance == null || !window.speechSynthesis) return;
    const threshold = (position?.speedKph ?? 0) > 50 ? 500 : 250;
    if (turnDistance > threshold) return;
    const stage = turnDistance <= 50 ? "now" : "ahead";
    const key = `${nextManeuver.beginShapeIndex}:${stage}`;
    if (spoken.current.has(key)) return;
    spoken.current.add(key);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(`${stage === "now" ? "Now" : `In ${Math.round(turnDistance / 50) * 50} metres`}, ${nextManeuver.instruction}`);
    utterance.lang = "en-ZA";
    window.speechSynthesis.speak(utterance);
  }, [voice, started, fixValid, roadRoute, nextManeuver, turnDistance, position?.speedKph, position?.accuracyM, projected]);
  useEffect(() => { if (!started) { window.speechSynthesis?.cancel(); setVoice(false); } }, [started]);
  useEffect(() => () => { window.speechSynthesis?.cancel(); }, []);

  return <div className={`flex flex-col overflow-hidden ${className ?? ""}`}>
    <div className="flex items-center gap-2 border-b border-border bg-background px-3 py-2">
      <Navigation className="size-5 shrink-0 text-signal" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold">{nextManeuver && fixValid && roadRoute ? `${turnDistance != null ? `${Math.round(turnDistance)} m · ` : ""}${nextManeuver.instruction}` : target.label}</p>
        <p className="text-[10px] text-muted-foreground">{!started ? "Start the trip to enable navigation" : !fixValid ? "Waiting for a recent, precise GPS fix…" : routing ? "Updating road route…" : leg ? `${(leg.distanceKm * remainingRatio).toFixed(1)} km · ~${Math.ceil(leg.durationMin * remainingRatio)} min · ${Math.round(position?.speedKph ?? 0)} km/h` : "Waiting for road directions…"}</p>
        {(routeMessage || mapError) && <p role="status" className="text-[10px] text-amber-600">{routeMessage || mapError}</p>}
      </div>
      <button type="button" disabled={!started || typeof window.speechSynthesis === "undefined"} aria-pressed={voice} aria-label={voice ? "Mute voice directions" : "Enable voice directions"} className="rounded-lg border border-border p-2 disabled:opacity-40" onClick={() => {
        window.speechSynthesis.cancel(); setVoice(!voice);
        if (!voice) { const message = new SpeechSynthesisUtterance("Voice directions enabled"); message.lang = "en-ZA"; window.speechSynthesis.speak(message); }
      }}>{voice ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
      {!follow && <button type="button" className="rounded-lg border border-border px-2 py-1 text-xs" onClick={() => { followRef.current = true; setFollow(true); const value = rendered.current; if (value) map.current?.easeTo({ center: [value.point[1], value.point[0]], bearing: value.bearing, zoom: 16, pitch: 55 }); }}>Re-centre</button>}
      {routeMessage && <button type="button" disabled={routing} className="rounded-lg border border-border px-2 py-1 text-xs" onClick={() => { legRef.current = null; lastRoute.current = 0; setClock(Date.now()); }}>Retry</button>}
    </div>
    <div ref={container} className="min-h-0 flex-1" />
  </div>;
}
