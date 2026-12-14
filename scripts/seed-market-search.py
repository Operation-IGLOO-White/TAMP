"""Create one local search fixture in the dedicated browser test database."""
import os
from uuid import uuid4

if "test" not in os.environ["TEST_DATABASE_URL"].rsplit("/", 1)[-1].split("?")[0]:
    raise SystemExit("A dedicated test database is required")

from tests.conftest import db_call
from tests.test_workflow import fixtures
from app.controllers.auth import create_party
from app.services.records import put


def seed(db):
    key = uuid4().hex
    admin = create_party(db, "finance-" + key + "@example.com", "Testing-password-123", "ADMIN", "Market Admin", "Finance")
    admin.data = {**admin.data, "verification": "VERIFIED"}
    user = create_party(db, key + "@example.com", "Testing-password-123", "TRANSPORTER", "Test", "Local Moves " + key[:8])
    user.data = {**user.data, "verification": "VERIFIED", "transporterType": "Individual"}
    _, truck, _ = fixtures({role: user.data for role in ("owner", "carrier", "driver")})
    truck.pop("driverId")
    truck.update(id="TR-" + key, vehicleId="VH-" + key, bodyType="BAKKIE",
                 payloadCapacityKg=850, availableFrom="2025-01-01T00:00:00Z",
                 market=dict(mode="MARKET", category="BAKKIE", serviceRadiusKm=30,
                             minimumCharge=200, ratePerKm=10, helpers=1, loadingAssistance=True,
                             immediate=True, scheduled=True, selfDrive=True, covered=True))
    put(db, "vehicles", dict(id=truck["vehicleId"], ownerId=user.id, verification="VERIFIED", status="ACTIVE"), user.id)
    put(db, "trucks", truck, user.id)


    return key


print(db_call(seed))
