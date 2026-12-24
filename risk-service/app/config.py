import os

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://eduflow:eduflow_dev_pwd@postgres:5432/risk_db")
RABBITMQ_URL = os.environ.get("RABBITMQ_URL", "amqp://eduflow:eduflow_dev_pwd@rabbitmq:5672")
JWT_SECRET = os.environ.get("JWT_SECRET", "")
EXCHANGE, DLX, DEAD_QUEUE = "edu.events", "edu.dlx", "edu.dead"
QUEUE = "risk-service.events"
BINDINGS = ["roster.updated", "resource.published", "attendance.recorded", "attendance.absent", "attendance.excused", "submission.created", "grade.published"]
RISK_MODE = os.environ.get("RISK_MODE", "rules").lower()

