import uuid
import asyncio
import asyncpg
from app import config
from app.handlers import handle, rescore


DB_URL = "postgresql://eduflow:eduflow_dev_pwd@localhost:5433/risk_db"


async def with_connection(test_fn):
    conn = await asyncpg.connect(DB_URL)
    tx = conn.transaction()
    await tx.start()
    try:
        await test_fn(conn)
    finally:
        await tx.rollback()
        await conn.close()


def test_handle_roster_updated():
    async def run(conn):
        subj_id = uuid.uuid4()
        group_id = uuid.uuid4()
        stud1 = uuid.uuid4()
        stud2 = uuid.uuid4()

        env = {
            "id": str(uuid.uuid4()),
            "type": "roster.updated",
            "data": {
                "subjectId": str(subj_id),
                "groupId": str(group_id),
                "studentIds": [str(stud1), str(stud2)],
            },
        }
        await handle(conn, env)

        rows = await conn.fetch("SELECT student_id FROM roster WHERE subject_id = $1", subj_id)
        student_ids = {r["student_id"] for r in rows}
        assert stud1 in student_ids
        assert stud2 in student_ids

    asyncio.run(with_connection(run))


def test_handle_attendance_recorded_and_absent():
    async def run(conn):
        stud_id = uuid.uuid4()

        # 1. Present scan
        await handle(conn, {
            "id": str(uuid.uuid4()),
            "type": "attendance.recorded",
            "data": {"studentId": str(stud_id)},
        })

        row = await conn.fetchrow("SELECT * FROM indicators WHERE student_id = $1", stud_id)
        assert row["sessions_total"] == 1
        assert row["sessions_absent"] == 0

        # 2. Absent mark
        await handle(conn, {
            "id": str(uuid.uuid4()),
            "type": "attendance.absent",
            "data": {"studentId": str(stud_id)},
        })

        row = await conn.fetchrow("SELECT * FROM indicators WHERE student_id = $1", stud_id)
        assert row["sessions_total"] == 2
        assert row["sessions_absent"] == 1

    asyncio.run(with_connection(run))


def test_handle_grade_published():
    async def run(conn):
        stud_id = uuid.uuid4()

        await handle(conn, {
            "id": str(uuid.uuid4()),
            "type": "grade.published",
            "data": {"studentId": str(stud_id), "value": 15.5},
        })

        row = await conn.fetchrow("SELECT * FROM indicators WHERE student_id = $1", stud_id)
        assert 15.5 in row["grades"]

    asyncio.run(with_connection(run))


def test_rescore_rules_and_ml_modes():
    async def run(conn):
        stud_id = uuid.uuid4()

        # Set up indicators
        await conn.execute(
            """INSERT INTO indicators (student_id, sessions_total, sessions_absent, submissions_total, submissions_late, grades)
               VALUES ($1, 10, 4, 3, 2, '{12.0, 9.5, 7.0}')""",
            stud_id,
        )

        # 1. Rescore with rules mode
        config.RISK_MODE = "rules"
        await rescore(conn, stud_id)

        row = await conn.fetchrow("SELECT * FROM risk_scores WHERE student_id = $1", stud_id)
        assert row is not None
        assert row["level"] in ("MEDIUM", "HIGH")
        assert row["score"] >= 30

        # 2. Rescore with ML mode
        config.RISK_MODE = "ml"
        await rescore(conn, stud_id)

        row_ml = await conn.fetchrow("SELECT * FROM risk_scores WHERE student_id = $1", stud_id)
        assert row_ml is not None
        assert row_ml["level"] in ("MEDIUM", "HIGH")
        assert 0 <= row_ml["score"] <= 100

        # Reset default
        config.RISK_MODE = "rules"

    asyncio.run(with_connection(run))
