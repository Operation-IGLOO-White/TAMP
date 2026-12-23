import { useModuleAccess } from "@/lib/module-access";
import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { getReturnLoads } from "@/fns/return-loads";

/** Keep planning current even when its details are collapsed or another tab is selected. */
export function useReturnLoads(enabled = true) {
  const { authParty } = useTamp();
  const available = useModuleAccess().data?.returnLoads !== false;
  return useQuery({
    queryKey: ["return-loads", authParty?.id, authParty?.activeOrganisationId],
    queryFn: getReturnLoads,
    enabled:
      enabled && available &&
      Boolean(
        authParty?.permissions?.includes("matches.read") &&
        authParty?.permissions?.includes("trucks.read"),
      ),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });
}
