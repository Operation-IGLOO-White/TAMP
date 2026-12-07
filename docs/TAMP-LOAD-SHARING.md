# Load sharing — Phase 1

Freight Owners select **Dedicated vehicle** (default) or **Allow shared transport**
in the cargo step when creating or editing an uncommitted load. Shared consent
requires general palletised cargo, exactly one truck, positive weight and positive
volume. Optional sharing restrictions are retained with the shipment and shown in
its pre-publication summary. Consent does not promise a discount.

Transporters opt each truck into **Allow compatible shared loads** in its creation
or edit form. Positive cargo volume capacity is required. Existing loads default
to dedicated and existing trucks remain opted out.

The backend validates and stores these fields with existing JSON domain records;
no database migration is needed. Deploy backend and frontend together.

## Contract additions

- LoadInput / Load: `transportMode: DEDICATED | SHARED` (default DEDICATED),
  `sharingRestrictions: string` (default empty, maximum 2000 characters).
- Truck: `allowLoadSharing: boolean` (default false).
- Shared loads with missing volume, multiple trucks or unsupported cargo are rejected.

## What follows

Phase 2 adds shared-load recommendation and route-segment capacity checks. These
preferences alone do not combine jobs, reserve spare capacity, alter pricing or
create shared journeys. Separate agreement, dispatch, shipment privacy and billing
must be implemented before operating shared journeys. Existing single-load and
return-load workflows continue to operate independently.

## Validation

Backend: `python -m pytest -q tests/test_load_sharing_phase1.py`.
Frontend: `npm run typecheck` and `npm run build`.

# Phase 2 — shared-load recommendations

Transporter → Engagements → **Explore shared loads** displays read-only plans for
pairs of open, consenting shipments and an available truck in the active company.
Expand a card to see the four ordered stops, estimated arrival times, onboard weight
and volume, and remaining capacity after each stop. Vehicle illustrations reuse the
existing fleet assets. Extra distance/time limits are adjustable before review.

## Algorithm

1. Scope trucks to the authenticated Transporter's active organisation and require
   `trucks.read` and `matches.read`. Apply the existing matching hard checks and live
   minimum score independently to each candidate shipment.
2. Require truck sharing opt-in, two `SHARED` single-truck general-palletised shipments
   and positive shipment/vehicle volumes. Exclude intermediate-stop routes and any
   free-text handling/sharing restrictions until compatibility can be checked safely.
3. Enumerate the four pickup/delivery stop permutations. Delivery must follow its
   pickup. Both shipments must be onboard simultaneously for at least one segment.
4. Advance from the truck location using the existing approximate distance function,
   50 km/h travel and 15 minutes handling at every stop. Wait for pickup windows;
   reject missed pickup windows, delivery deadlines and vehicle availability expiry.
5. At each stop, add collected cargo and subtract delivered cargo. Reject any weight
   or volume overflow; calculate remaining capacity for the following segment.
6. Compare each shipment's onboard journey with its direct route. Reject if either
   exceeds the chosen additional distance/time limit, including extra waiting and
   handling. Defaults: 30 km / 60 minutes; allowed limits: 150 km / 240 minutes.
7. Keep the shortest feasible plan for each pair. Rank plans by maximum customer
   extra time, extra distance, then a deterministic identifier.

`GET /api/v1/shared-loads?max_extra_km=30&max_extra_minutes=60` returns `items`,
`generatedAt`, `shortlistLimited`, `limits` and `recommendationsOnly: true`.
Each item contains a whitelisted truck summary, shipment references and capacity,
ordered stops, peak capacity and estimated distance/detour. Customer contact details,
private documents and company financial data are not included.

The bounded search uses up to 50 organisation trucks, 100 posted shared loads and
20 nearby eligible loads per truck, returning the best 30 plans. This is a shortlist,
not an exhaustive optimisation across the entire marketplace. No external map API
is called; estimated routes are explicitly labelled and are not navigation instructions.

This endpoint never reserves capacity, changes matches, combines trips or changes
prices. Phase 3 still needs joint approval, capacity locking, road-verified routing
and accepted-term snapshots before a shared journey can enter Dispatch.

