# Public local transport search

Guests can open /market and use the existing South African address lookup. The page sends only the search criteria to POST /api/v1/market/search. Photos and descriptions stay in the browser and are lost on reload.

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
