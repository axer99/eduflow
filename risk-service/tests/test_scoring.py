from app.scoring import Indicators, compute_score, declining


def test_no_data_is_low():
    assert compute_score(Indicators()) == (0, "LOW", [])


def test_small_sample_does_not_trigger_rate_rules():
    s, lvl, _ = compute_score(Indicators(sessions_total=2, sessions_absent=2))
    assert (s, lvl) == (0, "LOW")


def test_absence_over_25_percent():
    s, lvl, reasons = compute_score(Indicators(sessions_total=4, sessions_absent=2))
    assert (s, lvl) == (40, "MEDIUM") and "absences" in reasons[0]


def test_absence_between_15_and_25_percent():
    s, _, _ = compute_score(Indicators(sessions_total=6, sessions_absent=1))  # 16.7 %
    assert s == 20


def test_combined_rules_reach_high():
    i = Indicators(sessions_total=4, sessions_absent=2, missing_tp=2)  # 40 + 30
    s, lvl, reasons = compute_score(i)
    assert (s, lvl) == (70, "HIGH") and len(reasons) == 2


def test_late_rate_and_declining_grades():
    i = Indicators(submissions_total=5, submissions_late=3, grades=[15, 12, 9])  # 15 + 15
    assert compute_score(i)[:2] == (30, "MEDIUM")


def test_declining_needs_strict_decrease_over_three():
    assert declining([14, 12, 10]) and not declining([14, 12, 12]) and not declining([10, 12])
