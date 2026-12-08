import { responseError } from "@/lib/api-errors";
import type { BodyType, CargoType, Place } from "@/types/domain";

export interface ContractTerms {
  title: string;
  origin: Place;
  destination: Place;
  cargoType: CargoType;
  bodyTypes: BodyType[];
  requiredVehicles: number;
  driversPerTruck: number;
  loadsPerWeek: number;
  startsOn: string;
  endsOn: string;
  weekdays: number[];
  pickupTime: string;
  rateAmount: string;
  rateBasis: "PER_LOAD" | "PER_TON";
  vat: "incl" | "excl";
  paymentTerms: string;
  instructions: string;
}
export interface FreightContract extends ContractTerms {
  id: string;
  organisationId: string;
  companyName: string;
  status: "DRAFT" | "PUBLISHED" | "PAUSED" | "ARCHIVED";
  publication?: { weightKg: number; pickupWindowHours: number; deliveryHours: number };
  revision: number;
  createdAt: string;
  updatedAt: string;
  history?: { event: string; at: string; revision: number; reason?: string }[];
}
export interface ContractList {
  items: FreightContract[];
  total: number;
  offset: number;
  limit: number;
}
export async function contractRequest<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`/api/v1/freight-contracts${path}`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-TAMP-Request": "1" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok)
    throw new Error(
      await responseError(response, "We could not update your contract. Please try again."),
    );
  return response.json();
}
