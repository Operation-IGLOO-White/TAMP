import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { contractRequest, type FreightContract } from "@/fns/freight-contracts";
import { useTamp } from "@/context/TampContext";
import { LoadingIndicator } from "@/components/tamp/LoadingIndicator";
import { days } from "./contract-format";

type Operations = {
  jobs: {
    id: string;
    serviceDate: string;
    status: string;
    trucksRequired: number;
    completed: number;
  }[];
  weeks: { week: string; target: number; posted: number; completed: number }[];
};
export function ContractOperations({
  contract,
  canWrite,
  canPublish = true,
  done,
}: {
  contract: FreightContract;
  canWrite: boolean;
  canPublish?: boolean;
  done: (record: FreightContract) => void;
}) {
  const { refreshDomain } = useTamp();
  const client = useQueryClient();
  const [weight, setWeight] = useState(String(contract.publication?.weightKg ?? ""));
  const [window, setWindow] = useState(String(contract.publication?.pickupWindowHours ?? 6));
  const [delivery, setDelivery] = useState(String(contract.publication?.deliveryHours ?? 24));
  const [reason, setReason] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["contract-operations", contract.organisationId, contract.id, contract.revision],
    queryFn: () => contractRequest<Operations>(`/${contract.id}/operations`),
    enabled: contract.status !== "DRAFT",
    refetchInterval: 30000,
  });
  const selected = [...contract.weekdays].sort((a, b) => a - b);
  const base = Math.floor(contract.loadsPerWeek / selected.length);
  const extra = contract.loadsPerWeek % selected.length;
  async function change(action: "publish" | "pause") {
    setBusy(true);
    setNotice("");
    try {
      const record = await contractRequest<FreightContract>(
        `/${contract.id}/${action}`,
        "POST",
        action === "publish"
          ? {
              revision: contract.revision,
              weightKg: Number(weight),
              pickupWindowHours: Number(window),
              deliveryHours: Number(delivery),
            }
          : { revision: contract.revision, reason },
      );
      done(record);
      await client.invalidateQueries({ queryKey: ["contract-operations"] });
      await refreshDomain();
      setNotice(
        action === "publish"
          ? "Contract published. Scheduled loads enter Matches & Offers as eligible capacity is found. Review and acceptance are still required."
          : "Future posting paused. Already published jobs continue through the normal workflow.",
      );
      toast.success(action === "publish" ? "Contract published" : "Contract posting paused");
    } catch (error) {
      toast.error("Contract could not be updated", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
      {busy && <LoadingIndicator />}
      <div>
        <h3 className="font-bold">Contract posting & fulfilment</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Publish work automatically for the next seven days. Matching, transporter acceptance and
          Dispatch follow the same process as posted loads.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {selected.map((day, index) => (
          <span key={day} className="rounded-lg bg-muted px-3 py-2 text-xs">
            {days[day]}: {base + (index < extra ? 1 : 0)} truck departures
          </span>
        ))}
      </div>
      {notice && (
        <p role="status" className="rounded-xl border border-signal/30 bg-signal/10 p-3 text-sm">
          {notice}
        </p>
      )}
      {canWrite && canPublish && (contract.status === "DRAFT" || contract.status === "PAUSED") && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void change("publish");
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs">
              Cargo weight per truck (kg) *
              <input
                aria-label="Publication cargo weight per truck"
                readOnly={contract.status === "PAUSED"}
                required
                type="number"
                min="1"
                max="200000"
                value={weight}
                onChange={(event) => setWeight(event.target.value)}
                className="mt-2 block w-full rounded-xl border border-border bg-background p-3"
              />
            </label>
            <label className="text-xs">
              Pickup window (hours) *
              <input
                required
                type="number"
                min="1"
                max="24"
                readOnly={contract.status === "PAUSED"}
                value={window}
                onChange={(event) => setWindow(event.target.value)}
                className="mt-2 block w-full rounded-xl border border-border bg-background p-3"
              />
            </label>
            <label className="text-xs">
              Delivery allowance after pickup (hours) *
              <input
                required
                type="number"
                min={window}
                max="720"
                readOnly={contract.status === "PAUSED"}
                value={delivery}
                onChange={(event) => setDelivery(event.target.value)}
                className="mt-2 block w-full rounded-xl border border-border bg-background p-3"
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Up to one departure per truck per service day. Partial weeks keep their weekday
            quantities. Published terms are locked; pause stops new posting and does not cancel
            existing loads. {contract.driversPerTruck} drivers per truck is a staffing requirement;
            Dispatch currently assigns one primary driver per trip.
          </p>
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              required
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              className="accent-yellow-500"
            />
            I authorise automatic posting with this schedule, cargo weight and rate. Transporters
            must still accept each allocation.
          </label>
          <button
            disabled={busy || !agreed}
            className="min-h-11 rounded-xl bg-signal px-5 text-sm font-bold text-signal-foreground disabled:opacity-50"
          >
            {contract.status === "PAUSED"
              ? "Resume posting & find matches"
              : "Publish & find matches"}
          </button>
        </form>
      )}
      {canWrite && contract.status === "PUBLISHED" && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void change("pause");
          }}
        >
          <label className="flex-1 text-xs">
            Reason for pausing *
            <input
              required
              minLength={3}
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-2 block w-full rounded-xl border border-border bg-background p-3"
            />
          </label>
          <button
            disabled={busy}
            className="min-h-11 rounded-xl border border-border px-4 text-sm font-bold"
          >
            Pause future posting
          </button>
        </form>
      )}
      {query.isLoading && <LoadingIndicator />}
      {query.isError && (
        <button onClick={() => void query.refetch()} className="text-sm underline">
          Could not load fulfilment. Retry
        </button>
      )}
      {query.data && (
        <>
          <p className="text-sm text-muted-foreground">
            {query.data.jobs.length} scheduled loads · {query.data.weeks.reduce((sum, week) => sum + week.posted, 0)} truck departures posted · {query.data.weeks.reduce((sum, week) => sum + week.completed, 0)} delivered
          </p>
          <p className="text-xs text-muted-foreground">Manage allocations, progress and invoices in the existing workspaces below.</p>
          <div className="flex flex-wrap gap-2">
            <Link to={`/owner/shipments?contract=${encodeURIComponent(contract.id)}`} className="rounded-xl border border-border px-4 py-3 text-xs font-bold">View contract shipments</Link>
            <Link to={`/owner/billing?contract=${encodeURIComponent(contract.id)}`} className="rounded-xl border border-border px-4 py-3 text-xs font-bold">View contract billing</Link>
          </div>
          {!query.data.jobs.length && (
            <p className="text-sm text-muted-foreground">
              No loads posted yet. The worker posts future pickup slots once they enter the next
              seven days.
            </p>
          )}
          <Link
            to={`/owner/offers?contract=${encodeURIComponent(contract.id)}`}
            className="inline-block rounded-xl bg-signal px-4 py-3 text-xs font-bold text-signal-foreground"
          >
            Open Matches & Offers
          </Link>
        </>
      )}
    </section>
  );
}
