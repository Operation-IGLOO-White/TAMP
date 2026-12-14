import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getMarketRules, saveMarketRules, type MarketRules } from "@/fns/admin-config";

const labels = {
  proximity: ["Pickup proximity", "Closer vehicles earn more points in 5 km bands."],
  suitability: [
    "Vehicle suitability",
    "Rewards a close fit by weight or volume. Unspecified cargo receives half points.",
  ],
  timing: ["Pickup timing", "Rewards short waits now or extra time to reach a scheduled pickup."],
  price: ["Estimated price", "The lowest qualifying estimate gets full points."],
  rating: ["Transporter rating", "Unrated transporters receive half points."],
};
const key = ["market-matching-config"];
export default function MarketControls() {
  const cache = useQueryClient();
  const { data, isError } = useQuery({ queryKey: key, queryFn: getMarketRules });
  const [draft, setDraft] = useState<MarketRules>();
  const save = useMutation({
    mutationFn: saveMarketRules,
    onSuccess: (rules) => {
      cache.setQueryData(key, rules);
      setDraft(undefined);
      toast.success("Market rules activated");
    },
    onError: (e) => toast.error(e.message),
  });
  const rules = draft ?? data;
  if (!rules)
    return (
      <p role="status">{isError ? "Unable to load Market rules." : "Loading Market rules…"}</p>
    );
  const total = Object.values(rules.weights).reduce((a, b) => a + b, 0);
  return (
    <fieldset disabled={save.isPending} className="grid min-w-0 gap-5 lg:grid-cols-[3fr_2fr]">
      <section className="app-surface divide-y divide-border">
        <div className="flex justify-between p-5 font-bold">
          Market score weights{" "}
          <span className={total === 100 ? "text-success" : "text-danger"}>{total}/100</span>
        </div>
        {(Object.keys(labels) as (keyof MarketRules["weights"])[]).map((k) => (
          <label key={k} className="grid gap-3 p-5 text-sm sm:grid-cols-2">
            <span className="font-bold">
              {labels[k][0]}
              <small className="mt-1 block font-normal text-muted-foreground">{labels[k][1]}</small>
            </span>
            <span className="flex items-center gap-3">
              <input
                aria-label={labels[k][0]}
                type="range"
                min="0"
                max="100"
                className="min-w-0 flex-1 accent-signal"
                value={rules.weights[k]}
                onChange={(e) =>
                  setDraft({ ...rules, weights: { ...rules.weights, [k]: Number(e.target.value) } })
                }
              />
              <strong className="w-12 text-right font-mono">{rules.weights[k]}%</strong>
            </span>
          </label>
        ))}
      </section>
      <section className="app-surface space-y-5 self-start p-5">
        <h2 className="font-bold">Market eligibility</h2>
        <p className="text-sm text-muted-foreground">
          Applies to new guest searches only. Each transporter’s service radius and vehicle
          restrictions still apply.
        </p>
        {(["maxPickupRadiusKm", "minimumScore"] as const).map((k) => (
          <label key={k} className="block text-sm font-bold">
            {k === "minimumScore" ? "Minimum score" : "Maximum pickup radius"}
            <span className="float-right font-mono">
              {rules[k]}
              {k === "minimumScore" ? "/100" : " km"}
            </span>
            <input
              type="range"
              className="mt-3 w-full accent-signal"
              min={k === "minimumScore" ? 0 : 1}
              max={k === "minimumScore" ? 100 : 500}
              value={rules[k]}
              onChange={(e) => setDraft({ ...rules, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
        {total !== 100 && (
          <p role="alert" className="text-sm text-danger">
            Adjust the weights to total 100 points.
          </p>
        )}
        <div className="flex flex-wrap gap-3 text-sm font-bold">
          <button
            disabled={total !== 100 || !draft}
            onClick={() => save.mutate(rules)}
            className="rounded-lg bg-signal px-4 py-3 text-black disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : "Activate Market rules"}
          </button>
          <button onClick={() => setDraft(undefined)}>Discard changes</button>
        </div>
      </section>
    </fieldset>
  );
}
