import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { marketApi, type MarketIssue, type Invoice, type Quote } from "@/lib/market-quotes";

type Ledger = Invoice & {
  ref: string;
  booking: string;
  driver: string;
  driverId: string;
  registration: string;
  case?: MarketIssue;
  hold?: string;
  net: number;
  fee: number;
  events: { action: string; at: string; reference?: string; actor?: string; amount?: number }[];
};
const money = (n: number) =>
  (n / 100).toLocaleString("en-ZA", { style: "currency", currency: "ZAR" });
const date = (s: string) =>
  new Date(s).toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium" });
const input = "block w-full mt-1 rounded-lg border border-border bg-background p-3 text-base";
const button =
  "rounded-xl bg-signal px-4 py-3 text-sm font-bold text-signal-foreground disabled:opacity-60";
const box = "space-y-3 rounded-xl border border-border bg-graphite p-4 text-sm";
const label = (s: string) => s.replaceAll("_", " ").toLowerCase();

export function MarketBill({
  invoice: v,
  token,
  refId,
  refresh,
}: {
  invoice: Invoice;
  token: string | undefined;
  refId: string;
  refresh: () => Promise<unknown>;
}) {
  const [busy, lock] = useState(false);
  const [error, setError] = useState("");
  async function report(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const reference = new FormData(e.currentTarget).get("reference");
    lock(true);
    setError("");
    try {
      await marketApi("requests/" + refId + "/payment", { reference }, token);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await refresh();
      lock(false);
    }
  }
  return (
    <section className={box}>
      <div className="flex flex-wrap justify-between gap-2 font-bold">
        <h3>{token ? (v.paidAt ? "Payment receipt" : "Payment due") : "Driver settlement"}</h3>
        <span>{money(v.total)}</span>
      </div>
      <p className="font-mono text-xs">{v.id}</p>
      <p>
        Issued {date(v.issuedAt)} · {v.paidAt ? "Paid " + date(v.paidAt) : "Due " + date(v.dueAt)}
      </p>
      {token ? (
        <>
          {v.status === "ISSUED" &&
            (v.reported ? (
              <p role="status">
                Payment reported · {v.reported}. Awaiting bank verification. Please don’t pay again.
              </p>
            ) : (
              <>
                {v.rejected && (
                  <p className="text-danger">
                    Finance could not match the transfer. Check your reference before resubmitting.
                  </p>
                )}
                {v.instructions ? (
                  <>
                    <p className="whitespace-pre-line">{v.instructions}</p>
                    <p>
                      Use the invoice number above as your EFT reference. After payment, enter your
                      bank transaction reference below.
                    </p>
                    <form className="space-y-2" onSubmit={report}>
                      <label>
                        Bank transaction reference
                        <input
                          name="reference"
                          required
                          minLength={3}
                          maxLength={80}
                          className={input}
                        />
                      </label>
                      <button disabled={busy} className={button}>
                        {busy ? "Submitting…" : "Report payment"}
                      </button>
                    </form>
                  </>
                ) : (
                  <p>Bank instructions are unavailable. Contact TAMP support before paying.</p>
                )}
              </>
            ))}
        </>
      ) : (
        <>
          <p>Platform commission · {money(v.fee ?? 0)}</p>
          <p className="font-bold">Net earnings · {money(v.net ?? 0)}</p>
          <p>
            {v.status === "REFUNDED"
              ? "Fully refunded"
              : v.held
                ? "Settlement on hold"
                : v.paidOutAt
                  ? "Payout recorded " + date(v.paidOutAt)
                  : v.paidAt
                    ? "Awaiting driver payout"
                    : "Awaiting payment confirmation"}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

export function MarketTotals({ rows }: { rows: Quote[] }) {
  const invoices = rows.flatMap((q) => (q.booking?.invoice ? [q.booking.invoice] : []));
  const sum = (list: Invoice[], key: "total" | "fee" | "net") =>
    money(list.reduce((n, i) => n + (i[key] ?? 0), 0));
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        ["Invoiced", sum(invoices, "total")],
        ["Commission", sum(invoices, "fee")],
        [
          "Net outstanding",
          sum(
            invoices.filter((i) => !i.paidOutAt),
            "net",
          ),
        ],
        [
          "Paid out",
          sum(
            invoices.filter((i) => i.paidOutAt),
            "net",
          ),
        ],
      ].map(([title, amount]) => (
        <div key={title} className="app-surface p-4">
          <p className="text-xs font-bold">{title}</p>
          <p className="mt-1 font-mono text-lg font-bold">{amount}</p>
        </div>
      ))}
    </div>
  );
}

function Reconcile({ invoice: v }: { invoice: Ledger }) {
  const [busy, lock] = useState(false);
  const [error, setError] = useState("");
  const client = useQueryClient();
  const paid = v.status === "PAID";
  const options = v.hold
    ? [["RELEASE_HOLD", "Remove hold"]]
    : [
        ...(v.case?.status === "REFUND_PENDING"
          ? [["RECORD_REFUND", "Record completed refund"]]
          : !paid
            ? [["RECORD_PAYMENT", "Confirm payment received"]]
            : v.case?.status === "OPEN"
              ? []
              : [["RELEASE_PAYOUT", "Record completed payout"]]),
        ["HOLD", "Place on hold"],
        ...(v.reported && !paid ? [["REJECT_REPORT", "Reject reported reference"]] : []),
      ];
  const [action, setAction] = useState(options[0]![0]!);
  const transfer =
    action === "RECORD_REFUND" || action === "RECORD_PAYMENT" || action === "RELEASE_PAYOUT";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    lock(true);
    setError("");
    try {
      await marketApi("finance/" + v.ref, {
        action,
        reference: form.get("reference"),
        version: v.events.length,
        amount: transfer ? Math.round(Number(form.get("amount")) * 100) : 0,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await client.invalidateQueries({ queryKey: ["market-finance"] });
      await client.invalidateQueries({ queryKey: ["market-cases"] });
      lock(false);
    }
  }
  return (
    <details className={box}>
      <summary className="cursor-pointer font-bold">
        {v.driver} · {v.registration} · {money(v.total)} ·{" "}
        {v.hold ? "On hold" : v.reported && !v.paidAt ? "Payment reported" : label(v.status)}
      </summary>
      <p className="break-all text-xs">
        {v.id} · {v.booking} · {v.driverId}
      </p>
      <p>
        Due {date(v.dueAt)} · Commission {money(v.fee)} · Driver payout {money(v.net)}
      </p>
      {v.reported && <p>Customer reference · {v.reported}</p>}
      {v.hold && <p className="text-danger">Hold · {v.hold}</p>}
      {v.events.map((event, i) => (
        <p className="text-xs capitalize" key={i}>
          {date(event.at)} · {label(event.action)} {event.amount ? money(event.amount) : ""}{" "}
          <span className="normal-case">
            {event.reference} {event.actor}
          </span>
        </p>
      ))}
      {v.case?.status === "OPEN" && <p>Payout blocked during review.</p>}
      {v.case?.status === "REFUND_PENDING" && <p>Approved refund · {money(v.case.amount!)}</p>}
      {v.refunded != null && <p>Refunded · {money(v.refunded)}</p>}
      {v.status !== "REFUNDED" && v.status !== "SETTLED" && (
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <label>
              Settlement action
              <select className={input} value={action} onChange={(e) => setAction(e.target.value)}>
                {options.map(([key, title]) => (
                  <option key={key} value={key}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            {transfer && (
              <>
                <p>
                  Verify the completed{" "}
                  {action === "RECORD_REFUND"
                    ? "customer refund"
                    : paid
                      ? "driver payout"
                      : "incoming payment"}{" "}
                  against your bank statement first. This records the transfer only.
                </p>
                <label>
                  Verified amount (R)
                  <input
                    required
                    type="number"
                    step=".01"
                    min="0"
                    name="amount"
                    className={input}
                  />
                </label>
              </>
            )}
            <label>
              {transfer ? "Unique bank reference" : "Reason"}
              <input
                key={action}
                required
                name="reference"
                minLength={3}
                maxLength={80}
                className={input}
              />
            </label>
            <button className={button}>{busy ? "Recording…" : "Save record"}</button>
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
          </fieldset>
        </form>
      )}
    </details>
  );
}
export function MarketFinance() {
  const ledger = useQuery({
    queryKey: ["market-finance"],
    queryFn: () => marketApi<Ledger[]>("finance"),
    refetchInterval: 30000,
    retry: false,
  });
  const [filter, setFilter] = useState("");
  const invoices = ledger.data ?? [];
  return (
    <section className="space-y-3">
      <CaseQueue />
      <h2 className="text-base font-black">Market payments and driver settlements</h2>
      {ledger.isError ? (
        <p role="alert">{ledger.error.message}</p>
      ) : ledger.isLoading ? (
        <p>Loading invoices…</p>
      ) : !invoices.length ? (
        <p className="text-sm">No Market invoices yet.</p>
      ) : (
        <>
          <input
            type="search"
            className={input}
            placeholder="Search invoice, booking, reference or driver"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {invoices
            .filter((i) =>
              [i.id, i.booking, i.driver, i.registration, i.reported]
                .join(" ")
                .toLowerCase()
                .includes(filter.toLowerCase()),
            )
            .map((i) => (
              <Reconcile key={i.ref + i.events.length + i.case?.status} invoice={i} />
            ))}
        </>
      )}
    </section>
  );
}

type Review = {
  ref: string;
  booking: string;
  driver: string;
  stage: string;
  case: MarketIssue;
  invoice: Invoice | null;
};
function CaseQueue() {
  const client = useQueryClient();
  const cases = useQuery({
    queryKey: ["market-cases"],
    queryFn: () => marketApi<Review[]>("cases"),
    refetchInterval: 30000,
  });
  async function refresh() {
    await Promise.all(
      ["market-finance", "market-cases"].map((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }
  if (cases.isError) return <p role="alert">{cases.error.message}</p>;
  return (
    <section className="space-y-3">
      <h2 className="font-bold">Open booking issues · {cases.data?.length ?? "…"}</h2>
      {cases.data?.map((row) => (
        <IssuePanel
          key={row.case.id}
          review={row}
          issue={row.case}
          refId={row.ref}
          refresh={refresh}
        />
      ))}
    </section>
  );
}

export function IssuePanel({
  issue,
  token,
  refId,
  refresh,
  review,
}: {
  issue: MarketIssue | undefined;
  token?: string | undefined;
  refId: string;
  refresh: () => Promise<unknown>;
  review?: Review;
}) {
  const [busy, lock] = useState(false);
  const [error, setError] = useState("");
  const [refund, setRefund] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    lock(true);
    setError("");
    const data = new FormData(e.currentTarget);
    try {
      if (review)
        await marketApi("cases/" + refId, {
          id: review.case.id,
          note: data.get("message"),
          amount: refund ? Math.round(Number(data.get("amount")) * 100) : 0,
        });
      else await marketApi("requests/" + refId + "/case", { reason: data.get("message") }, token);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const form = (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="space-y-3 py-2">
        <label>
          {review
            ? "Resolution shared with both parties"
            : "Describe the issue for the other party and TAMP"}
          <textarea className={input} name="message" minLength={3} maxLength={600} required />
        </label>
        {review &&
          (review.invoice?.status === "PAID" ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={refund}
                  onChange={(e) => setRefund(e.target.checked)}
                />{" "}
                Approve a refund up to {money(review.invoice.total)}
              </label>
              {refund && (
                <label>
                  Refund amount (R)
                  <input
                    type="number"
                    step=".01"
                    required
                    min=".01"
                    max={review.invoice.total / 100}
                    name="amount"
                    className={input}
                  />
                  Record the bank transfer separately after payment.
                </label>
              )}
            </>
          ) : (
            <p>Refunds require verified payment before driver payout.</p>
          ))}
        {!review && (
          <p>
            One report per booking. Leave out bank details. Reporting pauses any pending payout and
            keeps the trip active.
          </p>
        )}
        <button className={button}>
          {busy
            ? "Saving…"
            : review
              ? refund
                ? "Approve refund"
                : "Resolve without refund"
              : "Submit issue"}
        </button>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </form>
  );
  if (!issue)
    return (
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Report a booking issue</summary>
        {form}
      </details>
    );
  return (
    <section className={box}>
      {review && (
        <p>
          {review.driver} · {review.booking} · {label(review.stage)}
        </p>
      )}
      <h3 className="font-bold">
        Booking issue · {label(issue.status)} {issue.amount ? money(issue.amount) : ""}
      </h3>
      <p className="break-words">
        {issue.by} · {date(issue.at)} · {issue.reason}
      </p>
      {issue.note && <p className="break-words">TAMP · {issue.note}</p>}
      {review && form}
    </section>
  );
}