Tests: backend `tests/test_shared_planner.py` (17 pure planner cases) and
`tests/test_shared_load_endpoint.py` (authenticated endpoint regression). The latter
requires a dedicated `TEST_DATABASE_URL` and resets its records through the backend
suite fixtures. Never point it at production. Frontend typecheck/build also pass.

Verification: 17 planner tests plus the real PostgreSQL/API regression passed.
Production build and TypeScript checks passed. No external routing or browser/GPS
journey was exercised in Phase 2, because these are read-only planning suggestions.

# Phase 3 — agreement and capacity hold

1. A Transporter opens a suggestion and chooses **Prepare shared agreement**.
2. Enter a separate VAT-inclusive ZAR price for each shipment, review the estimated
   route and confirm the proposal. The server regenerates eligibility and checks the
   review fingerprint before saving an immutable commercial snapshot.
3. Freight Owners see **Shared-load agreements** in Matches & Offers. Each company
   sees its own shipment addresses and price; the other shipment's addresses and
   financial details are redacted. Transporters see both shipments.
4. Each customer company approves the displayed terms. Where both loads belong to
   one company, that company's approval covers both listed shipments.
5. The final approval rechecks current details, eligibility, timing, availability and
   return-load reservation conflicts under the same advisory lock used by existing
   commercial commands. Both loads become MATCHED and the vehicle RESERVED in one
   transaction. Partial approval holds nothing. Repeated submissions are idempotent.
6. Either participating company may decline/cancel with a reason. Agreed holds are
   released atomically back to POSTED / AVAILABLE before operations have begun.
   History and private company notifications are retained.

Proposals expire after 24 hours. An expired or changed proposal cannot be approved;
cancel it and prepare fresh terms. No automatic transfer of previous consent occurs.
Prices must be positive finite ZAR amounts with at most two decimal places.

## API

- GET `/api/v1/shared-loads/agreements`: organisation-scoped, privacy-filtered views.
- POST the same path: `{ recommendationId, reviewHash, maxExtraKm,
  maxExtraMinutes, rates: { loadId: amount, ... }, agreed: true }`.
- POST `/api/v1/shared-loads/agreements/{id}/respond`:
  `{ action: "approve", termsHash, agreed: true }`, or
  `{ action: "cancel" | "reject", termsHash, reason }`.
- Existing `matches.read` / `matches.manage` permissions apply. Drivers cannot manage
  agreements. Writes require a verified account and an active organisation.

## Deployment and limits

Deploy frontend and backend together. In the backend environment, run
`.venv/bin/alembic upgrade head` before restarting to add `shared_load_agreements`
(migration `v23fa4567b8c`). Only the local isolated test database was migrated during
implementation. No production records were changed.

This phase accepts a clearly labelled **estimated planning agreement**. It does not
certify a provider-verified road route, create a driver job, invoice, navigation or
shared Dispatch journey. Those are the next phase. Operators must not depart using
this planning view. Ordinary matching cannot allocate the held truck/loads while
these records are RESERVED/MATCHED.

Validation: planner, endpoint and agreement integration suite passed 22 tests. Tests
cover separate customer approvals/prices, cross-company access, duplicate proposals,
capacity holds, release on cancellation, stale details and expiry. TypeScript and
production frontend build passed. Affected agreement checks were rerun after final
currency/retry hardening. Real provider routing and browser lifecycle remain untested
for this new phase.

## Phase 4 — shared Dispatch and driver delivery

An agreed plan now has **Validate road route & create Dispatch**. Activation checks
signed road-provider results for all four ordered stops against the accepted plan;
estimated straight-line routes cannot activate a journey. Changed or slower routes
outside the accepted schedule require a fresh review. Each agreement creates at most
one shared journey, even when activation is retried.

Dispatch assigns an organisation driver and sends an offer. The driver opens
**My Jobs → Shared jobs**, accepts or declines (with a reason), then starts the trip.
Existing freight, passenger and shared commitments are checked to prevent assigning
the same driver to conflicting work. Reassignment is allowed before departure.

Navigation uses the in-app road map to the next stop. While this screen is open,
foreground GPS updates are sent during the journey. Pickup and delivery handovers
require a contact name and a GPS fix accurate to 100 metres or better, within 250
metres of the stop. Stops must be completed in their agreed order. Revision checks
and retry handling protect against duplicate handovers.

