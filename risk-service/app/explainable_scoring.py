"""
Explainable Risk Scoring Engine for Eduflow
Upgrades basic heuristic scoring to include:
- Cold-start baseline safety thresholds
- Explainable risk drivers (SHAP-inspired rule attribution)
- Prescriptive action recommendations
- Confidence scoring
"""

from typing import Dict, Any, List

from .scoring import Indicators

GRADE_SCALE = 20.0  # grades are stored out of 20 in EduFlow

def calculate_student_risk(
    attendance_rate: float,
    missed_assignments: int,
    avg_grade: float,
    total_data_points: int,
    recent_attendance_drop: float = 0.0
) -> Dict[str, Any]:
    """
    Computes an explainable student risk assessment.
    """
    # 1. Cold start handling
    if total_data_points < 3:
        return {
            "score": 0.15,
            "status": "MONITORING",
            "confidence": "LOW",
            "drivers": ["New enrollment / insufficient baseline data (< 3 records)"],
            "suggested_actions": ["Collect baseline attendance and week 1 assignments"]
        }

    drivers: List[str] = []
    actions: List[str] = []
    risk_score: float = 0.0

    # 2. Attendance signals (weight: 0.40)
    if attendance_rate < 0.60:
        risk_score += 0.40
        drivers.append(f"Critical attendance deficit: only {round(attendance_rate * 100)}% attendance rate")
        actions.append("Schedule immediate advisor welfare check")
    elif attendance_rate < 0.80:
        risk_score += 0.25
        drivers.append(f"Sub-optimal attendance: {round(attendance_rate * 100)}% (threshold 80%)")
        actions.append("Send automated student reminder regarding mandatory sessions")

    if recent_attendance_drop >= 0.30:
        risk_score += 0.15
        drivers.append(f"Sudden attendance drop: -{round(recent_attendance_drop * 100)}% over last 14 days")

    # 3. Submission / Deadlines (weight: 0.35)
    if missed_assignments >= 3:
        risk_score += 0.35
        drivers.append(f"{missed_assignments} assignments past their deadline with no submission")
        actions.append("Notify course teacher and suggest assignment extension or catch-up plan")
    elif missed_assignments >= 1:
        risk_score += 0.18
        drivers.append(f"{missed_assignments} missed assignment submission")
        actions.append("Send deadline catch-up prompt via in-app notification")

    # 4. Academic performance (weight: 0.25)
    if avg_grade < 50.0:
        risk_score += 0.25
        drivers.append(f"Failing grade average ({avg_grade:.1f}%)")
        actions.append("Recommend peer tutoring or specialized TA clinic")
    elif avg_grade < 65.0:
        risk_score += 0.12
        drivers.append(f"Borderline grade average ({avg_grade:.1f}%)")

    # Cap score
    normalized_score = min(round(risk_score, 2), 1.0)

    # Determine status & confidence
    if normalized_score >= 0.70:
        status = "CRITICAL"
    elif normalized_score >= 0.40:
        status = "WARNING"
    else:
        status = "HEALTHY"

    confidence = "HIGH" if total_data_points >= 8 else "MEDIUM"

    return {
        "score": normalized_score,
        "status": status,
        "confidence": confidence,
        "drivers": drivers if drivers else ["Consistent participation across metrics"],
        "suggested_actions": actions if actions else ["Maintain standard monitoring"]
    }


def explain_indicators(ind: Indicators) -> Dict[str, Any]:
    """Adapter: raw EduFlow indicators -> explainable assessment.

    - attendance_rate: share of sessions attended (1.0 when there is no data yet)
    - avg_grade: mean of the /20 grades converted to a percentage
      (100 when there are no grades, so missing data never counts as failing)
    - total_data_points: sessions + submissions + grades (drives cold-start / confidence)
    """
    attendance_rate = 1.0 - ind.sessions_absent / ind.sessions_total if ind.sessions_total else 1.0
    avg_grade = (sum(ind.grades) / len(ind.grades)) / GRADE_SCALE * 100.0 if ind.grades else 100.0
    return calculate_student_risk(
        attendance_rate=attendance_rate,
        missed_assignments=ind.missing_tp,
        avg_grade=avg_grade,
        total_data_points=ind.sessions_total + ind.submissions_total + len(ind.grades),
    )
