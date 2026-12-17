import { createPortal } from "react-dom";
import { NavigationMap } from "./NavMap";
import type { DriverPosition } from "@/hooks/useLiveTracking";
import { MarketWaybill } from "./MarketWaybill";
import { steps, labels, stamp } from "@/lib/market-trip";
import { MarketBill, IssuePanel } from "./MarketFinance";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { marketApi, activeJob, type Booking, type Quote, type Point } from "@/lib/market-quotes";
import { openExternalNavigation } from "@/lib/external-navigation";

const actions = [
  "Start trip",
  "Arrived at pickup",
  "Goods loaded",
  "Start delivery",
  "Arrived at destination",
  "Confirm delivery",
];
const button =
  "rounded-lg bg-signal px-4 py-3 text-sm font-bold text-signal-foreground disabled:opacity-50";
type Props = {
  inJobs?: boolean;
  openNavigation?: boolean;
  quote: Quote;
  job: Booking;
  token?: string | undefined;
  refresh: () => Promise<unknown>;
};

type Route = {
  geometry: { coordinates: [number, number][] };
  distanceKm: number;
  durationMin: number;
  provider: string;
};

function RouteMap({ quote, job, token }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const { origin, destination } = quote.search;
  const pos = job.position;
  const pickup = ["TO_PICKUP", "AT_PICKUP"].includes(job.stage);
  const route = useQuery({
    queryKey: ["market-route", job.id, pickup, !!pos],
    queryFn: () => marketApi<Route>("requests/" + quote.id + "/route", undefined, token),
    refetchInterval: pos ? 30000 : false,
    retry: false,
    gcTime: 0,
  });
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { scrollWheelZoom: false });
    map.current = m;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    })
      .on("tileerror", () => fail(true))
      .addTo(m);
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const layer = L.layerGroup().addTo(m);
    const point = (p: Point): L.LatLngTuple => [p.lat, p.lng];
    const start = pos ?? origin;
    const end = pos && pickup ? origin : destination;
    const line = route.data?.geometry.coordinates.map(([lng, lat]): L.LatLngTuple => [
      lat,
      lng,
    ]) ?? [point(start), point(end)];
    L.polyline(line, {
      color: "#30363b",
      weight: 4,
      dashArray: !route.data || route.data.provider === "estimated" ? "6 7" : undefined,
    }).addTo(layer);
    for (const [p, label] of [
      [origin, "Pickup"],
      [destination, "Delivery"],
    ] as const)
      L.circleMarker(point(p), { color: "#222", fillColor: "#ffbf00", fillOpacity: 1, radius: 7 })
        .bindTooltip(label)
        .addTo(layer);
    if (pos)
      L.circleMarker(point(pos), {
        color: "white",
        fillColor: "#176ace",
        fillOpacity: 1,
        radius: 9,
      })
        .bindTooltip("Driver")
        .addTo(layer);
    m.fitBounds([...line, point(start), point(end)], {
      padding: [22, 22],
      maxZoom: 16,
      animate: false,
    });
    return () => {
      layer.remove();
    };
  }, [origin, destination, pos, pickup, route.data]);
  const stale = pos && Date.now() - Date.parse(pos.at) > 90000;
  return (
    <div className="space-y-2 text-xs">
      <div ref={el} className="relative z-0 h-56 rounded-xl" aria-label="Trip map" />
      {failed && (
        <p>Street map unavailable. The route and any reported driver location are still shown.</p>
      )}
      {pos ? (
        <p className={stale ? "text-danger" : ""}>
          {stale ? "Location may be outdated. " : ""}Last driver position · {stamp(pos.at)}
        </p>
      ) : (
        <p>Waiting for the driver’s GPS. Showing the planned route.</p>
      )}
      {route.data && !stale && (
        <p>
          {pos ? (pickup ? "To pickup" : "To delivery") : "Planned trip"} · {route.data.distanceKm}{" "}
          km · About {route.data.durationMin} min{" "}
          {pos && ["IN_TRANSIT", "TO_PICKUP"].includes(job.stage) && (
            <>
              {" "}
              · ETA{" "}
              {stamp(
                new Date(route.dataUpdatedAt + route.data.durationMin * 60000).toISOString(),
              )}{" "}
            </>
          )}
          {route.data.provider === "estimated" ? "(approximate)" : ""}
        </p>
      )}
    </div>
  );
}

