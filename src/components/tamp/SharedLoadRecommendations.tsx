import { sharedRequest } from "@/fns/shared-loads";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { fleetVehicleAsset } from "@/lib/fleet-assets";
import { responseError, userFacingError } from "@/lib/api-errors";
import type { Place, TruckPosting } from "@/types/domain";

type Plan = {
  id: string; reviewHash: string;
  truck: Pick<TruckPosting, "id" | "registration" | "bodyType" | "payloadCapacityKg" | "volumeCapacityM3">;
  shipments: { id: string; weightKg: number; volumeM3: number }[];
  stops: { loadId: string; kind: string; place: Place; arrivalAt: string; onboardKg: number; onboardM3: number; remainingKg: number; remainingM3: number }[];
  distanceKm: number; extraKm: number; extraMinutes: number; peakKg: number; peakM3: number;
};
type Result = { items: Plan[]; shortlistLimited: boolean };

export function SharedLoadRecommendations() {
  const { authParty } = useTamp();
  const client=useQueryClient();
  const [selected,setSelected]=useState<string|null>(null);
  const [rates,setRates]=useState<Record<string,string>>({});
  const [agreed,setAgreed]=useState(false);
  const [sending,setSending]=useState(false);
  const propose=async(plan:Plan)=>{setSending(true);try{await sharedRequest("",{recommendationId:plan.id,reviewHash:plan.reviewHash,maxExtraKm:maxKm,maxExtraMinutes:maxMinutes,rates:Object.fromEntries(plan.shipments.map(load=>[load.id,Number(rates[load.id])])),agreed});toast.success("Shared plan sent for customer approval");setSelected(null);await client.invalidateQueries({queryKey:["shared-agreements"]});}catch(error){toast.error("Proposal could not be sent",{description:userFacingError(error)});}finally{setSending(false);}};
  const [open, setOpen] = useState(false);
  const [maxKm, setMaxKm] = useState(30);
  const [maxMinutes, setMaxMinutes] = useState(60);
  const allowed = Boolean(authParty?.permissions?.includes("matches.read") && authParty?.permissions?.includes("trucks.read"));
  const query = useQuery({
    queryKey: ["shared-loads", authParty?.id, authParty?.activeOrganisationId, maxKm, maxMinutes],
    enabled: open && allowed,
    staleTime: 60_000,
    queryFn: async (): Promise<Result> => {
      const response = await fetch(`/api/v1/shared-loads?max_extra_km=${maxKm}&max_extra_minutes=${maxMinutes}`, { credentials: "include" });
      if (!response.ok) throw new Error(await responseError(response, "Shared-load suggestions could not be loaded. Please try again."));
      return response.json();
    },
  });
  if (!allowed) return null;
  return <section className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
    {query.isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-signal" role="progressbar" aria-label="Finding shared loads" />}
    <div className="flex flex-wrap items-center justify-between gap-3 p-4"><div><h2 className="font-bold">Shared-load recommendations</h2><p className="text-xs text-muted-foreground">Two consenting shipments, one vehicle. Explore a plan before making any commitments.</p></div><button className="rounded-xl bg-signal px-4 py-2 text-sm font-bold text-black" onClick={() => setOpen(!open)}>{open ? "Hide suggestions" : "Explore shared loads"}</button></div>
    {open && <div className="space-y-4 border-t border-border p-4">
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs">Maximum extra distance per shipment (km)<input className="mt-1 block w-full rounded-xl border border-border bg-background p-2" type="number" min={0} max={150} value={maxKm} onChange={(e) => setMaxKm(Math.max(0, Math.min(150, Number(e.target.value))))} /></label><label className="text-xs">Maximum extra time per shipment (minutes)<input className="mt-1 block w-full rounded-xl border border-border bg-background p-2" type="number" min={0} max={240} value={maxMinutes} onChange={(e) => setMaxMinutes(Math.max(0, Math.min(240, Number(e.target.value))))} /></label></div>
      <p className="rounded-xl bg-signal/10 p-3 text-xs">Planning estimates use approximate road distance, 50 km/h and 15 minutes handling per stop. Actual road routing and final approval are required before dispatch. No capacity is reserved here.</p>
      {query.isError && <div role="alert" className="text-sm text-destructive">{userFacingError(query.error)}<button className="ml-3 underline" onClick={() => void query.refetch()}>Retry</button></div>}
      {query.data?.shortlistLimited && <p className="text-xs text-muted-foreground">Showing a bounded shortlist of shared shipments. Narrower sourcing will be available in a later release.</p>}
      {query.data?.items.length === 0 && <p className="text-sm text-muted-foreground">No compatible shared loads yet. Both shipments must allow sharing, specify volume, use general palletised cargo and fit the schedule. Loads with handling restrictions or intermediate stops require separate review.</p>}
      <div className="grid gap-4 xl:grid-cols-2">{query.data?.items.map((plan) => <article key={plan.id} className="overflow-hidden rounded-2xl border border-border">
        <div className="bg-steel/30 p-3"><img decoding="async" loading="lazy" src={fleetVehicleAsset(plan.truck as TruckPosting)} alt={`${plan.truck.bodyType.replaceAll("_", " ")} illustrative vehicle`} className="h-32 w-full object-contain" /></div>
        <div className="space-y-3 p-4"><h3 className="font-mono font-bold">{plan.truck.registration}</h3><div className="grid grid-cols-3 gap-2 text-xs"><div>Planned route<strong className="block">{plan.distanceKm} km</strong></div><div>Max extra distance<strong className="block">{plan.extraKm} km</strong></div><div>Max extra time<strong className="block">{plan.extraMinutes} min</strong></div></div>
        <div className="rounded-xl bg-signal/10 p-3 text-xs">Peak capacity: {plan.peakKg.toLocaleString()} / {plan.truck.payloadCapacityKg.toLocaleString()} kg · {plan.peakM3} / {plan.truck.volumeCapacityM3} m³<progress className="mt-2 h-2 w-full accent-[var(--signal)]" max={plan.truck.payloadCapacityKg} value={plan.peakKg} /></div>
        <details><summary className="cursor-pointer text-sm font-semibold text-signal">Review proposed stops and capacity</summary><ol className="mt-3 space-y-3">{plan.stops.map((stop, index) => <li key={`${stop.loadId}-${stop.kind}`} className="rounded-xl border border-border p-3 text-xs"><strong>{index + 1}. {stop.kind === "PICKUP" ? "Collect" : "Deliver"} · {stop.loadId}</strong><p className="mt-1 break-words">{stop.place.label}</p><p className="text-muted-foreground">{new Date(stop.arrivalAt).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })} SAST</p><p className="mt-1">Onboard: {stop.onboardKg.toLocaleString()} kg · {stop.onboardM3} m³</p><p>Remaining: {stop.remainingKg.toLocaleString()} kg · {stop.remainingM3} m³</p></li>)}</ol><p className="mt-3 text-xs text-muted-foreground">Both owners consented to sharing; vehicle and shipment checks passed. Separate prices, agreement and dispatch will follow in the next phase.</p></details>{authParty?.permissions?.includes("matches.manage") && <div className="border-t border-border pt-3">{selected!==plan.id?<button className="rounded-xl bg-signal px-4 py-2 text-sm font-bold text-black" onClick={()=>{setSelected(plan.id);setRates({});setAgreed(false);}}>Prepare shared agreement</button>:<div className="space-y-3">{plan.shipments.map(load=><label key={load.id} className="block text-xs">{load.id} · shipment price (ZAR, VAT included) *<input type="number" min="0.01" max="100000000" step="0.01" value={rates[load.id]??""} onChange={e=>setRates({...rates,[load.id]:e.target.value})} className="mt-1 block w-full rounded-xl border border-border bg-background p-2"/></label>)}<label className="flex gap-2 text-xs"><input type="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)} className="accent-[var(--signal)]"/>I propose these separate prices and this estimated route to both customers.</label><button disabled={sending||!agreed||plan.shipments.some(load=>!Number.isFinite(Number(rates[load.id]))||Number(rates[load.id])<=0)} onClick={()=>void propose(plan)} className="rounded-xl bg-signal px-4 py-2 text-sm font-bold text-black disabled:opacity-50">{sending?"Sending proposal…":"Send for customer approvals"}</button></div>}</div>}</div>
      </article>)}</div>
    </div>}
  </section>;
}
