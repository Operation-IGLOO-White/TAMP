// Frontend wire contracts derived from the supplied spec and existing UI.
export type UUID = string;
export type ISODate = string; // "2026-08-24T06:30:00+02:00"
export type Money = { amount: number; currency: "ZAR"; vat: "incl" | "excl" };

export type Role = "FREIGHT_OWNER" | "TRANSPORTER" | "DRIVER" | "ADMIN";
export type OrganisationRole =
  "FREIGHT_OWNER" | "TRANSPORTER" | "DRIVER" | "CARGO_OPERATOR" | "DISPATCHER";
export type VerificationStatus = "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";

export interface OrganisationSummary {
  id: UUID;
  name: string;
  type: string;
  verification: VerificationStatus;
  isPrimary: boolean;
  createdAt?: ISODate;
}

export interface User {
  avatarUrl?: string | undefined;
  onboardingComplete?: boolean;
  onboardingUserType?: OnboardingUserType;
  transporterType?: "Individual" | "Company" | "Asset hire";
  ownerOperator?: boolean;
  ownerOperatorTruckId?: UUID;
  kycDocument?: { name: string; uploadedAt: string; url?: string } | undefined;
  id: UUID;
  role: Role;
  companyName: string;
  contactName: string;
  email: string; // masked until CONFIRMED (C6)
  phone: string; // masked until CONFIRMED (C6)
  province: string;
  verification: VerificationStatus;
  ratingAvg: number | null; // 1–5, null until 3 ratings received
  ratingCount: number;
  suspended: boolean;
  createdAt: ISODate;
  permissions?: string[];
  organisations?: OrganisationSummary[];
  activeOrganisationId?: UUID | null;
  systemRole?: "system_super_user";
}

/** @deprecated Use User. Kept while legacy domain fields named ownerId/partyId are migrated. */
export type Party = User;

export type CargoType =
  | "GENERAL_PALLETISED"
  | "BULK_DRY"
  | "BULK_LIQUID"
  | "REFRIGERATED"
  | "ABNORMAL"
  | "CONTAINERISED"
  | "LIVESTOCK"
  | "VEHICLES"
  | "HAZARDOUS";

export type BodyType =
  | "BAKKIE" | "PANEL_VAN" | "MINI_TRUCK"
  | "TAUTLINER"
  | "FLATBED"
  | "TIPPER"
  | "TANKER"
  | "REFRIGERATED"
  | "SIDE_TIPPER"
  | "LOWBED"
  | "DROPSIDE"
  | "CONTAINER_SKELETAL"
  | "BOX_TRUCK"
  | "CRANE_TRUCK"
  | "CAR_CARRIER"
  | "LIVESTOCK_CARRIER";

export interface Place {
  label: string;
  province: string;
  lat: number;
  lng: number;
}

export interface Load {
  contractId?: string;
  contractTitle?: string;
  transportMode?: "DEDICATED" | "SHARED";
  sharingRestrictions?: string;
  assetMoveId?: string;
  transportDimensions?: { lengthM: number; widthM: number; heightM: number };
  id: UUID; // display ref: LD-0142
  ownerId: UUID;
  customerId?: UUID;
  templateId?: UUID;
  reference: string;
  cargoType: CargoType;
  weightKg: number;
  volumeM3?: number | undefined;
  trucksRequired?: number | undefined;
  pricingMode?: "PLATFORM" | "CUSTOM" | undefined;
  rateBasis?: "PER_TRIP" | "PER_TRUCK" | "PER_TONNE" | "PER_KM" | undefined;
  platformQuote?: Money | undefined;
  offeredRate?: Money | undefined;
  requiredBodyTypes: BodyType[];
  origin: Place;
  destination: Place;
  distanceKm: number; // computed, straight-line × 1.25 road factor (mock)
  pickupWindow: { from: ISODate; to: ISODate };
  deliveryBy: ISODate;
  targetRate?: Money;
  specialRequirements?: string | undefined;
  status: LoadStatus;
  createdAt: ISODate;
  stops?: LoadStop[];
  recurrence?: LoadRecurrence;
}

