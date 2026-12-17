import { useState, useRef } from "react";
import { CalendarDays, Check, SlidersHorizontal, X } from "lucide-react";
import { emptyFilters, stages, type JobFilters } from "@/lib/job-filters";

const ranges = {
  "": "All dates",
  today: "Today",
  "7": "Last 7 days",
  "30": "Last 30 days",
  custom: "Custom",
};
const field =
  "block w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-base font-normal sm:text-sm";
const chip =
  "flex min-h-10 grow cursor-pointer items-center justify-center rounded-lg border border-border px-2 text-xs font-semibold transition-colors hover:border-signal has-checked:border-signal has-checked:bg-signal/15 has-focus-visible:ring-2 has-focus-visible:ring-signal sm:min-h-9";

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
  segmented = false,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (key: T) => void;
  segmented?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={
        segmented ? "grid grid-cols-2 gap-1 rounded-xl bg-steel/50 p-1" : "flex flex-wrap gap-1.5"
      }
    >
      {options.map(([key, name]) => (
        <label
          key={key}
          className={
            segmented
              ? "flex min-h-10 cursor-pointer items-center justify-center rounded-lg text-xs font-bold text-muted-foreground has-checked:bg-signal has-checked:text-signal-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-foreground sm:min-h-9"
              : chip + (options.length > 5 ? " max-sm:basis-[22%]" : " max-sm:basis-[28%]")
          }
        >
          <input
            className="sr-only"
            type="radio"
            name={label}
            checked={key === value}
            onChange={() => onChange(key)}
          />
          <span className="break-words [overflow-wrap:anywhere]">{name}</span>
        </label>
      ))}
    </div>
  );
}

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
  const body = useRef<HTMLDivElement>(null);
  const [draft, set] = useState(value);
  const [search, setSearch] = useState("");
  const active = Object.keys(value).some(
    (key) => value[key as keyof JobFilters] !== emptyFilters[key as keyof JobFilters],
  );
  const showRating = draft.stage === "DELIVERED" || (!draft.stage && delivered);
  const driverOptions = Array.from(drivers ?? []).filter(
    ([id, name]) => id === draft.driver || name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  function apply(filters: JobFilters) {
    onApply(filters);
    ref.current?.close();
  }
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
          setSearch("");
          ref.current?.showModal();
          body.current?.scrollTo(0, 0);
        }}
      >
        <SlidersHorizontal className="size-4" />
      </button>
      <dialog
        ref={ref}
        aria-label="Job filters"
        className="fixed inset-0 mx-auto mt-auto mb-0 max-h-none w-full max-w-none overflow-hidden rounded-t-3xl border border-border bg-card text-foreground shadow-2xl backdrop:bg-black/35 backdrop:backdrop-blur-[2px] sm:my-auto sm:max-w-[680px] sm:rounded-2xl"
      >
        <form
          className="flex max-h-[92dvh] flex-col text-sm font-semibold"
          onSubmit={(e) => {
            e.preventDefault();
            apply({
              ...draft,
              rating: showRating ? draft.rating : "",
              driver: drivers ? draft.driver : "",
              ...(draft.range !== "custom" ? { from: "", to: "" } : {}),
            });
          }}
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-5 py-3">
            <span className="grid size-9 place-items-center rounded-xl bg-signal/15">
              <SlidersHorizontal className="size-4" />
            </span>
            <h2 className="text-lg font-bold tracking-tight">Filter jobs</h2>
            <button
              type="button"
              aria-label="Close filters"
              className="ml-auto rounded-full p-2.5 hover:bg-steel/50"
              onClick={() => ref.current?.close()}
            >
              <X className="size-4" />
            </button>
          </header>
          <div
            ref={body}
            className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6"
          >
            <section className="space-y-2.5">
              <h3 className="flex items-center gap-2">
                <CalendarDays className="size-4 text-muted-foreground" /> Date range{" "}
                <span className="text-[11px] font-medium text-muted-foreground">SAST</span>
              </h3>
              <Choices
                segmented
                label="Date based on"
                options={[
                  ["pickup", "Scheduled pickup"],
                  ["delivery", "Actual delivery"],
                ]}
                value={draft.actual ? "delivery" : "pickup"}
                onChange={(key) =>
                  set({
                    ...draft,
                    actual: key === "delivery",
                    stage: key === "delivery" ? "DELIVERED" : "",
                  })
                }
              />
              <Choices
                label="Date range"
                options={(["", "today", "7", "30", "custom"] as const).map((key) => [
                  key,
                  ranges[key],
                ])}
                value={draft.range}
                onChange={(range) => set({ ...draft, range })}
              />
              {draft.range === "custom" && (
                <div className="grid grid-cols-2 gap-2">
                  {(["from", "to"] as const).map((k) => (
                    <label key={k} className="min-w-0 space-y-1 text-xs">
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
            </section>
            {!draft.actual && (
              <section className="space-y-2 border-t border-border pt-3">
                <h3>Trip stage</h3>
                <Choices
                  label="Trip stage"
                  options={[
                    ["", "All stages"],
                    ...(Object.entries(stages) as [keyof typeof stages, string][]),
                  ]}
                  value={draft.stage}
                  onChange={(stage) => set({ ...draft, stage })}
                />
              </section>
            )}
            <section className="space-y-2 border-t border-border pt-3">
              <h3>Trip arrangement</h3>
              <div className="grid grid-cols-2 gap-2">
                {(["shared", "next"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={draft[k]}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border px-3 text-xs hover:border-signal aria-pressed:border-signal aria-pressed:bg-signal/10"
                    onClick={() => set({ ...draft, [k]: !draft[k] })}
                  >
                    {k === "shared" ? "Shared load" : "Next trip"}
                    <span
                      className={`grid size-4 shrink-0 place-items-center rounded border ${draft[k] ? "border-signal bg-signal text-black" : "border-muted-foreground/50"}`}
                    >
                      {draft[k] && <Check className="size-3" strokeWidth={3} />}
                    </span>
                  </button>
                ))}
              </div>
            </section>
            {drivers && (
              <section className="space-y-2">
                <h3>Driver</h3>
                {drivers.size > 5 && (
                  <input
                    type="search"
                    className={field}
                    aria-label="Search drivers"
                    placeholder="Search drivers"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                )}
                <div className="max-h-32 overflow-y-auto p-0.5">
                  <Choices
                    label="Driver"
                    options={[["", "All drivers"], ...driverOptions]}
                    value={draft.driver}
                    onChange={(driver) => set({ ...draft, driver })}
                  />
                </div>
              </section>
            )}
            {showRating && (
              <section className="space-y-2">
                <h3>Rating</h3>
                <Choices
                  label="Rating"
                  options={[
                    ["", "All ratings"],
                    ["rated", "Rated"],
                    ["unrated", "Not yet rated"],
                  ]}
                  value={draft.rating}
                  onChange={(rating) => set({ ...draft, rating })}
                />
              </section>
            )}
          </div>
          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-steel/15 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              className="min-h-11 px-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
              onClick={() => apply(emptyFilters)}
            >
              Reset
            </button>
            <button className="min-h-11 flex-1 rounded-xl bg-signal px-7 text-sm font-bold text-signal-foreground hover:brightness-105 sm:flex-none">
              Apply filters
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
