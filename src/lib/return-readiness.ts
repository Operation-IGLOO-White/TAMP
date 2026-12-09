import type { ReturnReservation } from "@/fns/return-loads";
import type { DispatchAssignment, Load, Trip } from "@/types/domain";

export type ReturnReadiness = {
  label:
    | "Awaiting approval"
    | "Reserved"
    | "Pickup overdue"
    | "At risk"
    | "Needs review"
    | "Needs driver"
    | "Awaiting driver"
    | "Ready for dispatch"
    | "In progress"
    | "Completed"
    | "Cancelled";
  detail: string;
  arrivalAt?: string;
  pickupWarning?: string;
  shortfallMinutes?: number;
};
const time = (value?: string | null) => (value ? Date.parse(value) : NaN);

/** Planning only: never changes an approval, truck status or dispatch assignment. */
function readiness(
  item: ReturnReservation,
  parent: Trip | undefined,
  source: Load | undefined,
  next: Trip | undefined,
  assignment: DispatchAssignment | undefined,
  now = Date.now(),
): ReturnReadiness {
  if (item.status === "CANCELLED")
    return { label: "Cancelled", detail: "The future reservation was cancelled." };
  if (item.status === "NEEDS_REVIEW")
    return {
      label: "Needs review",
      detail:
        item.history.at(-1)?.detail || "Review changed availability and request fresh approval.",
    };
  const closesAt = time(item.planning.pickupWindow.to);
  const pickupWarning =
    Number.isFinite(closesAt) &&
    now > closesAt &&
    (!next || ["SCHEDULED", "EN_ROUTE_PICKUP"].includes(next.status))
      ? "Pickup window has passed. Contact the freight owner to confirm collection before dispatch."
      : undefined;
  if (item.status === "ACTIVATED") {
    if (!next)
      return {
        label: "Needs review",
        detail: "The next trip is being synchronised. Refresh Dispatch.",
      };
    if (next.status === "COMPLETED")
      return { label: "Completed", detail: "The return trip is complete." };
    if (next.status === "CANCELLED")
      return { label: "Cancelled", detail: "The return trip was cancelled." };
    if (next.status !== "SCHEDULED")
      return { label: "In progress", detail: "The return trip has started." };
    if (pickupWarning) return { label: "Pickup overdue", detail: pickupWarning, pickupWarning };
    if (assignment?.status === "ACCEPTED")
      return {
        label: "Ready for dispatch",
        detail: "The driver accepted. Complete the normal pre-trip checks before starting.",
      };
    if (assignment?.status === "OFFERED")
      return {
        label: "Awaiting driver",
        detail: "The next job offer is waiting for driver acceptance.",
      };
    return {
      label: "Needs driver",
      detail: "Assign a compliant driver to the next trip in Dispatch.",
    };
  }
  if (!parent || !source)
    return {
      label: "Needs review",
      detail: "Current trip details are unavailable. Refresh before making a dispatch decision.",
    };
  if (parent.status === "CANCELLED")
    return {
      label: "Needs review",
      detail: "The current trip was cancelled. The reservation needs a fresh availability check.",
    };
  const savedReady = time(item.planning.projection.readyAt);
  const delivery = time(source.deliveryBy);
  const completedAt = time(
    parent.events?.filter((event) => event.status === "COMPLETED").at(-1)?.at,
  );
  const completed = parent.status === "COMPLETED";
  const finish = completed
    ? completedAt
    : Math.max(delivery, Number.isFinite(time(parent.etaAt)) ? time(parent.etaAt) : delivery);
  // Preserve the approved turnaround; only move the estimate later when current work slips.
  const ready = Math.max(
    completed ? finish : savedReady,
    finish + (item.preferences?.turnaroundMinutes ?? 60) * 60_000,
    now,
  );
  const arrival = ready + (item.liveRoute?.durationMin ?? item.planning.travelMinutes) * 60_000;
  const closes = time(item.planning.pickupWindow.to);
  if (![...(completed ? [] : [savedReady]), finish, arrival, closes].every(Number.isFinite))
    return { label: "Needs review", detail: "A reliable completion or pickup time is missing." };
  const arrivalAt = new Date(arrival).toISOString();
  if (arrival > closes) {
    const shortfallMinutes = Math.ceil((arrival - closes) / 60_000);
    return {
      label: "At risk",
      arrivalAt,
      shortfallMinutes,
      detail: `Estimated arrival is ${shortfallMinutes} minutes after pickup closes. Review the current trip delay or arrange a replacement with fresh freight-owner approval.`,
    };
  }
  if (parent.operationalStatus === "DELAYED" || parent.operationalStatus === "ACTION_REQUIRED")
    return {
      label: "At risk",
      arrivalAt,
      detail:
        "The current trip has an operational alert. Confirm the completion estimate before dispatching the return load.",
    };
  return {
    label: item.status === "REQUESTED" ? "Awaiting approval" : "Reserved",
    arrivalAt,
    detail:
      parent.status === "COMPLETED"
        ? "Current delivery is complete. Waiting for the backend's final checks and creation of the next trip."
        : "Current delivery must finish before this reservation can enter Dispatch.",
  };
}

export const actualCompletionAt = (trip?: Trip) =>
  trip?.status === "COMPLETED"
    ? trip.events?.filter((event) => event.status === "COMPLETED").at(-1)?.at
    : undefined;

export function returnReadiness(
  item: ReturnReservation,
  parent: Trip | undefined,
  source: Load | undefined,
  next: Trip | undefined,
  assignment: DispatchAssignment | undefined,
  now = Date.now(),
): ReturnReadiness {
  const state = readiness(item, parent, source, next, assignment, now);
  const closes = time(item.planning.pickupWindow.to);
  if (
    now > closes &&
    !["CANCELLED", "COMPLETED"].includes(state.label) &&
    (!next || ["SCHEDULED", "EN_ROUTE_PICKUP"].includes(next.status))
  ) {
    return {
      ...state,
      pickupWarning:
        "Pickup window has passed. Contact the freight owner to confirm collection before dispatch.",
    };
  }
  return state;
}
