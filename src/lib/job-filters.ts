import type { TripStatus } from "@/types/domain";

export const stages = {
  EN_ROUTE_PICKUP: "To pickup",
  AT_PICKUP: "At pickup",
  LOADED: "Loaded",
  IN_TRANSIT: "In transit",
  AT_DROPOFF: "At drop-off",
  DELIVERED: "Delivered",
};

export type JobFilters = {
  range: "" | "today" | "7" | "30" | "custom";
  actual: boolean;
  from: string;
  to: string;
  stage: keyof typeof stages | "";
  shared: boolean;
  next: boolean;
  driver: string;
  rating: "" | "rated" | "unrated";
};
export const emptyFilters: JobFilters = {
  range: "",
  actual: false,
  from: "",
  to: "",
  stage: "",
  shared: false,
  next: false,
  driver: "",
  rating: "",
};
export type JobFacts = {
  pickup: string | undefined;
  delivery?: string | undefined;
  stage: TripStatus;
  driver?: string | null | undefined;
  shared?: boolean;
  next: boolean;
  rated?: boolean;
  search: string[];
};
const day = 86400000;
function dateKey(ms: number) {
  return new Date(ms + 2 * 3600000).toISOString().slice(0, 10);
}
export function jobPredicate(f: JobFilters, search: string, now = Date.now()) {
  const q = search.trim().toLowerCase();
  const days = f.range === "7" ? 7 : f.range === "30" ? 30 : 1;
  const from = f.range === "custom" ? f.from : dateKey(now - (days - 1) * day);
  const to = f.range === "custom" ? f.to : dateKey(now);
  return (job: JobFacts) => {
    const delivered = job.stage === "DELIVERED" || job.stage === "COMPLETED";
    if (f.stage && f.stage !== (delivered ? "DELIVERED" : job.stage)) return false;
    if ((f.shared && !job.shared) || (f.next && !job.next) || (f.driver && job.driver !== f.driver))
      return false;
    if (f.rating && (!delivered || !!job.rated !== (f.rating === "rated"))) return false;
    if (f.range || f.actual) {
      const ms = Date.parse((f.actual ? job.delivery : job.pickup) ?? "");
      if (!Number.isFinite(ms) || (f.actual && !delivered)) return false;
      if (f.range && (dateKey(ms) < from || dateKey(ms) > to)) return false;
    }
    return !q || job.search.join(" ").toLowerCase().includes(q);
  };
}
