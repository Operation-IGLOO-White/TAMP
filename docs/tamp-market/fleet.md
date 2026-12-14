# TAMP Market fleet configuration

Verified transporters can open Fleet Management → All Vehicles and use Add vehicle or Edit. Saving preferences does not publish a public listing or reserve a driver. The existing fleet verification, availability and dispatch rules still apply.

The existing snapshot.sync truck upsert accepts an optional market object. snapshot.load returns it to the fleet. Deploy the backend before the frontend. No table migration is required.

```json
{
  "bodyType": "BAKKIE",
  "market": {
    "mode": "MARKET",
    "category": "BAKKIE",
    "serviceRadiusKm": 30,
    "minimumCharge": 250,
    "ratePerKm": 12.5,
    "loadingAssistance": true,
    "helpers": 1,
    "covered": true,
    "immediate": false,
    "scheduled": true,
    "selfDrive": false
  }
}
```

Amounts are in rand. Radius is measured from currentLocation. At least one positive rate and one booking option are required when enabled. Helpers are additional people beyond the driver. The selfDrive preference does not assign a driver.

BAKKIE, PANEL_VAN and MINI_TRUCK use their matching category with MARKET or OFF (unlisted). Existing freight bodies can select MEDIUM_TRUCK or HEAVY_TRUCK with OFF (freight only), MARKET (local only), or BOTH. Existing freight records without market settings retain their freight eligibility. Market-only vehicles cannot enable shared freight. Public search, pricing estimates, customer quotes and bookings belong to subsequent phases.
