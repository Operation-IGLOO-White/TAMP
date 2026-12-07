import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTamp } from "@/context/TampContext";
import { journeyRequest, type SharedJourney } from "@/fns/shared-journeys";
import { computeRoute } from "@/fns/routes";
import { userFacingError } from "@/lib/api-errors";

const field = "min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const actionButton = "min-h-11 rounded-xl border border-border px-3 py-2 text-xs font-bold disabled:opacity-50";
type Operation = "REPORT" | "CANCEL_SHIPMENT" | "CANCEL_JOURNEY" | "RESOLVE" | "VALIDATE_ROUTE";

export function SharedJourneyActions({ job }: { job: SharedJourney }) {
  const { authParty, trucks, refreshDomain } = useTamp();
  const client = useQueryClient();
  const [operation, setOperation] = useState<Operation>("REPORT");
  const [loadId, setLoadId] = useState("");
  const [exceptionId, setExceptionId] = useState("");
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState("DELAY");
  const [repost, setRepost] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [open, setOpen] = useState(false);
  const permissions = authParty?.permissions ?? [];
  const canManage = permissions.includes("dispatch.manage") && (job.isTransporter || job.isAdmin);
  const canCancel = job.canCancel && !job.isDriver && (canManage || permissions.includes("matches.manage"));
  const canReport = permissions.includes("incidents.report") && job.status !== "CANCELLED";
  const canResolve = job.isAdmin && permissions.includes("incidents.manage");
  const issues = job.exceptions ?? [];
  const openIssues = issues.filter(issue => issue.status === "OPEN");
  const eligible = job.allocations.filter(load => load.status !== "CANCELLED");
  const change = () => { setRequestId(crypto.randomUUID()); setConfirmed(false); };
  const choose = (action: Operation, ident = "") => { setOperation(action); setLoadId(action === "CANCEL_SHIPMENT" ? ident : ""); setExceptionId(action === "RESOLVE" ? ident : ""); setReason(""); setRepost(false); change(); setOpen(true); };
  const send = async () => {
    setBusy(true);
    try {
      const routeTokens: string[] = [];
      if (operation === "VALIDATE_ROUTE") {
        let origin = trucks.find(truck => truck.id === job.truck.id)?.currentLocation;
        if (!origin) throw new Error("Open this journey from the transporter's Dispatch workspace to validate the route.");
        for (const stop of job.stops.filter(stop => stop.status === "PENDING")) {
          if (!stop.place) throw new Error("The remaining stop location is unavailable. Refresh this journey.");
          const route = await computeRoute(origin, stop.place);
          if (!route?.routeToken) throw new Error("The road route could not be verified. Please try again.");
          routeTokens.push(route.routeToken); origin = stop.place;
        }
      }
      await journeyRequest(`/${job.id}/exceptions`, { action: operation, revision: job.revision, requestId, reason: reason.trim(), kind: operation === "REPORT" ? kind : null, loadId: loadId || null, exceptionId: exceptionId || null, repost, routeTokens });
      toast.success(operation.startsWith("CANCEL") ? "Cancellation recorded" : operation === "RESOLVE" ? "Issue resolved" : operation === "VALIDATE_ROUTE" ? "Remaining route validated — assign a driver next" : "Issue reported — operations will review it");
      setOpen(false); setReason(""); change();
      await Promise.allSettled([refreshDomain(), client.invalidateQueries({ queryKey: ["shared-journeys"] }), client.invalidateQueries({ queryKey: ["shared-finance"] }), client.invalidateQueries({ queryKey: ["shared-agreements"] })]);
    } catch (error) { toast.error("The change was not saved", { description: userFacingError(error) }); }
    finally { setBusy(false); }
  };
  return <div className="mt-3 space-y-3 border-t border-dashed border-border pt-3">
    {job.routeNeedsReview && <p role="status" className="rounded-xl bg-signal/10 p-3 text-xs">A shipment was removed. Validate the remaining road route, then send a fresh driver offer. Remaining capacity stays reserved.</p>}
    {job.status === "EXCEPTION" && <p role="status" className="rounded-xl bg-warning/10 p-3 text-xs">Journey paused for review. Cargo and vehicle remain assigned. Pickup, delivery and departure actions resume after all open issues are resolved.</p>}
    {issues.length > 0 && <details open={openIssues.length > 0}><summary className="cursor-pointer text-xs font-bold">Issues and resolutions · {openIssues.length} open</summary><ul className="mt-2 space-y-2">{issues.map(issue => <li key={issue.id} className="rounded-xl border border-border p-3 text-xs"><p className="font-bold">{issue.kind.replaceAll("_", " ")} · {issue.status}</p><p className="mt-1 break-words">{issue.reason}</p><p className="mt-1 text-muted-foreground">{new Date(issue.reportedAt).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })} SAST</p>{issue.resolution && <p className="mt-2">Resolution: {issue.resolution}</p>}{canResolve && issue.status === "OPEN" && <button className={`${actionButton} mt-2 bg-signal text-black`} onClick={() => choose("RESOLVE", issue.id)}>Resolve issue</button>}</li>)}</ul></details>}
    <div className="flex flex-wrap gap-2">
      {canReport && <button className={actionButton} onClick={() => choose("REPORT")}>Report an issue</button>}
      {canCancel && eligible.map(load => <button key={load.loadId} className={`${actionButton} text-destructive`} onClick={() => choose("CANCEL_SHIPMENT", load.loadId)}>Cancel shipment · {load.waybillNumber}</button>)}
      {canCancel && canManage && <button className={`${actionButton} text-destructive`} onClick={() => choose("CANCEL_JOURNEY")}>Cancel entire journey</button>}
      {canManage && job.routeNeedsReview && <button className={`${actionButton} bg-signal text-black`} onClick={() => choose("VALIDATE_ROUTE")}>Validate remaining route</button>}
    </div>
    {open && <form onSubmit={e => { e.preventDefault(); void send(); }} className="space-y-3 rounded-xl border border-border bg-background p-3">
      <h3 className="text-sm font-bold">{operation === "REPORT" ? "Report a shared shipment issue" : operation === "RESOLVE" ? "Resolve operational issue" : operation === "VALIDATE_ROUTE" ? "Validate changed route" : operation === "CANCEL_JOURNEY" ? "Cancel all remaining shipments" : "Cancel this shipment"}</h3>
      {operation === "REPORT" && <><label className="block text-xs">Issue type *<select disabled={busy} className={`${field} mt-1`} value={kind} onChange={e => { setKind(e.target.value); change(); }}>{["DELAY", "BREAKDOWN", "FAILED_DELIVERY", "OTHER"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label><label className="block text-xs">Affected shipment<select disabled={busy} className={`${field} mt-1`} value={loadId} onChange={e => { setLoadId(e.target.value); change(); }}><option value="">All shipments visible to me</option>{eligible.map(load => <option key={load.loadId} value={load.loadId}>{load.waybillNumber}</option>)}</select></label></>}
      <label className="block text-xs">{operation === "RESOLVE" ? "Resolution and next steps" : "Reason / notes"} *<textarea disabled={busy} required minLength={3} maxLength={1000} value={reason} onChange={e => { setReason(e.target.value); change(); }} className={`${field} mt-1`} /></label>
      {operation.startsWith("CANCEL") && !job.isTransporter && <label className="flex items-start gap-2 text-xs"><input type="checkbox" disabled={busy} checked={repost} onChange={e => { setRepost(e.target.checked); change(); }} className="accent-yellow-500"/>Return the cancelled shipment to matching instead of closing the load.</label>}
      {operation.startsWith("CANCEL") && job.isTransporter && <p className="text-xs text-muted-foreground">Cancels your commitment and returns the affected load to its customer's matching board. Other shipments remain reserved.</p>}
      {operation === "RESOLVE" && <p className="text-xs text-muted-foreground">Confirm the original vehicle and driver can safely continue. Cargo transfers and replacement vehicles require a separately agreed recovery; this action does not transfer cargo.</p>}
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="accent-yellow-500"/>I have checked the affected shipment and confirm this change.</label>
      <div className="flex flex-wrap gap-2"><button disabled={busy || !confirmed || reason.trim().length < 3} className={`${actionButton} bg-signal text-black`} type="submit">{busy ? "Saving…" : "Confirm change"}</button><button disabled={busy} className={actionButton} type="button" onClick={() => setOpen(false)}>Close</button></div>
    </form>}
  </div>;
}
