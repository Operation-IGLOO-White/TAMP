import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { marketApi, type Invoice, type Quote } from "@/lib/market-quotes";

type Ledger = Invoice & {
  ref: string;
  booking: string;
  driver: string;
  driverId: string;
  registration: string;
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
            {v.held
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
        paid
          ? ["RELEASE_PAYOUT", "Record completed payout"]
          : ["RECORD_PAYMENT", "Confirm payment received"],
        ["HOLD", "Place on hold"],
        ...(v.reported && !paid ? [["REJECT_REPORT", "Reject reported reference"]] : []),
      ];
  const [action, setAction] = useState(options[0]![0]!);
  const transfer = action === "RECORD_PAYMENT" || action === "RELEASE_PAYOUT";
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
      {v.status !== "SETTLED" && (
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
                  Verify the completed {paid ? "driver payout" : "incoming payment"} against your
                  bank statement first. This records the transfer only.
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
              <Reconcile key={i.ref + i.events.length} invoice={i} />
            ))}
        </>
      )}
    </section>
  );
}
