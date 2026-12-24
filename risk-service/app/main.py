import asyncio
import json
import logging
import uuid
from contextlib import asynccontextmanager
from typing import Optional

import jwt
import prometheus_client
from prometheus_client import Counter, Histogram, Gauge, generate_latest, CONTENT_TYPE_LATEST
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel

from . import config
from .broker import Broker
from .db import create_pool, add_event
from .handlers import rescore, MISSING_TP_SQL
from .explainable_scoring import explain_indicators
from .scoring import Indicators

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


def admin_only(u: dict = Depends(user)) -> dict:
    if u.get("role") != "admin":
        raise HTTPException(403, "admin_required")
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


@app.get("/api/risk/config")
async def get_config(u: dict = Depends(user)):
    rows = await app.state.pool.fetch("SELECT key, value, description, updated_at FROM risk_config")
    return {r["key"]: {"value": float(r["value"]), "description": r["description"]} for r in rows}


class ConfigUpdate(BaseModel):
    max_unexcused_absences: Optional[float] = None
    warning_absences: Optional[float] = None
    min_passing_grade: Optional[float] = None
    tp_weight: Optional[float] = None
    attendance_weight: Optional[float] = None


@app.put("/api/risk/config")
async def update_config(body: ConfigUpdate, u: dict = Depends(admin_only)):
    updates = body.model_dump(exclude_unset=True)
    async with app.state.pool.acquire() as conn:
        async with conn.transaction():
            for k, v in updates.items():
                if v is not None:
                    await conn.execute("UPDATE risk_config SET value = $1, updated_at = now() WHERE key = $2", v, k)
    return {"message": "config_updated", "updatedKeys": list(updates.keys())}


class InterventionRequest(BaseModel):
    student_id: Optional[uuid.UUID] = None
    studentId: Optional[uuid.UUID] = None
    subject_id: Optional[uuid.UUID] = None
    subjectId: Optional[uuid.UUID] = None
    message: str
    type: str = "warning"  # 'warning' or 'meeting'


@app.post("/api/risk/intervene", status_code=201)
async def create_intervention(body: InterventionRequest, u: dict = Depends(staff)):
    target_student_id = body.student_id or body.studentId
    target_subject_id = body.subject_id or body.subjectId
    if not target_student_id:
        raise HTTPException(422, "student_id is required")

    async with app.state.pool.acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                """INSERT INTO risk_interventions (student_id, teacher_id, subject_id, intervention_type, message)
                   VALUES ($1, $2, $3, $4, $5)
                   RETURNING *""",
                target_student_id, uuid.UUID(u["sub"]), target_subject_id, body.type, body.message
            )
            # Emit notification event for real-time delivery to student
            await add_event(conn, "risk.intervention", {
                "interventionId": str(row["id"]),
                "studentId": str(target_student_id),
                "teacherId": u["sub"],
                "subjectId": str(target_subject_id) if target_subject_id else None,
                "type": body.type,
                "message": body.message,
            })
    return {"status": "sent", "interventionId": str(row["id"]), "id": str(row["id"])}



