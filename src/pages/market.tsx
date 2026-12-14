import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AddressInput } from "@/components/tamp/AddressInput";
import type { Place } from "@/types/domain";

const types = {
  ANY: ["Help me choose", "", "Compare all sizes"],
  BAKKIE: ["Bakkie", "bakkie", "Boxes and appliances"],
  PANEL_VAN: ["Panel van", "panel-van", "Luggage and parcels"],
  MINI_TRUCK: ["Mini truck", "box-truck", "Room moves"],
  MEDIUM_TRUCK: ["Medium truck", "dropside", "Furniture and stock"],
  HEAVY_TRUCK: ["Heavy truck", "heavy-truck", "Large deliveries"],
} as const;
type Category = keyof typeof types;
type Result = {
  distanceKm: number;
  durationMin: number;
  estimated: boolean;
  vehicles: {
    score: number;
    estimateZar: number;
    rating: number | null;
    breakdown: Record<string, number>;
    provider: string;
    category: Exclude<Category, "ANY">;
    pickupBandKm: number;
    payloadKg: number;
    volumeM3: number | null;
    assistance: boolean;
    helpers: number;
    covered: boolean;
  }[];
};
const input =
  "mt-1 block w-full min-w-0 rounded-lg border border-border bg-background p-2.5 text-sm font-normal focus:border-signal";
const button =
  "rounded-xl bg-signal px-5 py-3 text-sm font-bold text-signal-foreground disabled:opacity-60";
