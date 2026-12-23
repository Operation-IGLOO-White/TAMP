import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, BusFront, ClipboardList, Repeat, Route, Store, Forklift, Save, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/tamp/AppShell";
import { LoadingIndicator } from "@/components/tamp/LoadingIndicator";
import { moduleLabels, moduleRequest, type AdminModuleSettings, type Module, type ModulePolicy } from "@/lib/module-access";

type Organisation = { id: string; name: string };

const modules = [
  { id: "assetRental", icon: Forklift },
  { id: "passengerCharter", icon: BusFront },
  { id: "market", icon: Store },
  { id: "freightContracts", icon: ClipboardList },
  { id: "sharedLoads", icon: Route },
  { id: "returnLoads", icon: Repeat },
] as const;

const modes = [
  { value: "all", label: "Available to all organisations" },
  { value: "selected", label: "Selected organisations only" },
  { value: "except", label: "All except selected organisations" },
  { value: "off", label: "Off for everyone" },
] as const;

function PolicyForm({ module, initial, organisations, active }: {
  module: Module;
  initial: ModulePolicy;
  organisations: Organisation[];
  active: boolean;
}) {
  const [policy, setPolicy] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const client = useQueryClient();
  const selected = new Set(policy.organisationIds);
  const changed = policy.mode !== saved.mode
    || selected.size !== saved.organisationIds.length
    || saved.organisationIds.some(id => !selected.has(id));
  const visible = organisations.filter(org =>
    org.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !changed) return;
    setBusy(true);
    try {
      const updated = await moduleRequest<ModulePolicy>("admin/module-access/" + module, policy);
      setSaved(updated);
      setPolicy(updated);
      client.setQueryData<AdminModuleSettings>(["admin-module-access"], settings => settings && ({
        ...settings,
        policies: { ...settings.policies, [module]: updated },
      }));
      await client.invalidateQueries({ queryKey: ["module-access"] });
      toast.success("Module access saved");
    } catch (error) {
      toast.error("Module access could not be saved", { description: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form hidden={!active} onSubmit={save} className="app-surface overflow-hidden">
      <fieldset disabled={busy} className="min-w-0 disabled:opacity-60">
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-[1fr_minmax(240px,320px)] sm:items-center">
          <div>
            <h2 className="text-sm font-bold">{moduleLabels[module]}</h2>
            <p className="mt-1 text-xs text-muted-foreground">Availability for new requests</p>
          </div>
          <label>
            <span className="sr-only">Platform availability for {moduleLabels[module]}</span>
            <select className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs font-semibold outline-none focus:border-signal"
              value={policy.mode} onChange={event => setPolicy({ ...policy, mode: event.target.value as ModulePolicy["mode"] })}>
              {modes.map(mode => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
            </select>
          </label>
        </div>
        {(policy.mode === "selected" || policy.mode === "except") && (
          <section aria-label="Organisation access">
            <div className="flex flex-col gap-3 border-b border-border bg-steel/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="relative block w-full sm:max-w-sm">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input aria-label="Search organisations" placeholder="Search organisations" value={search}
                  onChange={event => setSearch(event.target.value)}
                  className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm outline-none focus:border-signal" />
              </label>
              <p className="text-xs text-muted-foreground">{selected.size} of {organisations.length} {policy.mode === "except" ? "excluded" : "selected"}</p>
            </div>
            <div className="max-h-72 divide-y divide-border overflow-y-auto">
              {visible.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No organisations found.</p>}
              {visible.map(org => (
                <label key={org.id} className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3 hover:bg-steel/20">
                  <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                    <Building2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span className="break-words">{org.name}</span>
                  </span>
                  <input type="checkbox" className="size-4 shrink-0 accent-signal"
                    checked={selected.has(org.id)} onChange={event => setPolicy({
                      ...policy,
                      organisationIds: event.target.checked
                        ? [...policy.organisationIds, org.id]
                        : policy.organisationIds.filter(id => id !== org.id),
                    })} />
                </label>
              ))}
            </div>
          </section>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border px-4 py-3">
          {changed && <span className="mr-auto text-xs text-muted-foreground">Unsaved changes</span>}
          <button disabled={!changed}
            className="inline-flex min-h-10 items-center gap-2 rounded-md bg-signal px-4 text-xs font-bold uppercase text-signal-foreground disabled:opacity-40">
            <Save aria-hidden="true" className="size-4" />
            {busy ? "Saving…" : "Save access"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export default function ModuleAccess() {
  const [active, setActive] = useState<Module>("assetRental");
  const query = useQuery({
    queryKey: ["admin-module-access"],
    queryFn: () => moduleRequest<AdminModuleSettings>("admin/module-access"),
    retry: false,
    staleTime: 0,
  });

  return (
    <AppShell>
      <PageHeader title="Module Access" />
      <main className="space-y-5 p-4 sm:p-6">
        <section className="app-surface p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck aria-hidden="true" className="size-5 text-signal" />
            <h2 className="font-black">Platform and organisation access</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Choose which organisations can start new work. Existing bookings remain accessible.</p>
        </section>
        {query.isPending && <LoadingIndicator />}
        {query.isError && <div className="app-surface flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <p role="alert">{query.error.message}</p>
          <button className="rounded-md border border-border px-3 py-2 text-xs font-bold" onClick={() => query.refetch()}>Retry</button>
        </div>}
        {query.data && <>
          <nav aria-label="Modules" className="flex flex-wrap gap-1 border-b border-border">
            {modules.map(({ id, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={active === id} onClick={() => setActive(id)}
                className={`inline-flex items-center gap-2 border-b-2 px-3 py-3 text-xs font-bold sm:px-4 ${active === id ? "border-signal text-foreground" : "border-transparent text-muted-foreground"}`}>
                <Icon aria-hidden="true" className="size-4" />
                {moduleLabels[id]}
              </button>
            ))}
          </nav>
          {modules.map(({ id }) => <PolicyForm key={id} module={id} active={id === active}
            initial={query.data.policies[id]} organisations={query.data.organisations} />)}
        </>}
      </main>
    </AppShell>
  );
}
