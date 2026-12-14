# TAMP Market fleet configuration

Individual transporters and owner-drivers can open Fleet Management → All Vehicles and use Add vehicle or Edit. Only verified individuals driving their own vehicle can appear in guest search. Companies cannot list or respond to offers. The existing fleet verification, availability and dispatch rules still apply.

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
    "selfDrive": true
  }
}
```

Amounts are in rand. Radius is measured from currentLocation. At least one positive rate and one booking option are required when enabled. Helpers are additional people beyond the driver. The selfDrive preference does not assign a driver.

BAKKIE, PANEL_VAN and MINI_TRUCK use their matching category with MARKET or OFF (unlisted). Eligible freight vehicles can opt into MEDIUM_TRUCK for local moves. Market accepts payloads up to 8,000 kg. HEAVY_TRUCK is retained for reading older records only. Company and heavy listings are excluded from search. The freight engine retains its own rules. An individual driver can list a medium truck for Market only or for both channels. A Market listing cannot name another driver.
