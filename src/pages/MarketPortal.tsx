import { MarketRewards } from "@/components/tamp/MarketRewards";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { QuotePanel } from "@/components/tamp/MarketQuotes";
import { MarketBill } from "@/components/tamp/MarketFinance";
import { MarketWaybill } from "@/components/tamp/MarketWaybill";
import { MarketChat } from "@/components/tamp/MarketChat";
import { marketApi, type MarketAccount, type MarketPreferences } from "@/lib/market-quotes";
import { marketLinkStorageKey } from "@/lib/market-guest-link";
import { labels, steps } from "@/lib/market-trip";

const action = "rounded-xl bg-signal px-4 py-3 font-bold text-black disabled:opacity-50";
const field = "block w-full rounded-xl border bg-background p-3 text-base";

export default function MarketPortal() {
  const [expanded, expand] = useState("");
  const [tab, select] = useState("Bookings");
  const [method, choose] = useState("Email code");
  const [address, edit] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, lock] = useState(false);
  const [notice, tell] = useState("");
  const session = useQuery({
    queryKey: ["market-customer"],
    queryFn: () => marketApi<MarketAccount | null>("customer"),
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data ? 10000 : false),
  });
  const user = session.data;
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    lock(true);
    tell("");
    const values = new FormData(form);
    try {
      if (user) {
        await marketApi("customer/password", { password: values.get("password") });
        tell("Password saved");
        form.reset();
      } else if (method === "Email code" && !sent) {
        const reply = await marketApi<{ devCode?: string }>("sendcode", { email: address });
        setSent(true);
        tell(
          reply.devCode
            ? "Development code " + reply.devCode
            : "Check your email for your six-digit code.",
        );
        return;
      } else {
        await marketApi("customer/login", { email: address, ...Object.fromEntries(values) });
        setSent(false);
        select("Bookings");
      }
      await session.refetch();
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function logout() {
    lock(true);
    try {
      await marketApi("customer/logout", {});
      choose("Email code");
      setSent(false);
      await session.refetch();
      edit("");
      tell("");
      select("Bookings");
      localStorage.removeItem(marketLinkStorageKey);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function save(ref: string, kind: "origin" | "destination" | "driver", saved: boolean) {
    if (busy) return;
    lock(true);
    tell("");
    try {
      await marketApi<MarketPreferences>("customer/preferences", { ref, kind, saved });
      await session.refetch();
      tell(saved ? "Saved to My Market" : "Removed from My Market");
    } catch (error) {
      tell((error as Error).message);
    } finally {
      lock(false);
    }
  }
  const invoices = user?.rows.filter((q) => q.booking?.invoice) ?? [];
  return (
    <main className="mx-auto min-h-screen max-w-2xl space-y-5 px-4 py-6 text-sm">
      <header className="flex items-center justify-between">
        <Link to="/market">
          <img src="/tamp-logo-transparent.webp" className="w-24" alt="TAMP Market" />
        </Link>
        <Link className={action} to="/market">
          Book a move
        </Link>
      </header>
      <h1 className="text-2xl font-extrabold">My Market</h1>
      {session.isLoading ? (
        <p>Loading…</p>
      ) : session.isError ? (
        <button onClick={() => session.refetch()}>Connection failed. Retry</button>
      ) : (
        <>
          {user && (
            <nav className="flex flex-wrap gap-1 rounded-xl border bg-card p-1">
              {["Bookings", "Receipts", "Messages", "Saved", "Rewards", "Profile"].map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => {
                    select(t);
                    tell("");
                  }}
                  className="flex-1 rounded-lg px-2 py-3 text-xs font-bold aria-pressed:bg-signal aria-pressed:text-black"
                >
                  {t}
                </button>
              ))}
            </nav>
          )}
          {user && tab === "Bookings" && (
            <>
              {!user.rows.length && <p>Book your first move to see it here.</p>}
              {user.rows.map((q) => (
                <details
                  key={q.id}
                  className="rounded-2xl border bg-card"
                  open={expanded === q.id}
                  onToggle={(e) => {
                    if (e.currentTarget.open) expand(q.id);
                    else expand((current) => (current === q.id ? "" : current));
                  }}
                >
                  <summary className="cursor-pointer p-4">
                    <span className="text-xs font-bold">
                      {q.booking
                        ? (labels[steps.indexOf(q.booking.stage)] ?? "Cancelled")
                        : q.archived
                          ? "Archived"
                          : "Quote request"}
                    </span>
                    <strong className="mt-2 block">
                      {q.pickup} → {q.delivery}
                    </strong>
                    <span className="text-xs text-muted-foreground">{q.id}</span>
                  </summary>
                  {expanded === q.id && <div className="flex flex-wrap gap-3 border-t p-4 text-xs font-bold">
                    <Link className="underline" to="/market" state={{
                      origin: { ...q.search.origin, label: q.pickup, province: "" },
                      destination: { ...q.search.destination, label: q.delivery, province: "" },
                    }}>Book again</Link>
                    <button disabled={busy} className="underline" onClick={() => save(q.id, "origin", true)}>Save pickup</button>
                    <button disabled={busy} className="underline" onClick={() => save(q.id, "destination", true)}>Save delivery address</button>
                    {q.booking && <button disabled={busy} className="underline" onClick={() => save(q.id, "driver", true)}>Favourite driver</button>}
                  </div>}
                  {expanded !== q.id ? null : q.archived ? (
                    q.booking && (
                      <div className="p-4">
                        <MarketWaybill quote={q} job={q.booking} />
                      </div>
                    )
                  ) : (
                    <QuotePanel quote={q} token="portal" refresh={session.refetch} />
                  )}
                </details>
              ))}
            </>
          )}
          {user && tab === "Saved" && <section className="space-y-4">
            <h2 className="font-bold">Saved addresses</h2>
            {!Object.keys(user.preferences.addresses ?? {}).length && <p>Save an address from a booking to use it again.</p>}
            {Object.entries(user.preferences.addresses ?? {}).map(([id, item]) =>
              <div key={id} className="flex justify-between gap-3 rounded-xl border p-3">
                <Link to="/market" className="underline" state={{ origin: item }}>{item.label}</Link>
                <button disabled={busy} onClick={() => save(item.ref, item.kind, false)}>Remove</button>
              </div>
            )}
            <h2 className="font-bold">Favourite drivers</h2>
            {!Object.keys(user.preferences.drivers ?? {}).length && <p>Favourite a driver from a confirmed booking.</p>}
            {Object.entries(user.preferences.drivers ?? {}).map(([id, item]) =>
              <div key={id} className="flex justify-between gap-3 rounded-xl border p-3">
                <span>{item.name}</span>
                <button disabled={busy} onClick={() => save(item.ref, item.kind, false)}>Remove</button>
              </div>
            )}
          </section>}
          {user && tab === "Rewards" && <MarketRewards email={user.email} />}
          {user && tab === "Receipts" && (
            <>
              {!invoices.length && <p>Invoices and payment receipts appear here after delivery.</p>}
              {invoices.map((q) => (
                <article key={q.id} className="space-y-2 rounded-xl border bg-card p-4">
                  <strong>
                    {q.pickup} → {q.delivery}
                  </strong>
                  <MarketBill
                    invoice={q.booking!.invoice!}
                    token="portal"
                    refId={q.id}
                    refresh={session.refetch}
                  />
                  <button
                    className="font-bold underline"
                    onClick={(e) => {
                      const sheet = e.currentTarget.closest("article")!;
                      sheet.classList.add("market-print");
                      try {
                        window.print();
                      } finally {
                        sheet.classList.remove("market-print");
                      }
                    }}
                  >
                    Print or save PDF
                  </button>
                </article>
              ))}
            </>
          )}
          {user && tab === "Messages" && <MarketChat account={user.email} customer />}
          {(!user || tab === "Profile") && (
            <form
              className="space-y-4 rounded-2xl border bg-card p-5"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(e.currentTarget);
              }}
            >
              {user ? (
                <>
                  <strong className="break-all">{user.email}</strong>
                  <p>
                    Set a password within 15 minutes of verifying your email. You can always sign in
                    with an email code.
                  </p>
                </>
              ) : (
                <>
                  <p>Use your booking email to access your moves, messages and receipts.</p>
                  <div className="flex gap-2">
                    {["Email code", "Password"].map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={method === m}
                        className="rounded-xl border p-3 font-bold aria-pressed:bg-signal aria-pressed:text-black"
                        onClick={() => {
                          choose(m);
                          setSent(false);
                          tell("");
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <input
                    type="email"
                    aria-label="Booking email"
                    placeholder="Booking email"
                    className={field}
                    required
                    value={address}
                    readOnly={sent}
                    onChange={(e) => edit(e.target.value)}
                  />
                </>
              )}
              {user || method === "Password" ? (
                <input
                  className={field}
                  type="password"
                  name="password"
                  required
                  maxLength={128}
                  autoComplete={user ? "new-password" : "current-password"}
                  placeholder={user ? "New password" : "Password"}
                />
              ) : (
                sent && (
                  <input
                    className={field}
                    name="code"
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    placeholder="Six-digit code"
                  />
                )
              )}
              <button className={action} disabled={busy}>
                {user
                  ? user.hasPassword
                    ? "Change password"
                    : "Set password"
                  : method === "Password" || sent
                    ? "Sign in"
                    : "Send code"}
              </button>
              {user && (
                <button type="button" className="ml-4 underline" disabled={busy} onClick={logout}>
                  Sign out
                </button>
              )}
            </form>
          )}
          {notice && <p role="status">{notice}</p>}
        </>
      )}
    </main>
  );
}