Every shipment has its own waybill, pickup proof, delivery proof and progress:
0% scheduled, 50% collected and 100% delivered. Delivering the first shipment does
not complete the second. The journey completes after all four stops. The vehicle
then becomes available if configured as always available, otherwise offline.
Customers see only their own shipment details and prices; other customer stops are
redacted. Drivers do not receive customer prices.

Deployment additionally requires backend migration `w34ab5678c9d`:
`alembic upgrade head`. The migration was applied only to the isolated local test
database during implementation. Deploy both repositories together.

At the end of Phase 4, remaining scope included shared-load invoicing/settlement, cancellation after activation,
background native GPS and browser/device end-to-end verification. Current handover
proof records a contact name and GPS, rather than a drawn signature. Navigation and
GPS require network access and location permission.

## Phase 5 — shared shipment billing and manual settlement

Each **delivered shipment** now produces one invoice in the same database
transaction as its delivery handover. Pickup alone does not create a charge.
Completing the first shipment invoices only that shipment; the remaining shipment
continues independently. Database uniqueness and transaction locking prevent a
retried delivery from generating a second invoice.

The invoice snapshots the accepted shipment rate, origin/destination, waybill,
delivery-proof reference, VAT calculation and platform fee at issue time. Monetary
amounts use decimal arithmetic and rounding to cents. Changing load prices later
does not change an issued invoice. The existing freight VAT convention (15%) and
configured platform commission apply; shared quotes currently use VAT-inclusive
ZAR prices.

### Where to find it

- Freight Owner: **Billing → Shared-load billing**.
- Transporter: **Earnings → Shared-load billing**.
- Platform administrator: **Finance Control → Shared-load billing**.
- A delivered shipment's waybill also links to Billing.

Invoices are grouped by shared journey, customer organisation and transporter
organisation. Each shipment remains a separate invoice inside its group. Two
customers sharing a vehicle cannot see each other's invoices, addresses, rates or
payment records. Customers do not receive platform fee or transporter payout
amounts. Drivers cannot access shared finance. Internal references and
reconciliation notes are visible only to platform finance administrators.

### Manual finance sequence

1. Deliver the shipment, including its pickup and delivery handovers.
2. Expand its company/journey group to review the invoice.
3. An authorised platform finance administrator chooses **Record received payment**,
   enters an external payment reference and confirms the record: ISSUED → PAID.
4. If there is an unresolved query, use **Place settlement on hold** and provide a
   reason. Payment can still be recorded, but payout remains blocked until the
   administrator explicitly clears the hold.
5. After checking the external payout, choose **Record transporter payout**:
   PAID → SETTLED. Each action is audited with actor, time, reference and note.
6. An unpaid invoice can instead be voided. Paid or settled invoices cannot be
   voided through this workflow; refunds and credit notes remain future work.

These are reconciliation records for payments made **outside TAMP**. This phase
does not implement escrow, bank transfers or payment-provider processing. Payout
for one delivered shipment does not settle another shipment on the same vehicle.

Administrators can use **Reconcile delivered shipments** to create missing invoices
for journeys completed before this release. It validates both handover proofs and
skips existing invoices, including voided ones. Repeating it is safe. Rates come
from the recorded agreement; commission is captured when the invoice is issued.

### Deployment and checks

Deploy frontend and backend together, then run `alembic upgrade head` in the backend
environment before serving the new version. Migration `x45bc6789d0e` adds
`shared_invoices`. Only the isolated local test database was migrated during this
implementation; production was not changed.

Tests cover invoice issuance after each individual delivery, duplicate handover
retries, customer and driver isolation, immutable invoice prices, VAT cent rounding,
missing-proof rollback, repeated reconciliation, admin-only settlement, payout
holds, idempotent finance requests and independent invoice voiding.

At the end of Phase 5, remaining work included refunds/credit notes, automatic
payment integrations and shared journey cancellation after activation. Browser/device verification is separate
from the backend integration suite and production frontend build.

## Phase 6 — cancellation and operational exceptions

### Before departure

Use **Cancel shipment** in a shared shipment's waybill workspace, or **Cancel entire
journey** in the transporter's shared Dispatch card. A reason and explicit
confirmation are required. Freight Owners can cancel only shipments belonging to
their active organisation. Transporters and authorised platform operations admins
can cancel the whole journey. Drivers report problems rather than cancel contracts.

