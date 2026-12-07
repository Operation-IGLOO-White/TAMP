"""Disposable accounts for the contract browser suite; TEST database only."""
import os
import asyncio

url = os.environ.get('TEST_DATABASE_URL', '')
if not url or 'test' not in url.rsplit('/', 1)[-1].split('?', 1)[0].lower():
    raise SystemExit('TEST_DATABASE_URL must point to a disposable test database')
os.environ['DATABASE_URL'] = url
from sqlalchemy import text
from app.db.base import Base
from app.db.session import engine, AsyncSessionLocal
from app.db.models import Organisation
from app.controllers.auth import create_party
from app.services.rbac import primary_organisation_id


def seed(db):
    for name in ('owner', 'other'):
        party = create_party(db, name + '@example.com', 'Testing-password-123', 'FREIGHT_OWNER', name, name + ' Co')
        party.data = {**party.data, 'verification': 'VERIFIED'}
        org = db.get(Organisation, primary_organisation_id(db, party))
        org.verification = 'VERIFIED'


async def main():
    async with engine.begin() as connection:
        tables = ', '.join('"' + t.name + '"' for t in Base.metadata.sorted_tables)
        await connection.execute(text('TRUNCATE ' + tables + ' RESTART IDENTITY CASCADE'))
    async with AsyncSessionLocal.begin() as session:
        await session.run_sync(seed)
    await engine.dispose()


asyncio.run(main())
print('Contract browser accounts ready (test database only)')
