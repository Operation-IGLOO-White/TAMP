import { expect, it } from "vitest";
import { driverJobState } from "./driver-jobs";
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