A customer can close the load or explicitly return it to matching. A transporter
cancelling its commitment returns the customer's load to POSTED, rather than
cancelling the customer's demand. Normal availability, schedule and compliance rules
still determine whether a reposted load can receive matches.

Cancelling one shipment marks only its allocation CANCELLED and its stops SKIPPED.
The other shipment stays reserved. An existing driver offer is withdrawn, the
remaining road route must be validated against the accepted schedule and distance,
and a fresh driver offer must be accepted before departure. Use **Validate remaining
route**, then assign a driver through the normal shared Dispatch selector. Original
rates and handover history remain unchanged. Completed deliveries are never removed.

Cancelling the final shipment closes the shared journey and agreement and releases
the truck. The truck becomes AVAILABLE if always available or its configured
availability has not expired; otherwise it becomes OFFLINE. This does not bypass
matching eligibility or compliance checks. Cancelled journeys leave active Dispatch
queues and remain in shared history.

### After departure or pickup

Drivers, transporters and customers can **Report an issue**: delay, breakdown,
failed delivery or another problem. They choose one visible shipment or all visible
shipments and enter a reason. A non-completed journey pauses as EXCEPTION; cargo,
truck and driver remain committed. GPS updates continue, but departure, pickup and
delivery actions are blocked until review. A completed shipment can receive an issue
without reopening its delivery status.

Platform administrators review these under **Operations Control → Shared shipment
issues**. A resolution requires `incidents.manage`, a resolution explanation and
confirmation. All open issues must be resolved before a paused journey resumes its
previous state. Resolved issues remain available using **Include resolved issues**.
Administrators receive a notification linking to that workspace; affected companies
and the driver receive their own notifications.

Resolution confirms that the original vehicle/driver can safely continue. A vehicle
replacement or transfer of cargo already collected is **not automated**: it requires
a separately agreed custody/recovery process. Driver reassignment remains available
before departure, after any outstanding issues and route validation are cleared.

### Billing and privacy

Every open issue places an automatic settlement hold on its affected shipment's
invoice. An issue reported before invoice creation is also captured when billing is
later reconciled. Other customers' invoices remain independently payable. Clearing
a manual finance hold cannot bypass an unresolved operational issue. Resolving an
issue removes only its automatic hold; any separate manual finance hold remains.
Already settled amounts are not reversed, and this phase does not create refunds.

Customers see only their own allocations and associated issues. Other customers'
shipment identifiers, locations and shipment-specific issues are not exposed across tenants.
Actions use revision checks, per-user request IDs, transaction locks and audit
records so duplicate or stale requests cannot cancel a second shipment or advance
the journey accidentally.

### Deployment and verification

No additional database migration is required for Phase 6; its state uses the existing
shared journey and invoice records. The previous shared invoice migration must
already be applied (`alembic upgrade head`). Deploy frontend and backend together.
Only the isolated local test database is used for integration testing.

The regression suite covers one-shipment cancellation, cancelled-stop skipping,
remaining-route validation, fresh driver acceptance, completion of the remaining
shipment, full cancellation and capacity release, reason/revision/retry checks,
company privacy, pauses with multiple issues, operations-only resolution and
independent invoice payout holds. Real-device/browser testing and physical cargo
recovery remain separate from this automated coverage.

Phase 6 verification: 31 shared-load backend tests passed against the isolated
PostgreSQL test database; 10 frontend notification-selector/error-formatting tests
passed; TypeScript and the production build passed. No browser or physical-device
end-to-end run was performed for this phase.

### Shared-load browser test

Run against a dedicated local test database (the runner migrates and resets it):

```bash
export TEST_DATABASE_URL=postgresql+asyncpg://USER:PASSWORD@localhost:5432/tamp_test
npm run test:shared-loads:browser
```

Use `npm run test:shared-loads` for headless execution. The browser suite uses
separate Transporter, two Freight Owner and mobile Driver sessions. It checks
separate prices and approvals, customer isolation, one shared dispatch assignment,
driver acceptance, ordered pickup/delivery, independent shipment completion and
separate invoices. Account, truck and load creation are seeded setup fixtures.

