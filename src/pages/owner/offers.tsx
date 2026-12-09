import { useReturnReservations } from "@/lib/use-return-reservations";
import { ReturnLoadReservations } from "@/components/tamp/ReturnLoadReservations";
import { useContractLoads } from "@/components/tamp/contracts/contract-loads";
import { ContractFilter } from "@/components/tamp/contracts/ContractFilter";
import { LoadPlanningTabs } from "@/components/tamp/LoadPlanningTabs";
import { useId, useMemo, useState, type ReactNode } from "react";
import { CalendarClock, ChevronDown, CheckSquare, Eye, MapPin, PackageOpen, Search, ShieldCheck, Star, Truck, XCircle } from "lucide-react";
import { AppShell, PageHeader } from "@/components/tamp/AppShell";
import { BatchEngagementDialog, type BatchEngagementCandidate } from "@/components/tamp/BatchEngagementDialog";
import { MatchReviewDialog } from "@/components/tamp/MatchReviewDialog";
import { useTamp } from "@/context/TampContext";
import { hasPermission } from "@/lib/access";
import { fleetVehicleAsset } from "@/lib/fleet-assets";
import { maskRegistration } from "@/lib/tamp-mask";
import { Link } from "@/lib/nav";
import type { Load, Match, Party, TruckPosting } from "@/types/domain";

