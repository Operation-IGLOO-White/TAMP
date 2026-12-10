import { Star } from "lucide-react";
import { useTamp } from "@/context/TampContext";

export function DriverRatings() {
  const { me, ratings, trips, matches, loads } = useTamp();
  if (me.role !== "DRIVER") return null;
  const reviews = ratings.filter(rating => {
    const trip = trips.find(item => item.id === rating.tripId);
    const match = matches.find(item => item.id === trip?.matchId);
    const load = loads.find(item => item.id === match?.loadId);
    return rating.rateeId === me.id || (rating.raterId === load?.ownerId &&
      (rating.driverId === me.id || trip?.assignedDriverId === me.id));
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const average = reviews.length ? reviews.reduce((total, rating) => total + rating.stars, 0) / reviews.length : null;
  return <section id="driver-ratings" aria-label="My driver ratings" className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-signal/5 p-5">
      <div><h2 className="text-lg font-bold">My ratings</h2><p className="mt-1 text-xs text-muted-foreground">Feedback from freight owners on your completed jobs.</p></div>
      <div className="text-right"><p className="text-3xl font-black">{average?.toFixed(1) ?? "—"}<span className="ml-1 text-sm font-medium text-muted-foreground">/ 5</span></p><div className="mt-1 flex gap-1" aria-label={average ? `${average.toFixed(1)} out of 5 stars` : "No ratings yet"}>{[1,2,3,4,5].map(star => <Star key={star} className={`size-4 ${average && star <= Math.round(average) ? "fill-signal text-signal" : "text-muted-foreground/30"}`} />)}</div><p className="mt-1 text-xs text-muted-foreground">{reviews.length} {reviews.length === 1 ? "review" : "reviews"}</p></div>
    </div>
    {!reviews.length ? <p className="p-5 text-sm text-muted-foreground">Your ratings will appear here after freight owners review completed jobs.</p> : <div className="max-h-96 divide-y divide-border overflow-y-auto">{reviews.map(review => {
      const trip = trips.find(item => item.id === review.tripId);
      const load = loads.find(item => item.id === matches.find(match => match.id === trip?.matchId)?.loadId);
      return <article key={review.id} className="space-y-2 p-4"><div className="flex justify-between gap-3"><span className="text-sm font-bold">{load?.reference ?? review.tripId}</span><span className="shrink-0 font-bold text-signal">{review.stars}/5 ★</span></div>{load && <p className="text-xs text-muted-foreground">{load.origin.label} → {load.destination.label}</p>}{review.comment && <p className="break-words text-sm">{review.comment}</p>}{Boolean(review.tags?.length) && <div className="flex flex-wrap gap-1">{review.tags.map(tag => <span key={tag} className="rounded-full bg-muted px-2 py-1 text-[10px]">{tag}</span>)}</div>}<time dateTime={review.createdAt} className="block text-[10px] text-muted-foreground">{new Date(review.createdAt).toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", year: "numeric" })}</time></article>;
    })}</div>}
  </section>;
}
