import { responseError } from "@/lib/api-errors";
import type { Place, TruckPosting, Money } from "@/types/domain";
export type SharedAgreement = {
  id: string; status: string; termsHash: string; createdAt: string; expiresAt: string;
  isTransporter: boolean; approvedByMyCompany: boolean; approvedCount: number; requiredApprovals: number;
  truck: Pick<TruckPosting,"id"|"registration"|"bodyType"|"payloadCapacityKg"|"volumeCapacityM3">;
  shipments: {id:string; origin:Place; destination:Place; weightKg:number; volumeM3:number; rate:Money}[];
  stops: {loadId?:string;kind:string;place?:Place;arrivalAt:string;sharedStop?:boolean}[];
  distanceKm:number;extraKm:number;extraMinutes:number;
  roadValidated?:boolean; validatedAt?:string|null; durationMinutes?:number|null; completionAt?:string|null;
  routes?:import("@/types/api").RouteSnapshot[];
  history:{event:string;at:string;reason?:string}[];
};
export async function sharedRequest<T>(path:string, data?:unknown):Promise<T> {
  const response=await fetch(`/api/v1/shared-loads/agreements${path}`,{
    method:data ? "POST":"GET",credentials:"include",
    headers:{"Content-Type":"application/json","X-TAMP-Request":"1"},
    ...(data ? {body:JSON.stringify(data)} : {}),
  });
  if(!response.ok) throw new Error(await responseError(response,"The shared agreement could not be updated. Please try again."));
  return response.json();
}

export type SharedPlan = {
  id: string; reviewHash: string;
  truck: Pick<TruckPosting, "id" | "registration" | "bodyType" | "payloadCapacityKg" | "volumeCapacityM3">;
  shipments: { id: string; weightKg: number; volumeM3: number }[];
  stops: { loadId: string; kind: string; place: Place; arrivalAt: string; onboardKg: number; onboardM3: number; remainingKg: number; remainingM3: number }[];
  distanceKm: number; extraKm: number; extraMinutes: number; peakKg: number; peakM3: number;
  estimatedTotalKmSaved?: number; roadValidated?: boolean;
  routes?: import("@/types/api").RouteSnapshot[];
  durationMinutes?: number; departureAt?: string; completionAt?: string; validatedAt?: string;
};
export type SharedRoadReview = { plan: SharedPlan; validationToken: string; expiresAt: string };

export async function validateSharedPlan(plan: SharedPlan, origin: Place, limits: { km: number; minutes: number }, signal?: AbortSignal): Promise<SharedRoadReview> {
  const { computeRoute } = await import("@/fns/routes");
  const legs = plan.stops.map((stop, index) => ({ from: index === 0 ? origin : plan.stops[index - 1]!.place, to: stop.place }));
  const direct = plan.shipments.map(load => {
    const pickup = plan.stops.find(stop => stop.loadId === load.id && stop.kind === "PICKUP");
    const delivery = plan.stops.find(stop => stop.loadId === load.id && stop.kind === "DELIVERY");
    if (!pickup || !delivery) throw new Error("Shipment stops are missing. Refresh suggestions.");
    return { from: pickup.place, to: delivery.place };
  });
  const routes = await Promise.all([...legs, ...direct].map(async leg => {
    const route = await computeRoute(leg.from, leg.to);
    if (!route?.routeToken) throw new Error("Road routing is unavailable. Retry before sending this proposal.");
    return route.routeToken;
  }));
  const response = await fetch("/api/v1/shared-loads/validate", {
    method: "POST", credentials: "include", signal: signal ?? null,
    headers: { "Content-Type": "application/json", "X-TAMP-Request": "1" },
    body: JSON.stringify({ recommendationId: plan.id, reviewHash: plan.reviewHash,
      maxExtraKm: limits.km, maxExtraMinutes: limits.minutes, routeTokens: routes.slice(0, 4), directRouteTokens: routes.slice(4) }),
  });
  if (!response.ok) throw new Error(await responseError(response, "The road route could not be validated. Please retry."));
  return response.json();
}
