import { responseError } from "@/lib/api-errors";
import type { Place, TruckPosting, Money } from "@/types/domain";
export type SharedAgreement = {
  id: string; status: string; termsHash: string; createdAt: string; expiresAt: string;
  isTransporter: boolean; approvedByMyCompany: boolean; approvedCount: number; requiredApprovals: number;
  truck: Pick<TruckPosting,"id"|"registration"|"bodyType"|"payloadCapacityKg"|"volumeCapacityM3">;
  shipments: {id:string; origin:Place; destination:Place; weightKg:number; volumeM3:number; rate:Money}[];
  stops: {loadId?:string;kind:string;place?:Place;arrivalAt:string;sharedStop?:boolean}[];
  distanceKm:number;extraKm:number;extraMinutes:number;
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
