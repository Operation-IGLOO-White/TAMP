import { Link } from "@/lib/nav";
import { useReturnReservations } from "@/lib/use-return-reservations";
import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import type { Place } from "@/types/domain";

type Upcoming = {
  id: string;
  registration: string;
  origin: Place;
  destination: Place;
  pickupWindow: { from: string; to: string };
};
const date = (value: string) =>
  new Date(value).toLocaleString("en-ZA", {
    timeZone: "Africa/Johannesburg",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
export function UpcomingReturnJobs() {
  const { authParty } = useTamp();
  const query = useQuery({
    queryKey: ["driver-upcoming-return-jobs", authParty?.id, authParty?.activeOrganisationId],
    enabled: authParty?.role === "DRIVER",
    refetchInterval: 30_000,
    queryFn: async (): Promise<Upcoming[]> => {
      const response = await fetch("/api/v1/return-loads/upcoming-driver-jobs", {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Upcoming jobs could not be loaded.");
      return response.json();
    },
  });
  if (query.isError)
    return (
      <p role="alert" className="p-4 text-sm">
        {query.error.message}{" "}
        <button className="underline" onClick={() => void query.refetch()}>
          Retry
        </button>
      </p>
    );
  if (!query.data?.length) return null;
  return (
    <section
      aria-label="Upcoming jobs after current delivery"
      className="space-y-3 border-b border-border p-4"
    >
      <h2 className="text-sm font-bold">
        Upcoming after this delivery{" "}
        <span className="rounded-full bg-signal/20 px-2">{query.data.length}</span>
      </h2>
      {query.data.map((job) => (
        <article
          key={job.id}
          className="space-y-2 rounded-xl border border-signal/40 bg-signal/5 p-3 text-sm"
        >
          <p className="font-bold">{job.registration} · Confirmed upcoming job</p>
          <p>
            {job.origin.label} → {job.destination.label}
          </p>
          <p className="text-xs">
            Pickup {date(job.pickupWindow.from)} – {date(job.pickupWindow.to)} SAST
          </p>
          {Date.now() > Date.parse(job.pickupWindow.to) && (
            <p role="alert" className="text-xs font-bold text-danger">
              Pickup window has passed. Contact your dispatcher.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Finish your current delivery first. Your dispatcher will confirm the next driver
            assignment before you can start.
          </p>
        </article>
      ))}
    </section>
  );
}

export function UpcomingConfirmedWaybills() {
  const { authParty } = useTamp();
  const query = useReturnReservations();
  if (authParty?.role !== "TRANSPORTER") return null;
  const jobs = (query.data ?? []).filter(
    (item) => !item.incoming && item.status === "RESERVED" && item.confirmedMatchId,
  );
  if (!jobs.length) return null;
  return (
    <section
      className="space-y-3 border-b border-border p-4"
      aria-label="Confirmed upcoming waybills"
    >
      <h2 className="text-sm font-bold">
        Confirmed upcoming jobs{" "}
        <span className="rounded-full bg-signal/20 px-2">{jobs.length}</span>
      </h2>
      {jobs.map((job) => (
        <Link
          key={job.id}
          to={`/owner/loads/${job.loadId}`}
          className="block space-y-2 rounded-xl border border-border p-3 text-sm"
        >
          <p className="font-bold">{job.registration}</p>
          <p>
            {job.planning.origin.label} → {job.planning.destination.label}
          </p>
          <p className="text-xs">
            Pickup {date(job.planning.pickupWindow.from)} SAST · after current delivery
          </p>
          <p className="font-bold text-signal">Open waybill</p>
        </Link>
      ))}
    </section>
  );
}
