import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell, PageHeader } from "@/components/tamp/AppShell";
import { moduleLabels, moduleRequest, type Module, type ModulePolicy } from "@/lib/module-access";

type Organisation = { id: string; name: string };
type Settings = { organisations: Organisation[]; policies: Record<Module, ModulePolicy> };

function PolicyForm({ module, initial, organisations }: {
  module: Module; initial: ModulePolicy; organisations: Organisation[];
}) {
  const [policy, setPolicy] = useState(initial);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const client = useQueryClient();
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      await moduleRequest("admin/module-access/" + module, policy);
      await client.invalidateQueries({ queryKey: ["module-access"] });
      setStatus("Module settings saved.");
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={save} className="space-y-4 rounded-xl border bg-card p-5">
    <h2 className="text-lg font-bold">{moduleLabels[module]}</h2>
    <fieldset disabled={busy} className="space-y-3">
      <label className="block">
        <span className="text-sm font-semibold">Platform availability</span>
        <select className="mt-1 block w-full rounded-lg border bg-background p-2"
          value={policy.mode} onChange={event => setPolicy({ ...policy, mode: event.target.value as ModulePolicy["mode"] })}>
          <option value="all">Available to all organisations</option>
          <option value="selected">Selected organisations only</option>
          <option value="off">Off for everyone</option>
        </select>
      </label>
      {policy.mode === "selected" && <div className="space-y-2">
        <input aria-label="Filter organisations" placeholder="Find an organisation" value={search}
          onChange={event => setSearch(event.target.value)} className="w-full rounded-lg border bg-background p-2" />
        <p className="text-xs text-muted-foreground">{policy.organisationIds.length} organisations selected</p>
        <div className="max-h-60 space-y-1 overflow-y-auto">
          {organisations.filter(org => org.name.toLowerCase().includes(search.trim().toLowerCase())).map(org =>
            <label key={org.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
              <input type="checkbox" checked={policy.organisationIds.includes(org.id)} onChange={event =>
                setPolicy({ ...policy, organisationIds: event.target.checked ? [...policy.organisationIds, org.id]
                  : policy.organisationIds.filter(id => id !== org.id) })} />
              {org.name}
            </label>)}
        </div>
      </div>}
      <button className="rounded-lg bg-signal px-4 py-2 font-semibold text-signal-foreground">
        {busy ? "Saving…" : "Save access"}
      </button>
    </fieldset>
    {status && <p role="status" className="text-sm">{status}</p>}
  </form>;
}

export default function ModuleAccess() {
  const query = useQuery({ queryKey: ["admin-module-access"],
    queryFn: () => moduleRequest<Settings>("admin/module-access"), retry: false, staleTime: 0 });
  return <AppShell>
    <PageHeader title="Module Access" />
    <main className="space-y-4 p-4 sm:p-6">
      <p className="text-sm text-muted-foreground">Control which organisations can start new rentals and charters. Existing bookings remain accessible.</p>
      {query.isPending && <p>Loading module settings…</p>}
      {query.isError && <button className="underline" onClick={() => query.refetch()}>{query.error.message}. Retry</button>}
      {query.data && <div className="grid gap-4 lg:grid-cols-2">
        {(Object.keys(moduleLabels) as Module[]).map(module => <PolicyForm key={module} module={module}
          initial={query.data.policies[module]} organisations={query.data.organisations}/>)}
      </div>}
    </main>
  </AppShell>;
}
