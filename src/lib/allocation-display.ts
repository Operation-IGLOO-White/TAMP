import type { Load, Trip } from "@/types/domain";
import { estimateEta } from "./tamp-dashboard";

export function delivered(trip?: Trip) {
  return trip?.status === "DELIVERED" || trip?.status === "COMPLETED";
}

export function openTrip(trip?: Trip) {
  return !!trip && !delivered(trip) && trip.status !== "CANCELLED";
}

export function driverReady(trip?: Trip, assignment?: string) {
  if (!trip || !openTrip(trip)) return false;
  if (trip.status !== "SCHEDULED") return true;
  if (trip.dispatchStatus) return trip.dispatchStatus === "ASSIGNED";
  return assignment === "ACCEPTED" || (!assignment && !!trip.assignedDriverId);
}

export function driverLabel(trip?: Trip, assignment?: string, name?: string) {
  if (!trip) return "Awaiting confirmation";
  if (trip.status === "CANCELLED") return "Allocation closed";
  if (delivered(trip)) return name || "Delivery complete";
  if (driverReady(trip, assignment)) return name || "Driver assigned";
  if (
    trip.dispatchStatus === "AWAITING_DRIVER" ||
    (!trip.dispatchStatus && assignment === "OFFERED")
  )
    return "Driver response pending";
  return "Needs a driver";
}

const time = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

export function arrivalLabel(load: Load, trip: Trip) {
  if (trip.status === "CANCELLED") return "Cancelled";
  if (delivered(trip) || trip.status === "AT_DROPOFF") {
    const label = delivered(trip) ? "Delivered" : "Arrived";
    const events = [...trip.events].reverse();
    const at =
      events.find((e) => e.status === (delivered(trip) ? "DELIVERED" : "AT_DROPOFF"))?.at ??
      events.find((e) => e.status === trip.status)?.at;
    return at && Number.isFinite(Date.parse(at))
      ? label + " " + time.format(Date.parse(at))
      : label;
  }
  const now = Date.now();
  if (trip.etaAt && Date.parse(trip.etaAt) > now)
    return "ETA " + time.format(Date.parse(trip.etaAt));
  const pickup = Date.parse(load.pickupWindow.from);
  const start =
    trip.status === "SCHEDULED" || trip.status === "EN_ROUTE_PICKUP" ? Math.max(now, pickup) : now;
  if (!(load.distanceKm > 0) || !Number.isFinite(trip.progressPct) || !Number.isFinite(start))
    return "ETA unavailable";
  const eta = estimateEta(load, { ...trip, etaAt: null }, start);
  return "Approx. ETA " + time.format(eta);
}
