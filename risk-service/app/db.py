import asyncio
import json
import pathlib
import uuid
from datetime import datetime, timezone

import asyncpg

from .config import DATABASE_URL


async def create_pool() -> asyncpg.Pool:
    for _ in range(40):
        try:
            pool = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=5)
            async with pool.acquire() as c:
                await c.execute((pathlib.Path(__file__).parent / "sql" / "init.sql").read_text())
            return pool
        except Exception:
            await asyncio.sleep(2)
    raise RuntimeError("database unavailable")


async def add_event(conn, event_type: str, data: dict) -> None:
    """Transactional outbox: call inside the same transaction as the business write."""
    env = {"id": str(uuid.uuid4()), "type": event_type, "occurredAt": datetime.now(timezone.utc).isoformat(), "version": 1, "data": data}
    await conn.execute("INSERT INTO events_outbox (event_id, event_type, payload) VALUES ($1, $2, $3)", uuid.UUID(env["id"]), event_type, json.dumps(env))
