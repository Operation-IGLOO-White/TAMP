import { expect, it } from "vitest";
import { emptyFilters, jobPredicate, type JobFacts } from "./job-filters";
const now = Date.parse("2026-12-14T22:05:00Z");
const job: JobFacts = {
  stage: "COMPLETED",
  next: true,
  shared: true,
  rated: true,
  driver: "D1",
  pickup: "2026-12-08T22:00:00Z",
  delivery: "2026-12-14T22:01:00Z",
  search: ["Pretoria"],
};
it("applies inclusive SAST calendar dates to the chosen timestamp", () => {
  expect(jobPredicate({ ...emptyFilters, range: "today" }, "", now)(job)).toBe(false);
  expect(jobPredicate({ ...emptyFilters, range: "today", actual: true }, "", now)(job)).toBe(true);
  const week = jobPredicate({ ...emptyFilters, range: "7" }, "", now);
  expect(week(job)).toBe(true);
  expect(week({ ...job, pickup: "2026-12-08T21:59:59Z" })).toBe(false);
  expect(
    jobPredicate(
      { ...emptyFilters, range: "custom", from: "2026-12-09", to: "2026-12-09" },
      "",
      now,
    )(job),
  ).toBe(true);
  expect(
    jobPredicate(
      { ...emptyFilters, range: "30", actual: true },
      "",
      now,
    )({ ...job, delivery: undefined }),
  ).toBe(false);
});
it("requires both arrangements and combines stage, assigned driver, rating and search", () => {
  const matches = jobPredicate(
    {
      ...emptyFilters,
      shared: true,
      next: true,
      stage: "DELIVERED",
      driver: "D1",
      rating: "rated",
    },
    "pretor",
  );
  expect(matches(job)).toBe(true);
  for (const patch of [
    { shared: false },
    { next: false },
    { driver: "D2" },
    { rated: false },
    { search: ["Joburg"] },
  ]) {
    expect(matches({ ...job, ...patch })).toBe(false);
  }
  expect(matches({ ...job, stage: "DELIVERED" })).toBe(true);
  expect(
    jobPredicate(
      { ...emptyFilters, rating: "unrated" },
      "",
    )({ ...job, stage: "LOADED", rated: false }),
  ).toBe(false);
});
