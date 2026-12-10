# Shared-load road review contract

FastAPI models in the backend remain the HTTP schema source of truth. This
document records workflow guarantees and the intentional proposal contract change.

1. GET /api/v1/shared-loads still returns approximate, read-only suggestions.
2. The transporter obtains six signed routes through the existing routes.compute
   operation: four vehicle legs in the displayed stop order, then each shipment's
   direct pickup-to-delivery route in shipments order.
3. POST /api/v1/shared-loads/validate accepts recommendationId, reviewHash,
   maxExtraKm (default 30), maxExtraMinutes (default 60), routeTokens (exactly four)
   and directRouteTokens (exactly two). A verified transporter with matches.manage
   may review only its own eligible vehicle plans.
4. The server verifies signatures, expiry, endpoints, provider and absence of
   extra waypoints. Estimated routes cannot approve shared work. Zero-distance,
   zero-duration legs at identical coordinates are permitted.
5. The server calculates arrival times using road durations, pickup-window waits
   and 15 minutes handling at every stop. Both shipments must overlap aboard,
   fit weight/volume capacity at every stop, meet pickup/delivery deadlines and
   vehicle availability. Each customer's extra distance/time is measured against
   its signed direct route, including extra handling and waiting.
6. Success returns plan, validationToken and expiresAt. The plan contains road
   geometry, road distance, total schedule duration, departure/completion,
   per-stop arrival/capacity and maximum per-shipment detours. The ten-minute
   signed token binds the plan, organisation, source review hash and detour limits.
   Validation creates no hold, agreement or notification.
7. POST /api/v1/shared-loads/agreements now requires validationToken alongside the
   existing recommendation fields, separate prices and agreed=true. It refuses
   absent, expired, tampered, cross-organisation or mismatched reviews. Only the
   exact reviewed plan is stored and included in termsHash. Proposal retries with
   the same still-valid proof, plan and prices return the existing agreement.
8. Customer approvals recheck commercial fingerprints, compliance, schedule and
   availability under the existing shared-work lock. Only final approval holds
   capacity. Other customers' addresses, geometry and prices remain private;
   customer responses contain their own shipment, redacted shared stops and times.
9. Dispatch requires four fresh route proofs. It rechecks the same approved stop
   order, all deadlines/capacity and detour limits. More than 1 km added to the
   approved journey or an arrival over 1 minute later requires a fresh proposal
   and customer approvals. Earlier arrivals remain subject to pickup opening times.
10. Legacy approximate agreements remain visible and cancellable. They cannot
    acquire new approvals or enter Dispatch without replacement road-reviewed
    terms; existing operational journeys are unaffected.

Travel times are provider estimates, not live-traffic guarantees. A provider
outage blocks new approvals instead of silently substituting approximate routes.
Expired/changed plans return 409 with a reason to refresh; malformed inputs return
422; unauthorized actors return 401/403. The browser disables proposal submission
during validation, on failure, and after proof expiry. Refreshing requires renewed
consent. No new database schema is required.

Verification uses isolated PostgreSQL, server-signed route fixtures and the
existing loopback Valhalla protocol fixture in scripts/shared-routing-fixture.py.
Those checks establish local workflow behavior against a stand-in; they do not
verify production provider coverage, live traffic, or road conditions.

## Verification results

Local checks on 10 December 2026: 48 backend shared-load regressions passed;
three full-stack Playwright workflows passed (independent shipment delivery,
partial cancellation/recovery, and road-review failure/retry). The final mobile
failure/retry test also advances the browser clock past proof expiry and verifies
submission is disabled and consent clears. TypeScript, targeted frontend lint,
new-service lint and diff whitespace checks passed. Desktop/mobile screenshots
were inspected. Routing used the loopback protocol fixture, not a live provider.
