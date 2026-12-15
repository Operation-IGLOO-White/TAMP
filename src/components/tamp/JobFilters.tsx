import { useState, useRef } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { emptyFilters, stages, type JobFilters } from "@/lib/job-filters";
const field =
  "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-border bg-graphite px-3 text-base font-normal";
export function JobFilterButton({
  value,
  delivered,
  drivers,
  onApply,
}: {
  value: JobFilters;
  delivered: boolean;
  drivers: Map<string, string> | null;
  onApply: (value: JobFilters) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState(value);
  const active = Object.keys(value).some(
    (key) => value[key as keyof JobFilters] !== emptyFilters[key as keyof JobFilters],
  );
  const showRating = draft.stage === "DELIVERED" || (!draft.stage && (delivered || draft.actual));
  return (
    <>
      <button
        type="button"
        aria-label="Filter jobs"
        aria-haspopup="dialog"
        data-active={active}
        className="ml-auto grid size-9 shrink-0 place-items-center rounded-lg border border-border text-muted-foreground data-[active=true]:bg-signal data-[active=true]:text-black"
        onClick={() => {
          set(value);
          ref.current?.showModal();
        }}
      >
        <SlidersHorizontal className="size-4" />
      </button>
      <dialog
        ref={ref}
        aria-label="Job filters"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,440px)] rounded-2xl border border-border bg-card text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form
          className="flex max-h-[89dvh] flex-col text-sm font-semibold"
          onSubmit={(e) => {
            e.preventDefault();
            onApply({
              ...draft,
              rating: showRating ? draft.rating : "",
              driver: drivers ? draft.driver : "",
              ...(draft.range !== "custom" ? { from: "", to: "" } : {}),
            });
            ref.current?.close();
          }}
        >
          <header className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="text-lg font-bold">Filter jobs</h2>
            <button
              type="button"
              aria-label="Close filters"
              className="p-2"
              onClick={() => ref.current?.close()}
            >
              <X className="size-4" />
            </button>
          </header>
          <div className="grid gap-4 overflow-y-auto p-5">
            <label>
              Date based on
              <select
                className={field}
                value={draft.actual ? "delivery" : "pickup"}
                onChange={(e) =>
                  set({
                    ...draft,
                    actual: e.target.value === "delivery",
                    stage:
                      e.target.value === "delivery" ? "DELIVERED" : draft.actual ? "" : draft.stage,
                  })
                }
              >
                <option value="pickup">Scheduled pickup</option>
                <option value="delivery">Actual delivery</option>
              </select>
            </label>
            <label>
              Date range (SAST)
              <select
                className={field}
                value={draft.range}
                onChange={(e) => set({ ...draft, range: e.target.value as JobFilters["range"] })}
              >
                <option value="">All dates</option>
                <option value="today">Today</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            {draft.range === "custom" && (
              <div className="grid grid-cols-2 gap-2">
                {(["from", "to"] as const).map((k) => (
                  <label className="min-w-0" key={k}>
                    {k === "from" ? "From" : "To"}
                    <input
                      required
                      className={field}
                      type="date"
                      min={k === "to" ? draft.from : undefined}
                      value={draft[k]}
                      onChange={(e) => set({ ...draft, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            )}
            <label>
              Trip stage
              <select
                className={field}
                value={draft.stage}
                disabled={draft.actual}
                onChange={(e) => set({ ...draft, stage: e.target.value as JobFilters["stage"] })}
              >
                <option value="">All stages</option>
                {Object.entries(stages).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Trip arrangement</legend>
              <div className="mt-2 flex gap-2">
                {(["shared", "next"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={draft[k]}
                    className="min-h-11 flex-1 rounded-xl border border-border aria-pressed:bg-signal aria-pressed:text-black"
                    onClick={() => set({ ...draft, [k]: !draft[k] })}
                  >
                    {k === "shared" ? "Shared load" : "Next trip"}
                  </button>
                ))}
              </div>
            </fieldset>
            {drivers && (
              <label>
                Driver
                <select
                  className={field}
                  value={draft.driver}
                  onChange={(e) => set({ ...draft, driver: e.target.value })}
                >
                  <option value="">All drivers</option>
                  {Array.from(drivers, ([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {showRating && (
              <label>
                Rating
                <select
                  className={field}
                  value={draft.rating}
                  onChange={(e) =>
                    set({ ...draft, rating: e.target.value as JobFilters["rating"] })
                  }
                >
                  <option value="">All ratings</option>
                  <option value="rated">Rated</option>
                  <option value="unrated">Not yet rated</option>
                </select>
              </label>
            )}
          </div>
          <footer className="flex gap-3 border-t border-border p-4">
            <button
              type="button"
              className="rounded-xl border border-border px-5"
              onClick={() => {
                set(emptyFilters);
                onApply(emptyFilters);
                ref.current?.close();
              }}
            >
              Reset
            </button>
            <button className="min-h-11 flex-1 rounded-xl bg-signal text-black">
              Apply filters
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
