import { activeJob, useMarketInbox } from "@/lib/market-quotes";
import { MarketJob } from "@/components/tamp/MarketJob";
import { marketDriver } from "@/lib/market-fleet";
import { canDriveTrip, driverJobState } from "@/lib/driver-jobs";
import { hasStartedNavigation } from "@/lib/navigation";
import {JobFilterButton} from "@/components/tamp/JobFilters";
import {emptyFilters, jobPredicate} from "@/lib/job-filters";
import {useUpcomingJobs} from "@/lib/use-upcoming-jobs";
import {useSharedJourneys} from "@/fns/shared-journeys";
import { UpcomingReturnJobs } from "@/components/tamp/UpcomingReturnJobs";
import { SharedDriverJobs } from "@/components/tamp/SharedJourneyViews";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Flag,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minus,
  Navigation,
  Package,
  PackageCheck,
  Phone,
  Search,
  ShoppingBag,

  Truck,
  Radio,
  Star,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CharterDriverJobs } from "@/components/tamp/CharterDriverJobs";
import { AppShell } from "@/components/tamp/AppShell";
import { Avatar } from "@/components/tamp/Avatar";
import { IncidentDialog } from "@/components/tamp/IncidentDialog";
import { PodCapture } from "@/components/tamp/PodCapture";
import { NavMap } from "@/components/tamp/NavMap";
import { TripRouteMap } from "@/components/tamp/TripRouteMap";
import { zar } from "@/lib/tamp-data";
import { estimateEta, isActiveTrip } from "@/lib/tamp-dashboard";
import { useTamp } from "@/context/TampContext";
import type { Load, Party, Rating, Trip, TruckPosting } from "@/types/domain";
import { useDriverLocationSharing } from "@/hooks/useLiveTracking";
import {
  consumeExternalNavigationReturn,
  openExternalNavigation,
} from "@/lib/external-navigation";
import { toast } from "sonner";

interface Job {
  canDrive: boolean;
  trip: Trip;
  load: Load;
  truck: TruckPosting;
  owner: Party | undefined;
}

const NEXT_STEP: Record<string, string> = {
  SCHEDULED: "Start trip",
  EN_ROUTE_PICKUP: "Confirm pickup arrival",
  AT_PICKUP: "Loaded",
  LOADED: "In transit",
  IN_TRANSIT: "Arrived at drop-off",
  AT_DROPOFF: "Delivered",
  DELIVERED: "Complete trip",
};

const STATUS_ORDER: Record<string, number> = {
  SCHEDULED: -1,
  EN_ROUTE_PICKUP: 0,
  AT_PICKUP: 1,
  LOADED: 2,
  IN_TRANSIT: 3,
  AT_DROPOFF: 4,
  DELIVERED: 5,
  COMPLETED: 5,
};

// Colour-coded status pill matching the tracking design.
function statusMeta(status: string): { label: string; cls: string } {
  if (status === "COMPLETED")
    return { label: "Completed", cls: "bg-positive/15 text-positive" };
  if (status === "DELIVERED")
    return { label: "Delivery recorded", cls: "bg-positive/15 text-positive" };
  if (status === "CANCELLED") return { label: "Cancelled", cls: "bg-danger/15 text-danger" };
  if (status === "SCHEDULED")
    return { label: "Upcoming", cls: "bg-signal/20 text-signal-foreground" };
  return { label: "In-transit", cls: "bg-sky-400/15 text-sky-500" };
}

type FilterKey = "all" | "in-transit" | "delivered";

