import { useTamp } from "@/context/TampContext";
import { SharedTracking } from "./SharedTracking";
import { SharedDeliveryRating } from "./SharedDeliveryRating";
import { SharedJourneyActions } from "./SharedJourneyActions";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { journeyRequest, useSharedJourneys, type SharedJourney } from "@/fns/shared-journeys";
import { userFacingError } from "@/lib/api-errors";
import { CharterLegMap } from "./CharterLegMap";
import { fleetVehicleAsset } from "@/lib/fleet-assets";
import type { TruckPosting } from "@/types/domain";

const button="min-h-11 rounded-xl bg-signal px-4 py-2 text-sm font-bold text-black disabled:opacity-50";
export const sharedQueue=(job:SharedJourney)=>job.status==="NEEDS_DRIVER"?"NEEDS_DRIVER":job.status==="OFFERED"?"OFFERED":(job.status==="DECLINED"||job.status==="EXCEPTION"||job.routeNeedsReview)?"EXCEPTION":"ACCEPTED";

export function SharedDispatchCard({job,drivers}:{job:SharedJourney;drivers:{id:string;name:string}[]}){
 const client=useQueryClient();const [selected,setSelected]=useState(job.driverId??"");const [busy,setBusy]=useState(false);
 const assign=async()=>{setBusy(true);try{await journeyRequest(`/${job.id}/assign`,{driverId:selected});toast.success("Shared journey sent to driver");await client.invalidateQueries({queryKey:["shared-journeys"]});}catch(e){toast.error("Driver assignment failed",{description:userFacingError(e)});}finally{setBusy(false);}};
 return <article className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"><div className="space-y-2 p-3"><span className="text-[10px] font-bold uppercase text-signal">Shared freight · {job.allocations.filter(load=>load.status!=="CANCELLED").length} active shipment(s)</span><h3 className="font-mono text-sm font-bold">{job.truck.registration}</h3><p className="break-all text-[10px] text-muted-foreground">{job.id}</p><p className="text-xs">{job.driverName??"Driver not assigned"}</p><p className="text-xs">{job.progressPct}% complete · {job.status.replaceAll("_"," ")}</p>{job.reason&&<p className="text-xs text-destructive">{job.reason}</p>}<details><summary className="cursor-pointer text-xs font-bold text-signal">Manage shared assignment</summary><div className="mt-3 space-y-3"><ol className="space-y-2 text-xs">{job.stops.map((s,i)=><li key={i}>{i+1}. {s.kind} · {s.place?.label}</li>)}</ol>{["NEEDS_DRIVER","OFFERED","READY","DECLINED"].includes(job.status)&&!job.routeNeedsReview&&<><label className="block text-xs">Organisation driver<select className="mt-1 block w-full rounded-xl border border-border bg-background p-2" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select a driver</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><button disabled={!selected||busy} onClick={()=>void assign()} className={button}>Send driver offer</button></>}</div></details><SharedJourneyActions job={job}/></div></article>;
}

