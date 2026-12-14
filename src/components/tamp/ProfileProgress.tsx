import { useQuery } from "@tanstack/react-query";
import { getOnboarding } from "@/fns/parties";
import { Link } from "@/lib/nav";
import { onboardingDocumentLabels } from "@/lib/registration-documents";
import type { Party } from "@/types/domain";

type Section = "profile" | "verification";

export function ProfileProgress({ me, onOpen }: { me: Party; onOpen?: (section: Section) => void }) {
  const query = useQuery({
    queryKey: ["onboarding", me.id],
    queryFn: () => getOnboarding(me.id),
  });
  if (!query.data?.userType) {
    return <div className="text-sm text-muted-foreground">
      {query.isPending ? "Checking profile…" : "Profile progress unavailable."}
      {!query.isPending && <button className="ml-2 underline" onClick={() => void query.refetch()}>Retry</button>}
    </div>;
  }

  const required = onboardingDocumentLabels(query.data);
  const uploaded = new Set((query.data.documents ?? []).flatMap(doc =>
    typeof doc !== "string" && doc.url && doc.reviewStatus !== "REJECTED" &&
    !["REJECTED", "REMOVED", "EXPIRED"].includes(doc.status ?? "") ? [doc.label] : []
  ));
  const count = required.filter(label => uploaded.has(label)).length;
  const named = Boolean(me.contactName.trim() && me.companyName.trim());
  const located = Boolean(me.province.trim());
  const steps = [
    ["Email verified", true],
    ["Name and business", named],
    ["Province", located],
    [`Documents (${count}/${required.length})`, required.length > 0 && count === required.length],
  ] as const;
  const percent = steps.filter(([, done]) => done).length * 25;
  const section = named && located ? "verification" : "profile";
  const action = "rounded-md bg-signal px-4 py-2 text-xs font-bold text-signal-foreground";
  return (
    <section aria-label="Profile completion" className="rounded-xl border border-border bg-graphite p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold">Profile completion</h2>
        <span className="font-mono text-sm font-bold">{percent}%</span>
      </div>
      <div role="progressbar" aria-label="Profile completion" aria-valuenow={percent}
        className="my-3 h-2 overflow-hidden rounded-full bg-steel">
        <div style={{ width: percent + "%" }} className="h-full rounded-full bg-signal motion-safe:transition-all" />
      </div>
      <ul className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        {steps.map(([label, done]) => (
          <li key={label} className="flex items-center gap-2">
            <span className={`size-2 shrink-0 rounded-full ${done ? "bg-positive" : "border border-muted-foreground"}`} />
            <span className="sr-only">{done ? "Complete" : "Incomplete"}</span>{label}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <p aria-live="polite" className="text-xs text-muted-foreground">
          {me.verification === "REJECTED" ? "Check Verification for feedback and resubmit any rejected documents."
            : !named ? "Save your name and business details. Mobile is optional."
            : !located ? "Select your province and save your profile."
            : percent < 100 ? "Submit your remaining documents under Verification."
            : "Profile complete. Awaiting administrator approval."}
        </p>
        {onOpen ? (
          <button className={action} onClick={() => onOpen(section)}>
            {section === "profile" ? "Edit details" : "View documents"}
          </button>
        ) : <Link to="/transporter/profile" className={action}>{percent === 100 ? "View profile" : "Complete profile"}</Link>}
      </div>
    </section>
  );
}
