import asyncio
import json
import logging
import uuid

import aio_pika
import asyncpg

from . import config
from .handlers import handle, rescore

log = logging.getLogger("risk.broker")


RETRY_LEVELS = [
    {"suffix": "retry.5s", "ttl": 5000},
    {"suffix": "retry.30s", "ttl": 30000},
    {"suffix": "retry.2m", "ttl": 120000},
]


class Broker:
    """Consumer + outbox publisher. Reconnects forever; the HTTP API never depends on RabbitMQ."""

    def __init__(self, pool: asyncpg.Pool):
        self.pool = pool
        self.exchange = None
        self.ch = None
        self.ready = False

    async def run(self):
        while True:
            try:
                conn = await aio_pika.connect_robust(config.RABBITMQ_URL)
                async with conn:
                    ch = await conn.channel()
                    await ch.set_qos(prefetch_count=10)
                    self.exchange = await ch.declare_exchange(config.EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
                    dlx = await ch.declare_exchange(config.DLX, aio_pika.ExchangeType.FANOUT, durable=True)
                    dead = await ch.declare_queue(config.DEAD_QUEUE, durable=True)
                    await dead.bind(dlx)
                    q = await ch.declare_queue(config.QUEUE, durable=True, arguments={"x-dead-letter-exchange": config.DLX})
                    for b in config.BINDINGS:
                        await q.bind(self.exchange, routing_key=b)
                    for lvl in RETRY_LEVELS:
                        await ch.declare_queue(
                            f"{config.QUEUE}.{lvl['suffix']}",
                            durable=True,
                            arguments={
                                "x-message-ttl": lvl["ttl"],
                                "x-dead-letter-exchange": "",
                                "x-dead-letter-routing-key": config.QUEUE,
                            },
                        )
                    self.ch = ch
                    self.ready = True
                    log.info("rabbitmq connected")
                    await q.consume(self.on_message)
                    await asyncio.Future()  # run until the connection drops
            except Exception as e:  # noqa: BLE001
                self.ready = False
                self.ch = None
                log.warning("rabbitmq unavailable: %s", e)
                await asyncio.sleep(2)

    async def on_message(self, msg: aio_pika.IncomingMessage):
        try:
            env = json.loads(msg.body)
            async with self.pool.acquire() as conn, conn.transaction():
                done = await conn.execute("INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING", uuid.UUID(env["id"]))
                if done.endswith(" 0"):
                    await msg.ack(); return  # duplicate delivery: no effect (idempotence)
                await handle(conn, env)
            await msg.ack()
        except Exception as e:  # noqa: BLE001
            attempt = int((msg.headers or {}).get("x-attempt", 0)) + 1
            log.error("handler failed (attempt %s): %s", attempt, e)
            if attempt > 3 or attempt > len(RETRY_LEVELS) or not self.ch:
                await msg.reject(requeue=False)  # -> edu.dlx -> edu.dead
            else:
                await msg.ack()
                retry_queue = f"{config.QUEUE}.{RETRY_LEVELS[attempt - 1]['suffix']}"
                headers = dict(msg.headers or {})
                headers["x-attempt"] = attempt
                await self.ch.default_exchange.publish(
                    aio_pika.Message(
                        msg.body,
                        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                        message_id=msg.message_id,
                        headers=headers,
                    ),
                    routing_key=retry_queue,
                )

    async def publish_outbox_forever(self):
        last_purge = 0.0
        while True:
            try:
                now_ts = asyncio.get_event_loop().time()
                if now_ts - last_purge > 3600:
                    try:
                        async with self.pool.acquire() as conn:
                            await conn.execute("DELETE FROM events_outbox WHERE status = 'SENT' AND sent_at < now() - INTERVAL '7 days'")
                        last_purge = now_ts
                    except Exception as pe:  # noqa: BLE001
                        log.warning("outbox purge failed: %s", pe)
                if self.ready:
                    async with self.pool.acquire() as conn, conn.transaction():
                        rows = await conn.fetch("SELECT event_id, event_type, payload FROM events_outbox WHERE status = 'PENDING' ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED")
                        for r in rows:
                            body = r["payload"] if isinstance(r["payload"], str) else json.dumps(r["payload"])
                            await self.exchange.publish(aio_pika.Message(body.encode(), delivery_mode=aio_pika.DeliveryMode.PERSISTENT, message_id=str(r["event_id"])), routing_key=r["event_type"])
                            await conn.execute("UPDATE events_outbox SET status = 'SENT', sent_at = now() WHERE event_id = $1", r["event_id"])
            except Exception as e:  # noqa: BLE001
                log.warning("outbox publish failed: %s", e)
            await asyncio.sleep(1)

    async def refresh_forever(self, every: int = 600):
        """Missing-TP counts depend on the clock: re-score everyone periodically."""
        while True:
            await asyncio.sleep(every)
            try:
                async with self.pool.acquire() as conn:
                    for r in await conn.fetch("SELECT DISTINCT student_id FROM roster"):
                        async with conn.transaction():
                            await rescore(conn, r["student_id"])
            except Exception as e:  # noqa: BLE001
                log.warning("refresh failed: %s", e)
