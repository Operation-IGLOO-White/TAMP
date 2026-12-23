import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";

export const moduleLabels = { assetRental: "Asset Rental", passengerCharter: "Passenger Charter" };
export type Module = keyof typeof moduleLabels;
export type ModulePolicy = { mode: "all" | "selected" | "off"; organisationIds: string[] };

export async function moduleRequest<T>(path: string, policy?: ModulePolicy): Promise<T> {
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
