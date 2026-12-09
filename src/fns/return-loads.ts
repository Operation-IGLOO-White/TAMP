import type { Money, Place } from "@/types/domain";
import { responseError, userFacingError } from "@/lib/api-errors";

export interface ReturnLoadPreferences {
  enabled: boolean;
  radiusKm: number;
  turnaroundMinutes: number;
  preferredDestination: Place | null;
}
export interface ReturnRoadEstimate {
  distanceKm: number;
  durationMin: number;
  provider: string;
  checkedAt: string;
  trafficAware: boolean;
}
export interface ReturnLoadRecommendation {
  id: string;
  reviewHash: string;
  tripId: string;
  parentTripStatus?: string;
  planningPhase?: "BEFORE_DEPARTURE" | "DURING_JOURNEY";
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
  routeProvider?: string;
  routeCheckedAt?: string;
  trafficAware?: boolean;
  pickupBufferMinutes?: number;
  breakdown: { ruleId: string; label: string; earned: number; weight: number; detail: string }[];
}
export interface ReturnLoadsResponse {
  items: ReturnLoadRecommendation[];
  total: number;
  generatedAt: string;
  diagnostics?: {
    truckId: string;
    registration: string;
    parentTripStatus?: string;
    currentDeliveryBy?: string | null;
    readyAt?: string;
    turnaroundMinutes?: number;
    eligibleCount: number;
    reasons: { code: string; message: string; count: number }[];
  }[];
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
        await responseError(
          response,
          "The return-load request could not be completed. Please refresh and try again.",
        ),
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

export interface ReturnReservation {
  id: string;
  status: "REQUESTED" | "RESERVED" | "NEEDS_REVIEW" | "CANCELLED" | "ACTIVATED";
  truckId: string;
  loadId: string;
  parentTripId: string;
  registration: string;
  incoming: boolean;
  liveRoute?: ReturnRoadEstimate;
  notificationDeliveries?: Record<
    string,
    Record<string, { channel: string; status: string; recipientCount: number; at: string }>
  >;
  supplierId?: string;
  organisationId?: string;
  termsHash: string;
  activatedTripId?: string;
  confirmedMatchId?: string;
  preferences?: ReturnLoadPreferences;
  commercialTerms?: { load: { deliveryBy?: string } };
  planning: ReturnLoadRecommendation;
  history: { event: string; at: string; detail: string }[];
}
export const getReturnReservations = () => request<ReturnReservation[]>("/reservations");
export const proposeReturnReservation = (item: ReturnLoadRecommendation) =>
  request<ReturnReservation>("/reservations", {
    method: "POST",
    body: JSON.stringify({
      truckId: item.truckId,
      loadId: item.loadId,
      parentTripId: item.tripId,
      reviewHash: item.reviewHash,
      agreed: true,
    }),
  });
export const respondReturnReservation = (
  item: ReturnReservation,
  action: "approve" | "cancel",
  reason?: string,
) =>
  request<ReturnReservation>(`/reservations/${encodeURIComponent(item.id)}/respond`, {
    method: "POST",
    body: JSON.stringify({
      action,
      termsHash: item.termsHash,
      agreed: action === "approve",
      ...(reason ? { reason } : {}),
    }),
  });