export function SharedDriverJobs(){
 const {me}=useTamp();
 const [view,setView]=useState<"active"|"history">("active");
 const query=useSharedJourneys();const client=useQueryClient();const [busy,setBusy]=useState(false);const [recipient,setRecipient]=useState("");const [reason,setReason]=useState("");const [mapId,setMapId]=useState<string|null>(null);
 const lastPosition=useRef(0);
 const [locationError,setLocationError]=useState(false);
 const active=query.data?.find(job=>["IN_PROGRESS","EXCEPTION"].includes(job.status));
 useEffect(()=>{
   if(!active||!navigator.geolocation)return;
   const options={enableHighAccuracy:true,maximumAge:5000,timeout:15000};
   const share=(position:GeolocationPosition)=>{
     setLocationError(position.coords.accuracy>100);
     if(Date.now()-lastPosition.current<20000||position.coords.accuracy>100)return;
     lastPosition.current=Date.now();
     void journeyRequest(`/${active.id}/action`,{action:"POSITION",revision:active.revision,lat:position.coords.latitude,lng:position.coords.longitude,accuracyM:position.coords.accuracy}).catch(()=>setLocationError(true));
   };
   const failed=()=>setLocationError(true);
   const id=navigator.geolocation.watchPosition(share,failed,options);
   const heartbeat=window.setInterval(()=>navigator.geolocation.getCurrentPosition(share,failed,options),25000);
   return()=>{navigator.geolocation.clearWatch(id);window.clearInterval(heartbeat);};
 },[active?.id,active?.revision]);
 const act=async(job:SharedJourney,action:string)=>{setBusy(true);try{let gps={};if(action==="COMPLETE_STOP"){const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,maximumAge:5000,timeout:15000}));gps={lat:position.coords.latitude,lng:position.coords.longitude,accuracyM:position.coords.accuracy};}await journeyRequest(`/${job.id}/action`,{action,revision:job.revision,reason,recipientName:recipient,...gps});setRecipient("");toast.success(action==="COMPLETE_STOP"?"Shipment handover recorded":"Shared journey updated");await client.invalidateQueries({queryKey:["shared-journeys"]});}catch(e){toast.error("Action could not be completed",{description:userFacingError(e)});}finally{setBusy(false);}};
 return <section className="relative space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div role="group" aria-label="Shared job view" className="flex gap-2">{(["active","history"] as const).map(option=><button key={option} type="button" aria-pressed={view===option} onClick={()=>setView(option)} className={`min-h-11 rounded-xl border border-border px-4 text-xs font-bold ${view===option?"bg-signal text-black":"bg-card"}`}>{option==="active"?"Active shared jobs":"Shared job history"}</button>)}</div><p className="text-xs text-muted-foreground">Overall driver rating: {me.ratingAvg===null?"New":`${me.ratingAvg}/5`} · {me.ratingCount} ratings</p></div>{locationError&&active&&<p role="status" className="rounded-xl bg-warning/10 p-3 text-xs">Location updates are unavailable or inaccurate. Enable precise location and keep this page open while driving.</p>}{query.isFetching&&<div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-signal"/>}{query.isError&&<p role="alert">{userFacingError(query.error)} <button onClick={()=>void query.refetch()}>Retry</button></p>}{query.data?.filter(job=>view==="history"?["COMPLETED","CANCELLED"].includes(job.status):!["COMPLETED","CANCELLED"].includes(job.status)).length===0&&<p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">{view==="history"?"No completed shared jobs yet.":"No active shared assignments."}</p>}{query.data?.filter(job=>view==="history"?["COMPLETED","CANCELLED"].includes(job.status):!["COMPLETED","CANCELLED"].includes(job.status)).map(job=>{const stop=job.stops[job.nextStop];return <article key={job.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"><img decoding="async" loading="lazy" alt="Assigned vehicle illustration" src={fleetVehicleAsset(job.truck as TruckPosting)} className="h-32 w-full bg-muted/20 object-contain"/><div className="space-y-3 p-4"><div className="flex justify-between gap-2"><h2 className="font-bold">{job.truck.registration}</h2><span className="text-xs">{job.status.replaceAll("_"," ")}</span></div><p className="text-xs text-muted-foreground">{job.allocations.filter(load=>load.status!=="CANCELLED").length} active shipment(s) · {job.progressPct}% complete</p><progress className="h-2 w-full accent-[var(--signal)]" max={100} value={job.progressPct}/>{stop&&<div className="rounded-xl bg-signal/10 p-3"><p className="text-xs font-bold uppercase">Next stop · {stop.kind=== "PICKUP"?"Collect shipment":"Deliver shipment"}</p><p className="mt-1 text-sm font-semibold">{stop.place?.label}</p><p className="mt-1 font-mono text-xs">{stop.loadId}</p></div>}
 {job.status==="OFFERED"&&<><button disabled={busy} className={button} onClick={()=>void act(job,"ACCEPT")}>Accept shared job</button><label className="block text-xs">Reason if declining<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000} className="mt-1 w-full rounded-xl border border-border bg-background p-2"/></label><button disabled={busy||!reason.trim()} className="rounded-xl border border-destructive p-3 text-sm text-destructive disabled:opacity-50" onClick={()=>void act(job,"DECLINE")}>Decline job</button></>}
 {job.status==="READY"&&<button disabled={busy} className={button} onClick={()=>void act(job,"START")}>Start shared trip</button>}
 {job.status==="IN_PROGRESS"&&stop?.place&&<><button className={button} onClick={()=>setMapId(job.id)}>Navigate to next stop</button><label className="block text-xs">{stop.kind==="PICKUP"?"Released by":"Received by"} *<input maxLength={160} value={recipient} onChange={e=>setRecipient(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-background p-2"/></label><button disabled={busy||!recipient.trim()} className={button} onClick={()=>void act(job,"COMPLETE_STOP")}>{stop.kind==="PICKUP"?"Confirm pickup handover":"Confirm shipment delivery"}</button><p className="text-xs text-muted-foreground">GPS confirms you are at this stop. The other shipment keeps its own delivery status.</p></>}
 {mapId===job.id&&stop?.place&&<CharterLegMap target={stop.place} onClose={()=>setMapId(null)}/>}
 <SharedTracking job={job}/><SharedWaybills job={job}/><SharedJourneyActions job={job}/></div></article>;})}</section>;
}

