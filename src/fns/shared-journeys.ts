import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { responseError } from "@/lib/api-errors";
import type { Place, Money, TruckPosting } from "@/types/domain";
export type SharedJourney = {
 livePosition?:{lat:number;lng:number;accuracyM:number;at:string};
 tracking?:Record<string,{pickupEta?:string;deliveryEta?:string;delayMinutes?:number;paused:boolean;locationStatus:string;etaBasis:string}>;
 canCancel?:boolean;isAdmin?:boolean;routeNeedsReview?:boolean;
 exceptions?:{id:string;kind:string;status:string;reason:string;reportedAt:string;resolution?:string;loadIds:string[]}[];
 id:string;agreementId:string;status:string;revision:number;nextStop:number;progressPct:number;
 driverId:string|null;driverName:string|null;isDriver:boolean;isTransporter:boolean;reason:string|null;
 truck:Pick<TruckPosting,"id"|"registration"|"bodyType">;
 stops:{kind:string;loadId?:string;place?:Place;status:string;arrivalAt:string;sharedStop?:boolean}[];
 allocations:{loadId:string;canRate?:boolean;rating?:{companyStars:number;driverStars:number;comment:string;at:string};cancelReason?:string;cancelledAt?:string;invoiceId?:string;waybillNumber:string;status:string;progressPct:number;rate?:Money;pickupProof:Proof|null;deliveryProof:Proof|null}[];
};
type Proof={recipientName:string;at:string;kind:string;loadId:string;lat:number;lng:number};
export async function journeyRequest<T>(path:string,data?:unknown):Promise<T>{
 const response=await fetch(`/api/v1/shared-journeys${path}`,{method:data?"POST":"GET",credentials:"include",headers:{"Content-Type":"application/json","X-TAMP-Request":"1"},...(data?{body:JSON.stringify(data)}:{})});
 if(!response.ok)throw new Error(await responseError(response,"The shared journey could not be updated. Please try again."));
 return response.json();
}
export function useSharedJourneys(){const {authParty}=useTamp();return useQuery({queryKey:["shared-journeys",authParty?.id,authParty?.activeOrganisationId],queryFn:()=>journeyRequest<SharedJourney[]>(""),enabled:Boolean(authParty?.permissions?.some(p=>["matches.read","dispatch.respond","dispatch.manage"].includes(p))),refetchInterval:15000});}
