import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTamp } from "@/context/TampContext";
import { userFacingError } from "@/lib/api-errors";
import { sharedFinanceRequest, useSharedInvoices, type SharedInvoice, type SettlementAction } from "@/fns/shared-finance";

const money = (amount: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(amount);
const date = (value: string) => new Date(value).toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg" });
const field = "min-h-11 rounded-xl border border-border bg-background px-3 text-sm";
const labels: Record<SettlementAction, string> = { RECORD_PAYMENT: "Record received payment", RELEASE_PAYOUT: "Record transporter payout", VOID: "Void unpaid invoice", HOLD: "Place settlement on hold", RELEASE_HOLD: "Clear settlement hold" };

export function SharedFinance({ mode }: { mode: "owner" | "carrier" | "admin" }) {
  const query = useSharedInvoices();
  const { authParty } = useTamp();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const canManage = mode === "admin" && authParty?.permissions?.includes("finance.manage");
  const groups = useMemo(() => {
    const result = new Map<string, SharedInvoice[]>();
    for (const invoice of query.data ?? []) {
      if (status !== "ALL" && (status === "HOLD" ? !(invoice.holdReason || invoice.exceptionHolds?.length) : invoice.status !== status)) continue;
      if (search && ![invoice.invoiceNumber, invoice.customerName, invoice.supplierName, invoice.loadId, invoice.journeyId].join(" ").toLowerCase().includes(search.toLowerCase())) continue;
      const key = JSON.stringify([invoice.journeyId, invoice.customerId, invoice.supplierId]);
      result.set(key, [...(result.get(key) ?? []), invoice]);
    }
    return [...result.entries()];
  }, [query.data, search, status]);
  if (!authParty?.permissions?.includes("finance.read")) return null;
  const reconcile = async () => {
    setBusy(true);
    try {
      const result = await sharedFinanceRequest<{ created: number }>("/reconcile", {});
      toast.success(result.created ? `${result.created} shipment invoices created` : "All delivered shipments are already invoiced");
      await client.invalidateQueries({ queryKey: ["shared-finance"] });
    } catch (error) { toast.error("Reconciliation could not complete", { description: userFacingError(error) }); }
    finally { setBusy(false); }
  };
  const rows = query.data ?? [];
  const outstanding = rows.filter(i => i.status === "ISSUED").reduce((sum, i) => sum + i.total, 0);
  const pending = rows.filter(i => i.status === "PAID").reduce((sum, i) => sum + (i.carrierPayout ?? i.total), 0);
  return <section id="shared-invoices" className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
    {query.isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-signal" />}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
      <div><h2 className="text-base font-black">Shared-load billing</h2><p className="mt-1 text-xs text-muted-foreground">One invoice per delivered shipment, grouped by shared journey and company.</p></div>
      {canManage && <button disabled={busy} onClick={() => void reconcile()} className={`${field} font-bold disabled:opacity-50`}>Reconcile delivered shipments</button>}
    </div>
    <div className="grid gap-3 p-4 sm:grid-cols-3">
      {[["Awaiting customer payment", money(outstanding)], [mode === "owner" ? "Paid, awaiting settlement" : "Pending transporter payout", money(pending)], ["Settlement holds", String(rows.filter(i => (i.holdReason || i.exceptionHolds?.length) && i.status !== "VOID").length)]].map(([label, value]) => <div key={label} className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 font-mono text-xl font-bold">{value}</p></div>)}
    </div>
    <div className="flex flex-wrap gap-3 border-y border-border p-4">
      <input aria-label="Search shared invoices" placeholder="Search invoice, company or journey" value={search} onChange={e => setSearch(e.target.value)} className={`${field} min-w-0 flex-1`} />
      <select aria-label="Invoice status" value={status} onChange={e => setStatus(e.target.value)} className={field}><option value="ALL">All statuses</option>{["ISSUED", "PAID", "SETTLED", "VOID", "HOLD"].map(s => <option key={s}>{s}</option>)}</select>
    </div>
    {query.isError ? <div role="alert" className="p-4 text-sm text-destructive">{userFacingError(query.error)} <button onClick={() => void query.refetch()} className="underline">Retry</button></div> : !query.isPending && !groups.length ? <p className="p-4 text-sm text-muted-foreground">No shared shipment invoices match this view. Invoices appear after each shipment is delivered.</p> : null}
    <div className="space-y-4 p-4">{groups.map(([key, items]) => <details key={key} className="rounded-xl border border-border">
      <summary className="cursor-pointer space-y-1 p-4"><span className="block font-bold">{items[0]!.customerName} · {items[0]!.supplierName}</span><span className="block break-all font-mono text-[10px] text-muted-foreground">{items[0]!.journeyId}</span><span className="block text-sm">{items.length} shipment invoice{items.length === 1 ? "" : "s"} · {money(items.filter(i => i.status !== "VOID").reduce((sum, i) => sum + i.total, 0))} incl. VAT</span></summary>
      <div className="space-y-4 border-t border-border p-3">{items.map(invoice => <InvoiceCard key={invoice.id} invoice={invoice} canManage={Boolean(canManage)} />)}</div>
    </details>)}</div>
  </section>;
}

function InvoiceCard({ invoice, canManage }: { invoice: SharedInvoice; canManage: boolean }) {
  const client = useQueryClient();
  const [operation, setOperation] = useState<SettlementAction>("RECORD_PAYMENT");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const change = () => { setRequestId(crypto.randomUUID()); setConfirmed(false); };
  const allowed: SettlementAction[] = [];
  if (invoice.status === "ISSUED") allowed.push("RECORD_PAYMENT", "VOID");
  if (invoice.status === "PAID" && !invoice.holdReason && !invoice.exceptionHolds?.length) allowed.push("RELEASE_PAYOUT");
  if (["ISSUED", "PAID"].includes(invoice.status)) allowed.push(invoice.holdReason ? "RELEASE_HOLD" : "HOLD");
  const selected = allowed.includes(operation) ? operation : allowed[0];
  const perform = async () => {
    if (!selected || !confirmed) return;
    setBusy(true);
    try {
      await sharedFinanceRequest(`/${invoice.id}/action`, { action: selected, reference: reference.trim(), note: note.trim() || null, requestId });
      toast.success("Invoice record updated"); setReference(""); setNote(""); change();
      await client.invalidateQueries({ queryKey: ["shared-finance"] });
    } catch (error) { toast.error("Invoice was not updated", { description: userFacingError(error) }); }
    finally { setBusy(false); }
  };
  return <article className="overflow-hidden rounded-xl border border-border bg-background">
    <div className="flex flex-wrap justify-between gap-2 border-b border-dashed border-border p-4"><div><h3 className="text-xl font-black italic">SHIPMENT INVOICE</h3><p className="mt-1 break-all font-mono text-xs">{invoice.invoiceNumber}</p></div><span className="self-start rounded-lg bg-signal/15 px-3 py-1 text-xs font-bold">{invoice.status}</span></div>
    <div className="space-y-3 p-4 text-sm"><p className="break-words">{invoice.origin} → {invoice.destination}</p><p className="break-all font-mono text-[10px] text-muted-foreground">Shipment {invoice.loadId} · Waybill {invoice.waybillNumber}</p><p className="text-xs text-muted-foreground">Issued {date(invoice.issuedAt)} · Due {date(invoice.dueAt)} · Delivery proof recorded</p>
      <dl className="grid grid-cols-2 gap-2"><dt>Freight subtotal</dt><dd className="text-right font-mono">{money(invoice.subtotal)}</dd><dt>VAT (15%)</dt><dd className="text-right font-mono">{money(invoice.vatAmount)}</dd><dt className="font-bold">Total</dt><dd className="text-right font-mono font-bold">{money(invoice.total)}</dd>{invoice.platformFee !== undefined && <><dt>Platform fee</dt><dd className="text-right font-mono">{money(invoice.platformFee)}</dd><dt>Transporter payout</dt><dd className="text-right font-mono">{money(invoice.carrierPayout ?? 0)}</dd></>}</dl>
      {!!invoice.exceptionHolds?.length && <p role="status" className="rounded-lg bg-warning/10 p-3 text-xs">Payout blocked: {invoice.exceptionHolds.length} unresolved shipment issue(s). Operations must resolve them; clearing a manual finance hold cannot override this.</p>}
      {invoice.holdReason && <p role="status" className="rounded-lg bg-warning/10 p-3 text-xs">Settlement on hold: {invoice.holdReason}</p>}
      <details><summary className="cursor-pointer text-xs font-bold text-signal">Payment and settlement history</summary><ol className="mt-2 space-y-2 text-xs">{invoice.events.map((event, index) => <li key={index}>{event.action.replaceAll("_", " ")} · {date(event.at)}{event.reference && <span> · {event.reference}</span>}{event.note && <p className="text-muted-foreground">{event.note}</p>}</li>)}</ol></details>
      {canManage && allowed.length > 0 && <div className="space-y-3 border-t border-dashed border-border pt-3"><p className="text-xs text-muted-foreground">Record payments made outside TAMP. These actions do not transfer money.</p><select disabled={busy} aria-label="Settlement action" value={selected} onChange={e => { setOperation(e.target.value as SettlementAction); change(); }} className={`${field} w-full`}>{allowed.map(action => <option key={action} value={action}>{labels[action]}</option>)}</select>
        <input disabled={busy} aria-label="Payment or reconciliation reference" placeholder="Payment / reconciliation reference *" maxLength={120} value={reference} onChange={e => { setReference(e.target.value); change(); }} className={`${field} w-full`} />
        <textarea disabled={busy} aria-label="Settlement note" placeholder={selected === "HOLD" ? "Reason for hold *" : "Reconciliation note (optional)"} maxLength={2000} value={note} onChange={e => { setNote(e.target.value); change(); }} className={`${field} w-full p-3`} />
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="accent-yellow-500" />I have checked this shipment and confirm this finance record.</label>
        <button disabled={busy || !confirmed || reference.trim().length < 3 || (selected === "HOLD" && !note.trim())} onClick={() => void perform()} className="min-h-11 rounded-xl bg-signal px-4 text-sm font-bold text-black disabled:opacity-50">{busy ? "Saving…" : selected ? labels[selected] : "Update invoice"}</button>
      </div>}
    </div>
  </article>;
}
