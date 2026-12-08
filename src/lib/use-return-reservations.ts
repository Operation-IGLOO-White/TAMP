import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { getReturnReservations } from "@/fns/return-loads";

export function useReturnReservations() {
  const { authParty } = useTamp();
  return useQuery({
    queryKey: ["return-reservations", authParty?.id, authParty?.activeOrganisationId],
    queryFn: getReturnReservations,
    enabled: Boolean(authParty?.permissions?.includes("matches.read")),
    refetchInterval: 30_000,
  });
}
