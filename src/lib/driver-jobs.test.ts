import { expect, it } from "vitest";
import { canDriveTrip, driverJobState } from "./driver-jobs";
import type { Trip, Load, Match, DispatchAssignment } from "@/types/domain";
const trip = { id: "T", status: "SCHEDULED", assignedDriverId: "D" } as Trip;
const load = { status: "CONFIRMED" } as Load;
const match = { status: "CONFIRMED" } as Match;
const assignment = { status: "ACCEPTED", driverId: "D" } as DispatchAssignment;
it("counts only jobs the driver can actually see", () => {
  expect(driverJobState(trip, load, match, assignment, "D")).toBe("ACCEPTED");
  expect(driverJobState(trip, load, match, { ...assignment, status: "OFFERED" }, "D")).toBe("OFFERED");
  expect(driverJobState(trip, undefined, match, assignment, "D")).toBeNull();
  expect(driverJobState(trip, load, match, { ...assignment, status: "DECLINED" }, "D")).toBeNull();
  expect(driverJobState({ ...trip, status: "CANCELLED" }, load, match, assignment, "D")).toBeNull();
  expect(driverJobState(trip, { ...load, status: "CANCELLED" }, match, assignment, "D")).toBeNull();
  expect(driverJobState(trip, load, match, assignment, "Other driver")).toBeNull();
});

it("requires the accepted trip and truck assignment even for an owner-driver", () => {
  const assigned = { ...trip, dispatchStatus: "ASSIGNED" as const };
  const truck = { id: "TR", transporterId: "C", driverId: "D" };
  const accepted = { ...assignment, truckId: truck.id, tripId: trip.id };
  const carrier = { id: "C", role: "TRANSPORTER" as const };
  const driver = { id: "D", role: "DRIVER" as const };
  expect(canDriveTrip(assigned, truck, accepted, driver)).toBe(true);
  expect(canDriveTrip(assigned, truck, accepted, carrier)).toBe(false);
  expect(canDriveTrip(assigned, truck, undefined, carrier)).toBe(false);
  expect(canDriveTrip(assigned, truck, { ...accepted, status: "OFFERED" }, driver)).toBe(false);
  expect(canDriveTrip(assigned, truck, { ...accepted, tripId: "other" }, driver)).toBe(false);
  expect(canDriveTrip({ ...assigned, assignedDriverId: "C" }, { ...truck, driverId: "C" },
    { ...accepted, driverId: "C" }, carrier)).toBe(true);
});
