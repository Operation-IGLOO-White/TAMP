import { cloneElement, useId, useState, type ReactElement } from "react";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { AddressInput } from "@/components/tamp/AddressInput";
import { contractRequest, type FreightContract, type ContractTerms } from "@/fns/freight-contracts";
import type { BodyType, CargoType, Place } from "@/types/domain";
import { ContractTermsView } from "./ContractTermsView";
import { days, label } from "./contract-format";
const bodies: Record<CargoType, BodyType[]> = {
  GENERAL_PALLETISED: ["TAUTLINER", "FLATBED", "DROPSIDE", "BOX_TRUCK", "CRANE_TRUCK"],
  BULK_DRY: ["TIPPER", "SIDE_TIPPER"],
  BULK_LIQUID: ["TANKER"],
  REFRIGERATED: ["REFRIGERATED"],
  ABNORMAL: ["LOWBED", "FLATBED"],
  CONTAINERISED: ["FLATBED", "CONTAINER_SKELETAL"],
  LIVESTOCK: ["LIVESTOCK_CARRIER", "DROPSIDE"],
  VEHICLES: ["CAR_CARRIER"],
  HAZARDOUS: ["TANKER", "TAUTLINER"],
};
const steps = ["Route", "Requirements", "Schedule & rates", "Review"];
const field =
  "min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-signal";
