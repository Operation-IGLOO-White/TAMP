import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { getReturnReservations } from "@/fns/return-loads";
import { actualCompletionAt, returnReadiness } from "@/lib/return-readiness";
import { Link } from "@/lib/nav";
import { ReturnLoadReservations } from "./ReturnLoadReservations";

const date = (value: string) =>
  new Date(value).toLocaleString("en-ZA", {
    timeZone: "Africa/Johannesburg",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

export function ReturnLoadTimeline() {
  const { authParty, trips, matches, loads, dispatches } = useTamp();
  const [open, setOpen] = useState(true);
  const [review, setReview] = useState(false);
  const query = useQuery({
    queryKey: ["return-reservations", authParty?.id, authParty?.activeOrganisationId],
    queryFn: getReturnReservations,
    enabled: Boolean(authParty?.permissions?.includes("matches.read")),
    refetchInterval: 30_000,
  });
  if (!authParty?.permissions?.includes("matches.read")) return null;
  const items = (query.data ?? []).filter(
    (item) =>
      item.status !== "CANCELLED" &&
      !(
        item.status === "ACTIVATED" &&
        trips.some(
          (t) => t.id === item.activatedTripId && ["COMPLETED", "CANCELLED"].includes(t.status),
        )
      ),
  );
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-sm font-bold">
            Current → next job{" "}
            <span className="ml-2 rounded-full bg-signal/15 px-2 py-0.5">{items.length}</span>
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Future return-load commitments · estimates in SAST
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="text-sm font-bold text-signal"
        >
          {open ? "Hide timeline" : "Show timeline"}
        </button>
      </div>
      {query.isPending && (
        <div
          role="progressbar"
          aria-label="Loading next jobs"
          className="h-1 animate-pulse bg-signal"
        />
      )}
      {query.isError && (
        <div role="alert" className="px-4 pb-4 text-sm">
          {query.error.message}{" "}
          <button type="button" onClick={() => void query.refetch()} className="underline">
            Retry
          </button>
        </div>
      )}
      {open && (
        <div className="border-t border-border">
          {!query.isPending && !query.isError && !items.length && (
            <p className="p-4 text-sm text-muted-foreground">
              No upcoming return-load commitments. Explore return loads in Engagements.
            </p>
          )}
          {items.map((item) => {
            const parent = trips.find((t) => t.id === item.parentTripId);
            const source = loads.find(
              (l) => l.id === matches.find((m) => m.id === parent?.matchId)?.loadId,
            );
            const next = trips.find((t) => t.id === item.activatedTripId);
            const assignment = [...dispatches].reverse().find((d) => d.tripId === next?.id);
            const state = returnReadiness(item, parent, source, next, assignment);
            const warning = ["At risk", "Needs review", "Pickup overdue"].includes(state.label);
            return (
              <article
                key={item.id}
                className="space-y-3 border-b border-border p-4 last:border-b-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/trucks/${item.truckId}`}
                    className="font-mono text-sm font-bold underline underline-offset-4"
                  >
                    {item.registration}
                  </Link>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${warning ? "bg-danger/10 text-danger" : "bg-signal/15"}`}
                  >
                    {state.label}
                  </span>
                </div>
                {state.pickupWarning && (
                  <p
                    role="alert"
                    className="rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger"
                  >
                    {state.pickupWarning}
                  </p>
                )}
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="min-w-0 rounded-xl border border-border p-3">
                    <p className="text-xs font-bold text-muted-foreground">1 · Current delivery</p>
                    <p className="mt-2 break-words text-sm">
                      {source?.destination.label ?? "Current trip"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {actualCompletionAt(parent)
                        ? `Completed ${date(actualCompletionAt(parent)!)} SAST · actual delivery time`
                        : (parent?.status.replaceAll("_", " ") ?? "Awaiting synchronisation")}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl border border-border p-3">
                    <p className="text-xs font-bold text-muted-foreground">
                      2 · Turnaround & travel
                    </p>
                    <p className="mt-2 text-sm">
                      {item.preferences?.turnaroundMinutes ?? 60} min turnaround · ~
                      {item.liveRoute?.durationMin ?? item.planning.travelMinutes} min driving
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      ~{item.liveRoute?.distanceKm ?? item.planning.emptyKm} empty km
                      {state.arrivalAt ? ` · arrival ${date(state.arrivalAt)}` : ""}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl border border-signal/40 bg-signal/5 p-3">
                    <p className="text-xs font-bold text-muted-foreground">3 · Next pickup</p>
                    <p className="mt-2 break-words text-sm">{item.planning.origin.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {date(item.planning.pickupWindow.from)} –{" "}
                      {date(item.planning.pickupWindow.to)}
                    </p>
                  </div>
                </div>
                <p
                  className={`rounded-lg p-3 text-xs ${warning ? "bg-danger/10 text-danger" : "bg-muted/50 text-muted-foreground"}`}
                  role={warning ? "status" : undefined}
                >
                  {state.detail}
                </p>
                <p className="text-xs text-muted-foreground">
                  {item.liveRoute?.provider && item.liveRoute.provider !== "estimated"
                    ? "Road-route estimate"
                    : "Approximate fallback estimate"}{" "}
                  · Not traffic-aware
                  {item.liveRoute?.checkedAt
                    ? ` · checked ${date(item.liveRoute.checkedAt)} SAST`
                    : ""}
                </p>
                <div className="flex flex-wrap gap-4 text-xs font-bold text-signal">
                  <Link to={`/trucks/${item.truckId}`}>Current trip & vehicle</Link>
                  {item.status === "ACTIVATED" && (
                    <Link
                      to={`/transporter/dispatch?tripId=${encodeURIComponent(item.activatedTripId ?? "")}`}
                    >
                      Next job in Dispatch
                    </Link>
                  )}
                  <button type="button" onClick={() => setReview(!review)}>
                    {review ? "Hide reservations" : "Review reservation / replacement"}
                  </button>
                </div>
              </article>
            );
          })}
          <p className="px-4 py-3 text-xs text-muted-foreground">
            Planning estimates, not traffic-aware ETAs. The backend rechecks availability and
            compliance before creating the next trip. A reservation does not mean a driver is ready.
          </p>
          {review && (
            <div className="p-4">
              <ReturnLoadReservations />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
