import { expect, it } from "vitest";
import type { Load, Trip } from "@/types/domain";
import { arrivalLabel, driverReady, driverLabel, openTrip } from "./allocation-display";

const load = { distanceKm: 70, pickupWindow: { from: "2026-12-10T08:00:00Z" } } as Load;
const trip = {
  status: "IN_TRANSIT",
  events: [],
  progressPct: 50,
  dispatchStatus: "NEEDS_DRIVER",
} as Partial<Trip> as Trip;

it("uses active trip progress without private dispatch records", () => {
  expect(driverReady(trip)).toBe(true);
  expect(driverLabel(trip)).toBe("Driver assigned");
  expect(arrivalLabel(load, trip)).toMatch(/^Approx. ETA/);
  expect(arrivalLabel(load, { ...trip, etaAt: "2099-01-01T10:23:00Z" })).toMatch(/^ETA .*12:23/);
});
it("distinguishes scheduled offers from accepted drivers", () => {
  const scheduled = { ...trip, status: "SCHEDULED" } as Trip;
  expect(driverLabel(scheduled)).toBe("Needs a driver");
  expect(
    driverLabel({ ...scheduled, dispatchStatus: "AWAITING_DRIVER", assignedDriverId: "d" }),
  ).toBe("Driver response pending");
  expect(driverReady({ ...scheduled, dispatchStatus: "ASSIGNED" })).toBe(true);
});
it.each(["DELIVERED", "COMPLETED"] as const)(
  "locks %s and shows actual delivery time",
  (status) => {
    const ended = {
      ...trip,
      status,
      events: [{ status: "DELIVERED", at: "2026-12-10T10:35:00Z" }],
    } as Trip;
    expect(openTrip(ended)).toBe(false);
    expect(driverReady(ended)).toBe(false);
    expect(driverLabel(ended)).toBe("Delivery complete");
    expect(arrivalLabel(load, ended)).toMatch(/Delivered .*12:35/);
  },
);
it("does not predict an arrival for cancelled trips", () => {
  const ended = { ...trip, status: "CANCELLED" } as Trip;
  expect(openTrip(ended)).toBe(false);
  expect(arrivalLabel(load, ended)).toBe("Cancelled");
});
