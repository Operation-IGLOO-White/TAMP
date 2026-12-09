import { describe, expect, it } from "vitest";
import { notificationTarget } from "./tamp-selectors";

describe("notificationTarget", () => {
  it("opens the exact Asset Hire booking for either organisation", () => {
    const notification = { subjectType: "ASSET_HIRE", subjectId: "HIRE-1" } as const;
    const data = { matches: [], trips: [], disputes: [] };
    for (const role of ["TRANSPORTER", "FREIGHT_OWNER"] as const) {
      expect(notificationTarget(role, notification, data)).toEqual({
        kind: "route",
        to: "/asset-hire?booking=HIRE-1",
      });
    }
  });
});

describe("return-load notification destinations", () => {
  const data = { matches: [], trips: [], disputes: [] };
  it("opens reservations for freight owners and transporters", () => {
    const n = { subjectType: "RETURN_RESERVATION", subjectId: "RR-1" } as const;
    expect(notificationTarget("FREIGHT_OWNER", n, data)).toEqual({
      kind: "route",
      to: "/owner/offers#return-reservations",
    });
    expect(notificationTarget("TRANSPORTER", n, data)).toEqual({
      kind: "route",
      to: "/transporter/engagements#return-reservations",
    });
  });
  it("opens the activated job directly in Dispatch", () => {
    expect(
      notificationTarget(
        "TRANSPORTER",
        { subjectType: "RETURN_DISPATCH", subjectId: "TP-1" },
        data,
      ),
    ).toEqual({ kind: "route", to: "/transporter/dispatch?tripId=TP-1" });
  });
});

it("opens return-match notifications in the freight return-load tab", () => {
  expect(notificationTarget("TRANSPORTER", { subjectType: "RETURN_MATCH", subjectId: "LD-next" },
    { matches: [], trips: [], disputes: [] })).toEqual({ kind: "route", to: "/transporter/engagements?service=freight#return-reservations" });
});
