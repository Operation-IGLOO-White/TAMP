import { useModuleAccess } from "@/lib/module-access";
import { ReturnLoadReservations } from "./ReturnLoadReservations";
import { SharedShipmentHistory } from "./SharedJourneyViews";
import { useReturnLoads } from "@/lib/use-return-loads";
import { useId } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { SharedLoadAgreements } from "./SharedLoadAgreements";
import { SharedLoadRecommendations } from "./SharedLoadRecommendations";
import { ReturnLoadRecommendations } from "./ReturnLoadRecommendations";

/** Hash-backed tabs keep inbox and direct links on the right panel. */
export function LoadPlanningTabs({ transporter = false }: { transporter?: boolean }) {
  const access = useModuleAccess().data;
  const returnLoads = useReturnLoads(transporter);
  const location = useLocation();
  const navigate = useNavigate();
  const id = useId();
  const tabs = [
    ...(transporter && access?.sharedLoads !== false ? [{ key: "shared-loads", label: "Shared loads" }] : []),
    { key: "shared-agreements", label: "Shared agreements" },
    ...(transporter ? [{ key: "return-reservations", label: access?.returnLoads === false ? "Return-load records" : "Return loads" }] : []),
  ];
  const active = tabs.findIndex((tab) => `#${tab.key}` === location.hash);
  const selected = active < 0 ? 0 : active;
  const select = (index: number) => {
    const tab = tabs[index];
    if (tab)
      void navigate(
        { pathname: location.pathname, search: location.search, hash: `#${tab.key}` },
        { replace: true, preventScrollReset: true },
      );
  };
  return (
    <section className="space-y-4" aria-label="Load planning">
      <div
        role="tablist"
        aria-label="Load planning sections"
        className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-2 shadow-sm"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.key}`}
            aria-controls={`${id}-panel-${tab.key}`}
            aria-selected={selected === index}
            tabIndex={selected === index ? 0 : -1}
            onClick={() => select(index)}
            onKeyDown={(event) => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
              else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = tabs.length - 1;
              else return;
              event.preventDefault();
              select(next);
              document.getElementById(`${id}-tab-${tabs[next]?.key}`)?.focus();
            }}
            className={`shrink-0 rounded-lg px-4 py-2 text-sm font-bold transition-colors motion-reduce:transition-none ${selected === index ? "bg-signal text-signal-foreground" : tab.key === "return-reservations" && access?.returnLoads !== false && (returnLoads.data?.total ?? 0) > 0 ? "bg-signal/10 text-foreground ring-1 ring-inset ring-signal/40 hover:bg-signal/20" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
          >
            {tab.label}
            {transporter &&
              tab.key === "return-reservations" && access?.returnLoads !== false &&
              (returnLoads.data?.total ?? 0) > 0 && (
                <span
                  className="ml-2 rounded-full bg-signal px-2 py-0.5 text-xs text-signal-foreground"
                  aria-label={`${returnLoads.data?.total} return-load recommendations`}
                >
                  {returnLoads.data?.total}
                </span>
              )}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`${id}-panel-${tab.key}`}
          aria-labelledby={`${id}-tab-${tab.key}`}
          hidden={selected !== index}
          tabIndex={0}
        >
          {tab.key === "shared-loads" ? (
            <SharedLoadRecommendations />
          ) : tab.key === "shared-agreements" ? (
            <div className="space-y-4">
              <SharedLoadAgreements />
              <SharedShipmentHistory />
            </div>
          ) : (
            access?.returnLoads === false ? <ReturnLoadReservations /> : <ReturnLoadRecommendations query={returnLoads} />
          )}
        </div>
      ))}
    </section>
  );
}
