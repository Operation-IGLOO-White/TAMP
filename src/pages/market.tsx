import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, Layers3 } from "lucide-react";
import { GuestQuotes, RequestPrice } from "@/components/tamp/MarketQuotes";
import { Link, useLocation } from "react-router-dom";
import { AddressInput } from "@/components/tamp/AddressInput";
import type { Place } from "@/types/domain";

const types = {
  ANY: ["Help me choose", "", "Compare all sizes"],
  BAKKIE: ["Bakkie", "bakkie", "Boxes and appliances"],
  PANEL_VAN: ["Panel van", "panel-van", "Luggage and parcels"],
  MINI_TRUCK: ["Mini truck", "box-truck", "Room moves"],
  MEDIUM_TRUCK: ["Medium truck", "dropside", "Furniture and stock"],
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
    listing: string;
    providerGroup: number;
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
  const { hash } = useLocation();
  const [selected, select] = useState<string[]>([]);
  const [move, setMove] = useState<object>({});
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
      const criteria = {
        origin: point(from),
        destination: point(to),
        category,
        pickup,
        weightKg: Number(data.get("weight")) || null,
        volumeM3: Number(data.get("volume")) || null,
        assistance: data.has("assistance"),
        covered: data.has("covered"),
      };
      const response = await fetch("/api/v1/market/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-TAMP-Request": "1" },
        body: JSON.stringify(criteria),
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
      setMove({
        search: criteria,
        pickupLabel: from.label,
        deliveryLabel: to.label,
        notes: data.get("notes"),
      });
      select([]);
      setResult(found);
    } catch {
      setError("We couldn’t search right now. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }
  if (hash.startsWith("#quote=")) return <GuestQuotes link={hash.slice(7)} />;
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-graphite">
        <nav className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-8 text-xs font-bold sm:text-sm">
          <Link to="/">
            <img className="w-16 sm:w-28" src="/tamp-logo-transparent.webp" alt="TAMP home" />
          </Link>
          <span className="border-l border-border pl-3 text-base font-extrabold tracking-tight sm:text-xl">
            Market
          </span>
          <Link className="ml-auto" to="/register?role=transporter">
            List a vehicle
          </Link>
          <Link className="rounded-full bg-foreground px-4 py-2 text-background" to="/login">
            Sign in
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-10">
        <h1
          ref={top}
          tabIndex={-1}
          className={result ? "text-3xl font-extrabold tracking-tight outline-none" : "sr-only"}
        >
          {result ? "Nearby transport" : "Find local transport"}
        </h1>
        <form hidden={!!result} onSubmit={search}>
          <fieldset disabled={pending} className="min-w-0">
            <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr] lg:gap-8">
              <div className="min-w-0">
                <div className="relative isolate overflow-hidden rounded-3xl bg-[#10191d] px-5 pt-7 pb-11 text-white sm:px-8 sm:pt-9 sm:pb-14">
                  <div
                    aria-hidden
                    className="absolute -right-[4%] top-[13%] -z-10 aspect-square w-[43%] rounded-full bg-gradient-to-br from-[#ffdb4b] to-[#efa800] ring-1 ring-white/25 ring-offset-[14px] ring-offset-transparent"
                  />
                  <div
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 -z-10 h-[22%] bg-gradient-to-b from-[#42494c] to-[#11191f]"
                  />
                  <img
                    key={category}
                    alt=""
                    src={"/fleet/tamp-" + (types[category][1] || "panel-van") + ".webp"}
                    className="absolute bottom-[8%] right-[1%] -z-10 h-[58%] w-[49%] object-contain object-bottom drop-shadow-xl motion-safe:animate-in motion-safe:fade-in"
                  />
                  <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#ffca12]">
                    Independent drivers
                  </p>
                  <h2 className="mt-3 text-[clamp(1.45rem,4vw,3rem)] font-extrabold leading-[1.04] tracking-[-.05em]">
                    What are
                    <br />
                    you moving?
                  </h2>
                  <p className="mt-3 max-w-[48%] text-xs text-white/90 sm:text-sm">
                    No sign-in needed.
                  </p>
                </div>
                <h2 className="mb-4 mt-7 text-lg font-extrabold tracking-tight">
                  Choose a vehicle
                </h2>
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  {(Object.keys(types) as Category[]).map((key) => {
                    const [name, asset, caption] = types[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={key === category}
                        className={`relative min-w-0 rounded-2xl border ${key === "ANY" ? "col-span-2 flex items-center justify-center gap-3 [&_div]:!mt-0 [&_div]:!h-7 [&_svg]:!size-5 [&_span]:!mt-0" : ""} px-1 py-3 transition hover:border-signal sm:p-4 ${key === category ? "border-signal bg-signal/10 ring-1 ring-signal" : "border-border bg-graphite"}`}
                        onClick={() => choose(key)}
                      >
                        {category === key && (
                          <Check
                            aria-hidden
                            className="absolute right-2 top-2 size-4 rounded-full bg-signal p-0.5 text-black"
                            strokeWidth={3}
                          />
                        )}
                        {asset ? (
                          <img
                            src={`/fleet/tamp-${asset}.webp`}
                            alt=""
                            className="mt-2 h-12 w-full object-contain sm:h-16"
                          />
                        ) : (
                          <div className="mt-2 grid h-12 place-items-center sm:h-16">
                            <Layers3 aria-hidden className="size-8 sm:size-10" strokeWidth={1.5} />
                          </div>
                        )}
                        <span className="mt-2 block text-[11px] font-bold sm:text-sm">{name}</span>
                        <span className="mt-1 hidden text-xs text-muted-foreground sm:block">
                          {caption}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="min-w-0 rounded-3xl border border-border bg-graphite p-5 shadow-sm sm:p-7">
                <section className="min-w-0 space-y-4 [&_input[type=text]]:py-3">
                  <h2 className="text-2xl font-extrabold tracking-tight">Plan your move</h2>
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
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-background p-1">
                    {["As soon as possible", "Schedule pickup"].map((label, i) => (
                      <button
                        type="button"
                        key={label}
                        aria-pressed={scheduled === !!i}
                        onClick={() => schedule(!!i)}
                        className={`rounded-lg px-1 py-3 text-xs font-semibold ${scheduled === !!i ? "bg-signal text-signal-foreground" : "text-muted-foreground"}`}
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
                <section className="mt-5 space-y-4 border-t border-border pt-5 text-xs font-semibold">
                  <h2 className="text-base font-bold">
                    Cargo details{" "}
                    <span className="text-xs font-normal text-muted-foreground">(optional)</span>
                  </h2>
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
                  <label className="flex items-center gap-2">
                    <input className="size-4 accent-signal" type="checkbox" name="assistance" />
                    Help loading and offloading
                  </label>
                  <label className="flex items-center gap-2">
                    <input className="size-4 accent-signal" type="checkbox" name="covered" />
                    Covered cargo area
                  </label>
                  <details className="group border-t border-border pt-4">
                    <summary className="flex cursor-pointer items-center justify-between text-sm font-bold">
                      Notes and photos
                      <ChevronDown className="size-4 group-open:rotate-180" />
                    </summary>
                    <div className="mt-4 space-y-3">
                      <label className="block">
                        Description (optional)
                        <textarea
                          name="notes"
                          className={input}
                          maxLength={1000}
                          placeholder="A single bed, a desk and four boxes"
                        />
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
                              setError(
                                "Choose up to four JPG, PNG or WebP photos, each under 5 MB.",
                              );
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
                        Notes and photos are shared only when you send an offer.
                      </p>
                    </div>
                  </details>
                </section>
                {error && (
                  <p role="alert" className="mt-4 text-sm text-danger">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  className={button + " mt-6 flex w-full items-center justify-center gap-3 py-4"}
                >
                  {pending ? "Finding vehicles…" : "Find nearby transport"}
                  <ArrowRight className="size-4" aria-hidden />
                </button>
              </div>
            </div>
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
                  <strong className="mb-2 block text-lg">
                    {result.vehicles.length} {result.vehicles.length === 1 ? "vehicle" : "vehicles"}{" "}
                    found
                  </strong>
                  Best matches first. Estimates use the higher of the minimum charge and the
                  distance rate. Extras may apply. Confirm availability and final pricing with the
                  driver.
                </p>
                <p className="text-sm font-bold">
                  Choose up to three drivers. Select one vehicle per driver.
                </p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {result.vehicles.map((v, i) => (
                    <article
                      key={i}
                      className="overflow-hidden rounded-2xl border border-border bg-graphite p-5 shadow-sm"
                    >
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
                        className="my-4 h-40 w-full rounded-xl bg-gradient-to-b from-[#fafafa] to-[#ebeae5] object-contain p-3"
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
                      <button
                        type="button"
                        aria-pressed={selected.includes(v.listing)}
                        disabled={
                          !selected.includes(v.listing) &&
                          (selected.length >= 3 ||
                            result.vehicles.some(
                              (other) =>
                                selected.includes(other.listing) &&
                                other.providerGroup === v.providerGroup,
                            ))
                        }
                        className={
                          button +
                          " mt-4 w-full aria-pressed:bg-foreground aria-pressed:text-background"
                        }
                        onClick={() =>
                          select((prev) =>
                            prev.includes(v.listing)
                              ? prev.filter((id) => id !== v.listing)
                              : [...prev, v.listing],
                          )
                        }
                      >
                        {selected.includes(v.listing) ? "Selected · Remove" : "Select for offer"}
                      </button>
                    </article>
                  ))}
                </div>
                {selected.length > 0 && (
                  <>
                    <div id="offer">
                      <RequestPrice
                        vehicles={result.vehicles.filter((v) => selected.includes(v.listing))}
                        move={move}
                        photos={photos}
                      />
                    </div>
                    <button
                      onClick={() =>
                        document.getElementById("offer")?.scrollIntoView({ behavior: "smooth" })
                      }
                      className={button + " sticky bottom-4 shadow-lg"}
                    >
                      Review selection ({selected.length})
                    </button>
                  </>
                )}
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
