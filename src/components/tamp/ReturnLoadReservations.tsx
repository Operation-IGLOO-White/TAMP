import { useReturnReservations } from "@/lib/use-return-reservations";
import { ReturnLoadReview, ReturnVehicle } from "./ReturnLoadReview";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link } from "@/lib/nav";
import { useTamp } from "@/context/TampContext";
import { formatMoney } from "@/lib/tamp-data";
import {
  proposeReturnReservation,
  respondReturnReservation,
  type ReturnLoadRecommendation,
  type ReturnReservation,
} from "@/fns/return-loads";

const date = (s: string) =>
  new Intl.DateTimeFormat("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Johannesburg",
    hour12: true,
  }).format(new Date(s));
const labels = {
  REQUESTED: "Awaiting freight owner",
  RESERVED: "Confirmed upcoming job",
  NEEDS_REVIEW: "Needs a fresh review",
  CANCELLED: "Cancelled",
  ACTIVATED: "Moved to Dispatch",
};

export function RequestReturnLoad({ item }: { item: ReturnLoadRecommendation }) {
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => proposeReturnReservation(item),
    onSuccess: () => {
      toast.success("Return-load request sent", {
        description: "The freight owner must approve. Your current trip continues unchanged.",
      });
      setOpen(false);
      client.invalidateQueries({ queryKey: ["return-reservations"] });
      client.invalidateQueries({ queryKey: ["return-loads"] });
    },
    onError: (error) => toast.error("Request was not sent", { description: error.message }),
  });
  return (
    <div className="mt-4 border-t pt-3">
      <button
        type="button"
        className="rounded-lg bg-signal px-4 py-2 text-sm font-bold text-signal-foreground"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        Review return-load request
      </button>
      {open && (
        <ReturnLoadReview
          item={item}
          title="Review return-load request"
          onClose={() => setOpen(false)}
        >
          <p className="rounded-xl border border-signal/20 bg-signal/10 p-3 text-sm">
            This is a conditional reservation after your current trip. Distance and arrival times
            are estimates. The freight owner must approve the rate and terms before a future slot is
            held.
          </p>
          {mutation.isError && (
            <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">
              {mutation.error.message}
            </p>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1 accent-yellow-500"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            I approve the displayed truck, route, pickup window and rate, subject to completing the
            current trip and passing the final availability check.
          </label>
          <button
            type="button"
            disabled={!agreed || mutation.isPending || !item.rate}
            onClick={() => mutation.mutate()}
            className="rounded-lg bg-signal px-4 py-2 font-bold text-signal-foreground disabled:opacity-50"
          >
            {mutation.isPending ? "Sending…" : "Send request to freight owner"}
          </button>
        </ReturnLoadReview>
      )}
    </div>
  );
}

export function ReturnLoadReservations({
  ownerMatches = false,
  loadIds,
  search = "",
  statuses,
}: {
  ownerMatches?: boolean;
  loadIds?: string[];
  search?: string;
  statuses?: ReturnReservation["status"][];
}) {
  const { authParty, trucks, parties, refreshDomain } = useTamp();
  const [history, setHistory] = useState(false);
  const query = useReturnReservations();
  const client = useQueryClient();
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["return-reservations"] });
    client.invalidateQueries({ queryKey: ["return-loads"] });
    void refreshDomain();
  };
  if (!authParty?.permissions?.includes("matches.read")) return null;
  const active = query.data?.filter((r) => !["CANCELLED", "ACTIVATED"].includes(r.status)) ?? [];
  const visible = (history ? (query.data ?? []) : active).filter((item) => {
    if (statuses && !statuses.includes(item.status)) return false;
    if (loadIds && !loadIds.includes(item.loadId)) return false;
    if (ownerMatches && (!item.incoming || (loadIds && !loadIds.includes(item.loadId))))
      return false;
    const truck = trucks.find((entry) => entry.id === item.truckId);
    const operator = parties.find((entry) => entry.id === truck?.transporterId);
    return [
      item.registration,
      item.loadId,
      item.planning.origin.label,
      item.planning.destination.label,
      operator?.companyName,
      truck?.make,
      truck?.model,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase());
  });
  if (ownerMatches)
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        {visible.map((item) => (
          <Reservation
            key={item.id}
            item={item}
            canManage={Boolean(authParty.permissions?.includes("matches.manage"))}
            onSaved={refresh}
            ownerMatch
          />
        ))}
      </div>
    );
  return (
    <section id="return-reservations" className="scroll-mt-24 rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <h2 className="font-bold">
            Upcoming jobs & requests{" "}
            <span className="ml-2 rounded-full bg-signal/15 px-2 text-sm">{active.length}</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Separate approvals. Current trips stay unchanged.
          </p>
        </div>
        <button
          type="button"
          className="text-sm font-semibold text-signal"
          onClick={() => setHistory(!history)}
        >
          {history ? "Hide history" : "Show history"}
        </button>
      </div>
      {query.isPending && (
        <div
          role="progressbar"
          aria-label="Loading return reservations"
          className="h-1 animate-pulse bg-signal"
        />
      )}
      {query.isError && (
        <div className="p-4 text-sm" role="alert">
          {query.error.message}{" "}
          <button type="button" className="underline" onClick={() => query.refetch()}>
            Retry
          </button>
        </div>
      )}
      {!query.isPending && !query.isError && visible.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">
          No {history ? "recorded" : "pending"} return-load reservations.
        </p>
      )}
      <div className="divide-y">
        {visible.map((item) => (
          <Reservation
            key={item.id}
            item={item}
            canManage={Boolean(authParty.permissions?.includes("matches.manage"))}
            onSaved={refresh}
          />
        ))}
      </div>
    </section>
  );
}

