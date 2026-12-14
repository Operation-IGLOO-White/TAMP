import type { DispatchAssignment, Load, Match, Party, Trip, TruckPosting } from "@/types/domain";

/** Shared by the driver's list and navigation badge: no invisible assignments. */
export function driverJobState(trip: Trip, load: Load | undefined, match: Match | undefined,
  assignment: DispatchAssignment | undefined, driverId: string): "OFFERED" | "ACCEPTED" | null {
  if (!load || !match || load.status === "CANCELLED" || trip.status === "CANCELLED" || assignment?.driverId !== driverId) return null;
  if (trip.status === "SCHEDULED" && match.status === "CONFIRMED" && assignment.status === "OFFERED") return "OFFERED";
  if (trip.assignedDriverId === driverId && assignment.status === "ACCEPTED") return "ACCEPTED";
  return null;
}

export function canDriveTrip(
  trip: Trip,
  truck: Pick<TruckPosting, "id" | "driverId" | "transporterId">,
  assignment: DispatchAssignment | undefined,
  user: Pick<Party, "id" | "role">,
) {
  return (
    (user.role === "DRIVER" || (user.role === "TRANSPORTER" && truck.transporterId === user.id)) &&
    truck.driverId === user.id &&
    trip.assignedDriverId === user.id &&
    trip.dispatchStatus === "ASSIGNED" &&
    assignment?.tripId === trip.id &&
    assignment.truckId === truck.id &&
    assignment.driverId === user.id &&
    assignment.status === "ACCEPTED" &&
    trip.status !== "COMPLETED" &&
    trip.status !== "CANCELLED"
  );
}