type Candidate = {
  load: Load;
  truck: TruckPosting;
  operator: Party;
  driver?: Party;
  score: number;
  breakdown: Match["breakdown"];
  match?: Match;
  kind: "REQUEST" | "SUGGESTION";
};
type FleetCarrierPlan = {
  operator: Party;
  candidates: Candidate[];
  allocation: number;
  eligibleCount: number;
  averageScore: number;
  coveragePct: number;
  rank: number | null;
};
type FleetLoadPlan = { load: Load; carriers: FleetCarrierPlan[]; covered: number; required: number };
export default function OwnerOffers() {
  const { loads: allLoads, trucks, parties, matches, authParty, acceptMatch, acceptRequest, rejectMatch } = useTamp();
  const loads = useContractLoads(allLoads);
  const reservations = useReturnReservations();
  const incomingOffers = reservations.data?.filter((item) => item.incoming && ["REQUESTED", "RESERVED", "NEEDS_REVIEW"].includes(item.status) && loads.some((load) => load.id === item.loadId)) ?? [];
  const pendingIncoming = incomingOffers.filter((item) => ["REQUESTED", "NEEDS_REVIEW"].includes(item.status)).length;
  const canManage = hasPermission(authParty, "matches.manage");
  const [query, setQuery] = useState("");
  const [review, setReview] = useState<Candidate | null>(null);
  const [batchReview, setBatchReview] = useState<{ load: Load; candidates: BatchEngagementCandidate[] } | null>(null);
  const postedLoads = useMemo(() => loads.filter((load) => (load.status === "POSTED" || load.status === "MATCHED") && matches.filter(match => match.loadId === load.id && match.status === "CONFIRMED").length < (load.trucksRequired ?? 1)), [loads, matches]);

  const candidates = useMemo(() => {
    const result = new Map<string, Candidate>();
    for (const match of matches.filter((item) => item.status === "OFFERED" || item.status === "SUGGESTED" || item.status === "ACCEPTED" || item.status === "CONFIRMED")) {
      const load = postedLoads.find((item) => item.id === match.loadId);
      const truck = trucks.find((item) => item.id === match.truckPostingId);
      const operator = parties.find((item) => item.id === truck?.transporterId);
      const driver = parties.find((item) => item.id === truck?.driverId);
      if (load && truck && operator) result.set(`${load.id}:${truck.id}`, { load, truck, operator, ...(driver ? { driver } : {}), score: match.score, breakdown: match.breakdown, match, kind: match.initiatedBy === "TRANSPORTER" ? "REQUEST" : "SUGGESTION" });
    }
    return [...result.values()].filter((candidate) => !reservations.data?.some((item) => item.incoming && ["REQUESTED", "RESERVED", "NEEDS_REVIEW"].includes(item.status) && item.loadId === candidate.load.id && item.truckId === candidate.truck.id)).sort((a, b) => b.score - a.score);
  }, [matches, postedLoads, trucks, parties, reservations.data]);

  const visible = candidates.filter((item) => [item.load.reference, item.load.origin.label, item.load.destination.label, item.truck.registration, item.truck.make, item.truck.model, item.operator.companyName].filter(Boolean).join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const priorityRequests = visible.filter(isPriorityRequest);
  const otherCandidates = visible.filter((item) => !isPriorityRequest(item));
  const fleetPlans = buildFleetPlans(otherCandidates);
  const singleTruckCandidates = otherCandidates.filter((item) => (item.load.trucksRequired ?? 1) === 1);
  const pendingCandidates = candidates.filter((item) => item.match?.status === "OFFERED" || item.match?.status === "SUGGESTED");
  const awaitingTransporterCount = candidates.filter((item) => item.match?.status === "ACCEPTED").length;
  const requestCount = pendingCandidates.filter((item) => item.kind === "REQUEST").length;
  const suggestionCount = pendingCandidates.length - requestCount;

  return <AppShell>
    <PageHeader title="Matches & Offers" />
    <div className="space-y-5 p-4 sm:p-6">
      <ContractFilter loads={allLoads} />
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Summary label="Pending opportunities" value={pendingCandidates.length + pendingIncoming} icon={Truck} />
        <Summary label="Transporter offers" value={requestCount + pendingIncoming} icon={PackageOpen} accent={requestCount + pendingIncoming > 0} />
        <Summary label="System suggestions" value={suggestionCount} icon={Star} />
        <Summary label="Awaiting transporter" value={awaitingTransporterCount} icon={ShieldCheck} accent={awaitingTransporterCount > 0} />
      </section>
      {incomingOffers.some(item => item.status === "RESERVED") && <section className="app-surface p-4">
        <h2 className="font-bold">Confirmed upcoming waybills</h2><p className="mt-1 text-xs text-muted-foreground">Approved work has left offers. Collection follows the truck’s current delivery.</p>
        <div className="mt-3 space-y-2">{incomingOffers.filter(item => item.status === "RESERVED").map(item => <Link key={item.id} to={`/owner/loads/${item.loadId}`} className="flex flex-wrap justify-between gap-2 rounded-xl border border-border p-3 text-sm"><span>{item.registration} · {item.planning.origin.label} → {item.planning.destination.label}</span><span className="font-bold text-signal">Open waybill</span></Link>)}</div>
      </section>}
      <section className="app-surface overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-black">Matches and allocations</h2><p className="mt-1 text-xs text-muted-foreground">Review pending matches and monitor accepted trucks awaiting confirmation from their transporter.</p></div>
          <label className="relative w-full sm:max-w-sm"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search load, truck or transporter" className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none focus:border-signal" /></label>
        </div>
        {visible.length === 0 && incomingOffers.length === 0 ? (
          <div className="p-16 text-center"><Truck className="mx-auto size-9 text-muted-foreground" /><p className="mt-3 text-sm font-bold">No pending matches or offers</p><p className="mt-1 text-xs text-muted-foreground">New eligible trucks and transporter requests will appear here.</p></div>
        ) : (
          <div className="space-y-5 p-4">
            {(priorityRequests.length > 0 || incomingOffers.some((item) => ["REQUESTED", "NEEDS_REVIEW"].includes(item.status))) && <CollapsibleMatches title="Transporter requests" description="Needs your review · direct requests appear before system suggestions." count={priorityRequests.length + incomingOffers.filter((item) => ["REQUESTED", "NEEDS_REVIEW"].includes(item.status)).length} priority>
              <ReturnLoadReservations ownerMatches statuses={["REQUESTED", "NEEDS_REVIEW"]} loadIds={loads.map((load) => load.id)} search={query} />
              {priorityRequests.length > 0 && <div className="grid gap-4 lg:grid-cols-2">{priorityRequests.map((candidate) => <OfferCard key={`${candidate.load.id}:${candidate.truck.id}`} candidate={candidate} canManage={canManage} onReview={() => setReview(candidate)} />)}</div>}
            </CollapsibleMatches>}
            {fleetPlans.length > 0 && <CollapsibleMatches title="Fleet matches and allocations" description="Expand a shipment to review its carriers and selected trucks." count={fleetPlans.length}>
              {fleetPlans.map((plan) => <FleetPlanCard key={plan.load.id} plan={plan} canManage={canManage} onReview={setReview} onReject={(candidate) => rejectMatch(candidate.load.id, candidate.truck.id)} onBatchReview={(candidates) => setBatchReview({ load: plan.load, candidates: candidates.map(toBatchCandidate) })} />)}
            </CollapsibleMatches>}
            {singleTruckCandidates.length > 0 && <CollapsibleMatches title="System suggestions and selected trucks" description="Recommended capacity and existing selections." count={singleTruckCandidates.length}>
              <div className="grid gap-4 lg:grid-cols-2">{singleTruckCandidates.map((candidate) => <OfferCard key={`${candidate.load.id}:${candidate.truck.id}`} candidate={candidate} canManage={canManage} onReview={() => setReview(candidate)} />)}</div>
            </CollapsibleMatches>}
          </div>
        )}
      </section>
      <LoadPlanningTabs />
    </div>
    {review && <MatchReviewDialog load={review.load} truck={review.truck} actionLabel={review.kind === "REQUEST" ? "Approve offer" : "Accept match"} onClose={() => setReview(null)} onConfirm={(proof) => review.kind === "REQUEST" ? acceptRequest(review.load.id, review.truck.id, proof) : acceptMatch(review.load.id, review.truck.id, proof)} />}
    {batchReview && <BatchEngagementDialog load={batchReview.load} candidates={batchReview.candidates} onClose={() => setBatchReview(null)} onReviewCandidate={(candidate) => { const full = candidates.find((item) => item.load.id === batchReview.load.id && item.truck.id === candidate.truck.id); if (full) { setBatchReview(null); setReview(full); } }} onConfirm={(candidate, proof) => candidate.kind === "REQUEST" ? acceptRequest(batchReview.load.id, candidate.truck.id, proof) : acceptMatch(batchReview.load.id, candidate.truck.id, proof)} />}
  </AppShell>;
}

function isPriorityRequest(candidate: Candidate) {
  return candidate.kind === "REQUEST" && !["ACCEPTED", "CONFIRMED"].includes(candidate.match?.status ?? "");
}

function CollapsibleMatches({ title, description, count, priority = false, children }: { title: string; description: string; count: number; priority?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(priority);
  const id = useId();
  return <section className={`overflow-hidden rounded-xl border ${priority ? "border-signal/50 bg-signal/5" : "border-border bg-background"}`}>
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)} className="flex w-full items-center justify-between gap-4 p-4 text-left hover:bg-muted/30">
      <span><span className="flex flex-wrap items-center gap-2 font-black">{title}<span className={`rounded-full px-2 py-0.5 text-xs ${priority ? "bg-signal text-signal-foreground" : "bg-muted text-muted-foreground"}`}>{count}</span>{priority && <span className="text-[10px] font-bold uppercase text-signal">Needs your review</span>}</span><span className="mt-1 block text-xs text-muted-foreground">{description}</span></span>
      <span className="flex shrink-0 items-center gap-2 text-xs font-bold text-signal">{open ? "Hide details" : "Show details"}<ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} /></span>
    </button>
    <div id={id} hidden={!open} className="space-y-4 border-t border-border p-3 sm:p-4">{children}</div>
  </section>;
}

