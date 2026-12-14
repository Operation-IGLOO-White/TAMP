# Public local transport search

Guests can open /market and use the existing South African address lookup. The page sends only the search criteria to POST /api/v1/market/search. Photos and descriptions stay in the browser until the customer sends an offer.

```json
{
  "origin": {"lat": -26.2041, "lng": 28.0473},
  "destination": {"lat": -25.7479, "lng": 28.2293},
  "category": "BAKKIE",
  "pickup": null,
  "weightKg": 800,
  "volumeM3": null,
  "assistance": true,
  "covered": false
}
```

Use null for immediate pickup or an ISO timestamp with a UTC offset for scheduled work. ANY compares all categories. The response includes distanceKm, durationMin, estimated and up to 20 vehicles sorted by descending score, then pickup band, estimated price and provider. An empty array means no qualifying vehicle. No contact details, registration numbers, private prices or exact fleet coordinates are returned.

The search checks posting status, declared hours and service area, vehicle and carrier verification, licence and document presence, requested services and known capacity. A requested volume requires known sufficient vehicle space. Travel estimates exclude loading time. Search does not hold a slot, guarantee a driver, generate a quote or replace final booking checks.

For browser tests use the full-stack Playwright configuration, a dedicated migrated TEST_DATABASE_URL and local geocoding with estimated routing. The test creates its own verified listing in that database.

## Market ranking

Super Admin can read and update /api/v1/admin/market-matching-config with GET and PUT. The default payload follows.

```json
{"weights":{"proximity":30,"suitability":25,"timing":20,"price":15,"rating":10},"maxPickupRadiusKm":500,"minimumScore":0}
```

Integer weights must total 100. Radius is 1–500 km and the lower of the Market and listing limits applies. The score threshold is inclusive. Changes apply on the next search. Freight settings are independent.

Each vehicle includes score, breakdown (weighted points), rating (out of five or null) and estimateZar. Each component is rounded to one decimal before summing.

- Proximity starts at full points for the first 5 km and subtracts one fraction of the configured radius for each subsequent band’s distance.
- Suitability uses the larger of weight and volume utilisation, or half points without measurements.
- Travel to pickup assumes 40 km/h from the upper end of the pickup band. Immediate searches lose timing points linearly over 60 minutes of travel. Scheduled searches earn full points with an hour to spare and exclude unreachable pickups.
- Estimated price is the greater of the minimum charge and route kilometres times the listing rate. Price points scale by the cheapest eligible estimate divided by this estimate. Extras are excluded. This is not a binding quote.
- Rating points scale with the transporter average divided by five. Unrated providers receive half points.

## Negotiating the price

Search returns the estimated total in rand. Select one vehicle per providerGroup, up to three providers. The group number is local to the result set. Each opaque listing identifies a vehicle and estimate for revalidation. Sending the default offer uses each vehicle’s own estimate. A custom amount applies to each recipient separately.

1. POST /api/v1/market/sendcode with the guest email. Codes expire in ten minutes. The development code is available only when development email codes are enabled and live mail is unavailable.
2. POST /api/v1/market/requests with multipart payload (JSON) and optional photos. Include search, listings, name, email, code, pickupLabel, deliveryLabel and optional mobile, notes and price. All negotiated amounts are **integer South African cents**. Omit price or pass null for the server estimate.
3. Open /market#quote=REFERENCE.KEY to review. Keep the link private. The frontend supplies KEY via X-Market-Key to GET and POST /api/v1/market/requests/REFERENCE. A guest link expires seven days after the request deadline.
4. Transporters open /transporter/market. GET /api/v1/market/inbox returns their offers. Each transporter can see only their own price history for a request.
5. The party whose turn it is sends listing, version (current history length) and action (accept, counter or decline). Counters require a different price and may include hours. Offers close within 48 hours of creation or at scheduled pickup, whichever comes first. An acceptance locks the request, checks eligibility again and closes competing offers. New acceptances create a booking and reserve the driver and vehicle immediately. Existing price agreements without a booking remain historical. Delivery issues an invoice for manual EFT reconciliation.

Apply the backend Alembic migration z67de8901f2a before release. Configure FRONTEND_URL for customer links and SMTP or Mailjet for production. Run tests/fullstack/market-search.spec.ts with local routing, development email codes and an isolated migrated test database.