@app.get("/api/risk/students/{student_id}")
async def student_risk(student_id: uuid.UUID, u: dict = Depends(user)):
    if u.get("role") == "student" and u.get("sub") != str(student_id):
        raise HTTPException(403, "forbidden")

    row = await app.state.pool.fetchrow("SELECT student_id, score, level, reasons, updated_at FROM risk_scores WHERE student_id = $1", student_id)
    ind = await app.state.pool.fetchrow("SELECT sessions_total, sessions_absent, sessions_excused, submissions_total, submissions_late, grades FROM indicators WHERE student_id = $1", student_id)
    cfg_rows = await app.state.pool.fetch("SELECT key, value FROM risk_config")
    cfg = {r["key"]: float(r["value"]) for r in cfg_rows}

    max_absences = int(cfg.get("max_unexcused_absences", 3))
    min_passing = float(cfg.get("min_passing_grade", 10.0))

    absent_count = ind["sessions_absent"] if ind else 0
    excused_count = ind["sessions_excused"] if ind else 0
    total_sessions = ind["sessions_total"] if ind else 0
    grades = list(ind["grades"]) if ind and ind["grades"] else []

    remaining_absences = max(0, max_absences - absent_count)
    is_eliminated = absent_count >= max_absences

    # Actionable metrics: target grade
    current_avg = sum(grades) / len(grades) if grades else None
    if current_avg is not None:
        # If current average < min_passing, target to bring average of (N + 1) evals to 10.0
        target_grade = min(20.0, max(0.0, round(((len(grades) + 1) * min_passing) - sum(grades), 2)))
    else:
        target_grade = min_passing

    recommendations = []
    if is_eliminated:
        recommendations.append("Élimination imminente : seuil de 3 absences non justifiées atteint. Déposez d'urgence un certificat médical.")
    elif remaining_absences <= 1:
        recommendations.append(f"Alerte assiduité : plus que {remaining_absences} absence autorisée avant élimination du module.")

    if current_avg is not None and current_avg < min_passing:
        recommendations.append(f"Objectif de rattrapage : note minimale recommandée de {target_grade:.1f}/20 au prochain TP pour valider l'UE.")
    elif current_avg is not None and current_avg >= min_passing:
        recommendations.append("Bonne trajectoire académique : moyenne actuelle supérieure au seuil d'admissibilité.")

    if excused_count > 0:
        recommendations.append(f"{excused_count} absence(s) justifiée(s) et décomptée(s) du risque d'élimination.")

    d = dict(row) if row else {"student_id": student_id, "score": 0, "level": "LOW", "reasons": []}
    if isinstance(d.get("reasons"), str):
        try:
            d["reasons"] = json.loads(d["reasons"])
        except Exception:
            d["reasons"] = []

    missing_tp = await app.state.pool.fetchval(MISSING_TP_SQL, student_id)
    d["explanation"] = explain_indicators(Indicators(
        sessions_total=total_sessions,
        sessions_absent=absent_count,
        submissions_total=ind["submissions_total"] if ind else 0,
        submissions_late=ind["submissions_late"] if ind else 0,
        missing_tp=missing_tp or 0,
        grades=grades,
    ))

    d["actionable_insights"] = {
        "max_allowed_absences": max_absences,
        "current_unexcused_absences": absent_count,
        "current_excused_absences": excused_count,
        "remaining_absences_before_elimination": remaining_absences,
        "is_eliminated": is_eliminated,
        "current_average": round(current_avg, 2) if current_avg is not None else None,
        "target_grade_to_pass": target_grade,
        "recommendations": recommendations,
        "recommendation_fr": recommendations[0] if recommendations else "Poursuivre sur cette trajectoire régulière.",
    }
    return d


@app.get("/api/risk/groups/{group_id}")
async def group_risk(group_id: uuid.UUID, u: dict = Depends(staff)):
    rows = await app.state.pool.fetch(
        """SELECT r.student_id, 
                  COALESCE(s.score, 0) AS score, 
                  COALESCE(s.level, 'LOW') AS level, 
                  COALESCE(s.reasons, '[]'::jsonb) AS reasons,
                  COALESCE(i.sessions_absent, 0) AS sessions_absent,
                  COALESCE(i.sessions_excused, 0) AS sessions_excused
           FROM (SELECT DISTINCT student_id FROM roster WHERE group_id = $1) r 
           LEFT JOIN risk_scores s USING (student_id)
           LEFT JOIN indicators i ON i.student_id = r.student_id
           ORDER BY score DESC""", group_id)
    out = []
    for r in rows:
        d = dict(r)
        if isinstance(d.get("reasons"), str):
            try:
                d["reasons"] = json.loads(d["reasons"])
            except Exception:
                d["reasons"] = []
        d["remaining_absences"] = max(0, 3 - d.get("sessions_absent", 0))
        d["is_eliminated"] = d.get("sessions_absent", 0) >= 3
        out.append(d)
    return out
