import { useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { journeyRequest, type SharedJourney } from "@/fns/shared-journeys";
import { userFacingError } from "@/lib/api-errors";

export function SharedDeliveryRating({ job, allocation }: { job: SharedJourney; allocation: SharedJourney["allocations"][number] }) {
  const [company, setCompany] = useState(0);
  const [driver, setDriver] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const { authParty, refreshDomain } = useTamp();
  if (allocation.rating) return <div className="mt-3 rounded-xl bg-signal/10 p-3 text-xs"><h4 className="font-bold">Delivery feedback</h4><p className="mt-1">Transporter: {allocation.rating.companyStars}/5 · Driver: {allocation.rating.driverStars}/5</p>{allocation.rating.comment && <p className="mt-2 break-words">{allocation.rating.comment}</p>}</div>;
  if (!allocation.canRate || !authParty?.permissions?.includes("matches.manage")) return null;
  const submit = async () => {
    setBusy(true);
    try {
      await journeyRequest(`/${job.id}/rating`, { loadId: allocation.loadId, companyStars: company, driverStars: driver, comment });
      toast.success("Thank you — delivery ratings submitted");
      await Promise.allSettled([client.invalidateQueries({ queryKey: ["shared-journeys"] }), refreshDomain()]);
    } catch (error) { toast.error("Rating could not be saved", { description: userFacingError(error) }); }
    finally { setBusy(false); }
  };
  const choices = (label: string, value: number, change: (value: number) => void) => <fieldset className="space-y-2"><legend className="text-xs font-semibold">{label}</legend><div className="flex flex-wrap gap-1">{[1, 2, 3, 4, 5].map(stars => <button key={stars} type="button" disabled={busy} aria-label={`${label} ${stars} stars`} aria-pressed={value === stars} onClick={() => change(stars)} className="grid size-11 place-items-center rounded-lg border border-border focus-visible:ring-2 focus-visible:ring-signal"><Star className={`size-5 ${stars <= value ? "fill-signal text-signal" : "text-muted-foreground"}`} /></button>)}</div></fieldset>;
  return <form aria-label={`Rate shipment ${allocation.waybillNumber}`} onSubmit={e => { e.preventDefault(); void submit(); }} className="mt-3 space-y-3 border-t border-dashed border-border pt-3"><h4 className="text-sm font-bold">How was your delivery?</h4>{choices("Transporter", company, setCompany)}{choices("Driver", driver, setDriver)}<label className="block text-xs">Feedback (optional)<textarea disabled={busy} maxLength={1000} value={comment} onChange={e => setComment(e.target.value)} className="mt-1 block min-h-20 w-full rounded-xl border border-border bg-background p-3" /></label><p className="text-[10px] text-muted-foreground">Selections are saved only when you submit. Submitted feedback cannot be changed.</p><button disabled={busy || !company || !driver} type="submit" className="min-h-11 rounded-xl bg-signal px-4 text-xs font-bold text-black disabled:opacity-50">{busy ? "Submitting…" : "Submit delivery ratings"}</button></form>;
}