function OfferCard({ candidate, canManage, onReview }: { candidate: Candidate; canManage: boolean; onReview: () => void }) {
  const { load, truck, operator, kind } = candidate;
  const accepted = candidate.match?.status === "ACCEPTED";
  const image = fleetVehicleAsset(truck);
  return <article className="overflow-hidden rounded-2xl border border-border bg-background shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
    <div className="relative h-44 overflow-hidden bg-gradient-to-br from-white via-[#f7f7f4] to-[#ecebe5]"><img decoding="async" loading="lazy" src={image} onError={(event) => { event.currentTarget.src = "/fleet/tamp-heavy-truck.webp"; }} alt={`${truck.bodyType.toLowerCase()} ${truck.registration}`} className="h-full w-full object-contain p-3 pt-7 drop-shadow-[0_12px_12px_rgba(0,0,0,.16)]" /><span className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-wide ${kind === "REQUEST" ? "bg-signal text-signal-foreground" : "bg-background/90 text-foreground shadow"}`}>{isPriorityRequest(candidate) ? "Needs your review · Transporter request" : kind === "REQUEST" ? "Transporter offer" : "Recommended match"}</span><span className="absolute right-3 top-3 rounded-xl bg-background/90 px-3 py-2 font-mono text-xl font-black text-signal shadow">{candidate.score.toFixed(1)}<small className="text-[9px] text-muted-foreground">/100</small></span></div>
    <div className="space-y-4 p-4">
      <div><div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{operator.companyName}</p><h3 className="mt-1 text-lg font-black">{truck.make || truck.model ? `${truck.year ?? ""} ${truck.make ?? ""} ${truck.model ?? ""}`.trim() : truck.bodyType.replaceAll("_", " ")}</h3><p className="font-mono text-xs text-muted-foreground">{maskRegistration(truck.registration)}</p><div className="mt-2 flex flex-wrap gap-2 text-[10px] font-semibold text-muted-foreground"><RatingLabel label="Company" value={operator.ratingAvg} count={operator.ratingCount} />{candidate.driver && <RatingLabel label={candidate.driver.contactName} value={candidate.driver.ratingAvg} count={candidate.driver.ratingCount} />}</div></div><span className="inline-flex items-center gap-1 rounded-lg bg-positive/10 px-2 py-1 text-[9px] font-bold uppercase text-positive"><ShieldCheck className="size-3" /> {truck.vehicleVerification === "VERIFIED" ? "Verified" : "Eligible"}</span></div></div>
      <div className="grid grid-cols-2 gap-2 text-xs"><Detail label="Body type" value={truck.bodyType.replaceAll("_", " ")} /><Detail label="Payload" value={`${(truck.payloadCapacityKg / 1000).toFixed(1)} t`} /><Detail label="Available" value={new Date(truck.availableFrom).toLocaleDateString("en-ZA")} icon={CalendarClock} /><Detail label="Current location" value={truck.currentLocation.label} icon={MapPin} /></div>
      <div className="rounded-xl border border-border bg-steel/20 p-3"><p className="font-mono text-[10px] text-muted-foreground">{load.reference}</p><p className="mt-1 line-clamp-2 text-xs font-bold uppercase">{load.origin.label} → {load.destination.label}</p><p className="mt-1 text-[10px] text-muted-foreground">{(load.weightKg / 1000).toFixed(1)} t · {load.cargoType.replaceAll("_", " ")} · pickup {new Date(load.pickupWindow.from).toLocaleString("en-ZA", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p></div>
      <div className="flex gap-2">{accepted ? <div className="flex-1 rounded-lg bg-positive/10 px-4 py-2.5 text-center text-xs font-black uppercase text-positive">Selected · awaiting transporter</div> : canManage && <button onClick={onReview} className="flex-1 rounded-lg bg-signal px-4 py-2.5 text-xs font-black uppercase text-signal-foreground hover:brightness-105">Review route & terms</button>}<Link to="/owner/loads/$loadId" params={{ loadId: load.id }} className="inline-flex items-center justify-center rounded-lg border border-border px-4 py-2.5 text-xs font-bold uppercase hover:bg-steel/30">Load details</Link></div>
    </div>
  </article>;
}

function buildFleetPlans(candidates: Candidate[]): FleetLoadPlan[] {
  const byLoad = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    if ((candidate.load.trucksRequired ?? 1) <= 1) continue;
    byLoad.set(candidate.load.id, [...(byLoad.get(candidate.load.id) ?? []), candidate]);
  }
  return [...byLoad.values()].map((items) => {
    const load = items[0]!.load;
    const required = load.trucksRequired ?? 1;
    const byOperator = new Map<string, Candidate[]>();
    for (const item of items)
      byOperator.set(item.operator.id, [...(byOperator.get(item.operator.id) ?? []), item]);
    const groups = [...byOperator.values()]
      .map((group) => {
        const candidatesForOperator = [...group].sort(
          (a, b) =>
            Number(["ACCEPTED", "CONFIRMED"].includes(b.match?.status ?? "")) -
              Number(["ACCEPTED", "CONFIRMED"].includes(a.match?.status ?? "")) ||
            Number(b.match?.selectedForFleetPlan ?? false) -
              Number(a.match?.selectedForFleetPlan ?? false) || b.score - a.score,
        );
        const first = candidatesForOperator[0]!;
        return {
          operator: first.operator,
          candidates: candidatesForOperator,
          eligibleCount: first.match?.operatorEligibleCount ?? candidatesForOperator.length,
          averageScore:
            first.match?.operatorAverageScore ??
            candidatesForOperator.reduce((total, item) => total + item.score, 0) /
              candidatesForOperator.length,
          coveragePct:
            first.match?.operatorCoveragePct ??
            Math.min(100, (candidatesForOperator.length / required) * 100),
          allocation: first.match?.recommendedAllocation ?? 0,
          rank: first.match?.fleetPlanRank ?? null,
        } satisfies FleetCarrierPlan;
      })
      .sort(
        (a, b) =>
          (a.rank ?? 9999) - (b.rank ?? 9999) ||
          b.eligibleCount - a.eligibleCount ||
          b.averageScore - a.averageScore ||
          (b.operator.ratingAvg ?? 0) - (a.operator.ratingAvg ?? 0),
      );
    // Legacy matches do not carry fleet metadata. Build the same greedy plan
    // client-side until the next server refresh enriches those records.
    let remaining = required;
    let fallbackRank = 0;
    for (const group of groups) {
      if (group.allocation > 0 || remaining <= 0) {
        remaining = Math.max(0, remaining - group.allocation);
        continue;
      }
      fallbackRank += 1;
      group.rank = fallbackRank;
      group.allocation = Math.min(remaining, group.eligibleCount);
      remaining -= group.allocation;
    }
    const visibleGroups = groups.filter((group) => group.allocation > 0 || group.candidates.some((candidate) => ["ACCEPTED", "CONFIRMED"].includes(candidate.match?.status ?? "")));
    return {
      load,
      carriers: visibleGroups,
      covered: required - remaining,
      required,
    };
  });
}

function FleetPlanCard({ plan, canManage, onReview, onReject, onBatchReview }: { plan: FleetLoadPlan; canManage: boolean; onReview: (candidate: Candidate) => void; onReject: (candidate: Candidate) => void; onBatchReview: (candidates: Candidate[]) => void }) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const complete = plan.covered >= plan.required;
  const selected = plan.carriers.flatMap((carrier) => carrier.candidates).filter((candidate) => ["ACCEPTED", "CONFIRMED"].includes(candidate.match?.status ?? "")).length;
  const selectable = plan.carriers.flatMap((carrier) => carrier.candidates).filter((candidate) => !["ACCEPTED", "CONFIRMED"].includes(candidate.match?.status ?? ""));
  const recommendedIds = new Set(plan.carriers.flatMap((carrier) => carrier.candidates.slice(0, carrier.allocation).map((candidate) => candidate.truck.id)));
  const slotsRemaining = Math.max(0, plan.required - selected);
  const [checked, setChecked] = useState<string[]>(() => selectable.filter((candidate) => recommendedIds.has(candidate.truck.id)).slice(0, slotsRemaining).map((candidate) => candidate.truck.id));
  const checkedCandidates = selectable.filter((candidate) => checked.includes(candidate.truck.id)).slice(0, slotsRemaining);
  const toggle = (truckId: string) => setChecked((current) => current.includes(truckId) ? current.filter((id) => id !== truckId) : current.length < slotsRemaining ? [...current, truckId] : current);
  return <article className="overflow-hidden rounded-2xl border border-border bg-background shadow-sm">
    <div className="flex flex-col gap-3 border-b border-border bg-steel/15 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-signal px-2.5 py-1 text-[9px] font-black uppercase text-signal-foreground">Fleet requirement</span><span className="font-mono text-[10px] text-muted-foreground">{plan.load.reference}</span></div><h3 className="mt-2 text-sm font-black uppercase">{plan.load.origin.label} → {plan.load.destination.label}</h3><p className="mt-1 text-[11px] text-muted-foreground">{plan.load.requiredBodyTypes.join(" / ").replaceAll("_", " ")} · {(plan.load.weightKg / 1000).toFixed(1)} t · pickup {new Date(plan.load.pickupWindow.from).toLocaleString("en-ZA", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p></div>
      <div className={`min-w-40 rounded-xl border p-3 text-right ${selected >= plan.required ? "border-positive/30 bg-positive/10" : "border-signal/40 bg-signal/10"}`}><div className="font-mono text-2xl font-black">{selected} / {plan.required}</div><div className="text-[9px] font-bold uppercase text-muted-foreground">Trucks selected</div><div className="mt-1 text-[9px] text-muted-foreground">{complete ? `${plan.covered} recommended and available` : `${plan.covered} currently available`}</div></div>
    </div>
    <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} aria-controls={detailId} className="flex min-h-10 w-full items-center justify-between px-4 py-2 text-xs font-bold text-signal"><span>{expanded ? "Hide details" : "Show details"}</span><ChevronDown className={`size-4 ${expanded ? "rotate-180" : ""}`} /></button>
    <div id={detailId} hidden={!expanded}>
    {canManage && slotsRemaining > 1 && <div className="flex flex-col gap-3 border-b border-border bg-signal/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-black">Batch engagement</p><p className="mt-0.5 text-[10px] text-muted-foreground">Unchecked trucks stay available as recommendations. Use Reject to remove a truck and request the next eligible recommendation.</p></div><button type="button" onClick={() => onBatchReview(checkedCandidates)} disabled={checkedCandidates.length === 0} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-signal px-4 text-xs font-black uppercase text-signal-foreground hover:brightness-105 disabled:opacity-40"><CheckSquare className="size-4" /> Review {checkedCandidates.length} selected</button></div>}
    <div className="divide-y divide-border">
      {plan.carriers.map((carrier) => {
        const accepted = carrier.candidates.filter((candidate) => ["ACCEPTED", "CONFIRMED"].includes(candidate.match?.status ?? ""));
        const recommended = [
          ...accepted,
          ...carrier.candidates
            .filter((candidate) => !["ACCEPTED", "CONFIRMED"].includes(candidate.match?.status ?? ""))
            .slice(0, Math.max(0, carrier.allocation - accepted.length)),
        ];
        return <div key={carrier.operator.id} className={`p-4 ${carrier.allocation ? "" : "opacity-65"}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-signal/15 font-mono text-xs font-black text-signal">{carrier.rank ?? "–"}</span><div><div className="text-sm font-black">{carrier.operator.companyName}</div><div className="mt-0.5 flex flex-wrap gap-2 text-[10px] text-muted-foreground"><RatingLabel label="Company" value={carrier.operator.ratingAvg} count={carrier.operator.ratingCount} /><span>{carrier.averageScore.toFixed(1)} average match score</span></div></div></div></div><div className="sm:text-right"><div className="font-mono text-lg font-black text-signal">{carrier.allocation} recommended</div><div className="text-[10px] text-muted-foreground">{carrier.eligibleCount} eligible · {carrier.coveragePct.toFixed(0)}% of requirement</div></div></div>
          {recommended.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{recommended.map((candidate) => <FleetCandidateTile key={candidate.truck.id} candidate={candidate} checked={checked.includes(candidate.truck.id)} canManage={canManage} batchMode={slotsRemaining > 1} onToggle={() => toggle(candidate.truck.id)} onReview={() => onReview(candidate)} onReject={() => onReject(candidate)} />)}</div>}
        </div>;
      })}
    </div>
    </div>
  </article>;
}

