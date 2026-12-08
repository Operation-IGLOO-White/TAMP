import { RequestReturnLoad, ReturnLoadReservations } from "./ReturnLoadReservations";
import { useState } from "react";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTamp } from "@/context/TampContext";
import { AddressInput } from "./AddressInput";
import { formatMoney } from "@/lib/tamp-data";
import {
  saveReturnLoadPreferences,
  type ReturnLoadPreferences,
  type ReturnLoadsResponse,
} from "@/fns/return-loads";

const date = (value: string) =>
  new Intl.DateTimeFormat("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Johannesburg",
  }).format(new Date(value));

export function ReturnLoadRecommendations({
  query,
}: {
  query: UseQueryResult<ReturnLoadsResponse, Error>;
}) {
  const { authParty } = useTamp();
  const [open, setOpen] = useState(true);
  const key = ["return-loads", authParty?.id, authParty?.activeOrganisationId];
  const client = useQueryClient();
  if (
    !authParty?.permissions?.includes("matches.read") ||
    !authParty?.permissions?.includes("trucks.read")
  )
    return null;
  return (
    <div className="space-y-4">
      <ReturnLoadReservations />
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center justify-between gap-4 p-4 text-left sm:p-5"
        >
          <span>
            <span className="block font-bold">Return-load planning</span>
            <span className="text-xs text-muted-foreground">
              Plan the next load from trip confirmation — no need to wait until you are nearby.
            </span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-signal">
            {open ? "Hide" : "Explore"}
            {query.data ? ` · ${query.data.total}` : ""}
          </span>
        </button>
        {open && (
          <div className="space-y-4 border-t p-4 sm:p-5">
            <p className="rounded-xl bg-signal/10 p-3 text-sm">
              Planning estimates only. Request a future reservation for freight-owner approval.
              Current work stays reserved and unchanged. Recommendations refresh every 30 seconds
              while this page is active, including before departure. All times are SAST.
            </p>
            {query.isFetching && (
              <div
                role="progressbar"
                aria-label="Finding return loads"
                className="h-1 animate-pulse rounded bg-signal"
              />
            )}
            {query.isError && (
              <div role="alert" className="text-sm text-destructive">
                {query.error.message}{" "}
                <button type="button" className="underline" onClick={() => query.refetch()}>
                  Retry
                </button>
              </div>
            )}
            {query.data && (
              <>
                <div className="grid gap-4 lg:grid-cols-2">
                  {query.data.items.map((item) => (
                    <article key={item.id} className="min-w-0 rounded-xl border p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-bold">{item.registration}</h3>
                          <p className="break-all text-xs text-muted-foreground">
                            Next load · {item.loadId}
                          </p>
                        </div>
                        <span className="font-mono text-lg font-bold text-signal">
                          {item.score.toFixed(1)}
                          <span className="text-xs text-muted-foreground">/100</span>
                        </span>
                      </div>
                      {item.planningPhase && (
                        <p className="mt-2 text-xs font-semibold text-muted-foreground">
                          {item.planningPhase === "BEFORE_DEPARTURE"
                            ? "Plan ahead · outbound trip not started"
                            : "Next job · outbound journey in progress"}
                        </p>
                      )}
                      <p className="my-3 text-sm font-semibold">
                        {item.origin.label} <span className="text-signal">→</span>{" "}
                        {item.destination.label}
                      </p>
                      <dl className="grid grid-cols-1 gap-3 rounded-lg bg-muted/50 p-3 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-muted-foreground">
                            Free after current delivery
                          </dt>
                          <dd>{date(item.projection.readyAt)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Estimated empty travel</dt>
                          <dd>
                            {item.emptyKm} km · ~{item.travelMinutes} min
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">
                            Earliest estimated arrival
                          </dt>
                          <dd>{date(item.estimatedPickupArrival)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Pickup window</dt>
                          <dd>
                            {date(item.pickupWindow.from)} – {date(item.pickupWindow.to)}
                          </dd>
                        </div>
                      </dl>
                      <p className="mt-3 rounded-lg bg-signal/10 p-3 text-xs">
                        {item.planningEstimate
                          ? "Approximate fallback estimate"
                          : "Road-route estimate"}{" "}
                        · Not traffic-aware.
                        {typeof item.pickupBufferMinutes === "number" &&
                          ` Pickup buffer: ${item.pickupBufferMinutes} minutes before the window closes.`}
                      </p>
                      {item.rate && (
                        <p className="mt-3 font-mono text-sm font-bold">{formatMoney(item.rate)}</p>
                      )}
                      <details className="mt-3 text-sm">
                        <summary className="cursor-pointer font-semibold">Why this load?</summary>
                        <ul className="mt-2 space-y-2">
                          {item.breakdown.map((rule) => (
                            <li key={rule.ruleId}>
                              <span className="flex justify-between gap-3">
                                <span>{rule.label}</span>
                                <span>
                                  {rule.earned}/{rule.weight}
                                </span>
                              </span>
                              <span className="text-xs text-muted-foreground">{rule.detail}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                      {authParty.permissions?.includes("matches.manage") && (
                        <RequestReturnLoad key={item.reviewHash} item={item} />
                      )}
                    </article>
                  ))}
                </div>
                {query.data.items.length === 0 && (
                  <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
                    No suitable next loads yet. TAMP searches near the final destination from trip
                    confirmation through delivery. A future completion estimate and a suitable
                    pickup window are required. Existing reservations can prevent new
                    recommendations.
                  </p>
                )}
                {query.data.total > query.data.items.length && (
                  <p className="text-xs text-muted-foreground">
                    Showing the best {query.data.items.length} of {query.data.total}{" "}
                    recommendations.
                  </p>
                )}
                {query.data.diagnostics && query.data.diagnostics.length > 0 && (
                  <details open={query.data.items.length === 0} className="rounded-xl border p-4">
                    <summary className="cursor-pointer text-sm font-bold">
                      Why a truck may not have a return load
                    </summary>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Reserved for the outbound trip is expected. TAMP checks when that trip can
                      finish, not whether the truck is currently near the next pickup. The delivery
                      deadline is used conservatively; it is not a prediction based on the short
                      driving distance.
                    </p>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      {query.data.diagnostics.map((check) => (
                        <div
                          key={check.truckId}
                          className="rounded-lg border bg-muted/30 p-3 text-sm"
                        >
                          <p className="font-bold">{check.registration}</p>
                          {check.currentDeliveryBy && (
                            <p className="mt-2">
                              Current delivery deadline: {date(check.currentDeliveryBy)}
                            </p>
                          )}
                          {check.readyAt && (
                            <p>
                              Estimated free after turnaround: {date(check.readyAt)} (
                              {check.turnaroundMinutes} minutes turnaround)
                            </p>
                          )}
                          <p className="mt-2 font-semibold">
                            {check.eligibleCount} suitable next loads
                          </p>
                          <ul className="mt-2 space-y-2 text-xs text-muted-foreground">
                            {check.reasons.map((reason) => (
                              <li key={`${reason.code}:${reason.message}`}>
                                {reason.message}
                                {reason.count > 1 ? ` (${reason.count} loads)` : ""}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                {authParty.permissions?.includes("trucks.manage") && (
                  <details>
                    <summary className="cursor-pointer text-sm font-bold">
                      Preferences per truck
                    </summary>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      {query.data.trucks.map((truck) => (
                        <Preferences
                          key={truck.id}
                          truck={truck}
                          onSaved={() => client.invalidateQueries({ queryKey: key })}
                        />
                      ))}
                    </div>
                  </details>
                )}
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  Last checked {date(query.data.generatedAt)} · New suitable loads appear
                  automatically.
                </p>
                <button
                  type="button"
                  disabled={query.isFetching}
                  onClick={() => query.refetch()}
                  className="rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  Refresh recommendations
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
function Preferences({
  truck,
  onSaved,
}: {
  truck: { id: string; registration: string; preferences: ReturnLoadPreferences };
  onSaved: () => void;
}) {
  const [value, setValue] = useState(truck.preferences);
  const mutation = useMutation({
    mutationFn: () => saveReturnLoadPreferences(truck.id, value),
    onSuccess: () => {
      toast.success("Return-load preferences saved");
      onSaved();
    },
    onError: (error) => toast.error("Preferences were not saved", { description: error.message }),
  });
  return (
    <form
      className="space-y-3 rounded-xl border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate();
      }}
    >
      <h3 className="font-bold">{truck.registration}</h3>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="accent-yellow-500"
          checked={value.enabled}
          onChange={(event) => setValue({ ...value, enabled: event.target.checked })}
        />
        Suggest return loads
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs">
          Pickup radius (km) *
          <input
            required
            className="mt-1 w-full rounded-lg border bg-background p-2"
            type="number"
            min="1"
            max="1000"
            value={value.radiusKm}
            onChange={(event) => setValue({ ...value, radiusKm: Number(event.target.value) })}
          />
        </label>
        <label className="text-xs">
          Turnaround (minutes) *
          <input
            required
            className="mt-1 w-full rounded-lg border bg-background p-2"
            type="number"
            min="0"
            max="1440"
            value={value.turnaroundMinutes}
            onChange={(event) =>
              setValue({ ...value, turnaroundMinutes: Number(event.target.value) })
            }
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        The platform pickup radius remains the upper limit.
      </p>
      <div>
        <p className="mb-1 text-xs">Preferred return destination (optional)</p>
        <AddressInput
          value={value.preferredDestination}
          onSelect={(place) => setValue({ ...value, preferredDestination: place })}
          onTextEdit={() => setValue({ ...value, preferredDestination: null })}
        />
        {value.preferredDestination && (
          <button
            className="mt-1 text-xs underline"
            type="button"
            onClick={() => setValue({ ...value, preferredDestination: null })}
          >
            Clear destination
          </button>
        )}
      </div>
      <button
        type="submit"
        disabled={mutation.isPending}
        className="rounded-lg bg-signal px-4 py-2 text-sm font-bold text-signal-foreground disabled:opacity-50"
      >
        {mutation.isPending ? "Saving…" : "Save preferences"}
      </button>
    </form>
  );
}
