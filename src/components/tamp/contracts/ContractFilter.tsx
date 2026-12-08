import { contractReference } from "./contract-loads";
import { useSearchParams } from "react-router-dom";
import type { Load } from "@/types/domain";

export function ContractFilter({ loads }: { loads: Load[] }) {
  const [params, setParams] = useSearchParams();
  const selected = params.get("contract") ?? "";
  const options = new Map<string, string>();
  for (const load of loads) {
    const id = contractReference(load);
    if (id) options.set(id, load.contractTitle || id);
  }
  if (selected && !options.has(selected)) options.set(selected, selected);
  return <label className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
    Contract
    <select aria-label="Filter by contract" value={selected} onChange={event => {
      const next = new URLSearchParams(params);
      if (event.target.value) next.set("contract", event.target.value); else next.delete("contract");
      setParams(next);
    }} className="min-h-10 max-w-full rounded-lg border border-border bg-card px-3 text-foreground">
      <option value="">All work</option>
      {[...options].map(([id, title]) => <option key={id} value={id}>{title}</option>)}
    </select>
  </label>;
}
export function ContractLabel({ load }: { load: Load }) {
  const id = contractReference(load);
  return id ? <span className="inline-block rounded-md bg-signal/10 px-2 py-1 text-[10px] text-foreground">Contract · {load.contractTitle || id}</span> : null;
}