function Field({ title, children }: { title: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2 text-xs font-semibold">
      <label className="block" htmlFor={id}>
        {title}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}
export function ContractEditor({
  existing,
  done,
  cancel,
}: {
  existing?: FreightContract;
  done: (record: FreightContract) => void;
  cancel: () => void;
}) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(existing?.title ?? "");
  const [origin, setOrigin] = useState<Place | null>(existing?.origin ?? null);
  const [destination, setDestination] = useState<Place | null>(existing?.destination ?? null);
  const [cargo, setCargo] = useState<CargoType>(existing?.cargoType ?? "BULK_DRY");
  const [bodyTypes, setBodies] = useState<BodyType[]>(existing?.bodyTypes ?? []);
  const [vehicles, setVehicles] = useState(String(existing?.requiredVehicles ?? ""));
  const [drivers, setDrivers] = useState(String(existing?.driversPerTruck ?? 1));
  const [loads, setLoads] = useState(String(existing?.loadsPerWeek ?? ""));
  const [starts, setStarts] = useState(existing?.startsOn ?? "");
  const [ends, setEnds] = useState(existing?.endsOn ?? "");
  const [weekdays, setWeekdays] = useState<number[]>(existing?.weekdays ?? []);
  const [pickup, setPickup] = useState(existing?.pickupTime ?? "");
  const [amount, setAmount] = useState(existing?.rateAmount ?? "");
  const [basis, setBasis] = useState<ContractTerms["rateBasis"]>(existing?.rateBasis ?? "PER_LOAD");
  const [vat, setVat] = useState<ContractTerms["vat"]>(existing?.vat ?? "excl");
  const [payment, setPayment] = useState(existing?.paymentTerms ?? "");
  const [instructions, setInstructions] = useState(existing?.instructions ?? "");
  const [error, setError] = useState("");
  const terms = (): ContractTerms => ({
    title: title.trim(),
    origin: origin!,
    destination: destination!,
    cargoType: cargo,
    bodyTypes,
    requiredVehicles: Number(vehicles),
    driversPerTruck: Number(drivers),
    loadsPerWeek: Number(loads),
    startsOn: starts,
    endsOn: ends,
    weekdays,
    pickupTime: pickup,
    rateAmount: amount,
    rateBasis: basis,
    vat,
    paymentTerms: payment.trim(),
    instructions: instructions.trim(),
  });
  const validStep = () => {
    if (step === 0 && (title.trim().length < 3 || !origin || !destination))
      return "Enter a contract name and select both addresses from the suggestions.";
    if (
      step === 1 &&
      (!bodyTypes.length ||
        !Number.isInteger(Number(vehicles)) ||
        Number(vehicles) < 1 ||
        Number(vehicles) > 10000 ||
        !Number.isInteger(Number(drivers)) ||
        Number(drivers) < 1 ||
        Number(drivers) > 100 ||
        !Number.isInteger(Number(loads)) ||
        Number(loads) < 1 ||
        Number(loads) > 100000)
    )
      return "Choose a vehicle type and enter valid vehicle, driver and weekly load quantities.";
    if (
      step === 2 &&
      (!starts ||
        !ends ||
        ends < starts ||
        !weekdays.length ||
        !pickup ||
        Number(amount) <= 0 ||
        !Number.isFinite(Number(amount)) ||
        payment.trim().length < 3)
    )
      return "Complete the dates, service days, pickup time, rate and payment terms. End date must follow start date.";
    return "";
  };
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await contractRequest<FreightContract>(
        existing ? `/${existing.id}` : "",
        existing ? "PUT" : "POST",
        { ...terms(), ...(existing ? { revision: existing.revision } : { requestId }) },
      );
      toast.success(existing ? "Contract draft updated" : "Contract draft created");
      done(result);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Please try saving again.";
      setError(message);
      toast.error("Contract was not saved", { description: message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-2xl border border-border bg-card shadow-sm">
      <div className="border-b border-border p-4 sm:p-6">
        <h2 className="font-bold">
          {existing ? "Edit contract draft" : "Create a freight contract"}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Define the ongoing requirement. Fields marked * are required.
        </p>
        <ol className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {steps.map((name, index) => (
            <li
              key={name}
              aria-current={step === index ? "step" : undefined}
              className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${index === step ? "border-signal bg-signal/10" : "border-border text-muted-foreground"}`}
            >
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-full ${index <= step ? "bg-signal text-black" : "bg-muted"}`}
              >
                {index < step ? <Check className="size-3" /> : index + 1}
              </span>
              {name}
            </li>
          ))}
        </ol>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const message = validStep();
          setError(message);
          if (message) {
            toast.error("Review your contract details", { description: message });
            return;
          }
          if (step < 3) setStep(step + 1);
          else void submit();
        }}
        className="p-4 sm:p-6"
      >
        <fieldset disabled={busy} className="min-w-0">
          {step === 0 && (
            <div className="grid gap-5">
              <Field title="Contract name *">
                <input
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className={field}
                />
              </Field>
              <div className="grid gap-5 md:grid-cols-2">
                <div role="group" aria-label="Collection origin">
                  <p className="mb-2 text-xs font-semibold">Collection origin *</p>
                  <AddressInput
                    value={origin}
                    onSelect={setOrigin}
                    onTextEdit={() => setOrigin(null)}
                  />
                </div>
                <div role="group" aria-label="Delivery destination">
                  <p className="mb-2 text-xs font-semibold">Delivery destination *</p>
                  <AddressInput
                    value={destination}
                    onSelect={setDestination}
                    onTextEdit={() => setDestination(null)}
                  />
                </div>
              </div>
              <Field title="Site and operating instructions">
                <textarea
                  maxLength={3000}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className={field}
                  rows={3}
                />
              </Field>
            </div>
          )}
          {step === 1 && (
            <div className="space-y-5">
              <Field title="Cargo type *">
                <select
                  className={field}
                  value={cargo}
                  onChange={(e) => {
                    setCargo(e.target.value as CargoType);
                    setBodies([]);
                  }}
                >
                  {Object.keys(bodies).map((c) => (
                    <option key={c} value={c}>
                      {label(c)}
                    </option>
                  ))}
                </select>
              </Field>
              <fieldset>
                <legend className="mb-2 text-xs font-semibold">Suitable vehicle bodies *</legend>
                <div className="flex flex-wrap gap-2">
                  {bodies[cargo].map((body) => (
                    <button
                      type="button"
                      key={body}
                      aria-pressed={bodyTypes.includes(body)}
                      onClick={() =>
                        setBodies(
                          bodyTypes.includes(body)
                            ? bodyTypes.filter((b) => b !== body)
                            : [...bodyTypes, body],
                        )
                      }
                      className={`min-h-11 rounded-xl border px-4 text-xs font-semibold ${bodyTypes.includes(body) ? "border-signal bg-signal/10" : "border-border"}`}
                    >
                      {label(body)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-5 md:grid-cols-2">
                <Field title="Vehicles required *">
                  <input
                    required
                    type="number"
                    min={1}
                    max={10000}
                    step={1}
                    value={vehicles}
                    onChange={(e) => setVehicles(e.target.value)}
                    className={field}
                  />
                </Field>
                <Field title="Drivers per truck *">
                  <input
                    required
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={drivers}
                    onChange={(e) => setDrivers(e.target.value)}
                    className={field}
                  />
                </Field>
                <Field title="Total loads per week *">
                  <input
                    required
                    type="number"
                    min={1}
                    max={100000}
                    step={1}
                    value={loads}
                    onChange={(e) => setLoads(e.target.value)}
                    className={field}
                  />
                </Field>
              </div>
              <p className="text-xs font-semibold text-signal">
                {Number(vehicles) > 0 && Number(drivers) > 0
                  ? `${Number(vehicles) * Number(drivers)} drivers required across the fleet`
                  : "Set your driver requirement per truck."}
              </p>
              <p className="text-xs text-muted-foreground">
                This records the staffing requirement; drivers are assigned later in Dispatch.
              </p>
              <p className="text-xs text-muted-foreground">
                Weekly loads are the total across all required vehicles, not a per-vehicle target.
                For 20 vehicles doing 3 loads each, enter 60.
              </p>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-5">
              <div className="grid gap-5 md:grid-cols-3">
                <Field title="Contract starts *">
                  <input
                    required
                    type="date"
                    min="1900-01-01"
                    max="9999-12-31"
                    value={starts}
                    onChange={(e) => setStarts(e.target.value)}
                    className={field}
                  />
                </Field>
                <Field title="Contract ends *">
                  <input
                    required
                    type="date"
                    min={starts || "1900-01-01"}
                    max="9999-12-31"
                    value={ends}
                    onChange={(e) => setEnds(e.target.value)}
                    className={field}
                  />
                </Field>
                <Field title="Preferred pickup time (SAST) *">
                  <input
                    required
                    type="time"
                    value={pickup}
                    onChange={(e) => setPickup(e.target.value)}
                    className={field}
                  />
                </Field>
              </div>
              <fieldset>
                <legend className="mb-2 text-xs font-semibold">Service days *</legend>
                <div className="flex flex-wrap gap-2">
                  {days.map((day, index) => (
                    <button
                      type="button"
                      key={day}
                      aria-pressed={weekdays.includes(index)}
                      onClick={() =>
                        setWeekdays(
                          weekdays.includes(index)
                            ? weekdays.filter((d) => d !== index)
                            : [...weekdays, index],
                        )
                      }
                      className={`min-h-11 rounded-xl border px-3 text-xs ${weekdays.includes(index) ? "border-signal bg-signal/10 font-bold" : "border-border"}`}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-5 md:grid-cols-3">
                <Field title="Proposed rate (ZAR) *">
                  <input
                    required
                    type="number"
                    min="0.01"
                    max="100000000"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className={field}
                  />
                </Field>
                <Field title="Rate basis *">
                  <select
                    value={basis}
                    onChange={(e) => setBasis(e.target.value as typeof basis)}
                    className={field}
                  >
                    <option value="PER_LOAD">Per load</option>
                    <option value="PER_TON">Per metric tonne</option>
                  </select>
                </Field>
                <Field title="VAT treatment *">
                  <select
                    value={vat}
                    onChange={(e) => setVat(e.target.value as typeof vat)}
                    className={field}
                  >
                    <option value="excl">Excluding VAT</option>
                    <option value="incl">Including VAT</option>
                  </select>
                </Field>
              </div>
              <Field title="Payment terms *">
                <textarea
                  required
                  minLength={3}
                  maxLength={1000}
                  value={payment}
                  onChange={(e) => setPayment(e.target.value)}
                  rows={3}
                  className={field}
                />
              </Field>
            </div>
          )}
          {step === 3 && (
            <ContractTermsView
              contract={{
                ...terms(),
                ...(existing ? { id: existing.id, companyName: existing.companyName } : {}),
              }}
            />
          )}
        </fieldset>
        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <button
            disabled={busy}
            type="button"
            onClick={cancel}
            className="min-h-11 rounded-xl border border-border px-4 text-xs font-semibold"
          >
            Cancel
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep(step - 1);
                  setError("");
                }}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-border px-4 text-xs font-semibold"
              >
                <ChevronLeft className="size-4" />
                Back
              </button>
            )}
            <button
              disabled={busy}
              type="submit"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-signal px-5 text-xs font-bold text-black disabled:opacity-50"
            >
              {busy ? "Saving…" : step === 3 ? "Save contract draft" : "Continue"}
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
