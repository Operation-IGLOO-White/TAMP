import { useModuleAccess } from "@/lib/module-access";
import { ContractOperations } from "@/components/tamp/contracts/ContractOperations";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowLeft, ArrowRight, FileText, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/tamp/AppShell";
import { LoadingIndicator } from "@/components/tamp/LoadingIndicator";
import { useTamp } from "@/context/TampContext";
import { hasPermission } from "@/lib/access";
import { contractRequest, type ContractList, type FreightContract } from "@/fns/freight-contracts";
import { ContractEditor } from "@/components/tamp/contracts/ContractEditor";
import { ContractTermsView } from "@/components/tamp/contracts/ContractTermsView";
import { dateLabel, money } from "@/components/tamp/contracts/contract-format";

export default function ContractsPage() {
  const { authParty } = useTamp();
  const [params, setParams] = useSearchParams();
  const id = params.get("id");
  const enabled = useModuleAccess().data?.freightContracts !== false;
  const creating = enabled && params.get("view") === "new";
  const [edit, setEdit] = useState(false);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const client = useQueryClient();
  const scope = [authParty?.id, authParty?.activeOrganisationId];
  const canWrite =
    hasPermission(authParty, "loads.manage") &&
    authParty?.verification === "VERIFIED" &&
    authParty.role === "FREIGHT_OWNER";
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search);
      setOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const list = useQuery({
    queryKey: ["freight-contracts", ...scope, q, status, offset],
    queryFn: () =>
      contractRequest<ContractList>(
        `?${new URLSearchParams({ q, ...(status ? { status } : {}), offset: String(offset), limit: "25" })}`,
      ),
    enabled: !id && !creating,
  });
  const detail = useQuery({
    queryKey: ["freight-contract", ...scope, id],
    queryFn: () => contractRequest<FreightContract>(`/${encodeURIComponent(id!)}`),
    enabled: !!id,
  });
  const saved = async (record: FreightContract) => {
    client.setQueryData(["freight-contract", ...scope, record.id], record);
    await client.invalidateQueries({ queryKey: ["freight-contracts"] });
    setEdit(false);
    setParams({ id: record.id });
  };
  const back = () => {
    setEdit(false);
    setParams({});
  };
  const error = id ? detail.error : list.error;
  const data = detail.data;
  return (
    <AppShell>
      <PageHeader
        title="Contract Workspace"
        actions={
          !id && !creating && canWrite && enabled ? (
            <button
              onClick={() => setParams({ view: "new" })}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-signal px-4 text-xs font-bold text-black"
            >
              <Plus className="size-4" />
              New contract
            </button>
          ) : (
            <button
              onClick={back}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold"
            >
              <ArrowLeft className="size-4" />
              All contracts
            </button>
          )
        }
      />
      <div className="space-y-5 p-4 sm:p-6">
        {!enabled && <p className="rounded-xl border border-border bg-card p-4 text-sm">New freight contracts are disabled for this organisation.</p>}
        {!canWrite && (
          <p className="rounded-xl border border-signal/30 bg-signal/5 p-4 text-sm">
            Contracts are read-only. Verified Freight Owner teams with load management rights can
            create and edit drafts.
          </p>
        )}
        {creating && canWrite ? (
          <ContractEditor
            key={`new-${authParty?.activeOrganisationId}`}
            done={(record) => void saved(record)}
            cancel={back}
          />
        ) : id ? (
          <>
            {detail.isLoading && <LoadingIndicator />}
            {data &&
              (edit && canWrite && data.status === "DRAFT" ? (
                <ContractEditor
                  key={data.id + data.revision}
                  existing={data}
                  done={(record) => void saved(record)}
                  cancel={() => setEdit(false)}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="rounded-full bg-signal/10 px-3 py-1 text-[10px] font-bold">
                        {data.status}
                      </span>
                      <h2 className="mt-3 break-words text-xl font-bold">{data.title}</h2>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Revision {data.revision} · Private to {data.companyName}
                      </p>
                    </div>
                    {canWrite && data.status === "DRAFT" && (
                      <button
                        onClick={() => setEdit(true)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-semibold"
                      >
                        <Pencil className="size-4" />
                        Edit draft
                      </button>
                    )}
                  </div>
                  <ContractTermsView contract={data} />
                  <ContractOperations
                    key={data.id}
                    contract={data}
                    canWrite={canWrite}
                    canPublish={enabled}
                    done={(record) => void saved(record)}
                  />
                  <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                    <h3 className="border-b border-border p-4 text-xs font-bold uppercase">
                      Agreement history
                    </h3>
                    <ol className="divide-y divide-border">
                      {data.history
                        ?.slice()
                        .reverse()
                        .map((event) => (
                          <li
                            key={event.revision}
                            className="flex flex-wrap items-start justify-between gap-3 p-4 text-xs"
                          >
                            <div>
                              <p className="font-bold">
                                {event.event === "CREATED"
                                  ? "Draft created"
                                  : event.event === "ARCHIVED"
                                    ? "Contract archived"
                                    : event.event === "PUBLISHED"
                                      ? "Contract published"
                                      : event.event === "PAUSED"
                                        ? "Future posting paused"
                                        : "Terms updated"}{" "}
                                · Revision {event.revision}
                              </p>
                              {event.reason && (
                                <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">
                                  {event.reason}
                                </p>
                              )}
                            </div>
                            <time className="text-muted-foreground">
                              {new Date(event.at).toLocaleString("en-ZA", {
                                timeZone: "Africa/Johannesburg",
                                hour12: true,
                              })}{" "}
                              SAST
                            </time>
                          </li>
                        ))}
                    </ol>
                  </section>
                  {canWrite && data.status === "DRAFT" && (
                    <ArchiveContract contract={data} done={(record) => void saved(record)} />
                  )}
                </>
              ))}
          </>
        ) : (
          !creating && (
            <>
              <section className="grid gap-3 sm:grid-cols-3">
                <Stat value={String(list.data?.total ?? 0)} label="Matching contracts" />
                <Stat value="Private" label="Your company’s workspace" />
                <Stat value="Drafts" label="Planning before transporter allocation" />
              </section>
              <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row">
                  <label className="relative min-w-0 flex-1">
                    <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                    <input
                      aria-label="Search contracts"
                      placeholder="Search contract name or reference"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-border bg-background pl-10 pr-3 text-sm"
                    />
                  </label>
                  <select
                    aria-label="Contract status"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setOffset(0);
                    }}
                    className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"
                  >
                    <option value="">All statuses</option>
                    <option value="DRAFT">Drafts</option>
                    <option value="PUBLISHED">Published</option>
                    <option value="PAUSED">Paused</option>
                    <option value="ARCHIVED">Archived</option>
                  </select>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  Create an ongoing freight requirement with fleet quantities, weekly commitments
                  and proposed rates.
                </p>
              </div>
              {list.isFetching && <LoadingIndicator />}
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                {list.data?.items.map((contract) => (
                  <button
                    key={contract.id}
                    onClick={() => setParams({ id: contract.id })}
                    className="grid min-h-24 w-full gap-4 border-b border-border p-4 text-left transition-colors last:border-0 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal sm:p-5 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase text-signal">
                        {contract.status} · {contract.id}
                      </p>
                      <h3 className="mt-1 break-words font-bold">{contract.title}</h3>
                      <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                        {contract.origin.label} → {contract.destination.label}
                      </p>
                    </div>
                    <div className="text-xs">
                      <p className="font-semibold">
                        {contract.requiredVehicles} vehicles · {contract.loadsPerWeek} loads / week
                      </p>
                      <p className="mt-2 text-muted-foreground">
                        {dateLabel(contract.startsOn)} – {dateLabel(contract.endsOn)}
                      </p>
                    </div>
                    <div className="text-sm font-semibold">
                      {money(contract.rateAmount)}
                      <p className="mt-1 text-xs font-normal text-muted-foreground">
                        {contract.rateBasis === "PER_LOAD" ? "Per load" : "Per tonne"} ·{" "}
                        {contract.vat === "incl" ? "incl." : "excl."} VAT
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-signal">
                      Open contract
                      <ArrowRight className="size-4" />
                    </span>
                  </button>
                ))}
                {!list.isLoading && !list.error && !list.data?.items.length && (
                  <div className="px-5 py-14 text-center">
                    <FileText className="mx-auto size-8 text-signal" />
                    <h3 className="mt-3 font-bold">
                      {q || status ? "No matching contracts" : "Plan your ongoing transport work"}
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {q || status
                        ? "Try another search or status."
                        : "Create your first contract draft to bring the route, fleet requirement and commercial terms together."}
                    </p>
                  </div>
                )}
              </div>
              {!!list.data?.total && (
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span>
                    {offset + 1}–{Math.min(offset + 25, list.data.total)} of {list.data.total}
                  </span>
                  <div className="flex gap-2">
                    <button
                      disabled={!offset}
                      onClick={() => setOffset(Math.max(0, offset - 25))}
                      className="min-h-11 rounded-xl border border-border px-4 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      disabled={offset + 25 >= list.data.total}
                      onClick={() => setOffset(offset + 25)}
                      className="min-h-11 rounded-xl border border-border px-4 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
          >
            <p>{error instanceof Error ? error.message : "Contracts could not be loaded."}</p>
            <button
              className="mt-3 min-h-10 rounded-lg border border-border px-4 font-semibold"
              onClick={() => void (id ? detail.refetch() : list.refetch())}
            >
              Try again
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <p className="text-xl font-bold">{value}</p>
      <p className="mt-2 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
function ArchiveContract({
  contract,
  done,
}: {
  contract: FreightContract;
  done: (record: FreightContract) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold"
        >
          <Archive className="size-4" />
          Archive contract draft
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void contractRequest<FreightContract>(`/${contract.id}/archive`, "POST", {
              revision: contract.revision,
              reason,
            })
              .then((record) => {
                toast.success("Contract archived");
                done(record);
              })
              .catch((error) =>
                toast.error("Contract was not archived", { description: error.message }),
              )
              .finally(() => setBusy(false));
          }}
          className="space-y-3"
        >
          <p className="text-sm font-semibold">
            Archived contracts remain in your history and cannot be edited.
          </p>
          <label className="block text-xs">
            Reason *
            <textarea
              required
              minLength={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-2 block min-h-20 w-full rounded-xl border border-border bg-background p-3"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className="min-h-11 rounded-xl border border-border px-4 text-xs"
            >
              Cancel
            </button>
            <button
              disabled={busy || reason.trim().length < 3}
              className="min-h-11 rounded-xl bg-signal px-4 text-xs font-bold text-black disabled:opacity-40"
            >
              {busy ? "Archiving…" : "Confirm archive"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
