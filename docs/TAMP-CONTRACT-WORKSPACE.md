# Contract workspace

## Scope
Freight Owner teams create and review private drafts, then publish ongoing freight
requirements into the existing marketplace. A rolling seven-day schedule generates
ordinary loads, which use existing matching, bilateral acceptance and Dispatch.
Publication does not reserve trucks for the full contract or accept work for a
transporter. Pause stops future posting while keeping existing jobs operational.

## API contract
All endpoints require an authenticated session and an active organisation. Reads
require `loads.read`; writes require `loads.manage`, a verified active account and
a Freight Owner organisation membership. Drivers and transporters cannot access
these private customer drafts. Platform administrators may read across organisations
with `platform.admin`, but cannot edit another organisation's agreement.

- `GET /api/v1/freight-contracts?q=&status=&offset=0&limit=25`: company-scoped,
  newest first, paginated `{items,total,offset,limit}`. Status is DRAFT, PUBLISHED, PAUSED or ARCHIVED.
- `GET /api/v1/freight-contracts/{id}`: full agreement and revision history.
- `POST /api/v1/freight-contracts`: create draft; body includes `requestId` UUID,
  title, origin/destination Place, cargoType, bodyTypes, requiredVehicles, driversPerTruck (whole number 1–100, defaults to 1),
  loadsPerWeek, startsOn/endsOn (ISO dates), weekdays (0=Monday), pickupTime
  (HH:mm SAST), rateAmount, rateBasis (PER_LOAD/PER_TON), vat (incl/excl),
  paymentTerms and instructions. Repeating the same requestId/body is safe;
  changing that body with the same requestId returns 409.
- `PUT /api/v1/freight-contracts/{id}`: same terms plus current revision; requestId
  is omitted. A stale revision returns 409. Only drafts can be edited.
- `POST /api/v1/freight-contracts/{id}/archive`: revision and reason required.
  Archived records remain readable and cannot be edited.

No client-supplied organisationId, status, history or author fields are accepted.
Unknown fields are rejected. Invalid dates, quantities, coordinates, prices and
cargo/body combinations are rejected. Date ranges are inclusive; weekdays represent
preferred service days, while loadsPerWeek is the total weekly commitment across
all required vehicles. Dates must use a four-digit year. Prices are ZAR per load or
per metric tonne; no total contract value is fabricated from weekly targets.

404 hides records belonging to other organisations; 403 denies missing permission
or unverified writes; 409 protects stale edits and retries. Standard application
validation responses apply (400). All changes are audited server-side.

## Deployment
Apply backend migration `y56cd7890e1f` using `alembic upgrade head` before serving
the new endpoints. Deploy frontend and backend together. No external integration
or additional credentials are required for storing contracts; address search uses
the existing configured geocoder.

## Using the workspace

1. Sign in as a verified Freight Owner and open **Contracts → New contract**.
2. Add the contract name and select origin/destination addresses.
3. Select the cargo and compatible vehicle bodies. Enter the fleet requirement
   and the **total loads per week across that fleet** (20 vehicles × 3 each = 60).
4. Set the inclusive date range, preferred weekdays and pickup time in SAST.
   Enter your proposed ZAR rate, per-load/per-tonne basis, VAT and payment terms.
5. Review the brief and choose **Save contract draft**. Open it again from the
   searchable, paginated list to edit terms or archive it with a reason.

Drafts are private to the active company. Unverified users retain read access;
missing load-management permission disables changes. The server independently
checks membership and permissions on every request. Draft creation does not change truck availability. Publication creates ordinary
loads and invokes the existing matching engine; operational acceptance remains
explicit.

## Verification — 7 December 2026

- Production frontend build, TypeScript and targeted ESLint checks passed.
- Backend contract and adjacent shared-freight regression suite: **13 passed**.
- Desktop and 390px mobile Chromium workflows: **2 passed**, covering address
  selection, the full wizard, persistence after reload, edit, archive, filters,
  company isolation and mobile horizontal-overflow checking.
- Browser testing used a disposable local PostgreSQL database and the built-in
  local geocoder. This does not certify the external geocoding provider or a real
  phone. No production data was used.

Rerun using `TEST_DATABASE_URL=<disposable test database> npm run test:contracts`.
The runner resets that test database and starts/stops its own local API and UI.
Backend checks: `TEST_DATABASE_URL=<test URL> .venv/bin/pytest -q tests/test_freight_contracts.py`.