function DriverJobs() {
  const {
    me,
    authParty,
    trucks,
    matches,
    loads,
    trips,
    parties,
    incidents,
    dispatches,
    ratings,
    advanceTrip,
    refreshDomain,
    updateDispatch,
  } = useTamp();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [incidentLoadId, setIncidentLoadId] = useState<string | null>(null);
  const [mapJob, setMapJob] = useState<Job | null>(null);
  const [mapNav, setMapNav] = useState(false);
  const [podJob, setPodJob] = useState<Job | null>(null);
  const [tripBusy, setTripBusy] = useState<string | null>(null);
  const tripActionLock = useRef<{ id: string; status: string } | null>(null);
  const dispatchLock = useRef(false);
  const [dispatchBusy, setDispatchBusy] = useState<string | null>(null);
  const [declineTripId, setDeclineTripId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const individual = marketDriver(authParty);
  const market = useMarketInbox(me.id, individual);
  const marketJobs = individual ? market.data ?? [] : [];
  const runningMarket = marketJobs.find(q => activeJob(q) && q.booking?.stage !== "BOOKED");
  const bookedMarket = marketJobs.find(activeJob);
  const [marketNavigation, setMarketNavigation] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const leftForExternalNavigation = useRef(false);

  const openMap = (job: Job, navMode = false) => {
    setMapJob(job);
    setMapNav(navMode);
  };

  // Advance the trip a step. Starting it (from scheduled) also activates the
  // in-app destination navigation; delivering first captures proof of delivery.
  const runTripAction = async (job: Job, proof?: Parameters<typeof advanceTrip>[1]) => {
    if (!jobs.some(current => current.trip.id === job.trip.id && current.canDrive && current.trip.status === job.trip.status) || tripActionLock.current || !NEXT_STEP[job.trip.status]) return false;
    tripActionLock.current = { id: job.trip.id, status: job.trip.status };
    setTripBusy(job.trip.id);
    const saved = await advanceTrip(job.load.id, proof, job.trip.id);
    if (!saved) {
      tripActionLock.current = null;
      setTripBusy(null);
    }
    // Successful commands stay locked until the new status actually renders.
    return saved;
  };
  const advance = async (job: Job) => {
    if (!job.canDrive || tripActionLock.current) return;
    if (job.trip.status === "AT_PICKUP" || job.trip.status === "AT_DROPOFF") {
      setPodJob(job);
      return;
    }
    const saved = await runTripAction(job);
    if (saved && job.trip.status === "SCHEDULED") {
      locationSharing.start();
      openMap(job, true);
    }
  };

  useEffect(() => {
    const pending = tripActionLock.current;
    if (pending && trips.find(trip => trip.id === pending.id)?.status !== pending.status) {
      tripActionLock.current = null;
      setTripBusy(null);
      setPodJob(null);
    }
    if (podJob && trips.find(trip => trip.id === podJob.trip.id)?.status !== podJob.trip.status) {
      setPodJob(null);
    }
    if (mapJob && (!trips.some(trip => trip.id === mapJob.trip.id) ||
        trips.some(trip => trip.id === mapJob.trip.id && trip.status === "CANCELLED"))) {
      setMapJob(null);
      setPodJob(null);
    }
  }, [trips, mapJob, podJob]);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void refreshDomain(); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [refreshDomain]);

  const latestDispatchByTrip = useMemo(() => {
    const latest = new Map<string, (typeof dispatches)[number]>();
    for (const assignment of dispatches) {
      const current = latest.get(assignment.tripId);
      if (!current || new Date(assignment.offeredAt).getTime() > new Date(current.offeredAt).getTime())
        latest.set(assignment.tripId, assignment);
    }
    return latest;
  }, [dispatches]);

  const pendingAssignments = useMemo(
    () =>
      trips
        .filter((trip) => {
          const assignment = latestDispatchByTrip.get(trip.id);
          const match = matches.find(item => item.id === trip.matchId);
          return driverJobState(trip, loads.find(item => item.id === match?.loadId), match, assignment, me.id) === "OFFERED";
        })
        .map((trip) => {
          const match = matches.find((item) => item.id === trip.matchId);
          const load = loads.find((item) => item.id === match?.loadId);
          const truck = trucks.find((item) => item.id === match?.truckPostingId);
          return load && truck && load.status !== "CANCELLED" && match?.status === "CONFIRMED" ? { trip, load, truck } : null;
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
    [latestDispatchByTrip, loads, matches, me.id, trips, trucks],
  );

  const jobs: Job[] = useMemo(
    () =>
      trips
        .filter((trip) => {
          if (trip.status === "CANCELLED") return false;
          if (me.role !== "DRIVER") return true;
          const assignment = latestDispatchByTrip.get(trip.id);
          const match = matches.find(item => item.id === trip.matchId);
          return driverJobState(trip, loads.find(item => item.id === match?.loadId), match, assignment, me.id) === "ACCEPTED";
        })
        .map((trip) => {
          const match = matches.find((m) => m.id === trip.matchId);
          const truck = trucks.find((t) => t.id === match?.truckPostingId);
          if (!truck) return null;
          const load = loads.find((l) => l.id === match?.loadId);
          if (!load || load.status === "CANCELLED") return null;
          const owner = parties.find((p) => p.id === load.ownerId);
          const canDrive = canDriveTrip(trip, truck, latestDispatchByTrip.get(trip.id), {id: me.id, role: me.role});
          return { trip, load, truck, owner, canDrive };
        })
        .filter((j): j is Job => j !== null)
        // Active jobs first, then most recent.
        .sort((a, b) => Number(isActiveTrip(b.trip.status)) - Number(isActiveTrip(a.trip.status))),
    [trips, matches, trucks, loads, parties, me.id, me.role, latestDispatchByTrip],
  );

  // A freight owner's completed-ride rating applies to the driver who was
  // assigned to that trip as well as the carrier's service record. This keeps
  // the existing carrier rating model intact while giving drivers transparent
  // per-ride and overall feedback.
  const driverRatingsByTrip = useMemo(() => {
    const result = new Map<string, Rating>();
    for (const job of jobs) {
      const rating = ratings.find(
        (item) => item.tripId === job.trip.id && item.raterId === job.load.ownerId,
      );
      if (rating) result.set(job.trip.id, rating);
    }
    return result;
  }, [jobs, ratings]);
  const driverRatings = [...driverRatingsByTrip.values()];
  const overallDriverRating = driverRatings.length
    ? driverRatings.reduce((total, rating) => total + rating.stars, 0) / driverRatings.length
    : null;

  const respondToAssignment = async (
    tripId: string,
    action: "ACCEPT" | "DECLINE",
    note?: string,
  ) => {
    if (dispatchLock.current) return;
    dispatchLock.current = true;
    setDispatchBusy(tripId);
    const dispatchId = latestDispatchByTrip.get(tripId)?.id;
    const saved = await updateDispatch(tripId, action, {
      ...(dispatchId ? { dispatchId } : {}),
      ...(note ? { note } : {}),
    });
    dispatchLock.current = false;
    setDispatchBusy(null);
    if (saved && action === "DECLINE") {
      setDeclineTripId(null);
      setDeclineReason("");
    }
  };
  const takeTrip = async (tripId: string) => {
    if (dispatchLock.current) return;
    dispatchLock.current = true;
    setDispatchBusy(tripId);
    try {
      await updateDispatch(tripId, "ASSIGN", { driverEmail: me.email });
    } finally {
      dispatchLock.current = false;
      setDispatchBusy(null);
    }
  };

  const activeTripIds = useMemo(
    () => jobs.filter((job) => job.canDrive && isActiveTrip(job.trip.status)).map((job) => job.trip.id),
    [jobs],
  );
  const locationSharing = useDriverLocationSharing(activeTripIds);

  useEffect(() => {
    if (searchParams.get("navigate") !== "1" || mapJob) return;
    const available = jobs.filter(job => job.canDrive && isActiveTrip(job.trip.status));
    const underway = available.find(job => job.trip.status !== "SCHEDULED");
    const target = underway ?? available[0];
    const selectedMarket = runningMarket ?? (!target ? bookedMarket : undefined);
    if (selectedMarket && !underway) {
      setFilter("all");
      setFilters(emptyFilters);
      setQuery("");
      setMarketNavigation(selectedMarket.id);
      setSearchParams({}, { replace: true });
      return;
    }
    if (!target) return;
    setMapJob(target);
    setMapNav(true);
    setSearchParams({}, { replace: true });
  }, [jobs, mapJob, searchParams, setSearchParams, runningMarket, bookedMarket]);
  useEffect(() => {
    if (marketNavigation) setMarketNavigation("");
  }, [marketNavigation]);
  const gpsLabel =
    locationSharing.state === "sharing"
      ? "GPS live"
      : locationSharing.state === "denied"
        ? "GPS blocked"
        : locationSharing.state === "offline"
          ? "GPS offline"
          : locationSharing.state === "error"
            ? "GPS error"
            : locationSharing.state === "requesting"
              ? "Finding GPS"
              : "GPS standby";

  useEffect(() => {
    const handleReturn = () => {
      if (document.visibilityState === "hidden") {
        leftForExternalNavigation.current = true;
        return;
      }
      if (!leftForExternalNavigation.current) return;
      const provider = consumeExternalNavigationReturn();
      leftForExternalNavigation.current = false;
      if (!provider) return;
      toast.success(`Back in TAMP from ${provider === "waze" ? "Waze" : "Google Maps"}`, {
        description: "Your trip is still active. TAMP location sharing resumes while this app is visible.",
      });
    };
    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("focus", handleReturn);
    return () => {
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("focus", handleReturn);
    };
  }, []);

  const [filters, setFilters] = useState(emptyFilters);
  const upcoming = useUpcomingJobs();
  const sharedQuery = useSharedJourneys();
  const accepts = jobPredicate(filters, query);
  const matchById = new Map(matches.map((m) => [m.id, m]));
  const nextLoads = new Set(
    matches.filter((m) => m.returnReservationId || m.parentTripId).map((m) => m.loadId),
  );
  const drivers = new Map<string, string>();
  const contactById = new Map(parties.map((p) => [p.id, p.contactName]));
  const pickupByLoad = new Map(loads.map((l) => [l.id, l.pickupWindow.from]));
  function rememberDriver(id?: string | null, name?: string | null) {
    if (id) drivers.set(id, name || contactById.get(id) || id);
  }
  function fits({ trip, load, truck }: Pick<Job, "trip" | "load" | "truck">) {
    const dispatch = latestDispatchByTrip.get(trip.id);
    const driver =
      trip.assignedDriverId ?? (dispatch?.status === "ACCEPTED" ? dispatch.driverId : undefined);
    rememberDriver(driver);
    const match = matchById.get(trip.matchId);
    const events = [...(trip.events ?? [])].reverse();
    return accepts({
      stage: trip.status,
      driver,
      pickup: load.pickupWindow.from,
      delivery:
        events.find((e) => e.status === "DELIVERED")?.at ??
        events.find((e) => e.status === "COMPLETED")?.at,
      next: Boolean(match?.returnReservationId || match?.parentTripId),
      rated: driverRatingsByTrip.has(trip.id),
      search: [
        load.id,
        trip.id,
        load.origin.label,
        load.destination.label,
        truck.registration,
        contactById.get(load.ownerId) ?? "",
      ],
    });
  }
  const matchingJobs = jobs.filter(fits);
  const offers = pendingAssignments.filter(fits);
  const reservations = upcoming.jobs.filter((r) =>
    accepts({
      pickup: r.pickupWindow.from,
      stage: "SCHEDULED",
      next: true,
      search: [r.id, r.loadId ?? "", r.registration, r.origin.label, r.destination.label],
    }),
  );
  const shared = (sharedQuery.data ?? []).flatMap((journey) => {
    if (
      !(me.role === "DRIVER" ? journey.isDriver : journey.isTransporter) ||
      journey.status === "CANCELLED"
    )
      return [];
    rememberDriver(journey.driverId, journey.driverName);
    return journey.allocations.flatMap((a) => {
      if (a.status === "CANCELLED") return [];
      const stops = journey.stops.filter((stop) => stop.loadId === a.loadId);
      const pickup = stops.find((stop) => stop.kind === "PICKUP");
      const from = pickup?.place?.label;
      const to = stops.find((stop) => stop.kind !== "PICKUP")?.place?.label;
      const delivered = a.status === "DELIVERED";
      const stage = delivered
        ? "DELIVERED"
        : a.pickupProof
          ? "IN_TRANSIT"
          : journey.status === "IN_PROGRESS"
            ? "EN_ROUTE_PICKUP"
            : "SCHEDULED";
      if (
        !accepts({
          stage,
          shared: true,
          next: nextLoads.has(a.loadId),
          driver: journey.driverId,
          pickup: pickupByLoad.get(a.loadId) ?? pickup?.arrivalAt,
          delivery: a.deliveryProof?.at,
          rated: Boolean(a.rating),
          search: [
            a.loadId,
            a.waybillNumber,
            journey.id,
            journey.truck.registration,
            from ?? "",
            to ?? "",
          ],
        })
      )
        return [];
      return [{ a, journey, from, to, delivered }];
    });
  });
  const marketStages = {
    BOOKED: "SCHEDULED", TO_PICKUP: "EN_ROUTE_PICKUP", AT_PICKUP: "AT_PICKUP",
    LOADED: "LOADED", IN_TRANSIT: "IN_TRANSIT", AT_DELIVERY: "AT_DROPOFF", DELIVERED: "DELIVERED",
  } as const;
  const matchingMarket = marketJobs.filter(q => {
    const job = q.booking;
    if (!job || !(job.stage in marketStages)) return false;
    return accepts({
      stage: marketStages[job.stage as keyof typeof marketStages],
      driver: me.id, pickup: q.search.pickup ?? job.events[0]?.at,
      delivery: job.events.find(event => event.stage === "DELIVERED")?.at,
      rated: Boolean(job.rating), next: false,
      search: [q.id, job.id, q.pickup, q.delivery, job.registration, job.customer ?? ""],
    });
  }).sort((a, b) => Number(activeJob(b)) - Number(activeJob(a)));
  const byTab = (delivered: boolean) => filter === "all" || (filter === "delivered") === delivered;
  const visible = matchingJobs.filter((j) => byTab(!isActiveTrip(j.trip.status)));
  const visibleShared = shared.filter((j) => byTab(j.delivered));
  const deliveredCount =
    matchingJobs.filter((j) => !isActiveTrip(j.trip.status)).length +
    shared.filter((j) => j.delivered).length + matchingMarket.filter(q => !activeJob(q)).length;
  const total = matchingMarket.length + matchingJobs.length + shared.length + reservations.length + offers.length;
  const counts = { all: total, "in-transit": total - deliveredCount, delivered: deliveredCount };
  const selected = visible.find((j) => j.trip.id === selectedId) ?? visible[0] ?? null;

  if (me.role === "DRIVER" && searchParams.get("shared") === "1") {
    return <AppShell><div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6"><h1 className="text-xl font-bold">My shared jobs</h1><div className="flex gap-2"><button onClick={()=>setSearchParams({})} className="rounded-xl border border-border px-4 py-2">Freight jobs</button><button onClick={()=>setSearchParams({charter:"1"})} className="rounded-xl border border-border px-4 py-2">Charter jobs</button><span className="rounded-xl bg-signal px-4 py-2 text-black">Shared jobs</span></div><SharedDriverJobs /></div></AppShell>;
  }

  if (me.role === "DRIVER" && searchParams.get("charter") === "1") {
    return <AppShell>
      <div className="mx-auto grid w-full max-w-6xl gap-4 p-4 sm:p-6">
        <h1 className="text-xl font-extrabold tracking-tight">My jobs</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold"
            onClick={() => setSearchParams({})}>Freight jobs</button>
          <span aria-current="page" className="rounded-lg bg-signal px-3 py-2 text-sm font-semibold text-signal-foreground">Charter jobs</span><button className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" onClick={()=>setSearchParams({shared:"1"})}>Shared jobs</button>
        </div>
        <CharterDriverJobs />
      </div>
    </AppShell>;
  }

  return (
    <AppShell>
      <div className="flex h-full flex-col lg:flex-row">
        {/* ── Loads list ─────────────────────────────────────────── */}
        <div className="flex w-full shrink-0 flex-col border-b border-border lg:w-[400px] lg:border-b-0 lg:border-r">

          <div className="border-b border-border p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h1 className="text-xl font-extrabold tracking-tight">My jobs</h1>
              <div className="flex items-center gap-2">
                <div
                  className="flex items-center gap-1.5 rounded-full border border-border bg-graphite px-2.5 py-1 text-[10px] font-bold"
                  title={`${driverRatings.length} rated ride${driverRatings.length === 1 ? "" : "s"}`}
                >
                  <Star className={`size-3.5 ${overallDriverRating !== null ? "fill-signal text-signal" : "text-muted-foreground"}`} />
                  {overallDriverRating !== null ? overallDriverRating.toFixed(1) : "New"}
                  <span className="text-muted-foreground">({driverRatings.length})</span>
                </div>
              {activeTripIds.length > 0 && (
                <div
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                    locationSharing.state === "sharing"
                      ? "bg-positive/15 text-positive"
                      : ["denied", "error", "offline"].includes(locationSharing.state)
                        ? "bg-danger/15 text-danger"
                        : "bg-signal/15 text-signal"
                  }`}
                  title="Location sharing is automatic while you have active work"
                >
                  <Radio className="size-3" />
                  {gpsLabel}
                </div>
              )}
              </div>
            </div>
            {marketDriver(authParty) && <nav aria-label="Job records" className="mb-3 flex flex-wrap gap-2 text-xs font-semibold">
              <Link className="rounded-lg border border-border px-3 py-2" to="/transporter/history">History</Link>
              <Link className="rounded-lg border border-border px-3 py-2" to="/transporter/market">Market jobs</Link>
            </nav>}
            {me.role === "DRIVER" && <div className="mb-3 flex flex-wrap gap-2">
              <span aria-current="page" className="rounded-lg bg-signal px-3 py-2 text-sm font-semibold text-signal-foreground">Freight jobs</span>
              <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold"
                onClick={() => setSearchParams({ charter: "1" })}>Charter jobs</button>
              <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" onClick={()=>setSearchParams({shared:"1"})}>Shared jobs</button>
            </div>}
            {activeTripIds.length > 0 && locationSharing.error && (
              <div className="mb-3 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger">
                <p>{locationSharing.error}</p>
                <button
                  type="button"
                  onClick={() => {
                    locationSharing.stop();
                    window.setTimeout(locationSharing.start, 0);
                  }}
                  className="mt-1 font-bold underline"
                >
                  Try GPS again
                </button>
              </div>
            )}
            {activeTripIds.length > 0 && locationSharing.state === "sharing" && (
              <div className="mb-3 text-[10px] text-muted-foreground">
                Sharing precise location
                {locationSharing.accuracyM != null
                  ? ` · accuracy ±${Math.round(locationSharing.accuracyM)} m`
                  : ""}
                {locationSharing.lastSentAt
                  ? ` · updated ${new Date(locationSharing.lastSentAt).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
                  : ""}
                . Keep TAMP open while driving.
              </div>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search route, client or ref…"
                className="w-full rounded-lg border border-border bg-graphite py-2.5 pl-9 pr-3 text-sm outline-none focus:border-signal"
              />
            </div>
            <div className="mt-3 flex items-center gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["in-transit", "In-transit"],
                  ["delivered", "Delivered"],
                ] as [FilterKey, string][]
              ).map(([key, label]) => {
                const on = filter === key;
                return (
                  <button
                    key={key}
                    onClick={() => {
                      setFilter(key);
                      if (key !== filter) setFilters(current => ({...current,
                        stage:key==="all"|| (key==="delivered") !== (current.stage==="DELIVERED") ? "" : current.stage,
                        rating:"",actual:false}));
                    }}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      on
                        ? "bg-signal text-signal-foreground"
                        : "text-muted-foreground hover:bg-steel/40"
                    }`}
                  >
                    {label}
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        on ? "bg-signal-foreground/15" : "bg-steel/60"
                      }`}
                    >
                      {counts[key]}
                    </span>
                  </button>
                );
              })}
              <JobFilterButton value={filters} delivered={filter==="delivered"}
                drivers={me.role==="TRANSPORTER" && !me.ownerOperator && me.transporterType!=="Individual"?drivers:null}
                onApply={value=>{
                  setFilters(value);
                  if(value===emptyFilters || (!value.stage && !value.rating && (filters.stage || filters.rating)))setFilter("all");
                  else if(value.stage || value.rating)setFilter(value.stage==="DELIVERED" || value.rating?"delivered":"in-transit");
                }}/>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
            {individual && market.isError && <button onClick={() => void market.refetch()}>Market jobs unavailable. Retry</button>}
            {matchingMarket.map(q => q.booking && byTab(!activeJob(q)) && (
              <MarketJob key={q.id} quote={q} job={q.booking} refresh={market.refetch}
                inJobs openNavigation={marketNavigation === q.id} />
            ))}
            {upcoming.query.isError && <button className="text-sm text-danger" onClick={()=>void upcoming.query.refetch()}>Upcoming jobs could not be loaded. Retry</button>}
            {filter!=="delivered" && <UpcomingReturnJobs jobs={reservations}/>}
            {sharedQuery.isError && <button className="text-sm text-danger" onClick={()=>void sharedQuery.refetch()}>Shared jobs could not be loaded. Retry</button>}
            {visibleShared.map(({journey,a,from,to,delivered})=>(
              <Link key={a.waybillNumber} className="block space-y-2 rounded-2xl border border-border bg-card p-4 text-sm shadow-sm"
                to={me.role==="DRIVER"?"/driver?shared=1":delivered?"/transporter/history":"/transporter/dispatch"}>
                <div className="text-xs font-bold text-muted-foreground">Shared load · {journey.truck.registration}</div>
                <div className="font-bold">{from} → {to}</div>
                <div className="break-all text-xs">{a.waybillNumber} · {a.status.replaceAll("_"," ")}</div>
                {delivered && <div>{a.rating ? a.rating.driverStars+" / 5":"Not yet rated"}</div>}
              </Link>
            ))}
            {filter!=="delivered" && offers.map(({ trip, load, truck }) => (
              <article
                key={`offer-${trip.id}`}
                className="rounded-2xl border border-signal/50 bg-signal/5 p-4 shadow-sm"
              >
                <div className="text-[10px] font-black uppercase tracking-widest text-signal">
                  New job assignment
                </div>
                <div className="mt-2 text-sm font-bold">
                  {load.origin.label} → {load.destination.label}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Truck {truck.registration} · pickup {new Date(load.pickupWindow.from).toLocaleDateString("en-ZA")}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={dispatchBusy === trip.id}
                    onClick={() => {
                      setDeclineTripId(trip.id);
                      setDeclineReason("");
                    }}
                    className="min-h-11 rounded-lg border border-danger/50 text-xs font-bold uppercase text-danger disabled:opacity-50"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={dispatchBusy === trip.id}
                    onClick={() => void respondToAssignment(trip.id, "ACCEPT")}
                    className="min-h-11 rounded-lg bg-signal text-xs font-black uppercase text-signal-foreground disabled:opacity-50"
                  >
                    Accept job
                  </button>
                </div>
              </article>
            ))}
            {counts[filter] === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-graphite/40 p-10 text-center">
                <MapPin className="mx-auto mb-3 size-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {individual ? (market.isLoading ? "Loading jobs…" : "No jobs match this view.") : jobs.length === 0 && !sharedQuery.data?.length && !upcoming.jobs.length && !pendingAssignments.length
                    ? "No job has been assigned to you. Your dispatcher will send new work here."
                    : "No jobs match your filters."}
                </p>
              </div>
            ) : (
              visible.map((job) => (
                <div key={job.trip.id} className="space-y-1">
                <LoadCard
                  job={job}
                  selected={selected?.trip.id === job.trip.id}
                  onSelect={() => {
                    setSelectedId(job.trip.id);
                    // On mobile the map is hidden — open the fullscreen map.
                    if (window.matchMedia("(max-width: 1023px)").matches) openMap(job, true);
                  }}
                  rating={driverRatingsByTrip.get(job.trip.id)}
                />
                {marketDriver(authParty) && authParty?.permissions?.includes("dispatch.manage") &&
                  job.truck.transporterId === me.id && job.trip.status === "SCHEDULED" &&
                  !["ACCEPTED", "OFFERED"].includes(latestDispatchByTrip.get(job.trip.id)?.status ?? "") && (
                    <button type="button" disabled={dispatchBusy !== null}
                      onClick={() => void takeTrip(job.trip.id)}
                      className="min-h-10 w-full rounded-lg bg-signal px-3 text-sm font-bold text-signal-foreground disabled:opacity-50">
                      {dispatchBusy === job.trip.id ? "Assigning…" : "Assign to myself"}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* ── Map + tracking panel (desktop) ─────────────────────── */}
        <div className="relative isolate hidden min-w-0 flex-1 lg:block">
          {selected ? (
            <>
              <TripRouteMap
                key={selected.trip.id}
                load={selected.load}
                trip={selected.trip}
                className="h-full w-full"
                zoomable={false}
              />
              <TrackingPanel
                job={selected}
                rating={driverRatingsByTrip.get(selected.trip.id)}
                disputed={incidents.some(
                  (item) => item.tripId === selected.trip.id && item.status === "OPEN",
                )}
                busy={tripBusy === selected.trip.id}
                onAdvance={() => void advance(selected)}
                onFlag={() => setIncidentLoadId(selected.load.id)}
                onFullscreen={() => openMap(selected, true)}
              />
            </>
          ) : (
            <div className="flex h-full items-center justify-center bg-graphite/30 text-center">
              <div>
                <MapPin className="mx-auto mb-3 size-10 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Select a job to track it on the map.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <IncidentDialog
        loadId={incidentLoadId ?? ""}
        open={jobs.some(job => job.canDrive && job.load.id === incidentLoadId)}
        onClose={() => setIncidentLoadId(null)}
      />

      {/* Fullscreen route map / in-app navigation (mobile + "expand" + Start trip). */}
      {mapJob && jobs.some(job => job.trip.id === mapJob.trip.id) &&
        (() => {
          // Follow the live trip so navigation updates as the trip advances.
          const live = jobs.find((j) => j.trip.id === mapJob.trip.id) ?? mapJob;
          const navigating = mapNav && live.canDrive;
          const currentStop = live.load.stops?.[
            Math.min(live.trip.currentStopIndex ?? 0, Math.max(0, (live.load.stops?.length ?? 1) - 1))
          ]?.place;
          const goingToPickup = ["SCHEDULED", "EN_ROUTE_PICKUP", "AT_PICKUP"].includes(live.trip.status);
          const navDestination = currentStop ?? (goingToPickup ? live.load.origin : live.load.destination);
          const externalDestination = { lat: navDestination.lat, lng: navDestination.lng };
          return (
            <div
              className="fixed inset-0 z-[900] flex h-[100dvh] flex-col bg-black/60 p-0 sm:p-6"
              role="dialog"
              aria-modal="true"
              aria-label={navigating ? "Driver navigation" : "Trip route map"}
            >
              <div
                className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden border-border bg-graphite shadow-2xl sm:rounded-2xl sm:border"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold uppercase">
                      {navigating
                        ? "Navigation"
                        : `${live.load.origin.label} → ${live.load.destination.label}`}
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {live.trip.id} · {navigating ? "in-app navigation" : "live route"}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {navigating && hasStartedNavigation(live.trip.status) && (
                      <>
                        <button type="button" onClick={() => openExternalNavigation("waze", externalDestination, locationSharing.position)} className="rounded-lg border border-border px-2.5 py-1.5 text-[10px] font-bold uppercase text-foreground hover:border-signal">
                          Waze
                        </button>
                        <button type="button" onClick={() => openExternalNavigation("google", externalDestination, locationSharing.position)} className="rounded-lg border border-border px-2.5 py-1.5 text-[10px] font-bold uppercase text-foreground hover:border-signal">
                          Google
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setMapJob(null)}
                      aria-label="Close map"
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-steel/50 hover:text-foreground"
                    >
                      <X className="size-5" />
                    </button>
                  </div>
                </div>
                <div className="relative min-h-0 flex-1 overflow-hidden">
                  {navigating ? (
                    <NavMap load={live.load} trip={live.trip} localPosition={locationSharing.position} className="absolute inset-0" />
                  ) : (
                    <TripRouteMap load={live.load} trip={live.trip} className="absolute inset-0" />
                  )}
                  {live.canDrive ? <MobileTripControls
                    job={live}
                    disputed={incidents.some(
                      (item) => item.tripId === live.trip.id && item.status === "OPEN",
                    )}
                    busy={tripBusy === live.trip.id}
                    onAdvance={() => void advance(live)}
                    onFlag={() => setIncidentLoadId(live.load.id)}
                  /> : <div className="absolute inset-x-3 bottom-4 z-[1000] rounded-xl border border-border bg-background shadow-lg"><TripViewer job={live} /></div>}
                </div>
              </div>
            </div>
          );
        })()}

      {/* Proof of delivery capture — on marking the trip Delivered. */}
      {podJob && jobs.some(job => job.canDrive && job.trip.id === podJob.trip.id) && (
        <PodCapture
          route={
            podJob.load.stops?.[podJob.trip.currentStopIndex ?? 0]
              ? `${podJob.load.stops[podJob.trip.currentStopIndex ?? 0]!.kind === "PICKUP" ? "Pickup" : "Drop-off"} · ${podJob.load.stops[podJob.trip.currentStopIndex ?? 0]!.place.label}`
              : `${podJob.load.origin.label} → ${podJob.load.destination.label}`
          }
          kind={podJob.trip.status === "AT_PICKUP" ? "pickup" : "delivery"}
          onCancel={() => setPodJob(null)}
          busy={tripBusy === podJob.trip.id}
          onConfirm={async (pod) => {
            await runTripAction(podJob, {
              recipientName: pod.recipientName,
              signature: pod.signature,
              photoName: pod.photoName,
              photoUrl: pod.photoUrl,
              note: pod.note,
            });
          }}
        />
      )}

      {declineTripId && (
        <div className="fixed inset-0 z-[70] grid place-items-end bg-black/55 p-3 sm:place-items-center" role="dialog" aria-modal="true" aria-labelledby="decline-title">
          <div className="w-full max-w-md rounded-[1.75rem] border border-border bg-background p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="decline-title" className="text-lg font-black">Decline assignment</h2>
                <p className="mt-1 text-xs text-muted-foreground">Your dispatcher will receive this reason and can assign another driver.</p>
              </div>
              <button type="button" onClick={() => setDeclineTripId(null)} className="grid size-9 place-items-center rounded-xl border border-border" aria-label="Close"><X className="size-4" /></button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {["Shift unavailable", "Too far from vehicle", "Safety concern", "Personal emergency"].map((reason) => (
                <button key={reason} type="button" onClick={() => setDeclineReason(reason)} className={`min-h-11 rounded-xl border px-3 text-left text-xs font-bold transition-colors ${declineReason === reason ? "border-signal bg-signal/10 text-foreground" : "border-border text-muted-foreground"}`}>{reason}</button>
              ))}
            </div>
            <textarea value={declineReason} onChange={(event) => setDeclineReason(event.target.value)} placeholder="Select a reason or type another reason…" rows={3} className="mt-3 w-full resize-none rounded-xl border border-border bg-graphite p-3 text-sm outline-none focus:border-signal" />
            <button type="button" disabled={!declineReason.trim() || dispatchBusy === declineTripId} onClick={() => void respondToAssignment(declineTripId, "DECLINE", declineReason.trim())} className="mt-3 min-h-12 w-full rounded-xl bg-danger px-4 text-xs font-black uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:opacity-40">Confirm decline</button>
          </div>
        </div>
      )}
    </AppShell>
  );
}

// Persistent mobile navigation controls. The map remains the primary surface,
// while the current lifecycle action stays thumb-reachable like a ride-hailing
// driver app instead of being hidden in the desktop-only tracking panel.
function MobileTripControls({
  job,
  disputed,
  busy,
  onAdvance,
  onFlag,
}: {
  job: Job;
  disputed: boolean;
  busy: boolean;
  onAdvance: () => void;
  onFlag: () => void;
}) {
  const { trip, load } = job;
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(false); }, [trip.status]);
  const meta = statusMeta(trip.status);
  const stop = load.stops?.[trip.currentStopIndex ?? 0];
  const followingStop = load.stops?.[(trip.currentStopIndex ?? 0) + 1];
  const nextStep =
    (trip.status === "LOADED" || trip.status === "DELIVERED") && followingStop
      ? `Head to next ${followingStop.kind === "PICKUP" ? "pickup" : "drop-off"}`
      : NEXT_STEP[trip.status];
  const destination =
    trip.status === "SCHEDULED" || trip.status === "EN_ROUTE_PICKUP"
      ? stop?.place.label || load.origin.label
      : stop?.place.label || load.destination.label;
  const completed = trip.status === "COMPLETED";
  const displayProgress = trip.status === "DELIVERED" || completed ? 100 : trip.progressPct;

  if (collapsed) {
    return (
      <div className="absolute inset-x-0 bottom-0 z-[500] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-5">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Show trip controls"
          className="mx-auto flex min-h-16 w-full max-w-xl items-center gap-3 rounded-2xl border border-border bg-background/95 px-4 text-left shadow-2xl backdrop-blur-xl"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-signal/15 text-signal">
            <Navigation className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
              {meta.label} · {Math.round(displayProgress)}%
            </span>
            <span className="block truncate text-sm font-bold text-foreground">{destination}</span>
          </span>
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border text-muted-foreground">
            <ChevronUp className="size-4" />
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="absolute inset-x-0 bottom-0 z-[500] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-5">
      <div className="mx-auto max-h-[70dvh] max-w-xl overflow-y-auto overscroll-contain rounded-[1.75rem] border border-border bg-background/98 shadow-2xl backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          disabled={busy}
          aria-label="Hide trip controls and show more map"
          className="mx-auto flex min-h-8 w-full items-center justify-center text-muted-foreground"
        >
          <span className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest">
            <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
            Hide <ChevronDown className="size-3.5" />
          </span>
        </button>
        <div className="px-5 pb-4 pt-1 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <span className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-bold ${meta.cls}`}>
              {meta.label}
            </span>
            <span className="min-w-0 truncate font-mono text-[10px] text-muted-foreground">
              #{load.id}
            </span>
          </div>

          <div className="mt-3 flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-signal/15 text-signal">
              <Navigation className="size-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {trip.status === "SCHEDULED" || trip.status === "EN_ROUTE_PICKUP"
                  ? "Travel to pickup"
                  : "Current destination"}
              </div>
              <div className="mt-0.5 line-clamp-2 text-base font-black leading-snug text-foreground">
                {destination}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-[10px] font-semibold text-muted-foreground">
            <span>Trip progress</span>
            <span>{Math.round(displayProgress)}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-steel/60">
            <div
              className="h-full rounded-full bg-signal transition-[width] duration-500"
              style={{ width: `${Math.max(3, Math.min(100, displayProgress))}%` }}
            />
          </div>

          {trip.suggestedAction && (
            <div className="mt-2 text-center text-[10px] font-bold uppercase tracking-wide text-positive">
              GPS verified · {trip.suggestedAction.replaceAll("_", " ")} available
            </div>
          )}

          {!completed && nextStep && (
            <button
              type="button"
              onClick={onAdvance}
              disabled={busy}
              aria-busy={busy}
              className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-signal px-4 text-sm font-black uppercase tracking-wide text-signal-foreground shadow-lg active:scale-[0.99] disabled:cursor-wait disabled:opacity-50"
            >
              {busy ? "Updating…" : nextStep} <ChevronRight className="size-5" />
            </button>
          )}

          {!completed && (
            <button
              type="button"
              onClick={onFlag}
              disabled={disputed}
              className="mt-3 flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl text-[10px] font-bold uppercase tracking-widest text-muted-foreground hover:bg-steel/30 disabled:text-danger"
            >
              <Flag className="size-3" /> {disputed ? "Issue reported" : "Report an issue"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── List item ───────────────────────────────────────────────────
function LoadCard({
  job,
  selected,
  onSelect,
  rating,
}: {
  job: Job;
  selected: boolean;
  onSelect: () => void;
  rating: Rating | undefined;
}) {
  const { trip, load, owner } = job;
  const meta = statusMeta(trip.status);
  return (
    <button
      onClick={onSelect}
      className={`w-full rounded-2xl border bg-graphite p-4 text-left shadow-sm transition-colors ${
        selected ? "border-signal ring-1 ring-signal/40" : "border-border hover:border-signal/50"
      }`}
    >
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <span className="flex min-w-0 items-start gap-2">
          <span className="grid size-8 place-items-center rounded-lg bg-steel/50 text-foreground">
            <Package className="size-4" />
          </span>
          <span className="min-w-0 break-all pt-0.5 font-mono text-sm font-bold leading-snug">#{load.id}</span>
        </span>
        <span className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold leading-tight ${meta.cls}`}>
          {meta.label}
        </span>
      </div>

      <RouteRail status={trip.status} pct={trip.progressPct} />

      <div className="mt-1.5 flex items-start justify-between gap-3 text-[11px] text-muted-foreground">
        <span className="max-w-[45%] truncate">{load.origin.label}</span>
        <span className="max-w-[45%] truncate text-right">{load.destination.label}</span>
      </div>

      {!isActiveTrip(trip.status) && (
        <div className="mt-3 flex items-center justify-between rounded-lg bg-steel/30 px-3 py-2 text-[11px]">
          <span className="font-semibold text-muted-foreground">Your rating for this ride</span>
          {rating ? (
            <span className="inline-flex items-center gap-1 font-black text-foreground">
              <Star className="size-3.5 fill-signal text-signal" /> {rating.stars.toFixed(1)} / 5
            </span>
          ) : (
            <span className="text-muted-foreground">Not rated yet</span>
          )}
        </div>
      )}

      {owner && (
        <div className="mt-3 flex items-center gap-2.5 border-t border-border pt-3">
          <Avatar party={owner} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{owner.contactName}</div>
            <div className="text-[11px] text-muted-foreground">Client</div>
          </div>
          <a
            href={`tel:${owner.phone.replace(/\s/g, "")}`}
            onClick={(e) => e.stopPropagation()}
            className="grid size-8 place-items-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
            aria-label="Call client"
          >
            <Phone className="size-3.5" />
          </a>
        </div>
      )}
    </button>
  );
}

// Origin → truck(progress) → destination rail.
function RouteRail({ status, pct }: { status: string; pct: number }) {
  const delivered = status === "DELIVERED" || status === "COMPLETED";
  const p = delivered ? 100 : Math.min(96, Math.max(4, pct));
  return (
    <div className="flex items-center gap-2">
      <span className="size-2 shrink-0 rounded-full bg-foreground" />
      <div className="relative h-0.5 flex-1 rounded bg-border">
        <div
          className="absolute inset-y-0 left-0 rounded bg-foreground"
          style={{ width: `${p}%` }}
        />
        <span
          className="absolute top-1/2 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-border bg-background text-foreground shadow-sm"
          style={{ left: `${p}%` }}
        >
          <Truck className="size-3" />
        </span>
      </div>
      <span
        className={`size-2 shrink-0 rounded-full ${delivered ? "bg-foreground" : "border-2 border-border bg-background"}`}
      />
    </div>
  );
}

// ── Floating tracking panel over the map ─────────────────────────
type PanelTab = "info" | "tracking" | "docs";

function TripViewer({ job }: { job: Job }) {
  const assigned = job.trip.assignedDriverId && job.trip.dispatchStatus === "ASSIGNED";
  return (
    <div className="space-y-2 p-3 text-sm">
      <div className="flex justify-between gap-2 font-bold">
        <span>View only</span>
        <span>{job.trip.status.replaceAll("_", " ")} · {job.trip.progressPct}%</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {assigned ? "Only the assigned driver can update this trip. The freight owner can also see trip messages."
          : job.trip.dispatchStatus === "AWAITING_DRIVER" ? "Waiting for the driver to accept this trip." : "Assign a driver in Dispatch to start this trip."}
      </p>
      <Link className="block rounded-lg bg-signal px-3 py-2.5 text-center font-bold text-signal-foreground"
        to={assigned ? "/messages?tripId=" + encodeURIComponent(job.trip.id) : "/transporter/dispatch"}>
        {assigned ? "Message driver in trip chat" : "Open dispatch"}
      </Link>
    </div>
  );
}

function TrackingPanel({
  job,
  rating,
  disputed,
  busy,
  onAdvance,
  onFlag,
  onFullscreen,
}: {
  job: Job;
  rating: Rating | undefined;
  disputed: boolean;
  busy: boolean;
  onAdvance: () => void;
  onFlag: () => void;
  onFullscreen: () => void;
}) {
  const [tab, setTab] = useState<PanelTab>("tracking");
  const [minimized, setMinimized] = useState(false);
  const { trip, load, truck, owner } = job;
  const meta = statusMeta(trip.status);
  const followingStop = load.stops?.[(trip.currentStopIndex ?? 0) + 1];
  const nextStep =
    (trip.status === "LOADED" || trip.status === "DELIVERED") && followingStop
      ? `Head to next ${followingStop.kind === "PICKUP" ? "pickup" : "drop-off"}`
      : NEXT_STEP[trip.status];
  const eta = estimateEta(load, trip);
  const deliveryRecorded = trip.status === "DELIVERED" || trip.status === "COMPLETED";
  const completed = trip.status === "COMPLETED";
  const currentStop = load.stops?.[trip.currentStopIndex ?? 0];
  const currentZone = currentStop?.kind === "DROPOFF" ? "DESTINATION" : "PICKUP";
  const currentFence =
    trip.geofences?.CURRENT_STOP ?? trip.geofences?.[currentZone];
  const deliveredAt = [...trip.events]
    .reverse()
    .find((event) => event.status === "DELIVERED")?.at;

  // Minimized: a compact pill that expands back to the full panel.
  if (minimized) {
    return (
      <button
        onClick={() => setMinimized(false)}
        className="absolute left-4 top-4 z-[500] flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 shadow-2xl hover:border-signal/50"
      >
        <span className="text-sm font-bold">No: #{load.id}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.cls}`}>
          {meta.label}
        </span>
        <Maximize2 className="size-3.5 text-muted-foreground" />
      </button>
    );
  }

  return (
    <div className="absolute left-4 top-4 z-[500] flex max-h-[calc(100%-2rem)] w-[340px] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold">No: #{load.id}</span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.cls}`}>
            {meta.label}
          </span>
        </div>
        <div className="flex items-center gap-1 text-muted-foreground">
          <button
            onClick={() => navigator.clipboard?.writeText(load.id).catch(() => {})}
            className="rounded p-1 hover:bg-steel/50 hover:text-foreground"
            aria-label="Copy reference"
          >
            <Copy className="size-3.5" />
          </button>
          <button
            onClick={onFullscreen}
            className="rounded p-1 hover:bg-steel/50 hover:text-foreground"
            aria-label="Fullscreen map"
          >
            <MapIcon className="size-3.5" />
          </button>
          <button
            onClick={() => setMinimized(true)}
            className="rounded p-1 hover:bg-steel/50 hover:text-foreground"
            aria-label="Minimize"
          >
            <Minus className="size-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border px-3 py-2">
        {(
          [
            ["info", "Load info"],
            ["tracking", "Tracking"],
            ["docs", "Docs"],
          ] as [PanelTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === key
                ? "bg-signal text-signal-foreground"
                : "text-muted-foreground hover:bg-steel/40"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {tab === "tracking" && (
          <>
            <StageTimeline job={job} />
            {load.stops && load.stops.length > 2 && <StopPlan job={job} />}
            {deliveryRecorded ? (
              <div className="mt-3 rounded-lg border border-positive/25 bg-positive/10 px-3 py-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-positive">
                  <CheckCircle2 className="size-4" /> Delivery confirmed
                </div>
                {deliveredAt && (
                  <div className="mt-1 text-[10px] text-muted-foreground">
                    Recorded {new Date(deliveredAt).toLocaleString("en-ZA", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between border-t border-positive/15 pt-2 text-[10px]">
                  <span className="font-semibold text-muted-foreground">Ride rating</span>
                  {rating ? (
                    <span className="inline-flex items-center gap-1 font-black text-foreground">
                      <Star className="size-3.5 fill-signal text-signal" /> {rating.stars} / 5
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Awaiting customer rating</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-3 border-t border-border pt-3">
                <div className="rounded-lg bg-steel/35 px-3 py-2">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    {currentStop?.kind === "DROPOFF" ? "Drop-off zone" : "Pickup zone"}
                  </div>
                  <div
                    className={`mt-0.5 text-xs font-bold ${currentFence?.inside ? "text-positive" : "text-foreground"}`}
                  >
                    {currentFence?.inside
                      ? "Inside geofence"
                      : currentFence?.distanceM != null
                        ? `${currentFence.distanceM.toLocaleString("en-ZA")} m away`
                        : "Waiting for current location"}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {tab === "info" && (
          <dl className="space-y-2.5 text-sm">
            <InfoRow label="Route" value={`${load.origin.label} → ${load.destination.label}`} />
            <InfoRow
              label="Rate"
              value={load.targetRate ? zar(load.targetRate.amount) : "On file"}
            />
            <InfoRow
              label="Cargo"
              value={`${load.cargoType.replaceAll("_", " ")} · ${(load.weightKg / 1000).toFixed(1)}t`}
            />
            <InfoRow label="Distance" value={`${load.distanceKm} km`} />
            <InfoRow label="Vehicle" value={`${truck.bodyType} · ${truck.registration}`} />
            <InfoRow
              label="ETA"
              value={eta.toLocaleString("en-ZA", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            />
            {owner && (
              <InfoRow label="Client" value={`${owner.contactName} · ${owner.companyName}`} />
            )}
          </dl>
        )}

        {tab === "docs" && (
          <div className="space-y-2 text-sm">
            <DocRow label="Waybill" status={`#${load.id}`} />
            <DocRow
              label="Proof of delivery"
              status={deliveryRecorded ? "Captured" : "Pending"}
              done={deliveryRecorded}
            />
          </div>
        )}
      </div>

      {/* Action footer */}
      {!completed && !job.canDrive && <TripViewer job={job} />}
      {!completed && job.canDrive && (
        <div className="space-y-2 border-t border-border p-3">
          {trip.suggestedAction && (
            <div className="rounded-lg border border-positive/25 bg-positive/10 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wide text-positive">
              GPS verified · {trip.suggestedAction.replaceAll("_", " ")} available
            </div>
          )}
          {nextStep && (
            <button
              onClick={onAdvance}
              disabled={busy}
              aria-busy={busy}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-signal py-2.5 text-xs font-black uppercase tracking-widest text-signal-foreground hover:brightness-105 disabled:cursor-wait disabled:opacity-50"
            >
              {busy ? "Updating…" : nextStep} <ChevronRight className="size-4" />
            </button>
          )}
          {!disputed ? (
            <button
              onClick={onFlag}
              className="flex w-full items-center justify-center gap-1.5 py-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground hover:text-danger"
            >
              <Flag className="size-3.5" /> Report an issue
            </button>
          ) : (
            <div className="flex items-center justify-center gap-1.5 py-1 text-[11px] font-bold uppercase tracking-widest text-danger">
              <Flag className="size-3.5" /> Issue reported
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="truncate text-right font-medium capitalize text-foreground">{value}</dd>
    </div>
  );
}

function DocRow({ label, status, done }: { label: string; status: string; done?: boolean }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
      <span className="font-semibold">{label}</span>
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
          done ? "text-positive" : "text-muted-foreground"
        }`}
      >
        {done && <CheckCircle2 className="size-3.5" />}
        {status}
      </span>
    </div>
  );
}

// ── Delivery timeline (reused inside the tracking panel) ─────────
function StageTimeline({ job }: { job: Job }) {
  const { trip, load } = job;
  const finished = trip.status === "DELIVERED" || trip.status === "COMPLETED";
  const currentIdx = STATUS_ORDER[trip.status] ?? -1;

  const stages = [
    {
      key: "EN_ROUTE_PICKUP",
      title: "To pickup",
      desc: `Heading to ${load.origin.label}`,
      Icon: Navigation,
    },
    {
      key: "AT_PICKUP",
      title: "At pickup",
      desc: `Collect at ${load.origin.label}`,
      Icon: ShoppingBag,
    },
    { key: "LOADED", title: "Loaded", desc: "Cargo loaded & secured", Icon: Package },
    { key: "IN_TRANSIT", title: "In transit", desc: "On the road", Icon: Truck },
    {
      key: "AT_DROPOFF",
      title: "At drop-off",
      desc: `Arrive at ${load.destination.label}`,
      Icon: MapPin,
    },
    { key: "DELIVERED", title: "Delivered", desc: "Handed to consignee", Icon: PackageCheck },
  ];

  const timeFor = (key: string) => {
    const evt = trip.events.find((e) => e.status === key);
    return evt
      ? new Date(evt.at).toLocaleString("en-ZA", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;
  };

  return (
    <ol>
      {stages.map((s, i) => {
        const done = i < currentIdx || (finished && i <= currentIdx);
        const active = i === currentIdx && !finished;
        const on = done || active;
        const at = timeFor(s.key);
        const isLast = i === stages.length - 1;
        return (
          <li key={s.key} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-full border transition-colors ${
                  active
                    ? "border-signal bg-signal/10 text-foreground ring-4 ring-signal/15"
                    : done
                      ? "border-solid border-positive/50 bg-positive/10 text-positive"
                      : "border-dashed border-border text-muted-foreground"
                }`}
              >
                <s.Icon className="size-4" />
              </span>
              {!isLast && (
                <span className={`my-1 w-px flex-1 ${done ? "bg-positive/40" : "bg-border"}`} />
              )}
            </div>
            <div
              className={`flex flex-1 items-start justify-between gap-3 ${isLast ? "" : "pb-4"}`}
            >
              <div className="min-w-0">
                <div
                  className={`text-sm font-bold leading-tight ${on ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {s.title}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">{s.desc}</div>
              </div>
              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                {at ?? (active ? "now" : "—")}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StopPlan({ job }: { job: Job }) {
  const current = job.trip.currentStopIndex ?? 0;
  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        Route stops · {job.load.stops?.length}
      </div>
      <ol className="space-y-2">
        {job.load.stops?.map((stop, index) => (
          <li
            key={stop.id}
            className={`rounded-lg border px-3 py-2 ${
              index === current
                ? "border-signal bg-signal/5"
                : stop.status === "COMPLETED"
                  ? "border-positive/30 bg-positive/5"
                  : "border-border"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase">
                {index + 1}. {stop.kind === "PICKUP" ? "Pickup" : "Drop-off"}
              </span>
              <span className="text-[9px] font-bold uppercase text-muted-foreground">
                {stop.status}
              </span>
            </div>
            <div className="mt-0.5 truncate text-xs font-semibold">{stop.place.label}</div>
            <div className="mt-1 text-[10px] text-muted-foreground">
              {new Date(stop.window.from).toLocaleString("en-ZA", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
              {stop.contactName ? ` · ${stop.contactName}` : ""}
            </div>
            {stop.instructions && (
              <p className="mt-1 text-[10px] text-muted-foreground">{stop.instructions}</p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default DriverJobs;
