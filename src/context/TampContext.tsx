import { replaceEqualDeep } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import {
  fetchMe,
  login as authLogin,
  logout as authLogout,
  updateProfile as updateProfileCmd,
} from "@/fns/auth";
import {
  acceptMatchCmd,
  acceptRequestCmd,
  advanceTripCmd,
  cancelTripCmd,
  confirmMatchCmd,
  declineMatchCmd,
  requestJobCmd,
  reportIncidentCmd,
  type PodInput,
  type OperationalIncidentKind,
} from "@/fns/commands";
import type { OfferProof } from "@/fns/commands";
import { applyDelta, loadState, type SnapshotDelta } from "@/fns/snapshot";
import { bodyTypesForCargo, scoreLoadAgainstTrucks } from "@/fns/matching";
import { runIncidentAction, type IncidentAction } from "@/fns/operations";
import { runInvoiceAction, type InvoiceAction } from "@/fns/finance";
import { runDispatchAction, type DispatchAction } from "@/fns/dispatch";
import { priceLoadMoney } from "@/fns/pricing";
import { activeMatchForLoad, tripForMatch } from "@/lib/tamp-selectors";
import type {
  Acceptance,
  AuditEvent,
  BodyType,
  CargoType,
  Dispute,
  DispatchAssignment,
  DisputeCategory,
  FuelLog,
  FinancialTransaction,
  Invoice,
  Load,
  LoadStop,
  MaintenanceKind,
  MaintenanceTask,
  Match,
  Party,
  Proof,
  Rating,
  Reservation,
  Role,
  Trip,
  TripIncident,
  TripStatus,
  TruckPosting,
  VerificationStatus,
  Vehicle,
  VehicleDriverAssignment,
} from "@/types/domain";

const STORAGE_KEY = "tamp-state-v4";

// Auto-sign-out after this much inactivity (mouse/keys/scroll/touch reset it).
const IDLE_TIMEOUT_MS = 30 * 60_000; // 30 minutes

interface State {
  role: Role;
  parties: Party[];
  loads: Load[];
  trucks: TruckPosting[];
  vehicles: Vehicle[];
  vehicleDriverAssignments: VehicleDriverAssignment[];
  matches: Match[];
  trips: Trip[];
  ratings: Rating[];
  disputes: Dispute[];
  acceptances: Acceptance[];
  reservations: Reservation[];
  audit: AuditEvent[];
  fuelLogs: FuelLog[];
  maintenance: MaintenanceTask[];
  proofs: Proof[];
  incidents: TripIncident[];
  invoices: Invoice[];
  transactions: FinancialTransaction[];
  dispatches: DispatchAssignment[];
  sidebarCollapsed: boolean;
  notificationsReadAt: Record<Role, string>;
}

// EVT-## catalogue — spec §10.4.
const EVT = {
  LOAD_POSTED: "EVT-10",
  LOAD_CANCELLED: "EVT-12",
  USER_REGISTERED: "EVT-11",
  TRUCK_POSTED: "EVT-30",
  TRUCK_UPDATED: "EVT-33",
  DRIVER_ASSIGNED: "EVT-31",
  BACKHAUL_RESERVED: "EVT-25",
  BACKHAUL_RELEASED: "EVT-26",
  MATCH_OFFERED: "EVT-20",
  MATCH_ACCEPTED: "EVT-21",
  MATCH_REJECTED: "EVT-22",
  ENGAGEMENT_CONFIRMED: "EVT-23",
  JOB_REQUESTED: "EVT-27",
  TRIP_STATUS_CHANGED: "EVT-32",
  DISPUTE_RAISED: "EVT-40",
  DISPUTE_RESOLVED: "EVT-41",
  RATING_SUBMITTED: "EVT-50",
  VERIFICATION_CHANGED: "EVT-60",
  PROOF_CAPTURED: "EVT-70",
  MAINTENANCE_LOGGED: "EVT-71",
  MAINTENANCE_DONE: "EVT-72",
  FUEL_LOGGED: "EVT-73",
} as const;

const ACTOR_BY_ROLE: Record<Role, string> = {
  FREIGHT_OWNER: "P-OWNER-1",
  TRANSPORTER: "P-TRANS-1",
  DRIVER: "P-DRIVER-1",
  ADMIN: "P-ADMIN-1",
};

interface NewLoadInput {
  ownerId: string;
  customerId?: string;
  templateId?: string;
  cargoType: CargoType;
  weightKg: number;
  volumeM3?: number | undefined;
  trucksRequired?: number;
  pricingMode?: "PLATFORM" | "CUSTOM";
  rateBasis?: "PER_TRIP" | "PER_TRUCK" | "PER_TONNE" | "PER_KM";
  offeredRate?: Load["offeredRate"];
  origin: Load["origin"];
  destination: Load["destination"];
  distanceKm: number;
  pickupWindow: Load["pickupWindow"];
  deliveryBy: string;
  specialRequirements?: string | undefined;
  stops?: LoadStop[];
  recurrence?: NonNullable<Load["recurrence"]>;
}

interface NewPartyInput {
  role: Role;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  province: string;
  kycDocumentName?: string | undefined;
}

interface NewTruckInput {
  allowLoadSharing?: boolean;
  transportDimensions?: Exclude<TruckPosting["transportDimensions"], undefined>;
  transporterId: string;
  driverId?: string | undefined;
  registration: string;
  bodyType: BodyType;
  payloadCapacityKg: number;
  volumeCapacityM3?: number;
  currentLocation: TruckPosting["currentLocation"];
  availableFrom: string;
  availableTo: string;
  preferredLanes?: TruckPosting["preferredLanes"];
  photos?: string[];
  documents?: string[];
  vin?: string;
  make?: string;
  model?: string;
  year?: number;
  licenceNumber: string;
  licenceExpiry: string;
  alwaysAvailable?: boolean;
}

