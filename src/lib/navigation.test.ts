import { describe, expect, it } from "vitest";
import { angleDelta, hasStartedNavigation, projectOnRoute } from "./navigation";

describe("navigation progress", () => {
  it("projects onto the nearby segment and measures remaining distance", () => {
    const result = projectOnRoute([0.005, 0.0101], [[0, 0], [0, 0.01], [0.01, 0.01]]);
    expect(result.index).toBe(1);
    expect(result.distance).toBeLessThan(12);
    expect(result.point[1]).toBeCloseTo(0.01);
    expect(result.along / result.total).toBeCloseTo(0.75, 2);
    expect(result.bearing).toBeCloseTo(0);
  });
  it("turns through north smoothly rather than rotating almost a full circle", () => {
    expect(angleDelta(359, 1)).toBe(2);
    expect(angleDelta(1, 359)).toBe(-2);
    expect(angleDelta(720, 0)).toBe(0);
  });
  it("does not allow external navigation on scheduled or closed jobs", () => {
    for (const status of ["SCHEDULED", "CANCELLED", "COMPLETED"]) expect(hasStartedNavigation(status)).toBe(false);
    for (const status of ["EN_ROUTE_PICKUP", "LOADED", "IN_TRANSIT"]) expect(hasStartedNavigation(status)).toBe(true);
  });
});
