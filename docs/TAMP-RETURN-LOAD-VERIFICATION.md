# Linked return-load verification — 4 December 2026

## Implemented workflow

1. Transporter opens **Engagements → Return-load planning** and reviews a recommendation.
2. The transporter checks the approval box and sends a request. The current trip continues unchanged.
3. Freight owner opens **Matches & Offers → Future return loads → Review terms and history**, checks approval and approves the future reservation.
4. That approval holds one future load slot. Both parties see the reservation and receive organisation-scoped notifications.
5. Completing the original truck's trip triggers a new eligibility check. The one-minute worker also checks pending reservations.
6. When checks pass, a new match and scheduled trip are created once, using the original approvals. The reservation links to **Dispatch**. Driver assignment and acceptance follow the normal freight workflow.
7. Delay, changed terms, parent cancellation or failed checks moves the reservation to **Needs a fresh review**, releasing the future load slot. Either party can cancel a non-activated reservation with a reason.

## Checks run

| Check | Result |
| --- | --- |
| Fresh PostgreSQL migration through `u12ef3456a7b` | Passed on an isolated temporary test database |
| `pytest -q tests/test_return_reservations.py tests/test_lifecycle.py` | 10 passed |
| `python -m unittest tests.return_loads_unit -q` | 14 passed |
| Frontend `npm run test` | 19 passed |
| Frontend `npm run build` | Passed; existing large-bundle warning |
| Frontend `npm run lint` | No errors; 10 existing warnings |
| New backend service/test lint | Passed |

The reservation tests exercise two-party approval, no mutation of current work, exact approved-term hashes, organisation isolation, stale terms, explicit consent, idempotency, load-slot contention, cancellation reasons, parent cancellation, delay review, and savepoint rollback after an activation failure.

## Broader suite limitation

Running `tests/test_workflow.py` found seven failures in the shared setup path at `setup_match → snapshot.sync`: `Truck does not meet load requirements` (HTTP 409). These occur before the tested workflow progresses. The same `test_complete_freight_lifecycle` setup failure was reproduced against an untouched backend HEAD copy on the temporary database. The broader freight workflow suite therefore remains unverified; its fixtures need updating to current vehicle eligibility rules. No live or production database was used.

## Deployment

Run `.venv/bin/alembic upgrade head` from the backend repository against the intended application database, then restart the backend. Only the temporary test database was migrated during this work. Ship the frontend and backend together so their reservation routes agree.

Travel distance and duration remain labelled planning estimates. Provider-verified traffic-aware routing and multiple chained future jobs are outside this release. See [the complete algorithm](TAMP-RETURN-LOAD-MATCHING.md).