interface Store extends State {
  me: Party;
  authParty: Party | null; // the logged-in account (null until login)
  authReady: boolean; // false until the session check resolves
  login: (email: string, password: string) => ReturnType<typeof authLogin>;
  logout: () => Promise<void>;
  refreshDomain: () => Promise<void>;
  refreshAuth: () => Promise<Party | null>;
  setRole: (r: Role) => void;
  updateProfile: (patch: Partial<Party>) => Promise<void>;
  setVerification: (partyId: string, status: VerificationStatus) => void;
  toggleSidebar: () => void;
  markNotificationsRead: () => void;
  registerParty: (p: NewPartyInput) => string;
  addLoad: (l: NewLoadInput) => Promise<void>;
  updateLoad: (loadId: string, l: NewLoadInput) => Promise<void>;
  cancelLoad: (loadId: string) => void;
  repostLoad: (loadId: string) => Promise<void>;
  addTruck: (t: NewTruckInput) => Promise<void>;
  updateTruck: (
    truckId: string,
    patch: Partial<TruckPosting>,
  ) => Promise<void>;
  assignDriver: (truckId: string, driverId: string) => void;
  linkDriver: (truckId: string, driver: Party) => void;
  requestJob: (load: Load, truckId: string, score: number, proof: OfferProof) => Promise<void>;
  acceptRequest: (loadId: string, truckId: string, proof: OfferProof) => Promise<void>;
  withdrawRequest: (loadId: string, truckId: string) => void;
  reserveBackhaul: (truckId: string, loadId: string) => void;
  releaseReservation: (truckId: string, loadId: string) => void;
  acceptMatch: (loadId: string, truckId: string, proof: OfferProof) => Promise<void>;
  rejectMatch: (loadId: string, truckId: string) => void;
  confirmMatch: (loadId: string, truckId: string | undefined, proof: OfferProof) => Promise<void>;
  declineMatch: (loadId: string, truckId: string) => Promise<void>;
  advanceTrip: (loadId: string, proof?: PodInput, tripId?: string) => Promise<boolean>;
  reportIncident: (
    loadId: string,
    kind: OperationalIncidentKind,
    description: string,
    delayMinutes?: number,
  ) => Promise<boolean>;
  cancelTrip: (loadId: string, reason: string, truckId?: string) => Promise<boolean>;
  updateIncident: (
    incidentId: string,
    action: IncidentAction,
    options?: { assigneeId?: string; note?: string; etaMinutes?: number },
  ) => Promise<boolean>;
  updateInvoice: (
    invoiceId: string,
    action: InvoiceAction,
    reference: string,
    note?: string,
  ) => Promise<boolean>;
  updateDispatch: (
    tripId: string,
    action: DispatchAction,
    options?: { driverEmail?: string; note?: string; dispatchId?: string },
  ) => Promise<boolean>;
  rateLoad: (loadId: string, stars: 1 | 2 | 3 | 4 | 5, comment: string, tags: string[]) => void;
  flagDispute: (loadId: string, category: DisputeCategory, description: string) => void;
  resolveDispute: (loadId: string) => void;
  addFuelLog: (input: NewFuelInput) => void;
  addMaintenance: (input: NewMaintenanceInput) => void;
  completeMaintenance: (id: string) => void;
  addProof: (input: NewProofInput) => void;
  reset: () => void;
}

export interface NewFuelInput {
  truckId: string;
  litres: number;
  amount: number; // ZAR total
  odometerKm?: number | undefined;
  station?: string | undefined;
  note?: string | undefined;
  filledAt: string;
}
export interface NewMaintenanceInput {
  truckId: string;
  kind: MaintenanceKind;
  title: string;
  dueDate: string;
  amount?: number | undefined; // cost in ZAR
  note?: string | undefined;
  completed?: boolean | undefined;
}
export interface NewProofInput {
  tripId: string;
  loadId: string;
  recipientName: string;
  signature?: string;
  photoName?: string;
  note?: string;
}

function initial(): State {
  // Domain data now comes from Postgres (snapshot.load) — start empty and
  // hydrate. Only UI preferences are kept client-side.
  return {
    role: "FREIGHT_OWNER",
    parties: [],
    loads: [],
    trucks: [],
    vehicles: [],
    vehicleDriverAssignments: [],
    matches: [],
    trips: [],
    ratings: [],
    disputes: [],
    acceptances: [],
    reservations: [],
    audit: [],
    fuelLogs: [],
    maintenance: [],
    proofs: [],
    incidents: [],
    invoices: [],
    transactions: [],
    dispatches: [],
    sidebarCollapsed: false,
    notificationsReadAt: {
      FREIGHT_OWNER: new Date(0).toISOString(),
      TRANSPORTER: new Date(0).toISOString(),
      DRIVER: new Date(0).toISOString(),
      ADMIN: new Date(0).toISOString(),
    },
  };
}

// Change tracking for delta persistence: the shared entities and a snapshot of
// what has been persisted (id → serialised row) so we send only what changed.
const DOMAIN_KEYS = [
  "loads",
  "trucks",
  "matches",
  "trips",
  "ratings",
  "disputes",
  "acceptances",
  "reservations",
  "audit",
  "fuelLogs",
  "maintenance",
  "proofs",
  "incidents",
  "invoices",
  "transactions",
  "dispatches",
] as const;
type DomainKey = (typeof DOMAIN_KEYS)[number];
type EntityMaps = Record<DomainKey, Map<string, string>>;

function emptyMaps(): EntityMaps {
  return Object.fromEntries(DOMAIN_KEYS.map((k) => [k, new Map<string, string>()])) as EntityMaps;
}

function mapsFrom(src: Record<DomainKey, { id: string }[]>): EntityMaps {
  return Object.fromEntries(
    DOMAIN_KEYS.map((k) => [k, new Map(src[k].map((r) => [r.id, JSON.stringify(r)]))]),
  ) as EntityMaps;
}

