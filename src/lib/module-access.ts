import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";

export const moduleLabels = {
  assetRental: "Asset Rental",
  passengerCharter: "Passenger Charter",
  market: "TAMP Market",
  freightContracts: "Freight Contracts",
  sharedLoads: "Shared Loads",
  returnLoads: "Return Loads",
};
export type Module = keyof typeof moduleLabels;
export type ModulePolicy = { mode: "all" | "selected" | "except" | "off"; organisationIds: string[] };

export type AdminModuleSettings = {
  organisations: { id: string; name: string }[];
  policies: Record<Module, ModulePolicy>;
};

export function organisationModuleEnabled(policy: ModulePolicy, organisationId: string) {
  const listed = policy.organisationIds.includes(organisationId);
  return policy.mode === "all" || (policy.mode === "selected" && listed)
    || (policy.mode === "except" && !listed);
}

export async function moduleRequest<T>(path: string, policy?: ModulePolicy | { enabled: boolean }): Promise<T> {
  const response = await fetch("/api/v1/" + path, {
    method: policy ? "PUT" : "GET",
    headers: { "Content-Type": "application/json", "X-TAMP-Request": "1" },
    cache: "no-store",
    ...(policy ? { body: JSON.stringify(policy) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? data.detail ?? "Could not load module access");
  return data;
}

export function useModuleAccess() {
  const { authParty } = useTamp();
  return useQuery({
    queryKey: ["module-access", authParty?.id, authParty?.activeOrganisationId],
    queryFn: () => moduleRequest<Record<Module, boolean> & Partial<Record<`${Module}Records`, boolean>>>("module-access"),
    enabled: Boolean(authParty),
    refetchInterval: 15_000,
  });
}
