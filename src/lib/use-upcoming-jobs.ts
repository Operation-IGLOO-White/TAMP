import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { useReturnReservations } from "./use-return-reservations";
import type { Place } from "@/types/domain";
export type Upcoming = {
  id: string;
  registration: string;
  origin: Place;
  destination: Place;
  pickupWindow: { from: string; to: string };
  loadId?: string;
};
export function useUpcomingJobs() {
  const { authParty } = useTamp();
  const fleet = useReturnReservations();
  const driver = useQuery({
    queryKey: ["driver-upcoming-return-jobs", authParty?.id, authParty?.activeOrganisationId],
    enabled: authParty?.role === "DRIVER",
    refetchInterval: 30000,
    queryFn: async (): Promise<Upcoming[]> => {
      const response = await fetch("/api/v1/return-loads/upcoming-driver-jobs", {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Upcoming jobs could not be loaded.");
      return response.json();
    },
  });
  const jobs: Upcoming[] =
    authParty?.role === "DRIVER"
      ? (driver.data ?? [])
      : (fleet.data ?? [])
          .filter(
            (r) =>
              authParty?.role === "TRANSPORTER" &&
              !r.incoming &&
              r.status === "RESERVED" &&
              r.confirmedMatchId,
          )
          .map((r) => ({
            id: r.id,
            registration: r.registration,
            loadId: r.loadId,
            origin: r.planning.origin,
            destination: r.planning.destination,
            pickupWindow: r.planning.pickupWindow,
          }));
  return { jobs, query: authParty?.role === "DRIVER" ? driver : fleet };
}