## Booking and tracking

The accepted offer creates an MB reference on the private Market request. The individual owner drives the vehicle. Only one active Market job is allowed per driver, including scheduled jobs. The driver opens TAMP Market in the transporter workspace. The guest uses the original private link, which remains valid for the trip and seven days after closure.

POST /api/v1/market/requests/REFERENCE/trip advances one step at a time. The sequence is BOOKED, TO_PICKUP, AT_PICKUP, LOADED, IN_TRANSIT, AT_DELIVERY and DELIVERED. The customer or assigned driver can cancel with a shared reason before LOADED. No cancellation fee applies. AT_DELIVERY emails a ten-minute code. Only the driver can submit the code to finish. Delivery and cancellation release the vehicle and remove the position. Customers can rate a delivered job once. The driver sees the agreed total, commission and net earnings separately.

GPS requires location permission and an active driver page. Keep it visible during the trip. Background browsers and external navigation apps can interrupt updates. The customer sees the last position with a timestamp and a stale warning after 90 seconds. The route endpoint returns a driving estimate, with an approximate fallback when routing is unavailable.

## Payments and driver settlements

Configure MARKET_EFT_INSTRUCTIONS with the verified platform bank details before enabling EFT reporting. The guest sees these instructions only on a delivered, unpaid booking. With no instructions configured, the screen directs the guest to support and disables reporting. Set FRONTEND_URL and production email delivery so customers can reopen their private link.

The server snapshots PLATFORM_COMMISSION_RATE (default 0.10) per request. The Market offer is an all-in ZAR amount. Unlike freight contracts, Market quotes have no VAT breakdown. Commission is calculated on the agreed gross total, rounded half-up to cents once. For a R500 offer at 10%, the customer pays R500, TAMP retains R50 and the driver receives R450. No separate tax calculation or tax invoice is generated.

1. OTP-confirmed delivery issues one invoice. Cancellation creates none. INVOICE_DUE_DAYS defaults to seven. The private link stays valid through at least seven days after the due date or payment confirmation.
2. Customers pay by EFT outside TAMP and report the bank reference. Reporting does not confirm payment.
3. In Admin → Finance → Market payments and driver settlements, check the incoming bank statement against the invoice before entering the exact amount and unique reference. Reject an unmatched report with a reason to allow resubmission.
4. Verify the driver’s payout details separately, make the transfer outside TAMP and record the completed net transfer. A settlement hold blocks recording transfers until lifted. References, reasons, amounts, actors and timestamps remain in the admin record.
5. Customers see their payment receipt and drivers see settlement status and earnings. Historical deliveries without an invoice are excluded from the financial totals.

The application records transfers only. It does not connect to a bank, charge cards, hold funds or initiate payouts. Run the Market Playwright test with PLATFORM_COMMISSION_RATE=0.10 and dummy MARKET_EFT_INSTRUCTIONS to exercise payment reporting and reconciliation.

## Booking issues and refunds

Either the guest using the private booking link or the assigned driver can submit one shared issue per booking. Both parties see the description and resolution. Keep bank details out of these fields. An open issue blocks payout recording. The driver can still finish delivery and finance can verify incoming payment.

Finance admins review open cases under Admin → Finance, including bookings without invoices. Resolve with a note or approve a partial or full refund after payment verification and before driver payout. Approval keeps payout blocked. Check any manual holds and the latest case status before making an external transfer.

After the bank completes the refund, record the exact approved amount and a unique bank reference. TAMP keeps the original invoice total and recalculates commission and driver earnings on the remaining amount at the original rate. A full refund closes settlement. For a partial refund, record only the revised net payout.

The guest link remains active throughout review and pending refund, and for at least seven days after resolution. Cases raised after payout require separate follow-up for any money recovery. TAMP cannot reverse a completed bank transfer.

## Market waybill

Once a price is accepted, the customer and assigned driver can select **View waybill** on the booking. Both see the same booking reference, agreed price, route, cargo, customer, driver, registration and recorded milestones in South African time. The booking card keeps cargo photos and price history collapsed.

Select **Print waybill** to print the current document or save it as a PDF. The document omits live coordinates, codes, contact details, payment references and private earnings. Delivery confirmation appears after the customer code is verified. The invoice remains a separate record. Cancelled jobs show the cancellation reason and retain their recorded history.
