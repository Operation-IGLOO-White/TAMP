import { useState } from "react";
import { contractRequest, type FreightContract } from "@/fns/freight-contracts";
import { LoadingIndicator } from "@/components/tamp/LoadingIndicator";

type Plan = {
  covered: number;
  required: number;
  shortfall: number;
  serviceDates: number;
  driversRequired: number;
  candidates: {
    truckId: string;
    registration: string;
    companyName: string;
    score: number;
    selectedForFleetPlan: boolean;
    payloadCapacityKg: number;
  }[];
  excluded: { truckId: string; registration: string; reasons: string[] }[];
};
export function ContractMatching({ contract }: { contract: FreightContract }) {
  const [weight, setWeight] = useState("");
  const [plan, setPlan] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      {busy && <LoadingIndicator />}
      <h3 className="font-bold">Find contract capacity</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Uses the live matching rules across every future service date. Preview only; vehicles and
        drivers are not reserved.
      </p>
      <form
        className="my-4 flex flex-wrap items-end gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setPlan(undefined);
          setError("");
          try {
            setPlan(
              await contractRequest<Plan>(`/${contract.id}/recommendations`, "POST", {
                weightKg: Number(weight),
              }),
            );
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not find capacity. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="text-xs">
          Cargo weight per truck (kg) *
          <input
            required
            type="number"
            min="1"
            max="1000000"
            value={weight}
            onChange={(event) => {
              setWeight(event.target.value);
              setPlan(undefined);
            }}
            className="mt-2 block rounded-xl border border-border bg-background p-3"
          />
        </label>
        <button
          disabled={busy}
          className="min-h-11 rounded-xl bg-signal px-5 text-sm font-bold text-signal-foreground disabled:opacity-50"
        >
          {busy ? "Checking availability…" : "Find matching trucks"}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {plan && (
        <>
          <p className="mb-4 font-bold">
            {plan.covered} / {plan.required} trucks recommended · {plan.shortfall} still needed
          </p>
          <p className="mb-4 text-xs text-muted-foreground">
            {plan.serviceDates} service dates checked · {plan.driversRequired} drivers required.
            Uses current truck locations and a six-hour pickup window; journey and driver schedules
            still need confirmation.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {plan.candidates.map((item) => (
              <article key={item.truckId} className="rounded-xl border border-border p-4">
                <div className="flex justify-between gap-3">
                  <strong>{item.companyName}</strong>
                  <span className="font-mono text-signal">{item.score}/100</span>
                </div>
                <p className="mt-2 text-sm">
                  {item.registration} · {item.payloadCapacityKg.toLocaleString()} kg
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {item.selectedForFleetPlan
                    ? "Recommended for fleet coverage"
                    : "Eligible alternative"}
                </p>
              </article>
            ))}
          </div>
          {!plan.candidates.length && (
            <p className="text-sm">No trucks meet the live rules across this schedule.</p>
          )}
          <details className="mt-4">
            <summary className="cursor-pointer text-sm">
              Availability exclusions ({plan.excluded.length})
            </summary>
            {plan.excluded.map((item) => (
              <p key={item.truckId} className="mt-2 text-xs">
                {item.registration}: {item.reasons.join("; ")}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
