import type { Money, Place } from "@/types/domain";
import { userFacingError } from "@/lib/api-errors";

export interface ReturnLoadPreferences {
  enabled: boolean;
  radiusKm: number;
  turnaroundMinutes: number;
  preferredDestination: Place | null;
}
export interface ReturnLoadRecommendation {
  id: string;
  tripId: string;
  truckId: string;
  registration: string;
  loadId: string;
  origin: Place;
  destination: Place;
  pickupWindow: { from: string; to: string };
  rate: Money | null;
  score: number;
  emptyKm: number;
  travelMinutes: number;
  projection: { readyAt: string; location: Place; basis: string };
  estimatedPickupArrival: string;
  planningEstimate: boolean;
  breakdown: { ruleId: string; label: string; earned: number; weight: number; detail: string }[];
}
export interface ReturnLoadsResponse {
  items: ReturnLoadRecommendation[];
  total: number;
  generatedAt: string;
  trucks: { id: string; registration: string; preferences: ReturnLoadPreferences }[];
}
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    const response = await fetch(`/api/v1/return-loads${path}`, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-TAMP-Request": "1" },
    });
    if (!response.ok) {
      throw new Error(
        userFacingError({
          message:
            "Return-load recommendations could not be updated. Please refresh and try again.",
          data: { httpStatus: response.status },
        }),
      );
    }
    return (await response.json()) as T;
  } catch (error) {
    throw new Error(
      userFacingError(error, "Return-load recommendations could not be updated. Please try again."),
    );
  }
}
export const getReturnLoads = () => request<ReturnLoadsResponse>("");
export const saveReturnLoadPreferences = (truckId: string, preferences: ReturnLoadPreferences) =>
  request<{ ok: boolean }>(`/${encodeURIComponent(truckId)}/preferences`, {
    method: "PUT",
    body: JSON.stringify(preferences),
  });
