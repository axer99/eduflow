"""Rule-based risk score (explainable). Pure functions: easy to unit-test and to replace by an ML model."""
from dataclasses import dataclass, field

MIN_SAMPLE = 3  # rate-based rules need at least this many sessions/submissions to avoid noise


@dataclass
class Indicators:
    sessions_total: int = 0
    sessions_absent: int = 0
    submissions_total: int = 0
    submissions_late: int = 0
    missing_tp: int = 0
    grades: list[float] = field(default_factory=list)  # chronological, oldest first


def absence_rate(i: Indicators) -> float:
    return i.sessions_absent / i.sessions_total if i.sessions_total else 0.0


def late_rate(i: Indicators) -> float:
    return i.submissions_late / i.submissions_total if i.submissions_total else 0.0


def declining(grades: list[float]) -> bool:
    return len(grades) >= 3 and grades[-3] > grades[-2] > grades[-1]


def compute_score(i: Indicators) -> tuple[int, str, list[str]]:
    score, reasons = 0, []
    if i.sessions_total >= MIN_SAMPLE:
        r = absence_rate(i)
        if r > 0.25:
            score += 40; reasons.append(f"{i.sessions_absent} absences sur {i.sessions_total} séances ({r:.0%})")
        elif r > 0.15:
            score += 20; reasons.append(f"{i.sessions_absent} absences sur {i.sessions_total} séances ({r:.0%})")
    if i.missing_tp >= 2:
        score += 30; reasons.append(f"{i.missing_tp} TP non rendus après l'échéance")
    if i.submissions_total >= MIN_SAMPLE and late_rate(i) > 0.40:
        score += 15; reasons.append(f"{i.submissions_late} rendus en retard sur {i.submissions_total}")
    if declining(i.grades):
        score += 15; reasons.append("notes en baisse sur les 3 dernières évaluations")
    level = "HIGH" if score >= 60 else "MEDIUM" if score >= 30 else "LOW"
    return score, level, reasons