export interface LoadRecurrence {
  scheduleId: UUID;
  frequency: "WEEKLY" | "SPECIFIC_DAYS";
  daysOfWeek: number[]; // Monday = 0, Sunday = 6
  nextPostAt: ISODate;
  endsOn?: ISODate;
  active: boolean;
  isTemplate: boolean;
  occurrenceDate?: ISODate;
}

export type LoadStopKind = "PICKUP" | "DROPOFF";
export type LoadStopStatus = "PENDING" | "ARRIVED" | "COMPLETED" | "FAILED" | "SKIPPED";

export interface LoadStop {
  id: UUID;
  sequence: number;
  kind: LoadStopKind;
  place: Place;
  window: { from: ISODate; to: ISODate };
  contactName?: string;
  contactPhone?: string;
  instructions?: string;
  cargoWeightKg?: number;
  status: LoadStopStatus;
  arrivedAt?: ISODate;
  completedAt?: ISODate;
  proofId?: UUID;
}

export interface MarketSettings {
  mode: "OFF" | "MARKET" | "BOTH";
  category: "BAKKIE" | "PANEL_VAN" | "MINI_TRUCK" | "MEDIUM_TRUCK" | "HEAVY_TRUCK";
  serviceRadiusKm: number;
  minimumCharge: number;
  ratePerKm: number;
  helpers: number;
  loadingAssistance: boolean;
  covered: boolean;
  immediate: boolean;
  scheduled: boolean;
  selfDrive: boolean;
}

export interface TruckPosting {
  market?: MarketSettings;
  allowLoadSharing?: boolean;
  vehicleId?: UUID;
  licenceNumber?: string;
  licenceExpiry?: string | undefined;
  alwaysAvailable?: boolean;
  vin?: string;
  make?: string;
  model?: string;
  year?: number;
  driverId?: string | undefined;
  photos?: string[];
  documents?: string[];
  documentMetadata?: StoredDocument[];
  documentReviews?: Record<string, {
    reviewStatus: "PENDING" | "APPROVED" | "REJECTED";
    reviewReason?: string;
    reviewedAt?: ISODate;
    reviewedBy?: UUID;
  }>;
  vehicleVerification?: VerificationStatus;
  vehicleVerificationUpdatedAt?: ISODate;
  id: UUID; // display ref: TR-0087
  transporterId: UUID;
  registration: string; // masked to last 3 chars until CONFIRMED
  bodyType: BodyType;
  payloadCapacityKg: number;
  volumeCapacityM3?: number;
  transportDimensions?: { lengthM: number; widthM: number; heightM: number } | null;
  currentLocation: Place;
  availableFrom: ISODate;
  availableTo: ISODate;
  preferredLanes?: {
    origin: string;
    destination: string;
    originPlace?: Place;
    destinationPlace?: Place;
  }[] | undefined;
  status: TruckStatus;
  createdAt: ISODate;
}

export type VehicleStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "RETIRED";