function computeDelta(prev: EntityMaps, state: State): { changed: boolean; delta: SnapshotDelta } {
  const upserts = {} as SnapshotDelta["upserts"];
  const deleteIds = {} as SnapshotDelta["deleteIds"];
  let changed = false;
  for (const k of DOMAIN_KEYS) {
    const rows = state[k] as { id: string }[];
    const prevMap = prev[k];
    const curIds = new Set<string>();
    const up: { id: string }[] = [];
    for (const r of rows) {
      curIds.add(r.id);
      if (prevMap.get(r.id) !== JSON.stringify(r)) up.push(r);
    }
    const del: string[] = [];
    for (const id of prevMap.keys()) if (!curIds.has(id)) del.push(id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (upserts as any)[k] = up;
    deleteIds[k] = del;
    if (up.length || del.length) changed = true;
  }
  return { changed, delta: { upserts, deleteIds } };
}

const TampContext = createContext<Store | null>(null);

const nextRef = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export function TampProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initial);
  const [hydrated, setHydrated] = useState(false);
  // Real auth: the logged-in account, resolved from the session cookie.
  const [auth, setAuth] = useState<{ party: Party | null; ready: boolean }>({
    party: null,
    ready: false,
  });

  const stateRef = useRef(state);
  stateRef.current = state;
  const authRef = useRef(auth.party);
  authRef.current = auth.party;
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const saving = useRef(false);
  const reportSaveError = (error: unknown) =>
    window.dispatchEvent(
      new CustomEvent("tamp:save-error", {
        detail: error instanceof Error ? error.message : "Changes could not be saved",
      }),
    );
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratePromise = useRef<Promise<void> | null>(null);
  // What has been persisted, for computing deltas.
  const persistedRef = useRef<EntityMaps>(emptyMaps());

  // Serialize writes so a slower save cannot overwrite a newer one.
  const flushPending = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const work = saveChain.current
      .catch(() => {})
      .then(async () => {
        if (!authRef.current) return;
        const accountId = authRef.current.id;
        const savedState = stateRef.current;
        const { changed, delta } = computeDelta(persistedRef.current, savedState);
        if (!changed) return;
        saving.current = true;
        try {
          const result = await applyDelta(delta);
          if (authRef.current?.id !== accountId) return;
          if (result.snapshot) {
            const server = result.snapshot;
            persistedRef.current = mapsFrom(server);
            setState((current) => {
              const unsaved = computeDelta(mapsFrom(savedState), current).delta;
              const merged = { ...current, ...server };
              for (const key of DOMAIN_KEYS) {
                const records = new Map<string, { id: string }>(
                  server[key].map((row) => [row.id, row]),
                );
                for (const row of unsaved.upserts[key]) records.set(row.id, row);
                for (const id of unsaved.deleteIds[key]) records.delete(id);
                // Every collection keeps its domain type through the wire contract.
                Object.assign(merged, { [key]: [...records.values()] });
              }
              stateRef.current = merged;
              return merged;
            });
          } else {
            persistedRef.current = mapsFrom(savedState);
          }
          window.dispatchEvent(new CustomEvent("tamp:save-error", { detail: "" }));
        } finally {
          saving.current = false;
        }
      });
    saveChain.current = work;
    return work;
  }, []);

  // Load this account's scoped domain data from Postgres.
  const hydrateDomain = useCallback((background = false) => {
    // Navigation, polling and post-command refreshes can all request the same
    // snapshot. Share one in-flight request instead of making the API rebuild
    // the account snapshot several times concurrently.
    if (hydratePromise.current) return hydratePromise.current;
    const request = (async () => {
      try {
      const accountId = authRef.current?.id;
      const before = stateRef.current;
      const snap = await loadState();
      if (authRef.current?.id !== accountId || (background && stateRef.current !== before)) return;
      // Preserve unchanged collection references, so background refreshes do not
      // rerender every consumer or rebuild expensive fleet selectors.
      setState((s) => replaceEqualDeep(s, {
        ...s,
        parties: snap.parties,
        loads: snap.loads,
        trucks: snap.trucks,
        vehicles: snap.vehicles ?? [],
        vehicleDriverAssignments: snap.vehicleDriverAssignments ?? [],
        matches: snap.matches,
        trips: snap.trips,
        ratings: snap.ratings,
        disputes: snap.disputes,
        acceptances: snap.acceptances,
        reservations: snap.reservations,
        audit: snap.audit,
        fuelLogs: snap.fuelLogs,
        maintenance: snap.maintenance,
        proofs: snap.proofs,
        incidents: snap.incidents,
        invoices: snap.invoices,
        transactions: snap.transactions,
        dispatches: snap.dispatches,
      }));
      persistedRef.current = mapsFrom(snap);
      } catch {
        /* not signed in / offline — keep whatever is loaded */
      } finally {
        hydratePromise.current = null;
      }
    })();
    hydratePromise.current = request;
    return request;
  }, []);

  // Clear domain data (on sign-out) so the next account never sees it.
  const clearDomain = useCallback(() => {
    persistedRef.current = emptyMaps();
    setState((s) => ({
      ...s,
      parties: [],
      loads: [],
      trucks: [],
      vehicles: [],
      vehicleDriverAssignments: [],
      matches: [],
      trips: [],
      ratings: [],
      disputes: [],
      acceptances: [],
      reservations: [],
      audit: [],
      // Clear the JSON-blob collections too, so the next account never sees the
      // previous one's data and they don't diff as "new" against the reset
      // baseline (which was triggering a stray sync on sign-out).
      fuelLogs: [],
      maintenance: [],
      proofs: [],
      incidents: [],
      invoices: [],
      transactions: [],
      dispatches: [],
    }));
  }, []);

  // Restore UI preferences, resolve the session, and hydrate the domain.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const prefs = JSON.parse(raw) as Partial<
          Pick<State, "sidebarCollapsed" | "notificationsReadAt">
        >;
        setState((s) => ({ ...s, ...prefs }));
      }
    } catch {
      /* ignore corrupt cache */
    }
    (async () => {
      try {
        const party = await fetchMe();
        authRef.current = party;
        setAuth({ party, ready: true });
        if (party) {
          setState((s) => ({ ...s, role: party.role }));
          await hydrateDomain();
        }
      } catch {
        authRef.current = null;
        setAuth({ party: null, ready: true });
      } finally {
        setHydrated(true);
      }
    })();
  }, [hydrateDomain]);

  // Persist UI preferences only.
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          sidebarCollapsed: state.sidebarCollapsed,
          notificationsReadAt: state.notificationsReadAt,
        }),
      );
    } catch {
      /* ignore */
    }
  }, [state.sidebarCollapsed, state.notificationsReadAt, hydrated]);

  // Write-through: persist only the rows that changed since the last save
  // (debounced so a burst of updates collapses into one delta).
  useEffect(() => {
    if (!hydrated) return;
    // No session → nothing to persist. Skips the write-through so signing out
    // (which resets the domain) never fires a doomed 401 sync.
    if (!auth.party) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void flushPending().catch(reportSaveError);
    }, 400);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [state, hydrated, auth.party, flushPending]);

  useEffect(() => {
    if (!auth.party || !hydrated) return;
    const timer = setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        !saving.current &&
        !computeDelta(persistedRef.current, stateRef.current).changed
      ) {
        void hydrateDomain(true);
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [auth.party, hydrated, hydrateDomain]);

  // Idle session timeout: sign the user out after a stretch of no interaction.
  // We end the server session and hard-navigate to the login page (with a
  // ?timeout flag) so the app reloads clean — no stale in-memory state.
  useEffect(() => {
    if (!auth.party) return;
    let timer: ReturnType<typeof setTimeout>;
    let last = 0;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          await authLogout();
        } catch {
          /* clear the session best-effort */
        }
        window.location.href = "/?timeout=1";
      }, IDLE_TIMEOUT_MS);
    };
    // Throttle: activity fires constantly; only re-arm at most once/second.
    const onActivity = () => {
      const now = Date.now();
      if (now - last < 1000) return;
      last = now;
      arm();
    };
    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    arm();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, onActivity));
    };
  }, [auth.party]);

  const log = useCallback(
    (
      prev: AuditEvent[],
      eventKey: keyof typeof EVT,
      actorId: string,
      actorRole: Role | "SYSTEM",
      subjectType: AuditEvent["subjectType"],
      subjectId: string,
      summary: string,
    ): AuditEvent[] =>
      [
        {
          id: `EV-${Math.floor(Math.random() * 9000 + 1000)}`,
          eventId: EVT[eventKey],
          eventType: eventKey,
          actorId,
          actorRole,
          subjectType,
          subjectId,
          summary,
          at: new Date().toISOString(),
        },
        ...prev,
      ].slice(0, 60),
    [],
  );

  const value = useMemo<Store>(() => {
    const actorId = auth.party?.id ?? ACTOR_BY_ROLE[state.role];
    // The logged-in account is the real "me"; fall back to a persona only before
    // the session resolves (or in the seeded demo state).
    const me = auth.party ?? state.parties.find((p) => p.id === actorId) ?? state.parties[0]!;

    return {
      ...state,
      me,
      authParty: auth.party,
      authReady: auth.ready,

      login: async (email, password) => {
        const party = await authLogin(email, password);
        if ("mfaRequired" in party) return party;
        authRef.current = party;
        setAuth({ party, ready: true });
        setState((s) => ({ ...s, role: party.role }));
        await hydrateDomain();
        return party;
      },

      logout: async () => {
        await flushPending();
        await authLogout();
        authRef.current = null;
        setAuth({ party: null, ready: true });
        clearDomain();
      },

      // Re-read the current session (e.g. after a Google sign-in that set the
      // cookie server-side, or after finishing onboarding) and hydrate.
      refreshDomain: () => hydrateDomain(),
      refreshAuth: async () => {
        const party = await fetchMe();
        authRef.current = party;
        setAuth({ party, ready: true });
        if (party) {
          setState((s) => ({ ...s, role: party.role }));
          await hydrateDomain();
        }
        return party;
      },

      setRole: (role) => setState((s) => ({ ...s, role })),

      // Persist to the server, then reconcile both `auth.party` (the source of
      // `me` when logged in) and the local `parties` list from the authoritative
      // row it returns. No longer a fire-and-forget setState that's lost on reload.
      updateProfile: async (patch) => {
        const saved = await updateProfileCmd({
          ...(patch.contactName !== undefined ? { contactName: patch.contactName } : {}),
          ...(patch.companyName !== undefined ? { companyName: patch.companyName } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
          ...(patch.province !== undefined ? { province: patch.province } : {}),
          ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
        });
        setAuth((a) => (a.party && a.party.id === saved.id ? { ...a, party: saved } : a));
        setState((s) => ({
          ...s,
          parties: s.parties.map((p) => (p.id === saved.id ? { ...p, ...saved } : p)),
        }));
      },

      // Server-side (parties.setVerification) is authoritative: it persists the
      // status and writes the audit row. Here we only mirror the change locally
      // for an immediate UI update; the server's audit row arrives on next sync.
      setVerification: (partyId, status) =>
        setState((s) => {
          const party = s.parties.find((p) => p.id === partyId);
          if (!party || party.verification === status) return s;
          return {
            ...s,
            parties: s.parties.map((p) => (p.id === partyId ? { ...p, verification: status } : p)),
          };
        }),

      toggleSidebar: () => setState((s) => ({ ...s, sidebarCollapsed: !s.sidebarCollapsed })),

      markNotificationsRead: () =>
        setState((s) => ({
          ...s,
          notificationsReadAt: {
            ...s.notificationsReadAt,
            [s.role]: new Date().toISOString(),
          },
        })),

      registerParty: (input) => {
        const id = nextRef("P-USR");
        const now = new Date().toISOString();
        const party: Party = {
          id,
          role: input.role,
          companyName: input.companyName,
          contactName: input.contactName,
          email: input.email,
          phone: input.phone,
          province: input.province,
          verification: "PENDING",
          ratingAvg: null,
          ratingCount: 0,
          suspended: false,
          kycDocument: input.kycDocumentName
            ? { name: input.kycDocumentName, uploadedAt: now }
            : undefined,
          createdAt: now,
        };
        setState((s) => ({
          ...s,
          parties: [party, ...s.parties],
          audit: log(
            s.audit,
            "USER_REGISTERED",
            id,
            input.role,
            "USER",
            id,
            `${input.companyName} registered as ${input.role.replaceAll("_", " ")} — pending verification.`,
          ),
        }));
        return id;
      },

      addLoad: async (input) => {
        const id = nextRef("LD");
        // The platform derives the equipment and the price — the cargo owner
        // supplies neither. Cargo type → compatible bodies; pricing engine →
        // quoted rate. Computed server-side (src/fns/matching.ts, src/fns/pricing.ts).
        const [requiredBodyTypes, platformQuote] = await Promise.all([
          bodyTypesForCargo(input.cargoType),
          priceLoadMoney(input.distanceKm, input.weightKg, input.cargoType),
        ]);
        const load: Load = {
          id,
          reference: id,
          status: "POSTED",
          createdAt: new Date().toISOString(),
          ...input,
          trucksRequired: input.trucksRequired ?? 1,
          pricingMode: input.pricingMode ?? "PLATFORM",
          rateBasis: input.rateBasis ?? "PER_TRIP",
          requiredBodyTypes,
          platformQuote,
          targetRate:
            input.pricingMode === "CUSTOM" && input.offeredRate
              ? input.offeredRate
              : platformQuote,
        };
        const ownerParty = state.parties.find((p) => p.id === load.ownerId)!;
        const available = state.trucks.filter((t) => t.status === "AVAILABLE");
        let scored: Awaited<ReturnType<typeof scoreLoadAgainstTrucks>> = [];
        if (available.length > 0) {
          try {
            scored = (
              await scoreLoadAgainstTrucks(load, available, state.parties, ownerParty)
            ).filter((m) => m.passed);
          } catch {
            // Posting is authoritative; suggestions can be recomputed by the server.
            scored = [];
          }
        }
        const generated: Match[] = scored.map((m) => ({
          id: nextRef("MT"),
          loadId: id,
          truckPostingId: m.truck.id,
          score: m.score,
          breakdown: m.breakdown,
          hardFilterResults: m.hardFilterResults,
          status: "SUGGESTED",
          initiatedBy: "SYSTEM",
          expiresAt: new Date(Date.now() + 864e5).toISOString(),
          createdAt: new Date().toISOString(),
        }));

        setState((s) => ({
          ...s,
          loads: [load, ...s.loads],
          matches: [...generated, ...s.matches],
          audit: log(
            s.audit,
            "LOAD_POSTED",
            load.ownerId,
            "FREIGHT_OWNER",
            "LOAD",
            id,
            `${ownerParty.companyName} posted ${id} (${load.origin.label} → ${load.destination.label}).`,
          ),
        }));
      },

      updateLoad: async (loadId, input) => {
        const existing = state.loads.find((load) => load.id === loadId);
        if (!existing || existing.status !== "POSTED") return;
        const [requiredBodyTypes, platformQuote] = await Promise.all([
          bodyTypesForCargo(input.cargoType),
          priceLoadMoney(input.distanceKm, input.weightKg, input.cargoType),
        ]);
        const load: Load = {
          ...existing,
          ...input,
          id: existing.id,
          reference: existing.reference,
          status: "POSTED",
          createdAt: existing.createdAt,
          trucksRequired: input.trucksRequired ?? 1,
          pricingMode: input.pricingMode ?? "PLATFORM",
          rateBasis: input.rateBasis ?? "PER_TRIP",
          requiredBodyTypes,
          platformQuote,
          targetRate:
            input.pricingMode === "CUSTOM" && input.offeredRate
              ? input.offeredRate
              : platformQuote,
        };
        const ownerParty = state.parties.find((party) => party.id === load.ownerId)!;
        const available = state.trucks.filter((truck) => truck.status === "AVAILABLE");
        let scored: Awaited<ReturnType<typeof scoreLoadAgainstTrucks>> = [];
        if (available.length > 0) {
          try {
            scored = (
              await scoreLoadAgainstTrucks(load, available, state.parties, ownerParty)
            ).filter((match) => match.passed);
          } catch {
            scored = [];
          }
        }
        const generated: Match[] = scored.map((match) => ({
          id: nextRef("MT"),
          loadId,
          truckPostingId: match.truck.id,
          score: match.score,
          breakdown: match.breakdown,
          hardFilterResults: match.hardFilterResults,
          status: "SUGGESTED",
          initiatedBy: "SYSTEM",
          expiresAt: new Date(Date.now() + 864e5).toISOString(),
          createdAt: new Date().toISOString(),
        }));

        setState((current) => ({
          ...current,
          loads: current.loads.map((item) => (item.id === loadId ? load : item)),
          matches: [
            ...generated,
            ...current.matches.filter(
              (match) => !(match.loadId === loadId && match.status === "SUGGESTED"),
            ),
          ],
          audit: log(
            current.audit,
            "LOAD_POSTED",
            load.ownerId,
            "FREIGHT_OWNER",
            "LOAD",
            loadId,
            `${ownerParty.companyName} updated ${loadId} (${load.origin.label} → ${load.destination.label}).`,
          ),
        }));
      },

      cancelLoad: (loadId) =>
        setState((current) => {
          const load = current.loads.find((item) => item.id === loadId);
          if (!load || load.status !== "POSTED") return current;
          return {
            ...current,
            loads: current.loads.map((item) =>
              item.id === loadId ? { ...item, status: "CANCELLED" as const } : item,
            ),
            matches: current.matches.map((match) =>
              match.loadId === loadId && ["SUGGESTED", "OFFERED"].includes(match.status)
                ? { ...match, status: "REJECTED" as const }
                : match,
            ),
            audit: log(
              current.audit,
              "LOAD_CANCELLED",
              load.ownerId,
              "FREIGHT_OWNER",
              "LOAD",
              loadId,
              `${loadId} was cancelled before engagement.`,
            ),
          };
        }),

      // Re-post an expired (stale) load: reset its post date so the 7-day clock
      // starts over, ensure it's POSTED, and regenerate fresh suggestions
      // (dropping the load's old SUGGESTED matches).
      repostLoad: async (loadId) => {
        const existing = state.loads.find((l) => l.id === loadId);
        if (!existing) return;
        const load: Load = {
          ...existing,
          status: "POSTED",
          createdAt: new Date().toISOString(),
        };
        const ownerParty = state.parties.find((p) => p.id === load.ownerId)!;
        const available = state.trucks.filter((t) => t.status === "AVAILABLE");
        const scored = (
          await scoreLoadAgainstTrucks(load, available, state.parties, ownerParty)
        ).filter((m) => m.passed);
        const generated: Match[] = scored.map((m) => ({
          id: nextRef("MT"),
          loadId,
          truckPostingId: m.truck.id,
          score: m.score,
          breakdown: m.breakdown,
          hardFilterResults: m.hardFilterResults,
          status: "SUGGESTED",
          initiatedBy: "SYSTEM",
          expiresAt: new Date(Date.now() + 864e5).toISOString(),
          createdAt: new Date().toISOString(),
        }));
        setState((s) => ({
          ...s,
          loads: s.loads.map((l) => (l.id === loadId ? load : l)),
          // Replace this load's stale SUGGESTED matches with the fresh ones.
          matches: [
            ...generated,
            ...s.matches.filter((m) => !(m.loadId === loadId && m.status === "SUGGESTED")),
          ],
          audit: log(
            s.audit,
            "LOAD_POSTED",
            load.ownerId,
            "FREIGHT_OWNER",
            "LOAD",
            loadId,
            `${ownerParty.companyName} re-posted ${loadId} (${load.origin.label} → ${load.destination.label}).`,
          ),
        }));
      },

      addTruck: async (input) => {
        const current = stateRef.current;
        const id = nextRef("TR");
        const vehicleId = nextRef("VH");
        const now = new Date().toISOString();
        const truck: TruckPosting = {
          id,
          vehicleId,
          status: "AVAILABLE",
          createdAt: now,
          ...input,
          preferredLanes: input.preferredLanes ?? [],
        };
        const vehicle: Vehicle = {
          id: vehicleId,
          ownerId: input.transporterId,
          registration: input.registration,
          ...(input.vin ? { vin: input.vin } : {}),
          ...(input.make ? { make: input.make } : {}),
          ...(input.model ? { model: input.model } : {}),
          ...(input.year ? { year: input.year } : {}),
          licenceNumber: input.licenceNumber,
          bodyType: input.bodyType,
          payloadCapacityKg: input.payloadCapacityKg,
          ...(input.volumeCapacityM3 ? { volumeCapacityM3: input.volumeCapacityM3 } : {}),
          licenceExpiry: input.licenceExpiry,
          photos: input.photos ?? [],
          documents: input.documents ?? [],
          verification: "PENDING",
          status: "ACTIVE",
          createdAt: now,
          updatedAt: now,
        };
        const operator = current.parties.find((p) => p.id === truck.transporterId)!;
        const nextState: State = {
          ...current,
          trucks: [truck, ...current.trucks],
          vehicles: [vehicle, ...current.vehicles],
          // The sync endpoint creates authoritative suggestions once the truck
          // is stored. Avoid scoring every open load here before the save.
          matches: current.matches,
          audit: log(
            current.audit,
            "TRUCK_POSTED",
            truck.transporterId,
            "TRANSPORTER",
            "TRUCK",
            id,
            `${operator.companyName} posted ${id} (${truck.bodyType}, ${truck.payloadCapacityKg.toLocaleString("en-ZA")} kg).`,
          ),
        };
        stateRef.current = nextState;
        setState(nextState);
        try {
          await flushPending();
        } catch (error) {
          await hydrateDomain();
          throw error;
        }
      },

      // Edit a persistent truck's availability details (status, location,
      // window, capacity, preferred lane) — no need to re-post a new truck.
      updateTruck: async (truckId, patch) => {
        const current = stateRef.current;
        const truck = current.trucks.find((t) => t.id === truckId);
        if (!truck) return;
        const nextState = {
            ...current,
            trucks: current.trucks.map((t) => (t.id === truckId ? { ...t, ...patch } : t)),
            audit: log(
              current.audit,
              "TRUCK_UPDATED",
              truck.transporterId,
              "TRANSPORTER",
              "TRUCK",
              truckId,
              `${truck.registration} availability updated.`,
            ),
          };
        stateRef.current = nextState;
        setState(nextState);
        try {
          await flushPending();
        } catch (error) {
          await hydrateDomain();
          throw error;
        }
      },

      // Two-party handshake, step 1: the cargo owner accepts a suggestion.
      // The match moves to ACCEPTED and the load to MATCHED — no trip yet; it
      // awaits the truck owner's confirmation.
      // Authoritative: the server accepts the match (validates ownership,
      // creates the acceptance receipt, advances the load).
      acceptMatch: async (loadId, truckId, proof) => {
        try {
          await acceptMatchCmd(loadId, truckId, proof);
        } catch (err) {
          reportSaveError(err);
          throw err;
        }
        await hydrateDomain();
      },

      // Step 2 (authoritative): the carrier confirms the owner's acceptance. The
      // server flips the match to CONFIRMED, reserves the truck and opens a trip.
      confirmMatch: async (loadId, truckId, proof) => {
        try {
          await confirmMatchCmd(loadId, truckId, proof);
        } catch (err) {
          reportSaveError(err);
          throw err;
        }
        await hydrateDomain();
      },

      // Authoritative lifecycle action. The backend validates organisation
      // membership, releases the truck and permanently excludes this exact
      // load/truck pair from being suggested again.
      declineMatch: async (loadId, truckId) => {
        try {
          await declineMatchCmd(loadId, truckId);
        } catch (err) {
          reportSaveError(err);
          throw err;
        }
        await hydrateDomain();
      },

      rejectMatch: (loadId, truckId) =>
        setState((s) => {
          const match = s.matches.find(
            (m) => m.loadId === loadId && m.truckPostingId === truckId && m.status === "SUGGESTED",
          );
          if (!match) return s;
          return {
            ...s,
            matches: s.matches.map((m) =>
              m.id === match.id ? { ...m, status: "REJECTED", rejectionReason: "Rate too low" } : m,
            ),
            audit: log(
              s.audit,
              "MATCH_REJECTED",
              actorId,
              state.role,
              "MATCH",
              match.id,
              `Match ${match.id} rejected for ${loadId} (truck ${truckId}). Reason: rate too low.`,
            ),
          };
        }),

      assignDriver: (truckId, driverId) =>
        setState((s) => {
          const truck = s.trucks.find((t) => t.id === truckId);
          if (!truck) return s;
          const driver = driverId ? s.parties.find((p) => p.id === driverId) : undefined;
          return {
            ...s,
            trucks: s.trucks.map((t) =>
              t.id === truckId ? { ...t, driverId: driverId || undefined } : t,
            ),
            audit: log(
              s.audit,
              "DRIVER_ASSIGNED",
              actorId,
              state.role,
              "TRUCK",
              truckId,
              driver
                ? `${driver.contactName} assigned to drive ${truckId}.`
                : `Driver unassigned from ${truckId}.`,
            ),
          };
        }),

      // Link a driver (resolved by email) to a truck: adds their party record to
      // the store (a fleet doesn't otherwise hold the driver directory) and
      // assigns them. The driver sees the truck's jobs on their next sign-in.
      linkDriver: (truckId, driver) =>
        setState((s) => {
          const truck = s.trucks.find((t) => t.id === truckId);
          if (!truck) return s;
          const parties = s.parties.some((p) => p.id === driver.id)
            ? s.parties
            : [...s.parties, driver];
          return {
            ...s,
            parties,
            trucks: s.trucks.map((t) => (t.id === truckId ? { ...t, driverId: driver.id } : t)),
            audit: log(
              s.audit,
              "DRIVER_ASSIGNED",
              actorId,
              state.role,
              "TRUCK",
              truckId,
              `${driver.contactName} assigned to drive ${truckId}.`,
            ),
          };
        }),

      // Carrier requests an open job (from Engagements): records an OFFERED
      // match (awaiting the cargo owner's approval) — no trip yet. The load is
      // materialised into the store so the owner can see and act on the request.
      requestJob: async (load, truckId, _score, proof) => {
        try {
          await flushPending();
          await requestJobCmd(load.id, truckId, proof);
          await hydrateDomain();
        } catch (err) {
          reportSaveError(err);
          throw err;
        }
      },

      // Authoritative: the owner approves a carrier request against the reviewed
      // offer. The carrier must confirm that exact revision before a trip opens.
      acceptRequest: async (loadId, truckId, proof) => {
        try {
          await acceptRequestCmd(loadId, truckId, proof);
        } catch (err) {
          reportSaveError(err);
          throw err;
        }
        await hydrateDomain();
      },

      // Carrier withdraws a pending request.
      withdrawRequest: (loadId, truckId) =>
        setState((s) => {
          if (
            !s.matches.some(
              (m) => m.loadId === loadId && m.truckPostingId === truckId && m.status === "OFFERED",
            )
          )
            return s;
          return {
            ...s,
            matches: s.matches.filter(
              (m) =>
                !(m.loadId === loadId && m.truckPostingId === truckId && m.status === "OFFERED"),
            ),
            audit: log(
              s.audit,
              "MATCH_REJECTED",
              actorId,
              state.role,
              "LOAD",
              loadId,
              `Request on ${loadId} withdrawn.`,
            ),
          };
        }),

      // Carrier pre-books an open load as the backhaul for a truck on a trip.
      reserveBackhaul: (truckId, loadId) =>
        setState((s) => {
          const truck = s.trucks.find((t) => t.id === truckId);
          const load = s.loads.find((l) => l.id === loadId && l.status === "POSTED");
          if (!truck || !load) return s;
          const already = s.reservations.some(
            (r) => r.loadId === loadId && r.status === "RESERVED",
          );
          if (already) return s;
          const reservation: Reservation = {
            id: nextRef("RS"),
            truckId,
            loadId,
            transporterId: truck.transporterId,
            status: "RESERVED",
            createdAt: new Date().toISOString(),
          };
          return {
            ...s,
            reservations: [reservation, ...s.reservations],
            audit: log(
              s.audit,
              "BACKHAUL_RESERVED",
              actorId,
              state.role,
              "LOAD",
              loadId,
              `${truck.registration} pre-booked ${loadId} as a backhaul (${load.origin.label} → ${load.destination.label}).`,
            ),
          };
        }),

      // Carrier releases a backhaul reservation, freeing the load.
      releaseReservation: (truckId, loadId) =>
        setState((s) => {
          if (
            !s.reservations.some(
              (r) => r.truckId === truckId && r.loadId === loadId && r.status === "RESERVED",
            )
          )
            return s;
          return {
            ...s,
            reservations: s.reservations.filter(
              (r) => !(r.truckId === truckId && r.loadId === loadId && r.status === "RESERVED"),
            ),
            audit: log(
              s.audit,
              "BACKHAUL_RELEASED",
              actorId,
              state.role,
              "LOAD",
              loadId,
              `Backhaul reservation on ${loadId} released.`,
            ),
          };
        }),

      // Authoritative: the SERVER computes the transition (next status, POD gate,
      // load completion, truck release). We call the command, then re-hydrate so
      // local state reflects exactly what the server wrote.
      advanceTrip: async (loadId, proof, tripId) => {
        try {
          await flushPending();
          await advanceTripCmd(loadId, proof, tripId);
          // A poll started before the command may still contain the old status.
          // Wait for it, then fetch an authoritative post-command snapshot.
          if (hydratePromise.current) await hydratePromise.current;
          await hydrateDomain();
          return true;
        } catch (err) {
          reportSaveError(err);
          return false;
        }
      },

      reportIncident: async (loadId, kind, description, delayMinutes) => {
        try {
          await flushPending();
          await reportIncidentCmd(loadId, kind, description, delayMinutes);
          await hydrateDomain();
          return true;
        } catch (err) {
          reportSaveError(err);
          return false;
        }
      },

      cancelTrip: async (loadId, reason, truckId) => {
        try {
          await cancelTripCmd(loadId, reason, truckId);
          await hydrateDomain();
          return true;
        } catch (err) {
          reportSaveError(err);
          return false;
        }
      },

      updateIncident: async (incidentId, action, options = {}) => {
        try {
          await flushPending();
          await runIncidentAction(incidentId, action, options);
          await hydrateDomain();
          return true;
        } catch (err) {
          reportSaveError(err);
          return false;
        }
      },

      updateInvoice: async (invoiceId, action, reference, note) => {
        try {
          await flushPending();
          await runInvoiceAction(invoiceId, action, reference, note);
          await hydrateDomain();
          return true;
        } catch (err) {
          reportSaveError(err);
          return false;
        }
      },

      updateDispatch: async (tripId, action, options = {}) => {
        try {
          // Dispatch responses are authoritative server commands. Flushing the
          // legacy snapshot first can include unrelated fleet state that a
          // driver is correctly not allowed to edit, blocking ACCEPT/DECLINE.
          await runDispatchAction(tripId, action, options);
          await hydrateDomain();
          return true;
        } catch (err) {
          reportSaveError(err);
          return false;
        }
      },

      // Two-way rating. The ratee is the *other* side of the engagement: a
      // cargo owner rates the carrier, a truck owner rates the cargo owner.
      // Each party rates a given trip at most once, and the score rolls into
      // the ratee's running party rating.
      rateLoad: (loadId, stars, comment, tags) =>
        setState((s) => {
          const match = s.matches.find(
            (m) => m.loadId === loadId && (m.status === "CONFIRMED" || m.status === "ACCEPTED"),
          );
          const trip = tripForMatch(match?.id, s.trips);
          if (!match || !trip) return s;
          // one rating per rater per trip
          if (s.ratings.some((r) => r.tripId === trip.id && r.raterId === actorId)) return s;

          const load = s.loads.find((l) => l.id === loadId);
          const truck = s.trucks.find((t) => t.id === match.truckPostingId);
          const rateeId =
            state.role === "FREIGHT_OWNER"
              ? (truck?.transporterId ?? match.truckPostingId) // owner rates carrier
              : (load?.ownerId ?? ""); // carrier rates owner
          if (!rateeId) return s;
          const driverId =
            state.role === "FREIGHT_OWNER"
              ? (trip.assignedDriverId ?? truck?.driverId)
              : undefined;

          const rating: Rating = {
            id: nextRef("RT"),
            tripId: trip.id,
            raterId: actorId,
            rateeId,
            ...(driverId ? { driverId } : {}),
            stars,
            tags,
            comment,
            createdAt: new Date().toISOString(),
          };

          // Roll the score into the ratee's running rating (preserves the
          // seeded reputation rather than clobbering it).
          const parties = s.parties.map((p) => {
            if (p.id !== rateeId && p.id !== driverId) return p;
            const base = p.ratingAvg ?? stars;
            const count = p.ratingCount + 1;
            return {
              ...p,
              ratingAvg: Math.round(((base * p.ratingCount + stars) / count) * 10) / 10,
              ratingCount: count,
            };
          });

          const nextTrips = s.trips.map((candidate) =>
            candidate.id === trip.id && candidate.status !== "COMPLETED"
              ? { ...candidate, status: "COMPLETED" as const }
              : candidate,
          );
          const allocationMatchIds = new Set(
            s.matches
              .filter((candidate) => candidate.loadId === loadId && candidate.status === "CONFIRMED")
              .map((candidate) => candidate.id),
          );
          const allocationTrips = nextTrips.filter((candidate) => allocationMatchIds.has(candidate.matchId));
          const requiredAllocations = load?.trucksRequired ?? 1;
          const shipmentComplete =
            allocationTrips.length >= requiredAllocations &&
            allocationTrips.every((candidate) => candidate.status === "COMPLETED");

          return {
            ...s,
            parties,
            ratings: [rating, ...s.ratings],
            loads: s.loads.map((l) =>
              l.id === loadId && shipmentComplete && l.status !== "CLOSED"
                ? { ...l, status: "CLOSED" }
                : l,
            ),
            trips: nextTrips,
            audit: log(
              s.audit,
              "RATING_SUBMITTED",
              actorId,
              state.role,
              "TRIP",
              trip.id,
              `${stars}-star rating submitted for ${trip.id}.`,
            ),
          };
        }),

      flagDispute: (loadId, category, description) =>
        setState((s) => {
          const match = activeMatchForLoad(loadId, s.matches);
          const trip = tripForMatch(match?.id, s.trips);
          if (!trip) return s;

          const dispute: Dispute = {
            id: nextRef("DP"),
            tripId: trip.id,
            raisedById: actorId,
            category,
            description: description || "No detail provided.",
            status: "OPEN",
            createdAt: new Date().toISOString(),
          };

          return {
            ...s,
            disputes: [dispute, ...s.disputes],
            trips: s.trips.map((t) => (t.id === trip.id ? { ...t, disputed: true } : t)),
            audit: log(
              s.audit,
              "DISPUTE_RAISED",
              actorId,
              state.role,
              "DISPUTE",
              dispute.id,
              `Dispute ${dispute.id} (${category.replaceAll("_", " ").toLowerCase()}) raised on ${trip.id}.`,
            ),
          };
        }),

      resolveDispute: (loadId) =>
        setState((s) => {
          const match = activeMatchForLoad(loadId, s.matches);
          const trip = tripForMatch(match?.id, s.trips);
          const dispute = s.disputes.find((d) => d.tripId === trip?.id && d.status === "OPEN");
          if (!trip || !dispute) return s;

          return {
            ...s,
            disputes: s.disputes.map((d) =>
              d.id === dispute.id
                ? {
                    ...d,
                    status: "RESOLVED",
                    resolutionNote: "Resolved by admin.",
                    resolvedAt: new Date().toISOString(),
                  }
                : d,
            ),
            trips: s.trips.map((t) => (t.id === trip.id ? { ...t, disputed: false } : t)),
            audit: log(
              s.audit,
              "DISPUTE_RESOLVED",
              "P-ADMIN-1",
              "ADMIN",
              "DISPUTE",
              dispute.id,
              `Dispute ${dispute.id} resolved.`,
            ),
          };
        }),

      addFuelLog: (input) =>
        setState((s) => {
          const truck = s.trucks.find((t) => t.id === input.truckId);
          if (!truck) return s;
          const fuel: FuelLog = {
            id: nextRef("FL"),
            truckId: truck.id,
            transporterId: truck.transporterId,
            driverId: truck.driverId,
            litres: input.litres,
            cost: { amount: input.amount, currency: "ZAR", vat: "incl" },
            odometerKm: input.odometerKm,
            station: input.station,
            note: input.note,
            filledAt: input.filledAt,
            createdAt: new Date().toISOString(),
          };
          return {
            ...s,
            fuelLogs: [fuel, ...s.fuelLogs],
            audit: log(
              s.audit,
              "FUEL_LOGGED",
              me.id,
              me.role,
              "TRUCK",
              truck.id,
              `${input.litres.toFixed(0)} L fuel logged for ${truck.registration} (R ${input.amount.toLocaleString("en-ZA")}).`,
            ),
          };
        }),

      addMaintenance: (input) =>
        setState((s) => {
          const truck = s.trucks.find((t) => t.id === input.truckId);
          if (!truck) return s;
          const task: MaintenanceTask = {
            id: nextRef("MN"),
            truckId: truck.id,
            transporterId: truck.transporterId,
            driverId: truck.driverId,
            kind: input.kind,
            title: input.title,
            dueDate: input.dueDate,
            status: input.completed ? "DONE" : "SCHEDULED",
            cost: input.amount ? { amount: input.amount, currency: "ZAR", vat: "incl" } : undefined,
            note: input.note,
            completedAt: input.completed ? new Date().toISOString() : undefined,
            createdAt: new Date().toISOString(),
          };
          return {
            ...s,
            maintenance: [task, ...s.maintenance],
            audit: log(
              s.audit,
              "MAINTENANCE_LOGGED",
              me.id,
              me.role,
              "TRUCK",
              truck.id,
              input.completed
                ? `${input.title} recorded for ${truck.registration}.`
                : `${input.title} scheduled for ${truck.registration} (due ${new Date(input.dueDate).toLocaleDateString("en-ZA")}).`,
            ),
          };
        }),

      completeMaintenance: (id) =>
        setState((s) => {
          const task = s.maintenance.find((m) => m.id === id);
          if (!task) return s;
          const truck = s.trucks.find((t) => t.id === task.truckId);
          return {
            ...s,
            maintenance: s.maintenance.map((m) =>
              m.id === id ? { ...m, status: "DONE", completedAt: new Date().toISOString() } : m,
            ),
            audit: log(
              s.audit,
              "MAINTENANCE_DONE",
              me.id,
              me.role,
              "TRUCK",
              task.truckId,
              `${task.title} completed${truck ? ` for ${truck.registration}` : ""}.`,
            ),
          };
        }),

      addProof: (input) =>
        setState((s) => {
          const load = s.loads.find((l) => l.id === input.loadId);
          const proof: Proof = {
            id: nextRef("PF"),
            tripId: input.tripId,
            loadId: input.loadId,
            recipientName: input.recipientName,
            signature: input.signature,
            photoName: input.photoName,
            note: input.note,
            capturedAt: new Date().toISOString(),
          };
          return {
            ...s,
            // One proof per trip — replace any existing.
            proofs: [proof, ...s.proofs.filter((p) => p.tripId !== input.tripId)],
            audit: log(
              s.audit,
              "PROOF_CAPTURED",
              me.id,
              me.role,
              "TRIP",
              input.tripId,
              `Proof of delivery captured${load ? ` for ${load.origin.label} → ${load.destination.label}` : ""} — signed by ${input.recipientName}.`,
            ),
          };
        }),

      reset: () => setState(initial()),
    };
  }, [state, log, auth, hydrateDomain, clearDomain, flushPending]);

  return <TampContext.Provider value={value}>{children}</TampContext.Provider>;
}

export function useTamp() {
  const ctx = useContext(TampContext);
  if (!ctx) throw new Error("useTamp must be used inside TampProvider");
  return ctx;
}