function Picture({ url, token, alt }: { url: string; token: string; alt: string }) {
  const [src, set] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    let object = "";
    void fetch("/api/v1/market/" + url, {
      headers: { "X-Market-Key": token },
      signal: abort.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) return;
        const blob = await r.blob();
        if (!abort.signal.aborted) {
          object = URL.createObjectURL(blob);
          set(object);
        }
      })
      .catch(() => {});
    return () => {
      abort.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [url, token]);
  return src ? (
    <img className="h-20 max-w-[45%] rounded-lg object-contain" src={src} alt={alt} />
  ) : null;
}

export function MarketJob(props: Props) {
  const { quote, job, token, refresh } = props;
  const index = steps.indexOf(job.stage);
  const active = activeJob(quote);
  const split = quote.offers.find((o) => o.state === "AGREED")?.split;
  const path = "requests/" + quote.id + "/trip";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [navigating, setNavigating] = useState(false);
  const [position, setPosition] = useState<DriverPosition | null>(null);
  const [gps, setGps] = useState("");
  const [code, setCode] = useState("");
  const [reason, setReason] = useState("");
  const [cancel, setCancel] = useState(false);
  const [resent, setResent] = useState(false);
  useEffect(() => {
    if (props.openNavigation) setNavigating(true);
  }, [props.openNavigation]);
  const sharing = !token && active && index > 0;
  useEffect(() => {
    if (!sharing) return;
    if (!navigator.geolocation) {
      setGps("GPS unavailable");
      return;
    }
    let last = 0,
      closed = false;
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        if (closed) return;
        setPosition({
          lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy,
          recordedAt: new Date().toISOString(), speedKph: (coords.speed ?? 0) * 3.6,
          heading: coords.heading ?? 0,
        });
        if (Date.now() - last < 8000) return;
        last = Date.now();
        void marketApi(path, {
          action: "GPS",
          position: { lat: coords.latitude, lng: coords.longitude },
        })
          .then(() => {
            if (!closed) setGps("Location shared");
          })
          .catch(() => {
            if (!closed) setGps("Location update failed. Check your connection.");
          });
      },
      () => setGps("Allow location access to share progress with your customer."),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 },
    );
    return () => {
      closed = true;
      navigator.geolocation.clearWatch(watch);
    };
  }, [sharing, path]);
  async function send(action: string, rating?: number) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await marketApi(
        path,
        {
          action,
          rating,
          reason: action === "CANCELLED" ? reason : undefined,
          ...(action === "DELIVERED" ? { code } : {}),
        },
        token,
      );
      if (action === "TO_PICKUP") setNavigating(true);
      if (action === "RESEND") setResent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  const target = index < 3 ? quote.search.origin : quote.search.destination;
  const controls = (
    <div className="space-y-2 text-sm">
      {sharing && (
        <>
          <p className="text-xs">{gps || "Locating…"} · Keep this page open for live updates.</p>
          <div className="flex gap-4 font-semibold">
            {(["google", "waze"] as const).map((p) => (
              <button key={p} onClick={() => openExternalNavigation(p, target)}>
                {p === "google" ? "Google Maps" : "Waze"}
              </button>
            ))}
          </div>
        </>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-2 disabled:opacity-60">
        {!token && active && (
          <>
            {index === 0 && (
              <p>Starting shares your location with the customer during this trip.</p>
            )}
            {index === 5 && (
              <label className="block">
                Customer delivery code
                <input
                  className="mt-2 block w-full rounded-lg border border-border p-3 text-base"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
              </label>
            )}
            <button
              className={button + " w-full"}
              disabled={index === 5 && code.length !== 6}
              onClick={() => send(steps[index + 1]!)}
            >
              {busy ? "Updating…" : actions[index]}
            </button>
          </>
        )}
      </fieldset>
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
  if (!token && active && navigating) {
    return createPortal(
      <div role="dialog" aria-modal="true" aria-label="Market navigation"
        className="fixed inset-0 z-[1000] flex h-[100dvh] flex-col bg-background">
        <header className="flex items-center justify-between gap-3 border-b px-4 py-3 text-sm font-bold">
          TAMP Market · {labels[index]}
          <button className="rounded-lg border px-3 py-2" onClick={() => setNavigating(false)}>Close map</button>
        </header>
        {sharing ? <NavigationMap tripId={job.id} started position={position} className="min-h-0 flex-1"
          target={{ ...target, label: index < 3 ? quote.pickup : quote.delivery }} /> : (
          <div className="min-h-0 flex-1 overflow-auto p-4">
            <p className="mb-3 font-semibold">{quote.pickup} → {quote.delivery}</p>
            <RouteMap {...props} />
          </div>
        )}
        <div className="max-h-[45dvh] overflow-auto border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{controls}</div>
      </div>, document.body,
    );
  }
  const resume = sharing && (
    <button className={button + " w-full"} onClick={() => setNavigating(true)}>Resume navigation</button>
  );
  if (props.inJobs) {
    return (
      <article className="space-y-3 rounded-2xl border border-signal/50 bg-card p-4 text-sm shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <strong>TAMP Market · {labels[index]}</strong>
          <MarketWaybill job={job} quote={quote} />
        </div>
        <p className="font-semibold">{quote.pickup} → {quote.delivery}</p>
        <p className="text-xs text-muted-foreground">{job.registration} · {quote.search.pickup ? stamp(quote.search.pickup) : "As soon as possible"}</p>
        {resume}
        {active && controls}
      </article>
    );
  }
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 text-foreground">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-black">{labels[index] ?? "Cancelled"}</h3>
        <MarketWaybill job={job} quote={quote} />
      </div>
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-steel/30 p-3">
        <div>
          <p className="text-xs text-muted-foreground">Assigned driver</p>
          <strong>{job.name}</strong>
          <p className="font-mono text-xs">{job.registration}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Agreed price</p>
          <strong className="font-mono text-lg">
            {(job.price / 100).toLocaleString("en-ZA", { style: "currency", currency: "ZAR" })}
          </strong>
        </div>
      </div>
      {!token && active && split && (
        <p className="text-xs text-muted-foreground">
          After commission ·{" "}
          {(split.net / 100).toLocaleString("en-ZA", { style: "currency", currency: "ZAR" })}
        </p>
      )}
      {token && active && (
        <div className="flex gap-3">
          {job.pictures?.map((k) => (
            <Picture
              key={k}
              url={"requests/" + quote.id + "/pictures/" + k}
              token={token}
              alt={k === "avatar" ? "Driver" : "Vehicle"}
            />
          ))}
        </div>
      )}
      {active && job.contact && (
        <a
          className="block font-semibold underline"
          href={"tel:" + job.contact.replace(/[^+0-9]/g, "")}
        >
          Call {token ? "driver" : "customer"} · {job.contact}
        </a>
      )}
      {job.cancellation && (
        <p className="break-words">
          Cancelled by {job.cancellation.by} · {job.cancellation.reason}
        </p>
      )}
      <IssuePanel issue={job.case} token={token} refId={quote.id} refresh={refresh} />
      {job.invoice && (
        <MarketBill invoice={job.invoice} token={token} refId={quote.id} refresh={refresh} />
      )}
      {index >= 0 && (
        <div className="space-y-2" aria-label="Job progress">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span>{labels[index]}</span>
            <span className="font-mono">{Math.round((index / (steps.length - 1)) * 100)}%</span>
          </div>
          <progress
            className="block h-2 w-full accent-signal"
            max={steps.length - 1}
            value={index}
            aria-label="Job progress"
          />
        </div>
      )}
      {active && <RouteMap {...props} />}
      {resume}
      {controls}
      <fieldset disabled={busy} className="min-w-0 space-y-2 disabled:opacity-60">
        {token && index === 5 && (
          <>
            <p>Check your email for a delivery code. Share it only after receiving your goods.</p>
            {job.testCode && <p>Development delivery code {job.testCode}</p>}
            <button className="underline" onClick={() => send("RESEND")}>
              {resent ? "Code sent · Resend" : "Resend delivery code"}
            </button>
          </>
        )}
        {active &&
          index < 3 &&
          (cancel ? (
            <div className="flex flex-wrap gap-4">
              <input
                className="w-full rounded-lg border border-border bg-background p-3"
                placeholder="Cancellation reason (shared with both parties)"
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <button
                disabled={reason.trim().length < 3}
                className="font-bold text-danger disabled:opacity-50"
                onClick={() => send("CANCELLED")}
              >
                Confirm cancellation
              </button>
              <button onClick={() => setCancel(false)}>Keep booking</button>
            </div>
          ) : (
            <button className="text-danger" onClick={() => setCancel(true)}>
              Cancel booking
            </button>
          ))}
        {job.rating ? (
          <p>Driver rating · {job.rating}/5</p>
        ) : (
          token &&
          index === 6 && (
            <>
              <p>Rate your driver</p>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    aria-label={"Rate " + n + " out of 5"}
                    className="size-10 rounded-lg bg-signal font-bold text-black"
                    onClick={() => send("RATE", n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </>
          )
        )}
      </fieldset>

    </section>
  );
}
