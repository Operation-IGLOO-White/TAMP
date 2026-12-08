# Return-load matching algorithm

Implemented: 4 December 2026. Scope: freight return-load planning, conditional reservations and linked activation in Transporter → Engagements → Return-load planning.

## Purpose

Recommend the next suitable load near a truck's expected delivery destination, reducing the search for work after a delivery. A return load may go home, follow a preferred destination, or continue elsewhere. A preferred destination improves ranking; it is not a compulsory destination filter.

Transporters can now request a conditional future reservation from a recommendation. Freight owners approve it in Matches & Offers. Both approvals refer to the same saved terms. The current truck and trip stay unchanged until the current trip finishes. Only then can a separate trip and dispatch record be created after final checks.

## Planning from confirmation onward (8 December 2026)

Recommendations are available as soon as an outbound freight trip is confirmed (`SCHEDULED`), even days before departure. No minimum trip progress or proximity to the destination is required. Search uses the final delivery location, not the truck’s live position. The same engine continues through heading to pickup, pickup, loading, transit and drop-off.

Engagements queries recommendations automatically, including while the Return loads tab is not selected or its details are collapsed. The tab shows a recommendation count. While the browser page is active it refreshes every 30 seconds, and refreshes on reconnect or focus. Each read evaluates current posted loads and current completion estimates; it is polling, not a background push notification service when the app is closed. Preferences being edited are not reset by polling. Changed review terms reset consent and must be reviewed again.

The recommendation includes `parentTripStatus` and `planningPhase` (`BEFORE_DEPARTURE` or `DURING_JOURNEY`) for clear early-planning labels. Missing/overdue completion estimates, conflicting commitments, disabled preferences and terminal/cancelled parent trips remain excluded. An existing live future reservation continues to suppress conflicting suggestions. Approval remains conditional and never starts the next job early.

Example: on Monday, a Johannesburg–Durban trip is confirmed for Wednesday delivery at 10 AM. With 60 minutes turnaround and 30 minutes empty travel, projected next-pickup arrival is Wednesday 11:30 AM. A compatible load near Durban with pickup from 1–4 PM Wednesday can be recommended on Monday. Newly posted suitable loads appear on a subsequent refresh.

Regression coverage: all six non-terminal stages, pre-departure truck far from destination, days-ahead planning, newly posted loads on a later read, terminal-trip exclusion, ETA changes, compliance, radius, capacity and conflicting reservations.

## Settings

Each truck has independent settings, stored in `platform_settings` under `return-load:<truck ID>`:

| Setting | Default | Allowed values |
| --- | --- | --- |
| Suggest return loads | Enabled | Enabled / disabled |
| Pickup radius | 100 km | 1–1,000 km, limited further by the platform maximum |
| Unloading / turnaround allowance | 60 minutes | 0–1,440 minutes |
| Preferred return destination | Unset | A selected geocoded place |

Only users with `trucks.manage` can save preferences for a truck in their active organisation. Reading requires `trucks.read` and `matches.read`. Session authentication and existing origin/CSRF middleware apply. Preferences cannot alter another organisation's truck.

## Algorithm

1. Read trucks belonging to the signed-in user's active organisation.
2. Find each truck's freight trips through `trips.match_id → matches.truck_id`. Trips do not store a direct truck ID.
3. Consider trucks with exactly one non-terminal freight trip: scheduled, heading to pickup, at pickup, loaded, in transit or at drop-off. Skip ambiguous multiple commitments and any other reserved load.
4. Project availability at the current load's **final destination**, using its delivery deadline. If a recorded operational ETA is later, use the later time. An ETA for pickup or an intermediate stop must never bring final availability forward.
5. Skip missing or overdue completion estimates. Add the truck's turnaround allowance. Respect its availability start and end, unless its policy is Always available.
6. Consider posted loads, excluding the current load, the truck owner's own loads, rejected/declined pairs and already accepted/confirmed pairs.
7. Estimate empty travel to the next pickup. Reject loads beyond either the truck's radius or the platform radius, or where arrival would miss the pickup window.
8. Apply normal matching to a **copy** of the truck, with projected location, projected arrival time and available status. Check capacity, body compatibility, pickup overlap, licence, documents, vehicle verification and party verification according to active platform safeguards. Check declared volume and transport dimensions as well.
9. Require the next delivery to fit within scheduled availability. For Always available trucks, the planning copy extends through that candidate delivery.
10. Keep results meeting the Super Admin's active minimum suggestion score. Rank by score descending, empty distance ascending, then load ID for stable ordering. Return the best 100 and the total eligible count.

### Time and distance equations

