# Return-load matching algorithm

Implemented: 4 December 2026. Scope: freight return-load planning in Transporter → Engagements → Return-load planning.

## Purpose

Recommend the next suitable load near a truck's expected delivery destination, reducing the search for work after a delivery. A return load may go home, follow a preferred destination, or continue elsewhere. A preferred destination improves ranking; it is not a compulsory destination filter.

This release provides recommendations and per-truck settings. It does not accept, reserve, dispatch or automatically book the next load. Current truck, match and trip states remain unchanged. Advance reservations, notifications about new return opportunities and linked-trip delay handling require a later implementation.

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

Returns `{ "ok": true }`. Bounds and unknown fields are validated. A successful update is audited. Cross-organisation writes are denied. No schema migration is required because settings use the existing settings table.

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

## Next extension

Add explicit return-load offer acceptance and a linked future reservation. Revalidate road routes, availability, compliance and offer terms at acceptance, then propagate delays from the current trip. Keep each trip's waybill, driver response, tracking and invoice independent. Never activate future work merely because it was recommended.