The new migration also passed a downgrade/upgrade round trip on the disposable
database, returning to `y56cd7890e1f (head)`. Test services were stopped afterward.

Drivers per truck is a staffing requirement, not a driver assignment. The brief
shows total drivers = requiredVehicles × driversPerTruck. Existing drafts without
this field are read as one driver per truck; no additional migration is needed.

## Contract fleet matching preview

`POST /api/v1/freight-contracts/{id}/recommendations` accepts `weightKg` (positive
cargo weight per truck), and `pickupWindowHours` (1–24, default 6). Uses the
existing live matching weights, minimum score and fleet grouping algorithm.
Checks all future service dates in the contract (maximum 366 occurrences per
preview); a vehicle must qualify on every occurrence. Returns coverage, schedule
count, ranked vehicle scores and exclusions. This is a read-only capacity preview,
not a reservation or an accepted commitment. Current location is used throughout;
future relocation, journey duration and driver availability are not inferred.

Open a draft contract and use **Find contract capacity** below the contract
brief. Enter cargo weight per truck and select **Find matching trucks**. The
result shows required/recommended trucks, shortfall, the number of service dates
checked, staffing requirement, transporter names, vehicle capacities and scores.
Expand **Availability exclusions** to see why vehicles did not qualify.

The preview does not create commitments or reserve capacity. Use the publication
workflow below to generate operational loads and report weekly fulfilment. Saved request example:
`tests/api/contract-recommendations.http`.

Matching verification: six backend contract tests pass, including a truck that
covers every service date, exclusion after shortening its availability, invalid
weight rejection and cross-company access denial. Matching inventory in this
backend scenario is a controlled fixture; it is not production fleet evidence.
Desktop and mobile Playwright contract flows also pass (two scenarios), including
submitting the matching form and displaying the no-capacity shortfall correctly.

## Published contract operations

Publication uses ordinary marketplace loads, not a second matching/dispatch engine.
`POST /{id}/publish`: revision, weightKg (per truck, 1–200000),
pickupWindowHours (1–24, default 6), deliveryHours (1–720, default 24;
not shorter than the pickup window). Status becomes PUBLISHED. A retry of the
same publication is safe. Date range is limited to ten years, fleet size to 200,
and at most one departure per truck per service day. Weekly loads are distributed
across sorted selected weekdays (remainder goes to earlier weekdays). Partial
weeks retain the same weekday quantities, rather than compressing missed work.

Publication and the existing recurring worker generate a rolling seven-day window,
never expired pickup slots, exactly once per contract/date. Weight is per truck;
per-tonne prices are converted to the per-truck trip charge before matching.
`POST /{id}/pause`: revision and reason; PUBLISHED becomes PAUSED. Existing loads,
acceptances and trips remain operational. Publishing a paused contract resumes it.
Only DRAFT may edit/archive. Publication is consent to post work, not automatic
transporter acceptance or a reservation of the fleet for the entire contract.

`GET /{id}/operations`: generated jobs with live statuses and weekly delivered /
posted truck-departure counts. Completion comes from each allocation's trip;
contract fleet size and weekly targets are separate measures. Existing match,
transporter confirmation and driver assignment actions remain on load/Dispatch
screens. Multiple-driver staffing is recorded, but the operational trip still has
one primary driver under the current Dispatch workflow.

Published cargo weight and timing remain locked when resuming. Create another
contract to change commercial or scheduling requirements. No additional schema
migration is needed beyond the contract foundation migration.

Publication verification: nine contract tests and three existing matching checks
passed, including approved inventory generating normal SUGGESTED matches. Desktop
and mobile browser scenarios passed publication, pause and persisted resume controls.
The broader legacy `test_workflow.py` suite has seven setup failures attempting to
match a pending vehicle; the lifecycle failure was reproduced with baseline
matching code. This is separate from the contract publication checks and the
compliance requirement has not been relaxed.


## One operational workflow

Contracts contains agreement terms, publication/pause controls and a small fulfilment summary.
The separate contract matching preview and generated-load table have been removed.
Use the contract-filtered links to Shipments, Matches & Offers and Billing.
Engagements and Dispatch also provide the same contract filter; normal jobs remain under All work.
Changing shipment tabs preserves the contract filter. References are server-controlled on newly generated loads; older generated loads retain their existing contract reference for filtering.
Contract filters are display controls and never replace backend organisation or permission checks.