```text
final_completion = max(delivery_deadline, recorded_ETA_if_present)
ready_at         = max(final_completion + turnaround, truck_available_from)
empty_km         = round(haversine(final_dropoff, next_pickup) × 1.25, 1)
travel_minutes   = empty_km ÷ 50 × 60
pickup_arrival   = ready_at + travel_minutes
window_start     = max(pickup_arrival, next_pickup_window_start)
window_end       = min(truck_available_until, next_pickup_window_end)
overlap_hours    = max(0, window_end − window_start) in hours
```

The 1.25 distance multiplier and 50 km/h speed are deterministic planning assumptions, not road routing, traffic or truck-access calculations. The UI labels results as estimates. The declared delivery deadline is conservative; this release may miss feasible earlier opportunities rather than promise a premature release.

### Score

The existing matching engine calculates the score using the Super Admin's active weights. Defaults:

| Component | Maximum | Calculation |
| --- | ---: | --- |
| Pickup proximity | 30 | `weight × max(0, 1 − empty_km / effective_radius)` |
| Capacity fit | 25 | Existing utilisation curve; best at 80–92%, with a small headroom preference above 92% |
| Pickup timing | 20 | `weight × min(1, overlap_hours / 6)` |
| Preferred lane | 15 | Full weight for a matching saved lane/area; half for destination province fit; otherwise zero |
| Carrier rating | 10 | `weight × rating / 5`; half weight for an unrated carrier |

```text
score = proximity + capacity_fit + pickup_timing + preferred_lane + carrier_rating
eligible = all_required_checks_pass AND score >= active_minimum_score
```

The optional return destination replaces preferred lanes only in the planning copy. It does not overwrite the truck's normal preferred destination.

### Worked example (SAST)

- Current final delivery estimate: 2:00 PM.
- Turnaround: 60 minutes → free at 3:00 PM.
- Estimated empty distance: 25 km → approximately 30 minutes of travel.
- Estimated pickup arrival: 3:30 PM.
- Next pickup window: 4:00–8:00 PM → 4 hours of overlap.
- With default weights, timing contributes `20 × 4 / 6 = 13.33` points.
- At an effective 100 km radius, proximity contributes `30 × (1 − 25 / 100) = 22.5` points.
- Other components and mandatory checks determine the final recommendation.

## API contract

`GET /api/v1/return-loads`

Returns `{ items, total, trucks, generatedAt }`. Each item includes truck and load references, projected final location and readiness, pickup window, estimated empty kilometres and travel minutes, earliest pickup arrival, target rate, score and its breakdown. `planningEstimate` is true. Dates are ISO timestamps; the UI presents SAST.

`PUT /api/v1/return-loads/{truck_id}/preferences`

```json
{
  "enabled": true,
  "radiusKm": 100,
  "turnaroundMinutes": 60,
  "preferredDestination": null
}
```

Returns `{ "ok": true }`. Bounds and unknown fields are validated. A successful update is audited. Cross-organisation writes are denied. Preferences still use the existing settings table. The linked-reservation feature requires backend migration `u12ef3456a7b` to create `return_load_reservations`.

## Verification

Backend, without a database:

```bash
.venv/bin/python -m unittest tests.return_loads_unit -v
```

Saved API checks, only against a dedicated test database:

```bash
TEST_DATABASE_URL=postgresql+asyncpg://.../tamp_test .venv/bin/pytest -q tests/test_return_loads_api.py
```

The API checks cover authentication, preference persistence, invalid radius, idle-truck exclusion and freight-owner write denial. Database integration checks need that test database; they must not be pointed at production.

Manual review: open Engagements as a transporter, expand Return-load planning, save preferences, refresh, inspect the score breakdown and verify that the current truck and trip are unchanged. A missing recommendation can mean an overdue/missing final estimate, additional reservation, insufficient score or failed eligibility check.

## Conditional future reservation lifecycle

| State | Meaning | Next step |
| --- | --- | --- |
| REQUESTED | Transporter has approved a displayed return-load request | Freight owner reviews and approves, or either party cancels |
| RESERVED | Both parties approved identical saved terms; a future load slot is held | Wait for the current trip to complete |
| NEEDS_REVIEW | Timing, terms, verification or availability no longer passes checks | Review a fresh recommendation; the previous future slot is released |
| ACTIVATED | A separate confirmed match, trip and dispatch flow was created | Open Dispatch; assign a driver and obtain their acceptance |
| CANCELLED | Either party cancelled before activation, with a reason | History is retained and any future slot is released |

A requested reservation does not hold a freight slot, but only one requested or reserved return is allowed per truck. Freight-owner approval holds one slot. Ordinary match acceptance counts these approved future slots too. A shared commercial transaction lock and a unique pending-return index prevent conflicting concurrent approvals.

### Approval and activation algorithm

