import { useModuleAccess } from "@/lib/module-access";
import { MarketWorkBadge } from "@/components/tamp/MarketWorkBadge";
import { Link } from "@/lib/nav";
import { MarketTotals } from "@/components/tamp/MarketFinance";
import { Navigate } from "react-router-dom";
import { marketDriver } from "@/lib/market-fleet";
import { AppShell, PageHeader } from "@/components/tamp/AppShell";
import { QuotePanel } from "@/components/tamp/MarketQuotes";
import { activeJob, marketWorkCount, useMarketInbox } from "@/lib/market-quotes";
import { useTamp } from "@/context/TampContext";

export default function MarketInbox() {
  const { me, authParty } = useTamp();
  const marketEnabled = useModuleAccess().data?.market !== false;
  const inbox = useMarketInbox(me.id, marketDriver(authParty));
  if (!marketDriver(authParty)) return <Navigate to="/transporter/fleet" replace />;
  const rows = inbox.data ?? [];
  const marketCount = marketWorkCount(rows);
  return (
    <AppShell>
      <PageHeader
        title="Find Work"
        actions={
          <button
            disabled={inbox.isFetching}
            className="rounded-xl border border-border px-4 py-2 text-sm font-bold"
            onClick={() => inbox.refetch()}
          >
            Refresh
          </button>
        }
      />
      <div className="space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap gap-2">
          <Link to="/transporter/engagements" className="rounded-lg border border-border px-3 py-2 text-sm font-semibold">Freight & charter</Link>
          <span aria-current="page" className="inline-flex items-center gap-2 rounded-lg bg-signal px-3 py-2 text-sm font-semibold text-signal-foreground">
            {marketEnabled ? "TAMP Market" : "Market records"}
            {marketCount > 0 && <MarketWorkBadge count={marketCount} selected />}
          </span>
        </div>
        <h2 className="text-xl font-bold">Market jobs and offers</h2>
        <MarketTotals rows={rows} />
        {inbox.isError ? (
          <p role="alert">{inbox.error.message}</p>
        ) : inbox.isLoading ? (
          <p>Loading requests…</p>
        ) : !rows.length ? (
          <p>{marketEnabled ? "New customer offers for your Market vehicles will appear here." : "There are no Market records for this organisation."}</p>
        ) : null}
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {[...rows]
            .sort(
              (a, b) =>
                Number(activeJob(b)) - Number(activeJob(a)) ||
                Number(b.offers[0]?.state === "TRANSPORTER") -
                  Number(a.offers[0]?.state === "TRANSPORTER"),
            )
            .map((q) => (
              <QuotePanel quote={q} key={q.id} refresh={inbox.refetch} />
            ))}
        </div>
      </div>
    </AppShell>
  );
}