/** Permanent fleet asset. Availability and location remain on TruckPosting. */
export interface Vehicle {
  id: UUID;
  organisationId?: UUID;
  ownerId: UUID;
  registration: string;
  vin?: string;
  make?: string;
  model?: string;
  year?: number;
  bodyType: BodyType;
  payloadCapacityKg: number;
  volumeCapacityM3?: number;
  licenceNumber?: string;
  licenceExpiry?: string;
  photos: string[];
  documents: string[];
  documentMetadata?: StoredDocument[];
  verification: VerificationStatus;
  status: VehicleStatus;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface VehicleDriverAssignment {
  id: UUID;
  vehicleId: UUID;
  driverId: UUID;
  assignedBy: UUID;
  status: "ACTIVE" | "ENDED";
  startsAt: ISODate;
  endsAt?: ISODate;
  createdAt: ISODate;
}

export interface Match {
  returnReservationId?: UUID;
  parentTripId?: UUID;
  confirmedByOwnerAt?: string;
  confirmedByTransporterAt?: string;
  id: UUID; // display ref: MT-0311
  loadId: UUID;
  truckPostingId: UUID;
  score: number; // 0–100
  breakdown: MatchScoreComponent[]; // required by C2
  hardFilterResults: RuleResult[];
  status: MatchStatus;
  initiatedBy: "FREIGHT_OWNER" | "TRANSPORTER" | "SYSTEM";
  fleetPlanRank?: number | undefined;
  operatorEligibleCount?: number | undefined;
  operatorAverageScore?: number | undefined;
  recommendedAllocation?: number | undefined;
  selectedForFleetPlan?: boolean | undefined;
  operatorCoveragePct?: number | undefined;
  companyRating?: number | null | undefined;
  agreedRate?: Money;
  activeOfferId?: string;
  offerRevision?: number;
  termsHash?: string;
  rejectionReason?: string;
  excludedFromRematch?: boolean;
  rejectedAt?: ISODate;
  rejectedByUserId?: UUID;
  expiresAt: ISODate;
  createdAt: ISODate;
}

export interface MatchScoreComponent {
  ruleId: string; // "R-PROXIMITY"
  label: string; // "Truck is near the pickup point"
  weight: number; // 30
  earned: number; // 24.6
  detail: string; // "42 km from Bethal — within the 150 km radius"
}

export interface RuleResult {
  ruleId: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface Trip {
  dispatchStatus?: "AWAITING_DRIVER" | "ASSIGNED" | "NEEDS_DRIVER";
  assignedDriverId?: UUID | null;
  disputed?: boolean;
  operationalStatus?: "DELAYED" | "ACTION_REQUIRED" | "CANCELLED";
  activeIncidentIds?: UUID[];
  id: UUID; // display ref: TP-0058
  matchId: UUID;
  status: TripStatus;
  events: TripEvent[];
  /** Latest normalized GPS fix. Older records may only contain simulatedPosition. */
  livePosition?: {
    lat: number;
    lng: number;
    accuracyM: number | null;
    speedKph: number | null;
    heading: number | null;
    recordedAt: ISODate;
    updatedAt: ISODate;
  } | null;
  simulatedPosition: { lat: number; lng: number; updatedAt: ISODate } | null;
  progressPct: number;
  currentStopIndex?: number;
  currentStopId?: UUID;
  etaAt: ISODate | null; // computed from simulation, chipped "Simulated"
  geofences?: Partial<
    Record<
      "PICKUP" | "DESTINATION" | "CURRENT_STOP",
      { inside: boolean; distanceM?: number; enteredAt?: ISODate; exitedAt?: ISODate }
    >
  >;
  geofenceEvents?: GeofenceEvent[];
  suggestedAction?: TripStatus | null;
}

export type IncidentKind =
  | "DELAY"
  | "BREAKDOWN"
  | "ACCIDENT"
  | "NO_SHOW"
  | "CARGO_ISSUE"
  | "ROUTE_OBSTRUCTION"
  | "CANCELLATION";

export interface TripIncident {
  id: UUID;
  tripId: UUID;
  loadId: UUID;
  truckId: UUID;
  kind: IncidentKind;
  description: string;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVING" | "RESOLVED";
  delayMinutes?: number;
  reportedById: UUID;
  reportedByRole: Role;
  reportedAt: ISODate;
  location?: { lat: number; lng: number; recordedAt: ISODate } | null;
  acknowledgedAt?: ISODate;
  acknowledgedById?: UUID;
  assignedToId?: UUID;
  assignedAt?: ISODate;
  resolutionStartedAt?: ISODate;
  resolutionNote?: string;
  resolvedAt?: ISODate;
  resolvedById?: UUID;
  lastNote?: string;
  updates?: { action: string; at: ISODate; byUserId: UUID; note?: string }[];
}

export interface GeofenceEvent {
  id: UUID;
  zone: "PICKUP" | "DESTINATION";
  type: "ENTERED" | "EXITED";
  at: ISODate;
  lat: number;
  lng: number;
  distanceM: number;
}

export interface TripEvent {
  status: TripStatus;
  at: ISODate;
  note?: string;
  byUserId: UUID;
}

export interface Rating {
  id: UUID;
  tripId: UUID;
  raterId: UUID;
  rateeId: UUID;
  driverId?: UUID | undefined;
  stars: 1 | 2 | 3 | 4 | 5;
  tags: string[]; // "On time", "Good communication", "Cargo handled well"
  comment?: string | undefined;
  createdAt: ISODate;
}

export interface AuditEvent {
  eventId: string;
  id: UUID;
  eventType: string;
  actorId: UUID;
  actorRole: Role | "SYSTEM";
  subjectType: "MARKET" | "RETURN_MATCH" | "SHARED_JOURNEY" | "SHARED_INVOICE" | "SHARED_LOAD" | "RETURN_RESERVATION" | "RETURN_DISPATCH" | "CHARTER_JOB" | "CHARTER_BOOKING" | "ASSET_HIRE" | "LOAD" | "TRUCK" | "MATCH" | "TRIP" | "USER" | "DISPUTE" | "INVOICE";
  subjectId: UUID;
  summary: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  at: ISODate;
}

export type InvoiceStatus = "ISSUED" | "PAID" | "SETTLED" | "VOID";
export interface Invoice {
  id: UUID;
  invoiceNumber: string;
  tripId: UUID;
  loadId: UUID;
  matchId: UUID;
  ownerId: UUID;
  carrierId: UUID;
  currency: "ZAR";
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  total: number;
  platformFeeRate: number;
  platformFee: number;
  carrierPayout: number;
  status: InvoiceStatus;
  payoutStatus: "PENDING" | "PAID";
  issuedAt: ISODate;
  dueAt: ISODate;
  paidAt?: ISODate | null;
  paidOutAt?: ISODate | null;
  paymentReference?: string;
  payoutReference?: string;
  lineItems: { description: string; quantity: number; unitAmount: number; amount: number }[];
}

export interface FinancialTransaction {
  id: UUID;
  invoiceId: UUID;
  type: "PAYMENT" | "PAYOUT" | "VOID";
  amount: number;
  currency: "ZAR";
  status: "SUCCEEDED";
  reference: string;
  note?: string;
  createdAt: ISODate;
  recordedById: UUID;
}

export interface DispatchAssignment {
  id: UUID;
  tripId: UUID;
  loadId: UUID;
  truckId: UUID;
  carrierId: UUID;
  driverId: UUID;
  status: "OFFERED" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  offeredAt: ISODate;
  respondedAt?: ISODate | null;
  note?: string;
  timeline: { status: string; at: ISODate; byUserId: UUID; note?: string }[];
}

export interface TripConversation {
  id: UUID;
  tripId: UUID;
  loadId: UUID;
  ownerId: UUID;
  carrierId: UUID;
  driverId?: UUID | null;
  createdAt: ISODate;
  lastMessageAt: ISODate;
  lastMessage?: string;
  unreadCount: number;
}

export interface TripMessage {
  id: UUID;
  conversationId: UUID;
  senderId?: UUID | null;
  senderRole: Role | "SYSTEM";
  kind: "USER" | "SYSTEM";
  text: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  event?: string;
  createdAt: ISODate;
  readBy: UUID[];
}

export interface Dispute {
  id: UUID;
  tripId: UUID;
  raisedById: UUID;
  category: "NON_ARRIVAL" | "DAMAGE" | "RATE_DISAGREEMENT" | "DELAY" | "CONDUCT" | "OTHER";
  description: string;
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "DISMISSED";
  resolutionNote?: string;
  createdAt: ISODate;
  resolvedAt?: ISODate;
}
export type LoadStatus =
  "DRAFT" | "POSTED" | "MATCHED" | "CONFIRMED" | "COMPLETED" | "CLOSED" | "CANCELLED" | "EXPIRED";
export type TruckStatus = "AVAILABLE" | "RESERVED" | "ON_TRIP" | "OFFLINE" | "EXPIRED";
export type MatchStatus =
  "SUGGESTED" | "OFFERED" | "ACCEPTED" | "CONFIRMED" | "REJECTED" | "WITHDRAWN" | "EXPIRED";
export type TripStatus =
  | "SCHEDULED"
  | "EN_ROUTE_PICKUP"
  | "AT_PICKUP"
  | "LOADED"
  | "IN_TRANSIT"
  | "AT_DROPOFF"
  | "DELIVERED"
  | "COMPLETED"
  | "CANCELLED";
export type DisputeCategory = Dispute["category"];
export type OnboardingUserType = "CARGO_OWNER" | "CARRIER" | "BROKER" | "DRIVER";
export interface StoredDocument {
  id?: string;
  name: string;
  url: string;
  contentType?: string;
  size?: number;
  category?: string;
  status?: "PENDING" | "VALID" | "EXPIRING" | "EXPIRED" | "REJECTED" | "REMOVED";
  reviewStatus?: "PENDING" | "APPROVED" | "REJECTED";
  reviewReason?: string | null;
  reviewedAt?: ISODate;
  reviewedBy?: UUID;
  uploadedAt?: ISODate;
  uploadedBy?: UUID;
  expiresAt?: ISODate | null;
}
export interface RegistrationDocument extends StoredDocument {
  label: string;
}
export interface OnboardingData {
  userType: OnboardingUserType;
  business?:
    | {
        companyName: string;
        registrationNumber: string;
        businessType: string;
        address: string;
        contactDetails: string;
        vat: string;
        assetHireOnly?: boolean;
      }
    | undefined;
  driver?:
    | {
        vehicleClasses: string[];
        licenceCode: string;
        prdp: boolean;
        workType: "OWNER" | "FLEET";
        fleetName?: string;
        truck?: { registration: string; bodyType: BodyType; capacityT: number };
      }
    | undefined;
  // Older applications contain document labels only. New registrations store
  // private upload references so administrators can review the actual files.
  documents?: Array<string | RegistrationDocument>;
}
export interface Acceptance {
  id: string;
  matchId: string;
  party: "FREIGHT_OWNER" | "TRANSPORTER";
  hash: string;
  at: string;
  byUserId: string;
  ip: string;
  offerId: string;
  revision: number;
  termsHash: string;
}
export interface Reservation {
  id: string;
  truckId: string;
  loadId: string;
  transporterId: string;
  status: "RESERVED" | "RELEASED" | "CONSUMED";
  createdAt: string;
}
export interface Proof {
  id: string;
  tripId: string;
  loadId: string;
  recipientName: string;
  capturedAt: string;
  signature?: string | undefined;
  photoName?: string | undefined;
  photoUrl?: string | undefined;
  note?: string | undefined;
  kind?: "PICKUP" | "DELIVERY";
  location?: {
    lat: number;
    lng: number;
    accuracyM?: number | null;
    recordedAt: string;
    verified: boolean;
  };
}
export interface FuelLog {
  id: string;
  truckId: string;
  transporterId: string;
  driverId?: string | undefined;
  litres: number;
  cost: Money;
  odometerKm?: number | undefined;
  station?: string | undefined;
  note?: string | undefined;
  filledAt: string;
  createdAt: string;
}
export type MaintenanceKind = "SERVICE" | "INSPECTION" | "REPAIR" | "TYRES" | "LICENCE" | "OTHER";
export interface MaintenanceTask {
  id: string;
  truckId: string;
  transporterId: string;
  driverId?: string | undefined;
  kind: MaintenanceKind;
  title: string;
  dueDate: string;
  status: "SCHEDULED" | "DONE";
  cost?: Money | undefined;
  note?: string | undefined;
  completedAt?: string | undefined;
  createdAt: string;
}