The local routing protocol fixture exercises route signing/validation without
calling a live routing provider; browser GPS is simulated at each handover.
This does not verify live road directions, external map tiles, physical GPS,
registration uploads, cancellation, incident resolution or bank transfers.

Browser verification on 7 December 2026: **1 full-stack Chromium test passed**
(41.7 seconds, headed/slowed browser). Production TypeScript/build also passed.
The run found a pickup GPS acquisition stall while live tracking was active;
handover now accepts an accurate browser fix up to five seconds old. The final
run completed all four handovers and issued the two independent invoices.

## Phase 7 — Shared shipment operations and delivery feedback

### Tracking and alerts

Open a shared shipment from **Matches & Offers → Shared agreements**, its load
workspace, or Dispatch. **Show tracking map** displays the last driver position
and the stops visible to the signed-in company. Another customer's locations,
shipment IDs, prices and feedback are not included in that customer's response.
Location is shown only during an active journey, and ends for a customer when
their own shipment is delivered or cancelled. GPS older than two minutes is
labelled delayed. Browser tracking still requires location permission, HTTPS
(or localhost), and the driver page remaining active; a browser cannot guarantee
background tracking when the device suspends it.

ETAs accumulate the remaining validated route durations and handling time against
the agreed schedule. They are clearly labelled schedule estimates, **not live
traffic ETAs**. A paused journey remains marked for operations review.
The current driver location is a marker; the customer map does not invent a
straight-line road route or expose another customer's private stops.

Departure, collection and delivery generate private in-app notifications for the
relevant customer organisation and transporter operations. GPS processing sends
one delay notification per shipment when a pending stop is more than 15 minutes
behind its agreed schedule. Repeated GPS updates do not repeat that alert.
These are inbox notifications using the existing delivery mechanism; push/SMS and
alerts without an active GPS session are outside this change.

### Ratings and history

Freight Owners open **Delivery History → Shared delivery history**, expand the
shipment waybill, and choose separate 1–5 star ratings for the transporter and
driver. Feedback is optional. Clicking a star changes the selection; nothing is
saved until **Submit delivery ratings** is clicked. Only the customer company
that owns a delivered shipment can submit, once per shipment. Identical retries
are safe; different feedback cannot overwrite a submitted rating.

Transporters and the assigned driver can see feedback on the relevant waybill.
The existing overall reputation summary combines ordinary freight ratings and
shared-delivery ratings, retaining the existing minimum of three ratings before
publishing an average. Drivers have **Active shared jobs / Shared job history**
controls, so completed work no longer crowds the active list.

### Cancellation, recovery and settlement verification

The extended browser suite covers removing one shipment before departure,
revalidating the remaining route, issuing a fresh driver offer and completing only
the remaining shipment. It also checks that rating selections remain unsaved until
submission, customer tracking stays scoped, an operational issue blocks only its
shipment's payout, and administrator resolution permits settlement.

Cancellation remains independent per shipment. Cargo that has already been
collected requires operational review; this update does not automate cargo
transfer, replacement vehicles, refunds or bank transfers. Finance actions record
external payment and payout references; they do not move money.

No new migration is needed for Phase 7. Ratings and alert state use the existing
shared journey record. Deploy frontend and backend together, with all previously
required migrations applied.

### Verification — 7 December 2026

- Production frontend build and 10 selector/error unit checks passed.
- Both Chromium full-stack scenarios passed (67 seconds): independent deliveries,
  scoped tracking, explicit feedback submission, invoice issue/payment/hold and
  settlement; plus single-shipment cancellation and remaining-route recovery.
- Eighteen shared-load backend regression checks passed across recommendations,
  agreements, journeys, finance, exceptions and operations.
- Seven older ordinary-freight workflow tests remain blocked at setup because
  their trucks have not passed the now-required vehicle review. This is not a
  claim that the full backend suite passes.

The browser scenarios use an isolated local PostgreSQL test database, simulated
GPS and a local routing response fixture. They do not verify production routing,
real-device GPS or external bank transfers.

The final focused operations suite also passed all five checks, including combined
ordinary-freight and shared-delivery reputation totals. Test services and the
isolated PostgreSQL instance were stopped after verification.
