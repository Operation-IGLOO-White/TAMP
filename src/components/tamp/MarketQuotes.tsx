import { marketLinkStorageKey, readSavedMarketLink } from "@/lib/market-guest-link";
import { MarketJob } from "./MarketJob";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { marketApi, type Listing, type Quote } from "@/lib/market-quotes";

const btn =
  "rounded-xl px-4 py-3 font-bold text-sm bg-signal text-signal-foreground disabled:opacity-50";
const field =
  "block mt-1 w-full rounded-lg border border-border p-3 text-base font-normal bg-background";
const rand = (n: number) => n.toLocaleString("en-ZA", { style: "currency", currency: "ZAR" });
const date = (s: string) =>
  new Date(s).toLocaleString("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
    timeZone: "Africa/Johannesburg",
  }) + " SAST";
const cents = (v: FormDataEntryValue | null) => Math.round(Number(v) * 100);

export function RequestPrice({
  vehicles,
  move,
  photos,
  referral,
}: {
  vehicles: Listing[];
  move: object;
  photos: File[];
  referral?: string | null;
}) {
  const navigate = useNavigate();
  const [code, setCode] = useState<string | null>(null);
  const [digits, setDigits] = useState("");
  const otp = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (code !== null) otp.current?.focus();
  }, [code]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [custom, setCustom] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (code === null) {
        const reply = await marketApi<{ devCode?: string }>("sendcode", {
          email: fields.get("email"),
        });
        setCode(reply.devCode ?? "");
      } else {
        const form = new FormData();
        form.append(
          "payload",
          JSON.stringify({
            ...move,
            referral: referral || null,
            name: fields.get("name"),
            email: fields.get("email"),
            mobile: fields.get("mobile"),
            code: fields.get("code"),
            price: custom ? cents(fields.get("price")) : null,
            listings: vehicles.map((v) => v.listing),
          }),
        );
        photos.forEach((file) => form.append("photos", file));
        const { link } = await marketApi<{ link: string }>("requests", form);
        navigate("/market#quote=" + link);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="app-surface p-5 text-sm">
      <fieldset className="min-w-0 space-y-4" disabled={busy}>
        <h2 className="text-xl font-bold">Make an offer</h2>
        {vehicles.map((v) => (
          <div className="flex flex-wrap justify-between gap-2" key={v.listing}>
            <span>
              {v.provider} · {v.category.replaceAll("_", " ")}
            </span>
            <b>{rand(v.estimateZar)}</b>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {["Use estimated price", "Offer my own price"].map((name, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={custom === !!i}
              onClick={() => setCustom(!!i)}
              className="rounded-lg border border-border p-3 font-bold aria-pressed:border-signal aria-pressed:bg-signal/10"
            >
              {name}
            </button>
          ))}
        </div>
        {custom && (
          <label className="block font-bold">
            Your price for the whole move (R)
            <input
              className={field}
              type="number"
              name="price"
              min="0.01"
              max="10000000"
              step="0.01"
              inputMode="decimal"
              required
            />
          </label>
        )}
        <p>
          Each selected driver can accept {custom ? "your price" : "their estimate"}, counter or
          decline. The first acceptance books that driver and closes other offers. Payment is due
          after delivery.
        </p>
        <div className="grid gap-3 font-bold sm:grid-cols-3">
          <label>
            Your name
            <input className={field} name="name" autoComplete="name" required maxLength={100} />
          </label>
          <label>
            Email address
            <input
              className={field}
              name="email"
              type="email"
              autoComplete="email"
              readOnly={code !== null}
              required
            />
          </label>
          <label>
            Mobile (optional)
            <input className={field} name="mobile" type="tel" maxLength={25} />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Sending shares the route, cargo details, notes and {photos.length} photos with selected
          drivers. Your email stays private.
        </p>
        {code !== null && (
          <div>
            <label>
              Enter the six-digit code sent to your email
              <span className="relative mt-2 flex w-fit max-w-full gap-1.5 sm:gap-2">
                {Array.from({ length: 6 }, (_, index) => (
                  <span
                    key={index}
                    aria-hidden="true"
                    className={`grid size-10 place-items-center rounded-lg border bg-background font-mono text-lg font-bold sm:size-12 ${index === digits.length ? "border-signal" : "border-border"}`}
                  >
                    {digits[index] ?? ""}
                  </span>
                ))}
                <input
                  ref={otp}
                  className="absolute inset-0 h-full w-full cursor-text opacity-0"
                  name="code"
                  pattern="[0-9]{6}"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={digits}
                  onChange={(event) => setDigits(event.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </span>
            </label>
            {code && <p>Development code {code}</p>}
            <button
              className="mt-2 underline"
              type="button"
              onClick={() => {
                setCode(null);
                setDigits("");
              }}
            >
              Change email or resend code
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <button className={btn}>
          {busy ? "Sending…" : code === null ? "Verify email" : "Send offer"}
        </button>
      </fieldset>
    </form>
  );
}

function Offer({
  refId,
  offer,
  token,
  refresh,
}: {
  refId: string;
  offer: Quote["offers"][number];
  token?: string | undefined;
  refresh: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counter, setCounter] = useState(false);
  const { vehicle, history, state, expires } = offer;
  const last = history[history.length - 1];
  if (!last) return null;
  const mine = state === (token ? "CUSTOMER" : "TRANSPORTER");
  async function decide(action: string, form?: FormData) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await marketApi(
        "requests/" + refId,
        {
          listing: vehicle.listing,
          version: history.length,
          action,
          ...(form ? { price: cents(form.get("amount")), hours: Number(form.get("hours")) } : {}),
        },
        token,
      );
      setCounter(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-foreground">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-bold">
          {vehicle.provider} · {vehicle.registration || vehicle.category.replaceAll("_", " ")}
        </h3>
        <strong className="rounded-full bg-signal/15 px-3 py-1 text-xs">
          {mine
            ? "Your turn"
            : state === "AGREED"
              ? "Price agreed"
              : state === "CUSTOMER"
                ? "Waiting for customer"
                : state === "TRANSPORTER"
                  ? "Waiting for driver"
                  : state.toLowerCase()}
        </strong>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-signal/15 px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide">Current offer</span>
        <p className="font-mono text-2xl font-bold">{rand(last.price / 100)}</p>
      </div>
      {offer.split && (
        <p className="text-sm">
          Commission {Number((offer.split.rate * 100).toFixed(3))}% · {rand(offer.split.fee / 100)}{" "}
          · <strong>You earn {rand(offer.split.net / 100)}</strong>
        </p>
      )}
      <p>Original estimate · {rand(vehicle.estimateZar)}</p>
      <details>
        <summary className="cursor-pointer font-semibold">Price history</summary>
        {history.map((h, i) => (
          <p key={i} className="mt-2 text-xs">
            {h.by === "CUSTOMER" ? "Customer" : "Driver"} · {rand(h.price / 100)} · {date(h.at)}
          </p>
        ))}
      </details>
      {state === "AGREED" && (
        <p className="rounded-xl bg-success/10 p-3">
          Price agreed. Payment is handled after delivery.
        </p>
      )}
      {["CUSTOMER", "TRANSPORTER"].includes(state) && (
        <p className="text-xs">Expires {date(expires)}</p>
      )}
      {mine && (
        <fieldset disabled={busy} className="min-w-0 space-y-3 disabled:opacity-60">
          <p className="text-xs">
            Accepting books this driver and vehicle at the displayed price and closes competing
            offers.
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => decide("accept")} className={btn}>
              Accept price
            </button>
            <button
              className="rounded-xl border border-border px-4 py-3 font-bold"
              onClick={() => setCounter(!counter)}
            >
              Counteroffer
            </button>
            <button className="px-3 text-danger" onClick={() => decide("decline")}>
              Decline
            </button>
          </div>
          {counter && (
            <form
              className="grid items-end gap-3 sm:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                void decide("counter", new FormData(e.currentTarget));
              }}
            >
              <label>
                New price (R)
                <input
                  required
                  className={field}
                  name="amount"
                  type="number"
                  min=".01"
                  max="10000000"
                  step="0.01"
                />
              </label>
              <label>
                Valid for (until pickup at latest)
                <select name="hours" className={field}>
                  {[1, 3, 6, 12, 24].map((n) => (
                    <option value={n} key={n}>
                      {n} h
                    </option>
                  ))}
                </select>
              </label>
              <button className={btn}>Send counteroffer</button>
            </form>
          )}
        </fieldset>
      )}
      {error && (
        <p className="text-danger" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function QuotePanel({
  quote,
  token,
  refresh,
}: {
  quote: Quote;
  token?: string | undefined;
  refresh: () => Promise<unknown>;
}) {
  const s = quote.search;
  const photos = useQuery({
    queryKey: ["market-photos", quote.id],
    queryFn: () => marketApi<Quote>("requests/" + quote.id),
    enabled: false,
  });
  const attachments = (
    <>
      {!token && !photos.data && (
        <button className="underline" onClick={() => photos.refetch()} disabled={photos.isFetching}>
          View cargo photos
        </button>
      )}
      {photos.isError && <p>Unable to load photos.</p>}
      {(quote.photos ?? photos.data?.photos)?.length === 0 && <p>No photos supplied</p>}
      <div className="flex flex-wrap gap-2">
        {(quote.photos ?? photos.data?.photos)?.map((photo, i) => (
          <img
            key={i}
            alt={"Cargo " + (i + 1)}
            src={"data:image/jpeg;base64," + photo}
            className="max-h-56 rounded-xl"
          />
        ))}
      </div>
    </>
  );
  return (
    <article className="overflow-hidden rounded-xl border border-border bg-paper text-paper-foreground shadow-sm [overflow-wrap:anywhere]">
      <header className="space-y-2 border-b border-dashed border-paper-foreground/25 p-5">
        {!quote.booking && <p className="font-mono text-xs text-muted-foreground">{quote.id}</p>}
        <h2 className="text-base font-bold">
          {quote.pickup} → {quote.delivery}
        </h2>
        <p>
          {s.pickup ? date(s.pickup) : "As soon as possible"}
          {s.weightKg ? " · " + s.weightKg + " kg" : ""}
          {s.volumeM3 ? " · " + s.volumeM3 + " m³" : ""}
          {s.assistance ? " · Loading help" : ""}
          {s.covered ? " · Covered vehicle" : ""}
        </p>
      </header>
      <div className="space-y-3 p-4 text-sm sm:p-5">
        {quote.booking && (
          <MarketJob quote={quote} job={quote.booking} token={token} refresh={refresh} />
        )}
        {quote.booking ? (
          <details className="border-t border-border pt-3">
            <summary className="cursor-pointer font-semibold">
              Cargo photos and price history
            </summary>
            <div className="mt-3 space-y-3">
              {attachments}
              {quote.offers
                .find((o) => o.state === "AGREED")
                ?.history.map((h, i) => (
                  <div key={i} className="flex flex-wrap justify-between gap-1 text-xs">
                    <span>
                      {h.by === "CUSTOMER" ? "Customer" : "Driver"} · {date(h.at)}
                    </span>
                    <strong>{rand(h.price / 100)}</strong>
                  </div>
                ))}
            </div>
          </details>
        ) : (
          <>
            {quote.notes && <p>{quote.notes}</p>}
            {attachments}
            {quote.offers.map((o) => (
              <Offer
                key={o.vehicle.listing}
                refId={quote.id}
                token={token}
                offer={o}
                refresh={refresh}
              />
            ))}
          </>
        )}
      </div>
    </article>
  );
}

export function GuestQuotes({ link }: { link: string }) {
  const [id = "", token] = link.split(".");
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(() => readSavedMarketLink() === link);
  const [linkError, setLinkError] = useState("");
  function toggleSavedLink() {
    try {
      if (saved) localStorage.removeItem(marketLinkStorageKey);
      else localStorage.setItem(marketLinkStorageKey, link);
      setSaved(!saved);
      setLinkError("");
    } catch {
      setLinkError("This browser could not save the link. Keep the link from your email.");
    }
  }
  const q = useQuery({
    queryKey: ["guest-market", id, token],
    queryFn: () => marketApi<Quote>("requests/" + encodeURIComponent(id), undefined, token),
    retry: false,
    refetchInterval: (q) => (q.state.data?.booking ? 10000 : 30000),
    gcTime: 0,
    enabled: !!token,
  });
  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-8">
      <Link to="/market" className="font-bold">
        Back to Market
      </Link>
      <h1 className="text-3xl font-black">{q.data?.booking ? "Your booking" : "Your offers"}</h1>
      <p className="text-sm">
        {q.data?.booking
          ? "Keep this link private. You can track the job here and review it for seven days after it closes."
          : "Keep this private link to review replies without signing in. Offers expire within 48 hours or at pickup, whichever comes first."}
      </p>
      {q.data && (
        <button
          type="button"
          className="rounded-lg border border-border px-3 py-2 text-sm font-semibold"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(window.location.href);
              setCopied(true);
            } catch {
              setLinkError("Copy the private link from your browser’s address bar.");
            }
          }}
        >
          {copied ? "Private link copied" : "Copy private tracking link"}
        </button>
      )}
      {q.data && (
        <button
          type="button"
          className="ml-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold"
          onClick={toggleSavedLink}
        >
          {saved ? "Remove saved link" : "Save link on this device"}
        </button>
      )}
      <Link to="/market#portal" className="block py-2 font-bold underline">My Market · Bookings, receipts and messages</Link>
      {linkError && (
        <p role="status" className="text-sm">
          {linkError}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        You can also reopen this page from your Market email.
      </p>
      {!token || q.isError ? (
        <p role="alert">{q.error?.message || "Invalid private link"}</p>
      ) : q.data ? (
        <QuotePanel quote={q.data} token={token} refresh={q.refetch} />
      ) : (
        <p>Loading offers…</p>
      )}
      <button className={btn} onClick={() => q.refetch()} disabled={!token || q.isFetching}>
        {q.data?.booking ? "Refresh booking" : "Refresh offers"}
      </button>
    </main>
  );
}
