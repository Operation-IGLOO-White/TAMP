import { steps, labels, stamp } from "@/lib/market-trip";
import { useRef, useState, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import type { Booking, Quote } from "@/lib/market-quotes";

const heading = "text-[10px] uppercase tracking-widest font-black";
const section = "space-y-3 border-t border-dashed border-paper-foreground/25 px-5 py-4";
const money = (cents: number) =>
  (cents / 100).toLocaleString("en-ZA", { style: "currency", currency: "ZAR" });

export function MarketWaybill({ quote, job }: { quote: Quote; job: Booking }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const s = quote.search;
  const offer = quote.offers.find((o) => o.state === "AGREED");
  const stage = (key: string) => labels[steps.indexOf(key)] ?? "Cancelled";
  const cargo = [
    s.weightKg != null && s.weightKg + " kg",
    s.volumeM3 != null && s.volumeM3 + " m³",
    s.assistance && "Loading help",
    s.covered && "Covered vehicle",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <button
        type="button"
        className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-bold hover:border-signal"
        onClick={() => setOpen(true)}
      >
        View waybill
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            onClose={() => setOpen(false)}
            aria-label="Market waybill"
            className="market-waybill m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-y-auto overscroll-contain rounded-xl bg-paper text-paper-foreground shadow-2xl backdrop:bg-black/60"
          >
            <div className="sticky top-0 flex items-center justify-between bg-zinc-950 px-5 py-3 text-sm font-bold text-white print:hidden">
              <button type="button" onClick={() => dialog.current?.close()}>
                Close
              </button>
              <button
                type="button"
                className="rounded-lg bg-signal px-3 py-2 text-black"
                onClick={() => window.print()}
              >
                Print waybill
              </button>
            </div>
            <article className="text-sm [overflow-wrap:anywhere]">
              <header className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <img
                      src="/tamp-logo-transparent.webp"
                      alt="TAMP"
                      className="mb-2 h-7 w-auto object-contain"
                    />
                    <h2 className="text-2xl font-extrabold italic tracking-tighter">WAYBILL</h2>
                  </div>
                  <strong className="rounded-md bg-signal/20 px-2 py-1 text-xs uppercase">
                    {stage(job.stage)}
                  </strong>
                </div>
                <p className="font-mono text-xs">{job.id}</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className={heading}>Customer</p>
                    <strong>{job.customer || "Guest"}</strong>
                  </div>
                  <div>
                    <p className={heading}>Assigned driver</p>
                    <strong>{job.name}</strong>
                    <p className="text-xs">
                      {[offer?.vehicle.category.replaceAll("_", " "), job.registration]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>
              </header>
              <section className={section}>
                <h3 className={heading}>Consignment details</h3>
                <p>
                  <strong>Pickup</strong>
                  <br />
                  {quote.pickup}
                  <br />
                  <span className="text-xs">
                    {s.pickup ? stamp(s.pickup) : "As soon as possible"}
                  </span>
                </p>
                <p>
                  <strong>Delivery</strong>
                  <br />
                  {quote.delivery}
                </p>
                {cargo && <p>{cargo}</p>}
                {quote.notes && <p className="whitespace-pre-wrap">{quote.notes}</p>}
              </section>
              <section className={section}>
                <h3 className={heading}>Trip timeline</h3>
                <ol className="space-y-2 text-xs">
                  {job.events.map((e) => (
                    <li key={e.stage} className="flex flex-wrap justify-between gap-1">
                      <strong>{stage(e.stage)}</strong>
                      <time dateTime={e.at}>{stamp(e.at)}</time>
                    </li>
                  ))}
                </ol>
                {job.stage === "DELIVERED" && (
                  <p className="font-bold">Delivery confirmed by customer code</p>
                )}
                {job.cancellation && (
                  <p>
                    Cancelled by {job.cancellation.by} · {job.cancellation.reason}
                  </p>
                )}
              </section>
              <footer className={section + " bg-signal/15"}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={heading}>Agreed price</span>
                  <strong className="font-mono text-xl">{money(job.price)}</strong>
                </div>
                {job.invoice && <p className="font-mono text-xs">Invoice {job.invoice.id}</p>}
                {job.invoice?.refunded != null && (
                  <p>Refund recorded · {money(job.invoice.refunded)}</p>
                )}
              </footer>
            </article>
          </dialog>,
          document.body,
        )}
    </>
  );
}