```text
propose:
  authenticate; require matches.manage and verified account
  lock commercial transitions
  re-read recommendation and compare its review hash
  verify ownership, live compliance and remaining load capacity
  save commercial terms, planning assumptions, preferences and transporter approval
  leave current truck/trip unchanged; notify the two organisations

approve:
  require freight-owner organisation, explicit consent and exact terms hash
  lock commercial transitions; recheck capacity, terms, timing and compliance
  save freight-owner approval; hold one future load slot
  leave current truck/trip unchanged

reconcile (each minute and after trip progression):
  lock commercial transitions
  for each pending or reserved return:
    create transaction savepoint
    recheck unchanged terms, current estimate, parties, truck and load capacity
    if any condition fails:
      roll back this savepoint; mark NEEDS_REVIEW; release future slot; notify
    else if both approved and parent trip is COMPLETED:
      calculate earliest pickup arrival using actual completion + turnaround + empty travel
      recheck pickup window and current compliance
      materialise the exact approved terms and the two approval receipts
      create an independent confirmed match, scheduled trip and dispatch flow
      link new trip to parentTripId and returnReservationId
      mark ACTIVATED; notify both organisations
```

The new trip starts at 0%, gets separate GPS, stop progress, messaging, waybill and invoice, and uses normal driver-assignment rules. No previous driver acceptance or delivery proof is inherited. Creating a scheduled trip does not start it. A failed activation rolls back all new operational records before marking the reservation for review.

### Reservation API

- `GET /api/v1/return-loads/reservations`: current organisation's requests and history, with an `incoming` flag for the freight owner. Requires `matches.read`.
- `POST /api/v1/return-loads/reservations`: `{ truckId, loadId, parentTripId, reviewHash, agreed: true }`. Requires `matches.manage`, verified account and ownership of the truck.
- `POST /api/v1/return-loads/reservations/{id}/respond`: `{ action: "approve", termsHash, agreed: true }` or `{ action: "cancel", termsHash, reason }`. Approval is restricted to the freight-owner organisation; either party can cancel before activation. Cancellation of an activated job uses its normal operational cancellation screen.

Repeated submissions of the same request, approval or cancellation are idempotent. Changes to terms require a fresh request. Organisation-scoped notifications explain whether a return load was requested, approved, moved to Dispatch, cancelled or needs review.

### Deployment and tests

From the backend repository, with the intended application's database configured:

```bash
.venv/bin/alembic upgrade head
```

Then restart the backend so the one-minute reconciliation worker is running. This implementation was tested on an isolated temporary PostgreSQL database; it does not migrate a production database automatically.

Integration tests, using a dedicated test database:

```bash
TEST_DATABASE_URL=postgresql+asyncpg://.../tamp_test .venv/bin/pytest -q tests/test_return_reservations.py
```

The saved tests cover unchanged current work, two-party approval, exact approved-term hashes, idempotent activation, cross-company isolation, stale terms, missing consent, conflicting future slots, cancellation reasons, parent cancellation, delay review and transaction rollback during activation.

### Remaining extensions

Provider-verified road travel times and traffic-aware turnaround estimates can replace the planning assumptions. Email/push delivery, a multi-leg route calendar and accepting several chained future trips remain separate enhancements. This release deliberately allows only one future reservation per truck.

### Dispatch timeline and availability calendar

Dispatch and Fleet Management → Availability now share a **Current → next job** panel.
Each reservation shows the current delivery, turnaround and empty travel, and the next
pickup window. Expand/collapse keeps the workspace compact. Times are SAST with AM/PM.

Readiness is deliberately separate from reservation approval:
- **Awaiting approval**: Freight Owner has not approved the future request.
- **Reserved**: approved, but current delivery still needs to finish.
- **At risk**: projected arrival misses pickup close, or current work has an operational alert.
- **Needs review**: backend invalidated the reservation, or reliable current-trip data is absent.
- **Needs driver / Awaiting driver**: the next trip exists but assignment is incomplete.
- **Ready for dispatch**: the next trip exists and its driver accepted.

The warning uses the later of current delivery deadline and ETA, plus frozen turnaround
and estimated empty driving time. It never treats an intermediate pickup ETA as an earlier
completion. After completion, the recorded completion event is used. The shortfall is
`ceil((estimated arrival - pickup close) / one minute)`. These are planning estimates,
not traffic-aware routing or permission to dispatch. Server checks remain authoritative.
Approved return commitments are highlighted on their pickup-through-delivery dates in the
14-day calendar. Requests awaiting approval do not hold calendar capacity.

