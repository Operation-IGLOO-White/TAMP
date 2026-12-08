import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { Load } from "@/types/domain";
// Read the reference on older generated loads too; it is a display filter, never authorisation.
export function contractReference(load: Load) {
  return load.contractId ?? (load.id.startsWith("LD-CT-")
    ? /^Contract ([^:]+):/.exec(load.specialRequirements ?? "")?.[1] : undefined);
}
export function useContractLoads(allLoads: Load[]) {
  const [params] = useSearchParams();
  const contract = params.get("contract") ?? "";
  return useMemo(() => contract ? allLoads.filter(load => contractReference(load) === contract) : allLoads, [allLoads, contract]);
}
