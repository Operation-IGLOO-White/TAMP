import { isLocal } from "@/lib/market-fleet";
import type { BodyType, MarketSettings } from "@/types/domain";

const input =
  "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-signal";
export function MarketVehicleSettings({
  body,
  value: m,
  onChange,
}: {
  body: BodyType;
  value: MarketSettings;
  onChange: (settings: MarketSettings) => void;
}) {
  const local = isLocal(body);
  const patch = (change: Partial<MarketSettings>) => onChange({ ...m, ...change });
  const number = (
    key: "serviceRadiusKm" | "minimumCharge" | "ratePerKm" | "helpers",
    label: string,
    max = 1000000,
  ) => (
    <label className="text-xs font-semibold">
      {label}
      <input
        type="number"
        className={input}
        min={key === "serviceRadiusKm" ? 1 : 0}
        max={max}
        step={max === 1000000 ? "0.01" : "1"}
        placeholder="0"
        value={m[key] || ""}
        onChange={(e) => patch({ [key]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <div
      role="group"
      aria-label="TAMP Market"
      className="col-span-full min-w-0 space-y-3 rounded-xl border border-border bg-steel/10 p-4"
    >
      <h3 className="text-sm font-bold">TAMP Market</h3>
      <div className="flex flex-wrap gap-2">
        {(["OFF", "MARKET", "BOTH"] as const).map((mode) =>
          local && mode === "BOTH" ? null : (
            <button
              type="button"
              key={mode}
              aria-pressed={m.mode === mode}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${m.mode === mode ? "bg-signal text-signal-foreground" : "border border-border bg-graphite"}`}
              onClick={() => patch({ mode, selfDrive: true })}
            >
              {mode === "OFF"
                ? local
                  ? "Unlisted"
                  : "Freight only"
                : mode === "BOTH"
                  ? "Freight + Market"
                  : "Market only"}
            </button>
          ),
        )}
      </div>
      {m.mode !== "OFF" && (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Only list a vehicle you drive yourself. Maximum payload is 8,000 kg. Set your service
            radius from your current location.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {number("serviceRadiusKm", "Service radius (km)", 500)}
            {number("minimumCharge", "Minimum charge (R)")}
            {number("ratePerKm", "Rate per km (R)")}
            {m.loadingAssistance && number("helpers", "Additional helpers", 20)}
          </div>
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
            {(
              [
                ["immediate", "Immediate jobs"],
                ["scheduled", "Scheduled bookings"],
                ["covered", "Covered cargo area"],
                ["loadingAssistance", "Loading assistance"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs font-semibold">
                <input
                  className="size-4 accent-[var(--signal)]"
                  type="checkbox"
                  checked={m[key]}
                  onChange={(e) =>
                    patch({
                      [key]: e.target.checked,
                      ...(key === "loadingAssistance" && !e.target.checked ? { helpers: 0 } : {}),
                    })
                  }
                />
                {label}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Bookings must fit the fleet calendar. Driving yourself still requires driver approval.
          </p>
        </>
      )}
    </div>
  );
}