function Photo({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return url ? <img src={url} alt={file.name} className="size-16 rounded-lg object-cover" /> : null;
}

export default function Market() {
  const [category, choose] = useState<Category>("ANY");
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [pickupEdited, editPickup] = useState(false);
  const [deliveryEdited, editDelivery] = useState(false);
  const [scheduled, schedule] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [summary, setSummary] = useState("");
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (result) top.current?.focus();
  }, [result]);
  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    if (!from || !to || pickupEdited || deliveryEdited)
      return setError("Choose both addresses from the suggestions.");
    if (from.lat === to.lat && from.lng === to.lng)
      return setError("Choose a different delivery address.");
    const pickup = scheduled ? String(data.get("time")) + ":00+02:00" : null;
    if (pickup && !(Date.parse(pickup) > Date.now()))
      return setError("Choose a future pickup time in South Africa.");
    setError("");
    setPending(true);
    try {
      const point = (place: Place) => ({ lat: place.lat, lng: place.lng });
      const response = await fetch("/api/v1/market/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-TAMP-Request": "1" },
        body: JSON.stringify({
          origin: point(from),
          destination: point(to),
          category,
          pickup,
          weightKg: Number(data.get("weight")) || null,
          volumeM3: Number(data.get("volume")) || null,
          assistance: data.has("assistance"),
          covered: data.has("covered"),
        }),
      });
      if (!response.ok) throw new Error();
      const found: Result = await response.json();
      if (!Array.isArray(found.vehicles)) throw new Error();
      setSummary(
        pickup
          ? new Date(pickup).toLocaleString("en-ZA", {
              dateStyle: "medium",
              timeStyle: "short",
              hour12: true,
              timeZone: "Africa/Johannesburg",
            }) + " SAST"
          : "As soon as possible",
      );
      setResult(found);
    } catch {
      setError("We couldn’t search right now. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-graphite">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 text-xs font-bold sm:text-sm">
          <Link to="/">
            <img className="w-24 sm:w-32" src="/tamp-logo-transparent.webp" alt="TAMP home" />
          </Link>
          <Link className="ml-auto" to="/register?role=transporter">
            List a vehicle
          </Link>
          <Link className="rounded-lg border border-border px-3 py-2" to="/login">
            Sign in
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
        <p className="mb-3 inline-block border-l-4 border-signal pl-3 text-xs font-bold uppercase tracking-widest">
          TAMP Market
        </p>
        <h1
          ref={top}
          tabIndex={-1}
          className="text-3xl font-extrabold tracking-tight outline-none sm:text-5xl"
        >
          {result ? "Nearby transport" : "What are you moving?"}
        </h1>
        <form hidden={!!result} onSubmit={search}>
          <p className="mt-3 text-sm text-muted-foreground">
            Choose a vehicle or compare local options. No account needed.
          </p>
          <fieldset disabled={pending} className="mt-6 min-w-0 space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {(Object.keys(types) as Category[]).map((key) => {
                const [name, asset, caption] = types[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === category}
                    className={`rounded-2xl border p-3 text-left transition hover:border-signal ${key === category ? "border-signal bg-signal/10 ring-1 ring-signal" : "border-border bg-graphite"}`}
                    onClick={() => choose(key)}
                  >
                    {asset ? (
                      <img
                        src={`/fleet/tamp-${asset}.webp`}
                        alt=""
                        className="h-20 w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-20 items-end justify-center gap-1 pb-4" aria-hidden>
                        {[3, 5, 7].map((n) => (
                          <span
                            key={n}
                            className="w-6 rounded-sm bg-signal"
                            style={{ height: n * 8 }}
                          />
                        ))}
                      </div>
                    )}
                    <span className="block text-sm font-bold">{name}</span>
                    <span className="text-xs text-muted-foreground">{caption}</span>
                  </button>
                );
              })}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-graphite p-5">
                <h2 className="text-lg font-bold">Route and pickup</h2>
                <div>
                  <p className="mb-1 text-xs font-semibold">Pickup</p>
                  <AddressInput
                    value={from}
                    onSelect={(p) => {
                      setFrom(p);
                      editPickup(false);
                    }}
                    onTextEdit={() => editPickup(true)}
                    placeholder="Pickup address"
                  />
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold">Delivery</p>
                  <AddressInput
                    value={to}
                    onSelect={(p) => {
                      setTo(p);
                      editDelivery(false);
                    }}
                    onTextEdit={() => editDelivery(true)}
                    placeholder="Delivery address"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {["As soon as possible", "Schedule pickup"].map((label, i) => (
                    <button
                      type="button"
                      key={label}
                      aria-pressed={scheduled === !!i}
                      onClick={() => schedule(!!i)}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold ${scheduled === !!i ? "bg-signal text-signal-foreground" : "border border-border"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {scheduled && (
                  <label className="block text-xs font-semibold">
                    Pickup date and time (SAST)
                    <input name="time" required type="datetime-local" className={input} />
                  </label>
                )}
              </section>
              <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-graphite p-5 text-xs font-semibold">
                <h2 className="text-lg font-bold">Your goods</h2>
                <label className="block">
                  Description (optional)
                  <textarea
                    className={input}
                    maxLength={1000}
                    placeholder="A single bed, a desk and four boxes"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    Weight (kg)
                    <input
                      className={input}
                      name="weight"
                      type="number"
                      min="0.01"
                      max="200000"
                      step="0.01"
                      placeholder="If known"
                    />
                  </label>
                  <label>
                    Volume (m³)
                    <input
                      className={input}
                      name="volume"
                      type="number"
                      min="0.01"
                      max="10000"
                      step="0.01"
                      placeholder="If known"
                    />
                  </label>
                </div>
                <label className="flex gap-2">
                  <input type="checkbox" name="assistance" />
                  Help loading and offloading
                </label>
                <label className="flex gap-2">
                  <input type="checkbox" name="covered" />
                  Covered cargo area
                </label>
                <label className="block">
                  Add photos (optional)
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="mt-2 block w-full font-normal file:mr-2 file:rounded-lg file:bg-steel file:p-2"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (
                        files.length > 4 ||
                        files.some(
                          (file) =>
                            file.size > 5 * 1024 * 1024 ||
                            !["image/jpeg", "image/png", "image/webp"].includes(file.type),
                        )
                      ) {
                        e.target.value = "";
                        setPhotos([]);
                        setError("Choose up to four JPG, PNG or WebP photos, each under 5 MB.");
                      } else {
                        setPhotos(files);
                        setError("");
                      }
                    }}
                  />
                </label>
                {photos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {photos.map((file, i) => (
                      <Photo key={i} file={file} />
                    ))}
                  </div>
                )}
                <p className="font-normal text-muted-foreground">
                  Notes and photos stay on this page. Search uses the route, timing, measurements
                  and options you select.
                </p>
              </section>
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <button type="submit" className={button + " w-full"}>
              {pending ? "Finding vehicles…" : "Find nearby transport"}
            </button>
          </fieldset>
        </form>
        {result && (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#131d22] p-5 text-white">
              <div>
                <p className="text-lg font-bold">
                  {from?.label} → {to?.label}
                </p>
                <p className="mt-2 text-sm text-white/80">
                  {summary} · {result.distanceKm} km · About {result.durationMin} min
                </p>
                <p className="mt-1 text-xs text-white/70">
                  {result.estimated
                    ? "Approximate distance and time. Road routing unavailable."
                    : "Estimated drive time excludes loading and live traffic."}
                </p>
              </div>
              <button
                className={button}
                onClick={() => {
                  setResult(null);
                  top.current?.focus();
                }}
              >
                Edit search
              </button>
            </div>
            {result.vehicles.length ? (
              <>
                <p className="text-sm">
                  Best matches first. Estimates use the higher of the minimum charge and the
                  distance rate. Extras may apply. Confirm availability and final pricing with the
                  transporter.
                </p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {result.vehicles.map((v, i) => (
                    <article key={i} className="rounded-2xl border border-border bg-graphite p-5">
                      <div className="flex flex-wrap justify-between gap-2 text-sm font-bold">
                        <span className="rounded-full bg-signal px-3 py-1 text-black">
                          {v.score}/100 match
                        </span>
                        <span>
                          Est.{" "}
                          {v.estimateZar.toLocaleString("en-ZA", {
                            style: "currency",
                            currency: "ZAR",
                          })}
                        </span>
                      </div>
                      <img
                        src={`/fleet/tamp-${types[v.category][1]}.webp`}
                        alt=""
                        className="h-36 w-full object-contain"
                      />
                      <p className="text-xs text-muted-foreground">
                        Illustration · Within approximately {v.pickupBandKm} km of pickup
                      </p>
                      <h2 className="mt-3 text-xl font-bold">{types[v.category][0]}</h2>
                      <p className="text-sm">
                        {v.provider} · Verified ·{" "}
                        {v.rating == null ? "No ratings yet" : v.rating.toFixed(1) + "/5"}
                      </p>
                      <p className="my-3 border-y border-border py-3 text-sm">
                        {v.payloadKg} kg payload ·{" "}
                        {v.volumeM3 ? v.volumeM3 + " m³" : "Confirm cargo space"}
                      </p>
                      <p className="text-xs">
                        {v.covered ? "Covered" : "Uncovered"} ·{" "}
                        {v.assistance ? "Loading help available" : "Self-loading"}
                      </p>
                      <details className="mt-4 border-t border-border pt-3 text-sm">
                        <summary className="cursor-pointer font-bold">Why this match?</summary>
                        {Object.entries(v.breakdown).map(([name, points]) => (
                          <div key={name} className="mt-2 flex justify-between capitalize">
                            {name}
                            <span className="font-mono">{points} pts</span>
                          </div>
                        ))}
                      </details>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-border p-6">
                <h2 className="font-bold">No vehicles match this search</h2>
                <p className="mt-2 text-sm">
                  Try another pickup time or select Help me choose to search all vehicle sizes.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