function FleetCandidateTile({ candidate, checked, canManage, batchMode, onToggle, onReview, onReject }: { candidate: Candidate; checked: boolean; canManage: boolean; batchMode: boolean; onToggle: () => void; onReview: () => void; onReject: () => void }) {
  const selected = ["ACCEPTED", "CONFIRMED"].includes(candidate.match?.status ?? "");
  const confirmed = candidate.match?.status === "CONFIRMED";
  return <div role={!selected ? "button" : undefined} tabIndex={!selected ? 0 : undefined} onClick={() => !selected && onReview()} onKeyDown={(event) => { if (!selected && (event.key === "Enter" || event.key === " ")) onReview(); }} className={`relative flex cursor-pointer items-center gap-2 rounded-xl border p-2 transition hover:border-signal ${selected ? "border-positive/40 bg-positive/10" : checked ? "border-signal bg-signal/10" : "border-border bg-steel/15"}`}>
    {canManage && !selected && batchMode && <label onClick={(event) => event.stopPropagation()} className="absolute right-2 top-2 grid size-6 cursor-pointer place-items-center rounded-md border border-border bg-background shadow"><input type="checkbox" checked={checked} onChange={onToggle} className="accent-[#f2b400]" aria-label={`Select ${candidate.truck.registration} for batch engagement`} /></label>}
    <div className="size-16 shrink-0 overflow-hidden rounded-lg bg-white"><img decoding="async" loading="lazy" src={fleetVehicleAsset(candidate.truck)} alt={`${candidate.truck.bodyType} ${candidate.truck.registration}`} className="h-full w-full object-contain p-1" /></div>
    <div className="min-w-0 flex-1 pr-5"><div className="truncate font-mono text-xs font-black">{maskRegistration(candidate.truck.registration)}</div><div className="truncate text-[10px] text-muted-foreground">{candidate.truck.bodyType.replaceAll("_", " ")} · {candidate.score.toFixed(1)}/100</div>{candidate.driver && <div className="mt-1 truncate text-[9px] text-muted-foreground">Driver: {candidate.driver.contactName}{candidate.driver.ratingAvg != null ? ` · ★ ${candidate.driver.ratingAvg}` : " · New"}</div>} {!selected && <div className="mt-2 flex gap-2"><span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-signal"><Eye className="size-3" /> Review</span>{canManage && <button type="button" onClick={(event) => { event.stopPropagation(); onReject(); }} className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-danger"><XCircle className="size-3" /> Reject</button>}</div>}</div>
    {selected && <span className="rounded-lg bg-positive/15 px-2 py-2 text-[9px] font-black uppercase text-positive">{confirmed ? "Transporter confirmed" : "Awaiting transporter"}</span>}
  </div>;
}

