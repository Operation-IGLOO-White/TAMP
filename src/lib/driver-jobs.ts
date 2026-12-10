import type { DispatchAssignment, Load, Match, Trip } from "@/types/domain";

/** Shared by the driver's list and navigation badge: no invisible assignments. */
export function driverJobState(trip: Trip, load: Load | undefined, match: Match | undefined,
  assignment: DispatchAssignment | undefined, driverId: string): "OFFERED" | "ACCEPTED" | null {
  if (!load || !match || load.status === "CANCELLED" || trip.status === "CANCELLED" || assignment?.driverId !== driverId) return null;
  if (trip.status === "SCHEDULED" && match.status === "CONFIRMED" && assignment.status === "OFFERED") return "OFFERED";
  if (trip.assignedDriverId === driverId && assignment.status === "ACCEPTED") return "ACCEPTED";
  return null;
}
