"""Browser-only fixtures. Refuses any database not explicitly named as a test DB."""
import os
import sys
from datetime import timedelta

url = os.environ.get("TEST_DATABASE_URL", "")
if "test" not in url.rsplit("/", 1)[-1].split("?", 1)[0].lower():
    raise SystemExit("TEST_DATABASE_URL must name an isolated test database")
os.environ.update(DATABASE_URL=url, RETURN_LOAD_ROAD_ROUTING_ENABLED="false")
from sqlalchemy import select, text
from tests.conftest import accounts, async_run, db_call
from tests.test_return_reservations import seed
from app.core.security import now, iso
from app.db.base import Base
from app.db.models import MODELS, OrganisationMembership, VehiclePosition
from app.db.session import engine
from app.services.records import needed, put

async def reset():
    async with engine.begin() as connection:
        tables = ", ".join(f'"{table.name}"' for table in Base.metadata.sorted_tables)
        await connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))

if len(sys.argv) > 1 and sys.argv[1] == "delay":
    def delay(db):
        from app.services.return_reservations import reconcile
        parent = needed(db, "trips", "TP-parent")
        put(db, "trips", {**parent.data, "operationalStatus": "DELAYED"})
        reconcile(db)
    db_call(delay)
elif len(sys.argv) > 1 and sys.argv[1] == "stale-offer":
    def stale_offer(db):
        assignment = needed(db, "dispatches", "DS-return-parent").data
        put(db, "dispatches", {**assignment, "status": "OFFERED"})
    db_call(stale_offer)
elif len(sys.argv) > 1 and sys.argv[1] in {"publish-return", "unpublish-return"}:
    def publish(db):
        load = needed(db, "loads", "LD-return").data
        put(db, "loads", {**load, "status": "POSTED" if sys.argv[1] == "publish-return" else "CANCELLED"})
    db_call(publish)
else:
    async_run(reset())
    users = accounts.__wrapped__()
    seed(users)
    def prepare(db):
        carrier_org = needed(db, "trucks", "TR-test").organisation_id
        vehicle = needed(db, "vehicles", "VH-test")
        vehicle.data = {**vehicle.data, "ownerId": users["carrier"]["id"]}
        for member in db.scalars(select(OrganisationMembership).where(OrganisationMembership.user_id == users["driver"]["id"])):
            member.is_primary = False
        db.flush()
        member = db.scalar(select(OrganisationMembership).where(OrganisationMembership.user_id == users["driver"]["id"], OrganisationMembership.organisation_id == carrier_org))
        member.is_primary = True
        for doc_type in ("DRIVING_LICENCE", "PRDP"):
            ident = "DD-return-" + doc_type
            db.add(MODELS["driverDocuments"](id=ident, owner_id=users["driver"]["id"], organisation_id=carrier_org, driver_id=users["driver"]["id"], data={"id":ident, "driverId":users["driver"]["id"], "documentType":doc_type, "reviewStatus":"APPROVED", "status":"VALID", "expiresAt":(now()+timedelta(days=365)).isoformat(), "filename":"test.pdf"}))
        truck = needed(db,"trucks","TR-test").data
        put(db,"trucks",{**truck,"driverId":users["driver"]["id"],"alwaysAvailable":True})
        parent = needed(db,"trips","TP-parent").data
        load = needed(db,"loads","LD-parent").data
        put(db,"trips",{**parent,"status":"AT_DROPOFF","currentStopIndex":1,"assignedDriverId":users["driver"]["id"],"geofences":{"DESTINATION":{"inside":True}},"events":[{"status":"AT_DROPOFF","at":iso(),"byUserId":users["driver"]["id"]}]})
        put(db,"dispatches",{"id":"DS-return-parent","tripId":"TP-parent","loadId":"LD-parent","truckId":"TR-test","carrierId":users["carrier"]["id"],"driverId":users["driver"]["id"],"status":"ACCEPTED","offeredAt":iso(),"respondedAt":iso(),"timeline":[]}, users["carrier"]["id"])
        if len(sys.argv) > 1 and sys.argv[1] in {"scheduled", "offered"}:
            parent = needed(db, "trips", "TP-parent").data
            put(db, "trips", {**parent, "status": "SCHEDULED", "currentStopIndex": 0, "progressPct": 0, "events": [{"status": "SCHEDULED", "at": iso(), "byUserId": users["carrier"]["id"]}]})
            truck = needed(db, "trucks", "TR-test").data
            put(db, "trucks", {**truck, "status": "RESERVED", "currentLocation": {"lat": -33.9249, "lng": 18.4241, "label": "Cape Town", "province": "WC"}})
        if len(sys.argv) > 1 and sys.argv[1] == "offered":
            assignment = needed(db, "dispatches", "DS-return-parent").data
            put(db, "dispatches", {**assignment, "status": "OFFERED"})
        if len(sys.argv) > 1 and sys.argv[1] == "at-pickup":
            parent = needed(db, "trips", "TP-parent").data
            put(db, "trips", {**parent, "status": "AT_PICKUP", "currentStopIndex": 0,
                "geofences": {"PICKUP": {"inside": True}},
                "events": [{"status": "AT_PICKUP", "at": iso(), "byUserId": users["driver"]["id"]}]})
        if len(sys.argv) > 1 and sys.argv[1] in {"completed", "delivered"}:
            parent = needed(db, "trips", "TP-parent").data
            put(db, "trips", {**parent, "status": "DELIVERED" if sys.argv[1] == "delivered" else "COMPLETED", "progressPct": 100,
                "events": [{"status": "DELIVERED" if sys.argv[1] == "delivered" else "COMPLETED", "at": iso(), "byUserId": users["driver"]["id"]}]})
            put(db, "loads", {**load, "status": "CONFIRMED" if sys.argv[1] == "delivered" else "COMPLETED"})
        p=load["origin"] if len(sys.argv) > 1 and sys.argv[1] == "at-pickup" else load["destination"]
        next_load = needed(db, "loads", "LD-return").data
        put(db, "loads", {**next_load, "destination": {**p, "lat": p["lat"] + 0.01, "label": "Pretoria return delivery test gate"}})
        db.add(VehiclePosition(trip_id="TP-parent",truck_id="TR-test",reported_by=users["driver"]["id"],recorded_at=now(),received_at=now(),lat=p["lat"],lng=p["lng"],accuracy_m=10))
    db_call(prepare)
async_run(engine.dispose())
print("Return-load browser fixtures ready (test database only)")