function Reservation({
  item,
  canManage,
  onSaved,
  ownerMatch = false,
}: {
  item: ReturnReservation;
  canManage: boolean;
  onSaved: () => void;
  ownerMatch?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [replacing, setReplacing] = useState(false);
  const mutation = useMutation({
    mutationFn: (action: "approve" | "cancel") => respondReturnReservation(item, action, reason),
    onSuccess: (result) => {
      toast.success(
        result.status === "RESERVED"
          ? ownerMatch
            ? "Transporter offer approved"
            : "Return load reserved"
          : ownerMatch
            ? "Transporter offer cancelled"
            : "Return-load reservation cancelled",
        replacing
          ? {
              description:
                "Open Engagements to request an eligible replacement. Fresh Freight Owner approval is required.",
              duration: 12000,
              action: {
                label: "Open Engagements",
                onClick: () => {
                  window.location.assign("/transporter/engagements");
                },
              },
            }
          : undefined,
      );
      setOpen(false);
      onSaved();
    },
    onError: (error) => toast.error("Reservation was not updated", { description: error.message }),
  });
  return (
    <article
      data-reservation-id={item.id}
      className={
        ownerMatch
          ? "min-w-0 overflow-hidden rounded-2xl border border-border bg-background shadow-sm"
          : "min-w-0 p-4 sm:p-5"
      }
    >
      {ownerMatch && <ReturnVehicle truckId={item.truckId} />}
      <div className={ownerMatch ? "p-4" : ""}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-bold">{item.registration}</h3>
            <p className="mt-1 text-sm">
              {item.planning.origin.label} <span className="font-bold text-signal">→</span>{" "}
              {item.planning.destination.label}
            </p>
          </div>
          <span className="rounded-full bg-signal/15 px-3 py-1 text-xs font-semibold">
            {ownerMatch
              ? {
                  REQUESTED: "Transporter offer",
                  RESERVED: "Confirmed upcoming job",
                  NEEDS_REVIEW: "Needs review",
                  CANCELLED: "Cancelled",
                  ACTIVATED: "Confirmed",
                }[item.status]
              : labels[item.status]}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm">
          <span>Pickup {date(item.planning.pickupWindow.from)} SAST</span>
          {item.planning.rate && (
            <strong className="font-mono">{formatMoney(item.planning.rate)}</strong>
          )}
        </div>
        {item.status === "RESERVED" && item.confirmedMatchId ? <div className="mt-3 flex items-center gap-3"><Link to={`/owner/loads/${item.loadId}`} className="inline-block rounded-lg bg-signal px-4 py-2.5 text-xs font-black uppercase text-signal-foreground">Open waybill</Link><button type="button" aria-expanded={open} className="text-xs font-bold text-signal" onClick={() => setOpen(!open)}>{open ? "Hide details" : "Show details"}</button></div> : <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="mt-3 rounded-lg bg-signal px-4 py-2.5 text-xs font-black uppercase text-signal-foreground"
        >
          Review route & terms
        </button>}
        {open && (
          <ReturnLoadReview
            item={item.planning}
            title={ownerMatch ? "Review transporter offer" : "Review return-load reservation"}
            onClose={() => setOpen(false)}
          >
            <p className="break-all text-xs text-muted-foreground">
              {ownerMatch
                ? `Offer ${item.id}`
                : `Reservation ${item.id} · Previous trip ${item.parentTripId}`}
            </p>
            <p>
              Truck available after current delivery: {date(item.planning.projection.readyAt)} SAST.
              Estimated empty travel: {item.planning.emptyKm} km, approximately{" "}
              {item.planning.travelMinutes} minutes. Pickup closes{" "}
              {date(item.planning.pickupWindow.to)} SAST.
            </p>
            <p className="text-xs text-muted-foreground">
              {item.liveRoute?.provider && item.liveRoute.provider !== "estimated"
                ? "Current road-route estimate"
                : "Current approximate fallback"}
              : {item.liveRoute?.durationMin ?? item.planning.travelMinutes} minutes to pickup. Not
              traffic-aware. Accepted terms above remain unchanged.
            </p>
            <p className="rounded-lg bg-muted/50 p-3">
              This approval is conditional on the current trip finishing and final compliance and
              availability checks. No future trip is started automatically.
            </p>
            {!ownerMatch && item.notificationDeliveries && (
              <details className="rounded-lg border p-3">
                <summary className="cursor-pointer font-semibold">
                  Notification delivery (in-app inbox)
                </summary>
                <ul className="mt-2 space-y-2 text-xs text-muted-foreground">
                  {Object.entries(item.notificationDeliveries).flatMap(([event, organisations]) =>
                    Object.entries(organisations).map(([org, receipt]) => (
                      <li key={`${event}:${org}`}>
                        {org === item.supplierId ? "Transporter" : "Freight Owner"} ·{" "}
                        {event === "PICKUP_RISK"
                          ? "Pickup risk"
                          : (event.split(":")[0] ?? event).replaceAll("_", " ")}{" "}
                        ·{" "}
                        {receipt.status === "STORED"
                          ? `Stored for ${receipt.recipientCount} recipient(s)`
                          : "No eligible recipients"}{" "}
                        · {date(receipt.at)} SAST
                      </li>
                    )),
                  )}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">
                  Stored means saved to the inbox, not read. Email and push delivery are not
                  included.
                </p>
              </details>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-bold">Offer history</summary>
              <ol className="mt-3 space-y-2 text-sm">
                {item.history.map((event, index) => (
                  <li key={index}>
                    <p>
                      {ownerMatch
                        ? event.detail
                            .replaceAll("conditional return load", "transport offer")
                            .replaceAll("return-load reservation", "vehicle reservation")
                        : event.detail}
                    </p>
                    <span className="text-xs text-muted-foreground">{date(event.at)} SAST</span>
                  </li>
                ))}
              </ol>
            </details>
            {mutation.isError && (
              <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">
                {mutation.error.message}
              </p>
            )}
            {canManage && item.incoming && item.status === "REQUESTED" && (
              <>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-1 accent-yellow-500"
                  />
                  {ownerMatch
                    ? "I approve this vehicle, route, rate and pickup window, subject to completion of its current delivery and final availability checks."
                    : "I approve this truck, route, rate and pickup window as a conditional return-load reservation."}
                </label>
                <button
                  type="button"
                  disabled={!agreed || mutation.isPending}
                  onClick={() => mutation.mutate("approve")}
                  className="rounded-lg bg-signal px-4 py-2 font-bold text-signal-foreground disabled:opacity-50"
                >
                  {ownerMatch ? "Approve offer" : "Approve future reservation"}
                </button>
              </>
            )}
          </ReturnLoadReview>
        )}
        {item.status === "ACTIVATED" && (
          <Link
            to={item.incoming ? `/owner/loads/${item.loadId}` : "/transporter/dispatch"}
            className="mt-3 inline-block rounded-lg bg-signal px-4 py-2 text-sm font-bold text-signal-foreground"
          >
            {item.incoming ? "View shipment" : "Open Dispatch"}
          </Link>
        )}
        {canManage && ["REQUESTED", "RESERVED", "NEEDS_REVIEW"].includes(item.status) && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setCancelling(!cancelling)}
              className="text-sm font-semibold text-destructive"
            >
              {ownerMatch ? "Cancel offer" : "Cancel reservation"}
            </button>
            {!item.incoming && (
              <button
                type="button"
                onClick={() => {
                  setReplacing(true);
                  setCancelling(true);
                }}
                className="ml-4 text-sm font-semibold text-signal"
              >
                Arrange replacement
              </button>
            )}
            {replacing && (
              <p className="mt-2 rounded-lg bg-signal/10 p-3 text-sm">
                Cancel this reservation with a reason, then open Engagements to select an eligible
                replacement. The load slot is released on cancellation. The replacement needs a new
                request and Freight Owner approval; no truck is substituted automatically.
              </p>
            )}
            {replacing && mutation.isSuccess && (
              <Link
                to="/transporter/engagements"
                className="mt-2 inline-block rounded-lg bg-signal px-4 py-2 text-sm font-bold text-signal-foreground"
              >
                Find a replacement in Engagements
              </Link>
            )}
            {cancelling && (
              <form
                className="mt-2 flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  mutation.mutate("cancel");
                }}
              >
                <label className="flex-1 text-xs">
                  Reason *
                  <input
                    required
                    minLength={3}
                    maxLength={1000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mt-1 w-full rounded-lg border bg-background p-2 text-sm"
                  />
                </label>
                <button
                  disabled={mutation.isPending || reason.trim().length < 3}
                  type="submit"
                  className="self-end rounded-lg border px-3 py-2 text-sm text-destructive disabled:opacity-50"
                >
                  Confirm cancellation
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
