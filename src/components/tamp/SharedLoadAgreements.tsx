import { computeRoute } from "@/fns/routes";
import { Link } from "@/lib/nav";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTamp } from "@/context/TampContext";
import { sharedRequest, type SharedAgreement } from "@/fns/shared-loads";
import { userFacingError } from "@/lib/api-errors";
import { fleetVehicleAsset } from "@/lib/fleet-assets";
import type { TruckPosting } from "@/types/domain";
import { formatMoney } from "@/lib/tamp-data";

export function SharedLoadAgreements() {
 const {authParty,trucks}=useTamp();
 const statusLabel:Record<string,string>={PENDING:"Awaiting customer approvals",AGREED:"Capacity reserved",ACTIVE:"Journey in Dispatch",CANCELLED:"Cancelled",REJECTED:"Declined",EXPIRED:"Expired"};

 const client=useQueryClient();
 const [busy,setBusy]=useState<string|null>(null);
 const submitting=useRef(false);
 const [consent,setConsent]=useState<Record<string,boolean>>({});
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [cancelId,setCancelId]=useState<string|null>(null);
 const allowed=Boolean(authParty?.permissions?.includes("matches.read"));
 const manage=Boolean(authParty?.permissions?.includes("matches.manage"));
 const query=useQuery({queryKey:["shared-agreements",authParty?.id,authParty?.activeOrganisationId],enabled:allowed,
 queryFn:()=>sharedRequest<SharedAgreement[]>(""),refetchInterval:30_000});
 const activate=async(item:SharedAgreement)=>{
   if(submitting.current)return;
   submitting.current=true;setBusy(item.id);
   try{
     const origin=trucks.find(truck=>truck.id===item.truck.id)?.currentLocation;
     if(!origin)throw new Error("Refresh the vehicle location before preparing Dispatch.");
     const tokens=await Promise.all(item.stops.map(async(stop,index)=>{
       const from=index===0?origin:item.stops[index-1]?.place;
       if(!from||!stop.place)throw new Error("The agreed route is unavailable.");
       const route=await computeRoute(from,stop.place);
       if(!route?.routeToken)throw new Error("Road routing is unavailable. Retry shortly.");
       return route.routeToken;
     }));
     await sharedRequest(`/${item.id}/activate`,{termsHash:item.termsHash,routeTokens:tokens});
     toast.success("Shared journey created — open Dispatch to assign a driver");
     await Promise.all([client.invalidateQueries({queryKey:["shared-agreements"]}),client.invalidateQueries({queryKey:["shared-journeys"]})]);
   }catch(error){toast.error("Dispatch could not be prepared",{description:userFacingError(error)});}
   finally{submitting.current=false;setBusy(null);}
 };
 const respond=async (item:SharedAgreement,action:"approve"|"cancel")=>{
   if(submitting.current)return;
   submitting.current=true;setBusy(item.id);
   try {
     const result=await sharedRequest<SharedAgreement>(`/${item.id}/respond`,{action,termsHash:item.termsHash,agreed:consent[item.id]??false,...(action==="cancel"?{reason:reasons[item.id]}:{})});
     toast.success(result.status==="AGREED"?"All parties agreed — capacity held":action==="cancel"?"Shared agreement cancelled":"Your approval was recorded");
     setCancelId(null);
     await Promise.all([client.invalidateQueries({queryKey:["shared-agreements"]}),client.invalidateQueries({queryKey:["shared-loads"]})]);
   }catch(error){toast.error("Shared agreement could not be updated",{description:userFacingError(error)});}
   finally{submitting.current=false;setBusy(null);}
 };
 if(!allowed) return null;
 return <section className="relative rounded-2xl border border-border bg-card shadow-sm" id="shared-agreements">
 {query.isFetching&&<div role="progressbar" aria-label="Refreshing shared agreements" className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-signal"/>}
 <div className="p-4"><h2 className="font-bold">Shared-load agreements</h2><p className="text-xs text-muted-foreground">Every customer approves their shipment price before capacity is held.</p></div>
 {query.isError&&<div role="alert" className="p-4 text-sm text-destructive">{userFacingError(query.error)} <button onClick={()=>void query.refetch()} className="underline">Retry</button></div>}
 {query.data?.length===0&&<p className="border-t border-border p-4 text-sm text-muted-foreground">No shared agreements yet.</p>}
 {query.data?.map(item=><article key={item.id} className="border-t border-border p-4">
 <div className="flex flex-wrap justify-between gap-2"><strong className="font-mono text-sm">{item.id}</strong><span className="rounded-full bg-signal/10 px-3 py-1 text-xs font-bold">{statusLabel[item.status]??item.status} · {item.approvedCount}/{item.requiredApprovals} customer approvals</span></div>
 <div className="mt-3 flex items-center gap-4 rounded-xl border border-border bg-background/50 p-3"><img loading="lazy" decoding="async" src={fleetVehicleAsset(item.truck as TruckPosting)} alt="Shared vehicle illustration" className="h-20 w-32 object-contain"/><div><strong>{item.truck.registration}</strong><p className="mt-2 text-xs text-muted-foreground">Vehicle {item.truck.registration} · {item.distanceKm} km {item.roadValidated?"road-validated route":"legacy estimated plan"}</p></div></div>
 <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-signal">Review plan, prices and history</summary>
 <div className="mt-3 grid gap-3 md:grid-cols-2">{item.shipments.map(load=><div key={load.id} className="rounded-xl border border-border p-3 text-sm"><strong className="font-mono">{load.id}</strong><p className="mt-2">{load.origin.label} → {load.destination.label}</p><p>{load.weightKg.toLocaleString()} kg · {load.volumeM3} m³</p><p className="mt-2 font-bold">{formatMoney(load.rate)} per shipment</p></div>)}</div>
 <ol className="mt-3 space-y-2 text-xs">{item.stops.map((stop,index)=><li key={index}>{index+1}. {stop.sharedStop?"Additional shared stop (customer details private)":`${stop.kind} · ${stop.place?.label}`} · {new Date(stop.arrivalAt).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",hour12:true})} SAST</li>)}</ol>
 <p className="mt-3 rounded-xl bg-signal/10 p-3 text-xs">{item.roadValidated?"Road-validated route and arrival estimates; 15 minutes handling per stop. The transporter rechecks road routing and availability before Dispatch. Changes beyond the approved schedule require fresh customer approvals.":"This older proposal uses approximate routes. Cancel it and create a road-validated proposal before approval or Dispatch."} Proposal expires {new Date(item.expiresAt).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",hour12:true})} SAST.</p>
 <ul className="mt-3 space-y-1 text-xs text-muted-foreground">{item.history.map((event,index)=><li key={index}>{event.event.replaceAll("_"," ")} · {new Date(event.at).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",hour12:true})}{event.reason?` · ${event.reason}`:""}</li>)}</ul>
 {manage&&item.status==="PENDING"&&!item.isTransporter&&!item.approvedByMyCompany&&<div className="mt-4"><label className="flex gap-2 text-sm"><input type="checkbox" checked={consent[item.id]??false} onChange={e=>setConsent({...consent,[item.id]:e.target.checked})} className="accent-[var(--signal)]"/>I agree to this shared plan, road-validated arrival estimates and my shipment price.</label><button disabled={!item.roadValidated||!consent[item.id]||busy!==null} onClick={()=>void respond(item,"approve")} className="mt-3 rounded-xl bg-signal px-4 py-2 text-sm font-bold text-black disabled:opacity-50">Approve my shipment terms</button></div>}
 {item.status==="PENDING"&&item.approvedByMyCompany&&<p className="mt-3 text-sm">Your company approved. Waiting for the other customer.</p>}
 {item.status==="AGREED"&&<div className="mt-3 space-y-2"><p className="text-sm font-semibold">Capacity held. Recheck the approved road route and availability before creating the shared journey.</p>{item.isTransporter&&authParty?.permissions?.includes("dispatch.manage")&&<button disabled={!item.roadValidated||busy!==null} onClick={()=>void activate(item)} className="rounded-xl bg-signal px-4 py-2 text-sm font-bold text-black disabled:opacity-50">Validate road route & create Dispatch</button>}</div>}
 {item.status==="ACTIVE"&&item.isTransporter&&<Link to="/transporter/dispatch" className="mt-3 inline-block rounded-xl bg-signal px-4 py-2 text-sm font-bold text-black">Open shared journey in Dispatch</Link>}
 {manage&&["PENDING","AGREED"].includes(item.status)&&<div className="mt-3">{cancelId!==item.id?<button onClick={()=>setCancelId(item.id)} className="rounded-xl border border-destructive px-3 py-2 text-xs text-destructive">Decline / cancel agreement</button>:<div className="space-y-2"><label className="block text-xs">Reason *<textarea maxLength={1000} value={reasons[item.id]??""} onChange={e=>setReasons({...reasons,[item.id]:e.target.value})} className="mt-1 block w-full rounded-xl border border-border bg-background p-2"/></label><button disabled={!reasons[item.id]?.trim()||busy!==null} onClick={()=>void respond(item,"cancel")} className="rounded-xl border border-destructive px-3 py-2 text-xs text-destructive disabled:opacity-50">Confirm cancellation</button><button onClick={()=>setCancelId(null)} className="ml-3 text-xs">Keep agreement</button></div>}</div>}
 </details></article>)}
 </section>;
}