**Replacement workflow:** use “Arrange replacement” on the reservation. Cancel with a reason,
then use Engagements to request an eligible replacement. The previous slot is released on
cancellation. A replacement needs fresh Freight Owner approval; there is no automatic transfer
of consent or atomic vehicle swap. The current trip remains unchanged. Vehicles without
return recommendations require the standard load-matching workflow.

The next-job Dispatch link focuses the operational queue on that trip, with a “Show all jobs”
action. The vehicle link opens its profile and current-job details. Completed return trips
leave the upcoming timeline and remain in reservation/trip history.

### Return-load alerts and delivery receipts

Both participating organisations receive private notifications on request, approval,
cancellation, review and activation. Recipients are active members with Transporter,
Dispatcher, Freight Owner or Cargo Operator roles. Canonical RBAC role IDs are used.
Unrelated companies and drivers do not receive these commercial reservation alerts.

The existing reconciliation worker checks every minute. A live reservation receives one
advance pickup-risk alert when its estimated buffer is 30 minutes or less, or the parent
trip has a DELAYED/ACTION_REQUIRED flag. A failed final eligibility check still moves it to
Needs review and sends the definitive review alert. Risk estimates use completion time,
turnaround and planned empty travel; they are not traffic-aware navigation ETAs.

Notifications use additive subject types `RETURN_RESERVATION` (reservation ID) and
`RETURN_DISPATCH` (activated trip ID). The bell and Notifications page route the former
to Engagements or Matches & Offers and the latter to focused Dispatch or the shipment.
Activation notifications include an **Open Dispatch** action for Transporters.

Reservation responses include optional `notificationDeliveries`: an event-keyed map of
organisation receipts with `channel: IN_APP`, `status: STORED | NO_RECIPIENTS`,
`recipientCount`, and `at`. Expand reservation details to inspect it. STORED means the
inbox rows were persisted, not that they were read or delivered by email/push. A receipt
and its inbox rows commit or roll back together. Domain locking and event receipts stop
repeated worker ticks/retries from producing duplicate alerts, even after a message is read.
PICKUP_RISK is sent once per reservation; changed terms need a fresh reservation.
No eligible recipient is explicitly recorded rather than reported as successful delivery.
Email/SMS/push retries remain separate future work. Existing historical notifications are
not backfilled. No migration or new external service is required; restart the backend worker.

### Road-based return pickup estimates

The integration now reuses the existing Valhalla truck-road router. TomTom remains
address search; this change does not introduce TomTom traffic routing.
`RETURN_LOAD_ROAD_ROUTING_ENABLED=false` is the default. No return-load coordinate
requests are sent until location sharing with the configured provider is approved
and this setting is enabled. It can instead point to an operator-controlled Valhalla.

On recommendation reads, an authorised shortlist is enriched asynchronously and
then eligibility is rechecked. Each refresh handles at most twelve uncached route
pairs, three concurrently, with a three-second batch deadline. Identical coordinate
pairs share a database cache across API processes and the worker: road results last
five minutes, fallback results one minute. No database lock is held during provider I/O.
The minute worker refreshes live reservation routes before checking delays and final
activation. Route duration contributes to pickup eligibility and late-arrival alerts.

API additions: `routeProvider`, `routeCheckedAt`, `trafficAware: false`, and
`pickupBufferMinutes` on recommendations; `liveRoute` on reservation reads. Accepted
terms remain frozen: refreshed operational estimates never rewrite an approval.
The review hash includes displayed routing distance, time and provider to prevent
accepting materially different estimates without reviewing them.

The UI labels road-route versus approximate fallback estimates and shows the pickup
buffer. Dispatch readiness uses the refreshed duration. Road routing is generic truck
costing, not vehicle-dimension certification or real-time traffic. Current-trip
completion still uses the conservative delivery/operational ETA plus turnaround;
road routing covers the final delivery-to-next-pickup leg. Unenriched shortlist items
and provider failures retain the labelled 50 km/h approximate fallback. No new schema
migration is required.

## Explaining empty recommendations

The response now includes organisation-scoped `diagnostics` per owned truck: current delivery deadline, projected free time after turnaround, eligible count, and grouped exclusion reasons. Reasons cover disabled suggestions, existing future or other reservations, missing/multiple current trips, missing/overdue completion estimates, own-company loads, previous match decisions, filled slots, radius, timing, vehicle requirements, score and availability end. Rejected load details and other companies’ private records are not returned. The UI expands these explanations when no recommendation qualifies.

Timing example reported on 8 December: outbound pickup 9 December at 8 AM, delivery due 10 December at 5 PM. Default turnaround makes projected readiness 10 December at 6 PM. A return pickup 10 December from 10 AM to 2 PM is correctly excluded, even for an Always available truck. A later pickup may qualify subject to travel and the other checks. The deadline is a conservative planning bound, not a prediction that a short local route actually takes until that time.