function toBatchCandidate(candidate: Candidate): BatchEngagementCandidate {
  return { truck: candidate.truck, operator: candidate.operator, score: candidate.score, kind: candidate.kind };
}

function RatingLabel({ label, value, count }: { label: string; value: number | null; count: number }) {
  return <span className="inline-flex items-center gap-1"><Star className={`size-3 ${value != null ? "fill-signal text-signal" : "text-muted-foreground"}`} />{label}: {value != null ? `${value.toFixed(1)} (${count})` : "New"}</span>;
}

function Detail({ label, value, icon: Icon }: { label: string; value: string; icon?: typeof MapPin }) { return <div className="min-w-0 rounded-lg border border-border p-2.5"><p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-muted-foreground">{Icon && <Icon className="size-3" />}{label}</p><p className="mt-1 truncate font-semibold" title={value}>{value}</p></div>; }
function Summary({ label, value, icon: Icon, accent = false }: { label: string; value: number; icon: typeof Truck; accent?: boolean }) { return <div className={`app-surface flex items-center gap-3 p-4 ${accent ? "border-signal/50" : ""}`}><span className={`grid size-10 place-items-center rounded-xl ${accent ? "bg-signal text-signal-foreground" : "bg-steel text-muted-foreground"}`}><Icon className="size-5" /></span><div><p className="font-mono text-2xl font-black">{value}</p><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p></div></div>; }
