"""Isolated shared-load browser fixtures; never runs against a non-test database."""
import os
from datetime import timedelta

url = os.environ.get('TEST_DATABASE_URL', '')
if 'test' not in url.rsplit('/', 1)[-1].split('?', 1)[0].lower():
    raise SystemExit('TEST_DATABASE_URL must name an isolated test database')
os.environ['DATABASE_URL'] = url
from sqlalchemy import select, text
from tests.conftest import accounts, async_run, db_call
from tests.test_shared_load_endpoint import seed_shared
from app.db.base import Base
from app.db.session import engine
from app.db.models import Party, OrganisationMembership, MODELS
from app.core.security import now
from app.services.rbac import primary_organisation_id
from app.services.records import needed, put

async def reset():
    async with engine.begin() as connection:
        tables = ', '.join('"' + table.name + '"' for table in Base.metadata.sorted_tables)
        await connection.execute(text('TRUNCATE ' + tables + ' RESTART IDENTITY CASCADE'))

async_run(reset())
users = accounts.__wrapped__()
seed_shared(users)

def prepare(db):
    other = needed(db, 'loads', 'LD-shared-1')
    other.owner_id = users['other']['id']
    other.organisation_id = primary_organisation_id(db, db.get(Party, users['other']['id']))
    other.data = {**other.data, 'ownerId': users['other']['id']}
    org = needed(db, 'trucks', 'TR-test').organisation_id
    for membership in db.scalars(select(OrganisationMembership).where(OrganisationMembership.user_id == users['driver']['id'])):
        membership.is_primary = False
    db.flush()
    db.scalar(select(OrganisationMembership).where(OrganisationMembership.user_id == users['driver']['id'], OrganisationMembership.organisation_id == org)).is_primary = True
    for kind in ['DRIVING_LICENCE', 'PRDP']:
        ident = 'DD-browser-' + kind
        db.add(MODELS['driverDocuments'](id=ident, owner_id=users['driver']['id'], organisation_id=org, driver_id=users['driver']['id'], data={
            'id': ident, 'driverId': users['driver']['id'], 'documentType': kind,
            'reviewStatus': 'APPROVED', 'status': 'VALID', 'filename': 'browser-test.pdf',
            'expiresAt': (now() + timedelta(days=365)).date().isoformat()}))
    truck = needed(db, 'trucks', 'TR-test').data
    put(db, 'trucks', {**truck, 'alwaysAvailable': True})

db_call(prepare)
async_run(engine.dispose())
print('Shared-load browser fixtures ready (test database only)')
