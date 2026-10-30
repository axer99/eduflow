import asyncio
import logging
import uuid
from contextlib import asynccontextmanager

import jwt
import prometheus_client
from prometheus_client import Counter, Histogram, Gauge, generate_latest, CONTENT_TYPE_LATEST
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response

from . import config
from .broker import Broker
from .db import create_pool

logging.basicConfig(level=logging.INFO)

REQUEST_COUNT = Counter('eduflow_risk_http_requests_total', 'Total HTTP requests', ['method', 'endpoint', 'http_status'])
REQUEST_DURATION = Histogram('eduflow_risk_http_request_duration_seconds', 'HTTP request duration', ['method', 'endpoint', 'http_status'])
OUTBOX_PENDING = Gauge('eduflow_outbox_pending_events', 'Pending events in outbox', ['service'])
OUTBOX_OLDEST = Gauge('eduflow_outbox_oldest_pending_seconds', 'Oldest pending event age in seconds', ['service'])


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


@app.middleware("http")
async def prometheus_middleware(request: Request, call_next):
    if request.url.path == "/metrics":
        return await call_next(request)
    start_time = asyncio.get_event_loop().time()
    response = await call_next(request)
    duration = asyncio.get_event_loop().time() - start_time
    status = str(response.status_code)
    REQUEST_COUNT.labels(method=request.method, endpoint=request.url.path, http_status=status).inc()
    REQUEST_DURATION.labels(method=request.method, endpoint=request.url.path, http_status=status).observe(duration)
    return response


@app.get("/metrics")
async def metrics():
    try:
        row = await app.state.pool.fetchrow("""
            SELECT 
                COUNT(*)::int AS count,
                ROUND(EXTRACT(EPOCH FROM (now() - MIN(created_at))))::int AS oldest_pending_sec
            FROM events_outbox
            WHERE status = 'PENDING'
        """)
        OUTBOX_PENDING.labels(service="risk-service").set(row["count"] if row else 0)
        OUTBOX_OLDEST.labels(service="risk-service").set(row["oldest_pending_sec"] or 0 if row else 0)
    except Exception:
        pass
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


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
