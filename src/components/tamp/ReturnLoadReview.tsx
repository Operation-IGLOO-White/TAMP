import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { computeRoute } from "@/fns/routes";
import { fleetVehicleAsset } from "@/lib/fleet-assets";
import { useTamp } from "@/context/TampContext";
import { formatMoney } from "@/lib/tamp-data";
import type { ReturnLoadRecommendation } from "@/fns/return-loads";

const date = (value: string) =>
  new Intl.DateTimeFormat("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
    timeZone: "Africa/Johannesburg",
  }).format(new Date(value));

export function ReturnVehicle({ truckId }: { truckId: string }) {
  const { trucks, parties } = useTamp();
  const truck = trucks.find((entry) => entry.id === truckId);
  const operator = parties.find((entry) => entry.id === truck?.transporterId);
  return (
    <div>
      <div className="h-44 bg-gradient-to-br from-white to-[#ecebe5] sm:h-52">
        <img
          src={truck ? fleetVehicleAsset(truck) : "/fleet/tamp-heavy-truck.webp"}
          alt={truck ? `${truck.make ?? ""} ${truck.model ?? truck.bodyType}` : "Proposed truck"}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-contain p-5"
        />
      </div>
      <div className="border-b border-border p-4">
        <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
          {operator?.companyName ?? "Transporter offer"}
        </p>
        <h3 className="mt-1 font-black">
          {truck
            ? [truck.year, truck.make, truck.model || truck.bodyType.replaceAll("_", " ")]
                .filter(Boolean)
                .join(" ")
            : "Proposed vehicle"}
        </h3>
        {truck && (
          <p className="mt-1 text-xs text-muted-foreground">
            {truck.registration} · {(truck.payloadCapacityKg / 1000).toFixed(1)} t payload
          </p>
        )}
      </div>
    </div>
  );
}

export function ReturnLoadReview({
  item,
  title,
  onClose,
  children,
}: {
  item: ReturnLoadRecommendation;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      aria-labelledby={titleId}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[min(1100px,96vw)] overflow-y-auto rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/60"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-card p-5">
        <div>
          <h2 id={titleId} className="text-lg font-black">
            {title}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Review the vehicle, route and commercial terms.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close review"
          className="rounded-lg p-2 hover:bg-muted"
        >
          <X className="size-5" />
        </button>
      </header>
      <div className="grid lg:grid-cols-[1.1fr_1fr]">
        <div className="border-border lg:border-r">
          <ReturnVehicle truckId={item.truckId} />
          <RoutePreview item={item} />
          <div className="space-y-3 p-5 text-sm">
            <p>
              <span className="mb-1 block text-[10px] font-bold uppercase text-muted-foreground">
                Pickup
              </span>
              {item.origin.label}
            </p>
            <p>
              <span className="mb-1 block text-[10px] font-bold uppercase text-muted-foreground">
                Destination
              </span>
              {item.destination.label}
            </p>
          </div>
        </div>
        <div className="space-y-5 p-5">
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-xs font-bold uppercase text-muted-foreground">Transport rate</p>
            <p className="mt-2 font-mono text-2xl font-black">
              {item.rate ? formatMoney(item.rate) : "Rate unavailable"}
            </p>
          </div>
          <dl className="grid gap-3 rounded-xl border border-border p-4 text-sm">
            <div>
              <dt className="text-[10px] font-bold uppercase text-muted-foreground">
                Pickup window · SAST
              </dt>
              <dd className="mt-1 font-semibold">
                {date(item.pickupWindow.from)} – {date(item.pickupWindow.to)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold uppercase text-muted-foreground">
                Estimated vehicle availability · SAST
              </dt>
              <dd className="mt-1 font-semibold">{date(item.projection.readyAt)}</dd>
            </div>
          </dl>
          {children}
        </div>
      </div>
    </dialog>
  );
}

function RoutePreview({ item }: { item: ReturnLoadRecommendation }) {
  const container = useRef<HTMLDivElement>(null);
  const route = useQuery({
    queryKey: [
      "return-review-route",
      item.origin.lat,
      item.origin.lng,
      item.destination.lat,
      item.destination.lng,
    ],
    queryFn: () => computeRoute(item.origin, item.destination),
    staleTime: 300_000,
    retry: false,
  });
  useEffect(() => {
    let active = true;
    let map: LeafletMap | undefined;
    void import("leaflet").then(({ default: L }) => {
      if (!active || !container.current) return;
      map = L.map(container.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);
      const points: [number, number][] = [
        [item.origin.lat, item.origin.lng],
        [item.destination.lat, item.destination.lng],
      ];
      points.forEach((point, index) =>
        L.circleMarker(point, { radius: 7, color: index ? "#111827" : "#eab308", fillOpacity: 1 })
          .addTo(map!)
          .bindTooltip(index ? "Destination" : "Pickup"),
      );
      const coordinates = route.data?.geometry?.coordinates;
      if (coordinates?.length)
        L.polyline(
          coordinates.map(([lng, lat]) => [lat!, lng!] as [number, number]),
          { color: "#eab308", weight: 5 },
        ).addTo(map);
      map.fitBounds(L.latLngBounds(points), { padding: [35, 35], maxZoom: 14 });
    });
    return () => {
      active = false;
      map?.remove();
    };
  }, [item.origin.lat, item.origin.lng, item.destination.lat, item.destination.lng, route.data]);
  return (
    <div>
      <div
        ref={container}
        className="h-64 w-full bg-muted"
        aria-label="Pickup and destination map"
      />
      <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
        {route.isPending
          ? "Calculating route…"
          : route.data
            ? `${route.data.distanceKm.toFixed(1)} km · approximately ${Math.round(route.data.durationMin)} min${route.data.provider === "estimated" ? " · estimated" : ""}`
            : "Road route unavailable. Pickup and destination are shown."}
      </p>
    </div>
  );
}
