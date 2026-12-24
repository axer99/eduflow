import uuid

from . import config
from .db import add_event
from .scoring import Indicators, compute_score
from .ml_scoring import compute_ml_score

MISSING_TP_SQL = """
SELECT count(*) FROM tps t
JOIN (SELECT DISTINCT subject_id FROM roster WHERE student_id = $1) r ON r.subject_id = t.subject_id
WHERE t.deadline < now()
  AND NOT EXISTS (SELECT 1 FROM submitted s WHERE s.resource_id = t.resource_id AND s.student_id = $1)
"""


async def rescore(conn, student_id: uuid.UUID) -> None:
    row = await conn.fetchrow("SELECT * FROM indicators WHERE student_id = $1", student_id)
    ind = Indicators(
        sessions_total=row["sessions_total"] if row else 0, sessions_absent=row["sessions_absent"] if row else 0,
        submissions_total=row["submissions_total"] if row else 0, submissions_late=row["submissions_late"] if row else 0,
        grades=list(row["grades"]) if row else [], missing_tp=await conn.fetchval(MISSING_TP_SQL, student_id))
    if config.RISK_MODE == "ml":
        score, level, reasons = compute_ml_score(ind)
    else:
        score, level, reasons = compute_score(ind)
    prev = await conn.fetchval("SELECT level FROM risk_scores WHERE student_id = $1", student_id)
    import json
    await conn.execute(
        """INSERT INTO risk_scores (student_id, score, level, reasons) VALUES ($1,$2,$3,$4::jsonb)
           ON CONFLICT (student_id) DO UPDATE SET score = $2, level = $3, reasons = $4::jsonb, updated_at = now()""",
        student_id, score, level, json.dumps(reasons))
    if level == "HIGH" and prev != "HIGH":
        teachers = await conn.fetch("SELECT DISTINCT t.teacher_id FROM tps t JOIN roster r ON r.subject_id = t.subject_id WHERE r.student_id = $1", student_id)
        await add_event(conn, "risk.high", {"studentId": str(student_id), "score": score, "level": level, "reasons": reasons, "teacherIds": [str(t["teacher_id"]) for t in teachers]})


async def _bump(conn, student_id, **inc):
    await conn.execute("INSERT INTO indicators (student_id) VALUES ($1) ON CONFLICT DO NOTHING", student_id)
    for col, n in inc.items():  # column names below are constants, never user input
        await conn.execute(f"UPDATE indicators SET {col} = {col} + $2 WHERE student_id = $1", student_id, n)


async def handle(conn, env: dict) -> None:
    t, d = env["type"], env["data"]
    if t == "roster.updated":
        await conn.execute("DELETE FROM roster WHERE subject_id = $1 AND group_id = $2", uuid.UUID(d["subjectId"]), uuid.UUID(d["groupId"]))
        for s in d["studentIds"]:
            await conn.execute("INSERT INTO roster VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", uuid.UUID(d["subjectId"]), uuid.UUID(d["groupId"]), uuid.UUID(s))
        return
    if t == "resource.published":
        if d.get("kind") == "tp" and d.get("deadline"):
            from datetime import datetime
            await conn.execute("INSERT INTO tps VALUES ($1,$2,$3,$4) ON CONFLICT (resource_id) DO UPDATE SET deadline = EXCLUDED.deadline",
                               uuid.UUID(d["resourceId"]), uuid.UUID(d["subjectId"]), uuid.UUID(d["teacherId"]), datetime.fromisoformat(d["deadline"].replace("Z", "+00:00")))
        return
    sid = uuid.UUID(d["studentId"])
    if t == "attendance.recorded":
        await _bump(conn, sid, sessions_total=1)
    elif t == "attendance.absent":
        await _bump(conn, sid, sessions_total=1, sessions_absent=1)
    elif t == "attendance.excused":
        await conn.execute("INSERT INTO indicators (student_id) VALUES ($1) ON CONFLICT DO NOTHING", sid)
        await conn.execute("UPDATE indicators SET sessions_absent = GREATEST(0, sessions_absent - 1), sessions_excused = sessions_excused + 1 WHERE student_id = $1", sid)
    elif t == "submission.created":
        await conn.execute("INSERT INTO submitted VALUES ($1,$2) ON CONFLICT DO NOTHING", uuid.UUID(d["resourceId"]), sid)
        if d["version"] == 1:  # count the first submission only, not re-uploads
            await _bump(conn, sid, submissions_total=1, submissions_late=1 if d["isLate"] else 0)
    elif t == "grade.published":
        await conn.execute("INSERT INTO indicators (student_id) VALUES ($1) ON CONFLICT DO NOTHING", sid)
        grades = list(await conn.fetchval("SELECT grades FROM indicators WHERE student_id = $1", sid))
        grades = (grades + [float(d["value"])])[-5:]  # keep the 5 most recent, oldest first
        await conn.execute("UPDATE indicators SET grades = $2 WHERE student_id = $1", sid, grades)
    await rescore(conn, sid)
