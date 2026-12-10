import { sharedRequest, validateSharedPlan, type SharedPlan as Plan } from "@/fns/shared-loads";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useEffect, useRef, useState } from "react";
import { useTamp } from "@/context/TampContext";
import { fleetVehicleAsset } from "@/lib/fleet-assets";
import { responseError, userFacingError } from "@/lib/api-errors";
import { SharedPlanMap } from "./SharedPlanMap";
import type { TruckPosting } from "@/types/domain";

type Result = { items: Plan[]; shortlistLimited: boolean };
const button = "rounded-xl bg-signal px-4 py-2 text-sm font-bold text-signal-foreground disabled:opacity-50";
const date = (value: string) => new Date(value).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", hour12: true, day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

function Capacity({ plan }: { plan: Plan }) {
  return <div className="space-y-3 rounded-xl border border-border bg-background/60 p-3">
    {[{ label: "Payload", value: plan.peakKg, max: plan.truck.payloadCapacityKg, unit: "kg" },
      { label: "Volume", value: plan.peakM3, max: plan.truck.volumeCapacityM3 || 0, unit: "m³" }].map(metric =>
      <div key={metric.label} className="text-xs"><div className="flex justify-between gap-2"><span>{metric.label} at peak</span><strong>{metric.value.toLocaleString()} / {metric.max.toLocaleString()} {metric.unit}</strong></div>
        <progress aria-label={metric.label + " at peak"} className="mt-2 block h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-steel [&::-webkit-progress-value]:bg-signal [&::-moz-progress-bar]:bg-signal" value={metric.value} max={metric.max} /></div>)}
  </div>;
}

