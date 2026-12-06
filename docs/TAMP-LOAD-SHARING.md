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