function SharedWaybills({job}:{job:SharedJourney}){return <details><summary className="cursor-pointer text-sm font-bold text-signal">Shipment waybills and delivery history</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">{job.allocations.map(load=><div key={load.loadId} className="rounded-xl border border-border bg-background p-4"><h3 className="text-xl font-black italic">WAYBILL</h3><p className="mt-1 break-all font-mono text-[10px]">{load.waybillNumber}</p><p className="mt-2 font-mono text-xs">{load.loadId}</p><p className="mt-2 text-sm font-bold">{load.status} · {load.progressPct}%</p>{load.cancelReason&&<p className="mt-2 text-xs text-muted-foreground">Cancellation: {load.cancelReason}</p>}{load.invoiceId&&<a className="mt-2 inline-block text-xs font-bold text-signal underline" href={job.isTransporter?"/transporter/earnings#shared-invoices":"/owner/billing#shared-invoices"}>View shipment invoice in Billing</a>}{[load.pickupProof,load.deliveryProof].map((proof,i)=><div key={i} className="mt-2 border-t border-dashed border-border pt-2 text-xs"><strong>{i===0?"Pickup proof":"Delivery proof"}</strong>{proof?<><p>{proof.recipientName}</p><p>{new Date(proof.at).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg"})} SAST · GPS recorded</p></>:<p>Awaiting handover</p>}</div>)}<SharedDeliveryRating job={job} allocation={load}/></div>)}</div></details>;}
export function SharedShipmentHistory({loadId,issuesOnly=false,historyOnly=false}:{loadId?:string;issuesOnly?:boolean;historyOnly?:boolean}={}){
 const query=useSharedJourneys();const [includeResolved,setIncludeResolved]=useState(false);
 const rows=query.data?.filter(job=>(!historyOnly||job.allocations.some(a=>["DELIVERED","CANCELLED"].includes(a.status)))&&(!loadId||job.allocations.some(load=>load.loadId===loadId))&&(!issuesOnly||job.exceptions?.some(issue=>includeResolved||issue.status==="OPEN")));
 if(!rows?.length&&!issuesOnly&&!historyOnly)return null;
 return <section className="relative space-y-3 rounded-2xl border border-border bg-card p-4">
 {query.isFetching&&<div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-signal"/>}
 <h2 className="font-bold">{issuesOnly?"Shared shipment issues":historyOnly?"Shared delivery history":"Shared shipment waybills"}</h2>
 {historyOnly&&!query.isPending&&!rows?.length&&<p className="text-sm text-muted-foreground">Shared deliveries and cancellations will appear here.</p>}{issuesOnly&&<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={includeResolved} onChange={e=>setIncludeResolved(e.target.checked)} className="accent-yellow-500"/>Include resolved issues</label>}
 {query.isError&&<p role="alert" className="text-sm text-destructive">{userFacingError(query.error)} <button onClick={()=>void query.refetch()} className="underline">Retry</button></p>}
 {!query.isPending&&!query.isError&&!rows?.length&&<p className="text-sm text-muted-foreground">No shared shipment issues need review.</p>}
 {rows?.map(job=><div key={job.id} className="rounded-xl border border-border p-3"><p className="text-xs">Vehicle {job.truck.registration} · Journey {job.status.replaceAll("_"," ")}</p><SharedTracking job={job}/><SharedWaybills job={job}/><SharedJourneyActions job={job}/></div>)}
 </section>;
}
