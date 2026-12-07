import type { FreightContract, ContractTerms } from "@/fns/freight-contracts";
import { ArrowRight } from "lucide-react";
import { days, label, money, dateLabel } from "./contract-format";
export function ContractTermsView({
  contract: c,
}: {
  contract: ContractTerms & Partial<FreightContract>;
}) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)]">
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="border-b border-dashed border-border p-5 sm:p-6">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-muted-foreground">
            Freight agreement · Planning draft
          </p>
          <h2 className="mt-3 text-2xl font-black italic tracking-tight">CONTRACT BRIEF</h2>
          <p className="mt-2 break-words font-semibold">{c.title}</p>
          {c.id && (
            <p className="mt-2 break-all font-mono text-[10px] text-muted-foreground">{c.id}</p>
          )}
        </div>
        <dl className="space-y-4 p-5 text-sm sm:p-6">
          <div>
            <dt className="text-xs text-muted-foreground">Freight Owner</dt>
            <dd className="mt-1 font-semibold">{c.companyName ?? "Your organisation"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Agreement period</dt>
            <dd className="mt-1">
              {dateLabel(c.startsOn)} – {dateLabel(c.endsOn)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Weekly commitment across the fleet</dt>
            <dd className="mt-1 font-semibold">
              {c.loadsPerWeek} loads / week · {c.requiredVehicles} vehicles required
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Driver requirement</dt>
            <dd className="mt-1 font-semibold">
              {c.driversPerTruck ?? 1} {(c.driversPerTruck ?? 1) === 1 ? "driver" : "drivers"} per
              truck · {c.requiredVehicles * (c.driversPerTruck ?? 1)} drivers in total
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Service days · SAST</dt>
            <dd className="mt-1">
              {[...c.weekdays]
                .sort()
                .map((d) => days[d])
                .join(", ")}{" "}
              · {c.pickupTime}
            </dd>
          </div>
        </dl>
        <div className="border-y border-signal/20 bg-signal/10 p-5 sm:p-6">
          <p className="text-[10px] font-bold uppercase tracking-wider">Proposed contract rate</p>
          <p className="mt-2 text-2xl font-bold">{money(c.rateAmount)}</p>
          <p className="mt-1 text-xs">
            Per {c.rateBasis === "PER_TON" ? "metric tonne" : "load"} ·{" "}
            {c.vat === "incl" ? "Including" : "Excluding"} VAT
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <h3 className="text-xs font-bold uppercase">Payment terms</h3>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">{c.paymentTerms}</p>
        </div>
      </section>
      <div className="space-y-5">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Contract lane
          </h3>
          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <div>
              <p className="text-[10px] font-bold uppercase text-signal">Collection origin</p>
              <p className="mt-2 break-words font-semibold">{c.origin.label}</p>
            </div>
            <ArrowRight className="size-6 text-signal max-sm:rotate-90" />
            <div>
              <p className="text-[10px] font-bold uppercase text-signal">Delivery destination</p>
              <p className="mt-2 break-words font-semibold">{c.destination.label}</p>
            </div>
          </div>
        </section>
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Cargo & fleet requirements
          </h3>
          <p className="mt-4 text-lg font-bold">{label(c.cargoType)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {c.bodyTypes.map((body) => (
              <span key={body} className="rounded-lg bg-muted px-3 py-2 text-xs font-semibold">
                {label(body)}
              </span>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            {c.instructions || "No additional site instructions."}
          </p>
        </section>
        <div className="rounded-xl border border-signal/30 bg-signal/5 p-4 text-xs leading-relaxed">
          This is a private planning agreement. Saving it does not reserve vehicles, create loads or
          record either party’s acceptance. Transporter allocation and scheduling will be added in
          the next stage.
        </div>
      </div>
    </div>
  );
}
