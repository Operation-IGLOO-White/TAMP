import { describe, expect, it } from "vitest";
import { returnReadiness } from "./return-readiness";
import type { ReturnReservation } from "@/fns/return-loads";
import type { DispatchAssignment, Load, Trip } from "@/types/domain";
const now = Date.parse("2026-12-06T07:00:00Z");
const item = {
  status: "RESERVED",
  history: [],
  preferences: { turnaroundMinutes: 60 },
  planning: {
    projection: { readyAt: "2026-12-06T09:00:00Z" },
    travelMinutes: 30,
    pickupWindow: { to: "2026-12-06T10:00:00Z" },
  },
} as unknown as ReturnReservation;
const parent = { status: "IN_TRANSIT", etaAt: "2026-12-06T08:00:00Z" } as Trip;
const source = { deliveryBy: "2026-12-06T08:00:00Z" } as Load;
describe("return job readiness", () => {
  it("keeps approved future work reserved, not driver ready", () => {
    expect(returnReadiness(item, parent, source, undefined, undefined, now).label).toBe("Reserved");
  });
  it("shows the pickup shortfall when the current delivery slips", () => {
    const result = returnReadiness(
      item,
      { ...parent, etaAt: "2026-12-06T09:15:00Z" },
      source,
      undefined,
      undefined,
      now,
    );
    expect(result.label).toBe("At risk");
    expect(result.shortfallMinutes).toBe(45);
  });
  it("does not mistake a pickup ETA for an earlier completion", () => {
    expect(
      returnReadiness(
        item,
        { ...parent, etaAt: "2026-12-06T07:00:00Z" },
        source,
        undefined,
        undefined,
        now,
      ).arrivalAt,
    ).toBe("2026-12-06T09:30:00.000Z");
  });
  it("requires review when current work is missing or cancelled", () => {
    expect(returnReadiness(item, undefined, source, undefined, undefined, now).label).toBe(
      "Needs review",
    );
    expect(
      returnReadiness(item, { ...parent, status: "CANCELLED" }, source, undefined, undefined, now)
        .label,
    ).toBe("Needs review");
  });
  it("never hides a backend review decision behind a good ETA", () => {
    expect(
      returnReadiness(
        {
          ...item,
          status: "NEEDS_REVIEW",
          history: [{ event: "REVIEW", at: "", detail: "Licence expired" }],
        },
        parent,
        source,
        undefined,
        undefined,
        now,
      ).detail,
    ).toBe("Licence expired");
  });
  it("requires next-trip driver acceptance before showing ready", () => {
    const active = { ...item, status: "ACTIVATED" } as ReturnReservation;
    const next = { status: "SCHEDULED" } as Trip;
    expect(returnReadiness(active, parent, source, next, undefined, now).label).toBe(
      "Needs driver",
    );
    expect(
      returnReadiness(
        active,
        parent,
        source,
        next,
        { status: "OFFERED" } as DispatchAssignment,
        now,
      ).label,
    ).toBe("Awaiting driver");
    expect(
      returnReadiness(
        active,
        parent,
        source,
        next,
        { status: "ACCEPTED" } as DispatchAssignment,
        now,
      ).label,
    ).toBe("Ready for dispatch");
  });
  it("rejects invalid timing rather than inventing a ready state", () => {
    expect(
      returnReadiness(item, parent, { ...source, deliveryBy: "bad" }, undefined, undefined, now)
        .label,
    ).toBe("Needs review");
  });
});

it("uses refreshed road travel time without modifying the accepted planning terms", () => {
  const roadItem = {
    ...item,
    liveRoute: {
      distanceKm: 80,
      durationMin: 90,
      provider: "valhalla",
      checkedAt: "2026-12-06T07:00:00Z",
      trafficAware: false,
    },
  };
  const result = returnReadiness(roadItem, parent, source, undefined, undefined, now);
  expect(result.label).toBe("At risk");
  expect(result.shortfallMinutes).toBe(30);
  expect(roadItem.planning.travelMinutes).toBe(30);
});

it("uses the completion event rather than the old deadline or later notes", () => {
  const completed = {
    ...parent,
    status: "COMPLETED",
    events: [
      { status: "COMPLETED", at: "2026-12-06T06:00:00Z" },
      { status: "IN_TRANSIT", at: "2026-12-06T12:00:00Z" },
    ],
  } as Trip;
  const result = returnReadiness(
    {
      ...item,
      planning: {
        ...item.planning,
        projection: { ...item.planning.projection, readyAt: "invalid old estimate" },
      },
    },
    completed,
    { ...source, deliveryBy: "2026-12-08T08:00:00Z" },
    undefined,
    undefined,
    now,
  );
  expect(result.label).toBe("Reserved");
  expect(result.arrivalAt).toBe("2026-12-06T07:30:00.000Z");
});

it("shows a passed pickup warning for an activated job even with an accepted driver", () => {
  const result = returnReadiness(
    { ...item, status: "ACTIVATED" },
    parent,
    source,
    { status: "SCHEDULED" } as Trip,
    { status: "ACCEPTED" } as DispatchAssignment,
    Date.parse("2026-12-06T10:08:00Z"),
  );
  expect(result.label).toBe("Pickup overdue");
  expect(result.pickupWarning).toContain("Pickup window has passed");
});

it("does not label a collected or completed next job as pickup overdue", () => {
  for (const status of ["LOADED", "IN_TRANSIT", "COMPLETED"] as const) {
    const result = returnReadiness(
      { ...item, status: "ACTIVATED" },
      parent,
      source,
      { status } as Trip,
      undefined,
      Date.parse("2026-12-07T10:08:00Z"),
    );
    expect(result.pickupWarning).toBeUndefined();
  }
});
