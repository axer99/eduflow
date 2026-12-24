from app.explainable_scoring import calculate_student_risk, explain_indicators
from app.scoring import Indicators


def test_cold_start_is_monitoring_with_low_confidence():
    r = explain_indicators(Indicators(sessions_total=1))
    assert (r["status"], r["confidence"]) == ("MONITORING", "LOW")


def test_healthy_student_has_no_risk_drivers():
    r = explain_indicators(Indicators(sessions_total=10, sessions_absent=0, submissions_total=4, grades=[14, 15, 16]))
    assert r["status"] == "HEALTHY" and r["score"] == 0.0 and r["confidence"] == "HIGH"
    assert r["drivers"] == ["Consistent participation across metrics"]


def test_critical_student_gets_drivers_and_actions():
    ind = Indicators(sessions_total=10, sessions_absent=5, submissions_total=4, missing_tp=3, grades=[8, 7, 6])
    r = explain_indicators(ind)
    assert r["status"] == "CRITICAL" and r["score"] == 1.0
    assert len(r["drivers"]) == 3 and len(r["suggested_actions"]) == 3


def test_grades_are_converted_from_20_to_percent():
    # 12/20 = 60 % -> borderline (< 65 %), not failing (< 50 %)
    r = explain_indicators(Indicators(sessions_total=5, grades=[12, 12, 12]))
    assert any("Borderline" in d for d in r["drivers"])
    assert not any("Failing" in d for d in r["drivers"])


def test_missing_grades_never_count_as_failing():
    r = explain_indicators(Indicators(sessions_total=10, submissions_total=2))
    assert not any("grade" in d.lower() for d in r["drivers"])


def test_attendance_percent_is_rounded_not_truncated():
    r = calculate_student_risk(attendance_rate=0.29, missed_assignments=0, avg_grade=80.0, total_data_points=10)
    assert "29%" in r["drivers"][0]
