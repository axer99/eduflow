import asyncio
import logging
import uuid
from contextlib import asynccontextmanager

import jwt
from fastapi import Depends, FastAPI, Header, HTTPException

from . import config
from .broker import Broker
from .db import create_pool

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.pool = await create_pool()
    app.state.broker = Broker(app.state.pool)
    tasks = [asyncio.create_task(t) for t in (app.state.broker.run(), app.state.broker.publish_outbox_forever(), app.state.broker.refresh_forever())]
    yield
    for t in tasks:
        t.cancel()
    await app.state.pool.close()


app = FastAPI(title="EduFlow risk-service", lifespan=lifespan)


def user(authorization: str = Header(default="")) -> dict:
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "missing_token")
    try:
        return jwt.decode(authorization[7:], config.JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "invalid_token")


def staff(u: dict = Depends(user)) -> dict:
    if u.get("role") not in ("teacher", "admin"):
        raise HTTPException(403, "forbidden")
    return u


@app.get("/health")
async def health():
    broker_up = app.state.broker.ready
    return {"service": "risk-service", "status": "ok" if broker_up else "degraded", "checks": {"db": "up", "broker": "up" if broker_up else "down"}}


@app.get("/outbox/stats")
async def outbox_stats():
    rows = await app.state.pool.fetch("""
        SELECT 
            status,
            COUNT(*)::int AS count,
            CASE 
                WHEN status = 'PENDING' THEN ROUND(EXTRACT(EPOCH FROM (now() - MIN(created_at))))::int
                ELSE NULL
            END AS oldest_pending_sec
        FROM events_outbox
        GROUP BY status
    """)
    return {"service": "risk-service", "stats": [dict(r) for r in rows]}


@app.get("/api/risk/students/{student_id}")
async def student_risk(student_id: uuid.UUID, u: dict = Depends(user)):
    if u.get("role") == "student" and u.get("sub") != str(student_id):
        raise HTTPException(403, "forbidden")
    row = await app.state.pool.fetchrow("SELECT student_id, score, level, reasons, updated_at FROM risk_scores WHERE student_id = $1", student_id)
    if not row:
        return {"student_id": student_id, "score": 0, "level": "LOW", "reasons": []}
    d = dict(row)
    if isinstance(d.get("reasons"), str):
        try:
            d["reasons"] = json.loads(d["reasons"])
        except Exception:
            d["reasons"] = []
    return d


@app.get("/api/risk/groups/{group_id}")
async def group_risk(group_id: uuid.UUID, u: dict = Depends(staff)):
    rows = await app.state.pool.fetch(
        """SELECT r.student_id, COALESCE(s.score, 0) AS score, COALESCE(s.level, 'LOW') AS level, COALESCE(s.reasons, '[]'::jsonb) AS reasons
           FROM (SELECT DISTINCT student_id FROM roster WHERE group_id = $1) r LEFT JOIN risk_scores s USING (student_id)
           ORDER BY score DESC""", group_id)
    out = []
    for r in rows:
        d = dict(r)
        if isinstance(d.get("reasons"), str):
            try:
                d["reasons"] = json.loads(d["reasons"])
            except Exception:
                d["reasons"] = []
        out.append(d)
    return out
