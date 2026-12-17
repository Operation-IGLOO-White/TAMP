import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { marketApi } from "@/lib/market-quotes";
import { stamp } from "@/lib/market-trip";

type Rewards = {
  balance: number;
  tier: string;
  next: { name: string; points: number } | null;
  code: string | null;
  activity: { kind: string; at: string; points: number }[];
};

export function MarketRewards({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  const query = useQuery({
    queryKey: ["market-rewards", email],
    queryFn: () => marketApi<Rewards>("customer/rewards"),
    gcTime: 0,
  });
  if (query.isError) return <button onClick={() => query.refetch()}>Could not load rewards. Retry</button>;
  const rewards = query.data;
  if (!rewards) return <p>Loading rewards…</p>;
  const referral = rewards.code ? new URL("/market?ref=" + rewards.code, window.location.origin).href : "";
  return <section className="space-y-4">
    <div className="rounded-2xl border bg-card p-5">
      <h2 className="font-bold">TAMP Rewards · {rewards.tier}</h2>
      <p className="py-2 text-3xl font-extrabold">{rewards.balance.toLocaleString()} points</p>
      {rewards.next && <>
        <p>{rewards.next.points - rewards.balance} points to {rewards.next.name}</p>
        <progress aria-label="Progress to next tier" className="mt-2 w-full accent-signal" value={rewards.balance} max={rewards.next.points} />
      </>}
    </div>
    {referral && <div className="space-y-2 rounded-2xl border bg-card p-5">
      <h2 className="font-bold">Refer a friend</h2>
      <p>Earn points when a new customer uses your link and completes their first paid move.</p>
      <input aria-label="Referral link" className="w-full rounded-lg border bg-background p-2" readOnly value={referral} />
      <button className="font-bold underline" onClick={async () => {
        try { await navigator.clipboard.writeText(referral); setCopied(true); }
        catch { setCopied(false); }
      }}>{copied ? "Link copied" : "Copy referral link"}</button>
    </div>}
    <div className="rounded-2xl border bg-card p-5">
      <h2 className="mb-2 font-bold">Points activity</h2>
      {!rewards.activity.length && <p>Points appear after payment is verified.</p>}
      {rewards.activity.map((item, index) => <div key={index} className="flex justify-between gap-3 border-t py-2">
        <div>{item.kind}<div className="text-xs text-muted-foreground">{stamp(item.at)}</div></div>
        <strong>+{item.points}</strong>
      </div>)}
    </div>
  </section>;
}

const fields = {
  movePoints: "Points per paid move",
  referralPoints: "Points per referral",
  silver: "Silver threshold",
  gold: "Gold threshold",
  platinum: "Platinum threshold",
};

export function MarketRewardSettings() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["market-reward-settings"],
    queryFn: () => marketApi<Record<keyof typeof fields, number>>("rewards/settings"),
    retry: false,
    gcTime: 0,
  });
  if (!query.data) return query.isError ? <p>Reward settings unavailable.</p> : null;
  const rules = query.data;
  return <form className="space-y-4 rounded-2xl border bg-card p-5" onSubmit={async e => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setStatus("");
    try {
      await marketApi("rewards/settings", Object.fromEntries([...form].map(([key, value]) => [key, Number(value)])));
      await query.refetch();
      setStatus("Reward settings saved");
    } catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }}>
    <h2 className="font-bold">TAMP Rewards settings</h2>
    <p className="text-sm text-muted-foreground">Changes recalculate existing balances and tier progress.</p>
    <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
      {(Object.keys(fields) as (keyof typeof fields)[]).map(key => <label key={key} className="text-sm">
        {fields[key]}<input required type="number" min={key.endsWith("Points") ? 0 : 1} name={key} defaultValue={rules[key]} className="mt-1 block w-full rounded-lg border bg-background p-2" />
      </label>)}
    </fieldset>
    <button disabled={busy} className="rounded-xl bg-signal px-4 py-2 font-bold text-black">Save reward settings</button>
    {status && <p role="status">{status}</p>}
  </form>;
}