export function SharedLoadRecommendations() {
  const { authParty, trucks } = useTamp();
  const client = useQueryClient();
  const [selected, setSelected] = useState<Plan | null>(null);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [agreed, setAgreed] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [draftKm, setDraftKm] = useState(30);
  const [draftMinutes, setDraftMinutes] = useState(60);
  const [limits, setLimits] = useState({ km: 30, minutes: 60 });
  const allowed = Boolean(authParty?.permissions?.includes("matches.read") && authParty?.permissions?.includes("trucks.read"));
  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
    if (!selected) dialog.current?.close();
  }, [selected]);
  const query = useQuery({
    queryKey: ["shared-loads", authParty?.id, authParty?.activeOrganisationId, limits.km, limits.minutes],
    enabled: open && allowed, staleTime: 60_000,
    queryFn: async ({ signal }): Promise<Result> => {
      const response = await fetch(`/api/v1/shared-loads?max_extra_km=${limits.km}&max_extra_minutes=${limits.minutes}`, { credentials: "include", signal });
      if (!response.ok) throw new Error(await responseError(response, "Shared-load suggestions could not be loaded. Please try again."));
      return response.json();
    },
  });
  const road = useQuery({
    queryKey: ["shared-road-review", authParty?.activeOrganisationId, selected?.id, selected?.reviewHash, limits.km, limits.minutes],
    enabled: Boolean(selected && allowed), retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const origin = trucks.find(truck => truck.id === selected?.truck.id)?.currentLocation;
      if (!selected || !origin) throw new Error("Refresh the vehicle location before reviewing this shared plan.");
      return validateSharedPlan(selected, origin, limits, signal);
    },
  });
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const remaining = road.data ? Date.parse(road.data.expiresAt) - Date.now() : 0;
    setExpired(remaining <= 0);
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => { setExpired(true); setAgreed(false); }, remaining);
    return () => window.clearTimeout(timer);
  }, [road.data]);
  const reviewed = road.data?.plan ?? selected;
  const roadReady = Boolean(road.data && !expired && !road.isFetching && !road.isError);
  const propose = async (plan: Plan) => {
    if (sendingRef.current || !roadReady || !road.data || Date.parse(road.data.expiresAt) <= Date.now()) return;
    sendingRef.current = true; setSending(true);
    try {
      await sharedRequest("", { recommendationId: plan.id, reviewHash: plan.reviewHash, maxExtraKm: limits.km, maxExtraMinutes: limits.minutes,
        validationToken: road.data.validationToken, rates: Object.fromEntries(plan.shipments.map(load => [load.id, Number(rates[load.id])])), agreed });
      toast.success("Shared plan sent for customer approval"); setSelected(null);
      await client.invalidateQueries({ queryKey: ["shared-agreements"] });
    } catch (error) { toast.error("Proposal could not be sent", { description: userFacingError(error) }); }
    finally { sendingRef.current = false; setSending(false); }
  };
  if (!allowed) return null;
  return <section className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
    {query.isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-signal" role="progressbar" aria-label="Finding shared loads" />}
    <div className="flex flex-wrap items-center justify-between gap-3 p-4"><div><h2 className="font-bold">Shared-load recommendations</h2><p className="text-xs text-muted-foreground">Two shipments. One suitable vehicle. Separate customer prices and approvals.</p></div>
      <button className={button} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide suggestions" : "Explore shared loads"}</button></div>
    {open && <div className="space-y-4 border-t border-border p-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); setLimits({ km: draftKm, minutes: draftMinutes }); }}>
        <label className="flex-1 text-xs">Maximum extra distance per shipment (km)<input required className="mt-1 block w-full rounded-xl border border-border bg-background p-2" type="number" min={0} max={150} value={draftKm} onChange={e => setDraftKm(Number(e.target.value))} /></label>
        <label className="flex-1 text-xs">Maximum extra time per shipment (minutes)<input required className="mt-1 block w-full rounded-xl border border-border bg-background p-2" type="number" min={0} max={240} value={draftMinutes} onChange={e => setDraftMinutes(Number(e.target.value))} /></label>
        <button className={button}>Apply limits</button>
      </form>
      <p className="rounded-xl bg-signal/10 p-3 text-xs">Suggestions are estimates. Opening a plan validates road routes, timings and detours before customer approval. Capacity is held only after both customers approve.</p>
      {query.isError && <div role="alert" className="text-sm text-destructive">{userFacingError(query.error)} <button className="underline" onClick={() => void query.refetch()}>Retry</button></div>}
      {query.data?.shortlistLimited && <p className="text-xs text-muted-foreground">Showing the best 30 plans from a bounded search of up to 50 vehicles, 100 shipments and 20 eligible shipments per vehicle. More compatible plans may exist.</p>}
      {query.data?.items.length === 0 && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No compatible shared loads yet. Both shipments must allow sharing, specify volume and fit the vehicle, cargo rules and schedule.</p>}
      <div className="grid gap-4 xl:grid-cols-2">{query.data?.items.map(plan => <article key={plan.id} className="overflow-hidden rounded-2xl border border-border bg-background/40 shadow-sm">
        <div className="relative bg-steel/20 p-5"><span className="absolute left-3 top-3 rounded-full bg-card px-3 py-1 text-[10px] font-bold uppercase">Shared-load match</span>
          <img decoding="async" loading="lazy" src={fleetVehicleAsset(plan.truck as TruckPosting)} alt={plan.truck.bodyType.replaceAll("_", " ") + " illustrative vehicle"} className="h-48 w-full object-contain sm:h-56" /></div>
        <div className="space-y-4 p-4"><div><p className="text-xs uppercase text-muted-foreground">{plan.truck.bodyType.replaceAll("_", " ")}</p><h3 className="mt-1 text-xl font-bold">{plan.truck.registration}</h3><p className="text-xs text-muted-foreground">2 shipments · 4 stops · Separate waybills</p></div>
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-border p-3 text-xs"><div>Planned route<strong className="mt-1 block">{plan.distanceKm} km</strong></div><div>Max extra distance<strong className="mt-1 block">{plan.extraKm} km</strong></div><div>Max extra time<strong className="mt-1 block">{plan.extraMinutes} min</strong></div></div>
          <Capacity plan={plan} />
          <div className="space-y-2 border-t border-border pt-3">{plan.shipments.map((load, i) => {
            const pickup = plan.stops.find(stop => stop.loadId === load.id && stop.kind === "PICKUP");
            const delivery = plan.stops.find(stop => stop.loadId === load.id && stop.kind === "DELIVERY");
            return <div key={load.id} className="text-xs"><strong>Shipment {i + 1} · {load.weightKg.toLocaleString()} kg · {load.volumeM3} m³</strong><p className="mt-1 line-clamp-2 text-muted-foreground">{pickup?.place.label} → {delivery?.place.label}</p></div>;
          })}</div>
          <button className={button + " w-full"} onClick={() => { setSelected(plan); setRates({}); setAgreed(false); }}>Review shared plan</button>
        </div>
      </article>)}</div>
    </div>}
    <dialog ref={dialog} aria-labelledby="shared-plan-title" onCancel={e => { e.preventDefault(); if (!sendingRef.current) setSelected(null); }}
      className="fixed inset-0 z-[1100] m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-5xl overflow-y-auto rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/60">
      {selected && reviewed && <><header className="sticky top-0 z-20 bg-card flex items-center justify-between gap-3 border-b border-border p-5"><div><h2 id="shared-plan-title" className="text-xl font-bold">Review shared plan</h2><p className="text-xs text-muted-foreground">{selected.truck.registration} · Separate terms for each customer</p></div><button disabled={sending} className="rounded-xl border border-border px-3 py-2 text-sm" onClick={() => setSelected(null)}>Close</button></header>
        <div className="grid gap-6 p-5 md:grid-cols-2"><div className="space-y-4"><img src={fleetVehicleAsset(selected.truck as TruckPosting)} alt="Proposed shared vehicle" className="h-44 w-full rounded-xl bg-steel/20 object-contain" /><Capacity plan={reviewed} />
          {road.isFetching && <p role="status" className="rounded-xl bg-signal/10 p-3 text-sm">Validating road routes, pickup windows and delivery times…</p>}
          {(road.isError || expired && road.data) && <div role="alert" className="space-y-2 rounded-xl border border-destructive/30 p-3 text-xs"><p>{road.isError ? userFacingError(road.error) : "This road review expired. Refresh the route and review the timings again."}</p><button disabled={sending || road.isFetching} className={button} onClick={() => { setAgreed(false); void road.refetch(); }}>Retry road validation</button></div>}
          {road.data && <><SharedPlanMap plan={road.data.plan} /><div className="space-y-2 rounded-xl bg-signal/10 p-3 text-xs"><strong>Road-validated route · {reviewed.distanceKm} km</strong><p>{reviewed.durationMinutes} min including waiting and 15 minutes handling per stop.</p><p>Maximum extra per shipment: {reviewed.extraKm} km · {reviewed.extraMinutes} min.</p><p>Depart {date(reviewed.departureAt!)} · Finish {date(reviewed.completionAt!)} SAST.</p><p className="text-muted-foreground">Provider travel-time estimates exclude live traffic. Routing and availability are checked again before Dispatch.</p></div></>}
          {authParty?.permissions?.includes("matches.manage") && <div className="space-y-3 border-t border-border pt-4"><h3 className="font-bold">Separate shipment prices</h3>{selected.shipments.map(load => <label key={load.id} className="block text-xs">{load.id} · shipment price (ZAR, VAT included) *<input type="number" min="0.01" max="100000000" step="0.01" value={rates[load.id] ?? ""} onChange={e => setRates({ ...rates, [load.id]: e.target.value })} disabled={sending || !roadReady} className="mt-1 block w-full rounded-xl border border-border bg-background p-2" /></label>)}
            <label className="flex gap-2 text-xs"><input type="checkbox" checked={agreed} disabled={sending || !roadReady} onChange={e => setAgreed(e.target.checked)} className="accent-[var(--signal)]" />I propose these separate prices and this road-validated route to both customers.</label>
            <p className="text-xs text-muted-foreground">Sharing permission is not agreement approval. Each customer must approve their price and these stops before capacity is reserved.</p>
            <button disabled={sending || !roadReady || !agreed || selected.shipments.some(load => !Number.isFinite(Number(rates[load.id])) || Number(rates[load.id]) <= 0 || Number(rates[load.id]) > 100000000)} onClick={() => void propose(selected)} className={button + " w-full"}>{sending ? "Sending proposal…" : "Send for customer approvals"}</button></div>}
        </div><div><h3 className="mb-3 font-bold">Proposed collection & delivery order</h3><ol className="space-y-3">{reviewed.stops.map((stop, i) => <li key={stop.loadId + stop.kind} className="rounded-xl border border-border p-3 text-xs"><strong>{i + 1}. {stop.kind === "PICKUP" ? "Collect" : "Deliver"} · Shipment {selected.shipments.findIndex(load => load.id === stop.loadId) + 1}</strong><p className="mt-2">{stop.place.label}</p><p className="mt-1 text-muted-foreground">{date(stop.arrivalAt)} SAST</p><p className="mt-2">Onboard: {stop.onboardKg.toLocaleString()} kg · {stop.onboardM3} m³</p><p className="text-muted-foreground">Remaining: {stop.remainingKg.toLocaleString()} kg · {stop.remainingM3} m³</p></li>)}</ol></div></div>
      </>}
    </dialog>
  </section>;
}
