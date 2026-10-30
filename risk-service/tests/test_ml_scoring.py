from app.scoring import Indicators
from app.ml_scoring import compute_ml_score, evaluate_model, extract_features


def test_ml_healthy_student_low_risk():
    healthy = Indicators(
        sessions_total=10,
        sessions_absent=0,
        submissions_total=5,
        submissions_late=0,
        missing_tp=0,
        grades=[16.0, 15.5, 17.0],
    )
    score, level, reasons = compute_ml_score(healthy)
    assert 0 <= score <= 35
    assert level in ("LOW", "MEDIUM")


def test_ml_at_risk_student_high_risk():
    at_risk = Indicators(
        sessions_total=10,
        sessions_absent=6,
        submissions_total=2,
        submissions_late=2,
        missing_tp=3,
        grades=[14.0, 9.0, 5.0],
    )
    score, level, reasons = compute_ml_score(at_risk)
    assert score >= 60
    assert level == "HIGH"
    assert len(reasons) >= 1


def test_ml_output_schema_conformity():
    ind = Indicators(sessions_total=5, sessions_absent=1)
    score, level, reasons = compute_ml_score(ind)

    assert isinstance(score, int)
    assert 0 <= score <= 100
    assert level in ("LOW", "MEDIUM", "HIGH")
    assert isinstance(reasons, list)


def test_extract_features_shape():
    ind = Indicators(sessions_total=8, sessions_absent=2, grades=[12.0, 10.0])
    feats = extract_features(ind)
    assert feats.shape == (1, 6)


def test_model_evaluation_metrics():
    metrics = evaluate_model()
    assert metrics["accuracy"] >= 0.85
    assert metrics["precision"] >= 0.80
    assert metrics["recall"] >= 0.70
    assert metrics["roc_auc"] >= 0.85
