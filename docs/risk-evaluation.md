# Evaluation of the EduFlow Academic Risk Scoring Engine

## 1. Executive Summary & Ethics Notice

> [!IMPORTANT]
> **SYNTHETIC DATA ETHICS NOTICE**: All data used to train and evaluate the machine learning model in EduFlow was generated via parametric statistical distributions (`scripts/generate_risk_data.py`). It contains **NO real student data, institutional records, or personally identifiable information (PII)**.

EduFlow provides dual risk scoring modes configured via `RISK_MODE=rules|ml`:
1. **Rule-Based Mode (`RISK_MODE=rules`, default)**:
   - Deterministic heuristic point system based on ISLAIB academic failure thresholds.
   - 100% transparent and explainable with clear point attribution.
2. **Machine-Learning Mode (`RISK_MODE=ml`, optional)**:
   - Logistic Regression classifier trained on synthetic indicator patterns.
   - Calibrated probabilistic output mapped to `{score: int, level: str, reasons: list[str]}`.

---

## 2. Model Performance on Synthetic Data

The model was evaluated on a held-out test split (80% train / 20% test, $N = 1500$ synthetic students):

| Metric | Score | Interpretation |
|---|---|---|
| **Accuracy** | 95.33% | Overall correct predictions across both safe and at-risk cohorts |
| **Precision** | 98.53% | Very low false-positive rate (students flagged as at-risk genuinely need intervention) |
| **Recall** | 83.75% | Successfully captures >83% of all simulated struggling students |
| **F1-Score** | 90.54% | Harmonic mean demonstrating strong balance between precision and recall |
| **ROC AUC** | 95.27% | Excellent discriminative capability across decision thresholds |

### Features and Relative Weighting

Logistic regression coefficients with standard scaling:
1. **Absence Rate** ($w \approx +1.45$): The strongest indicator of student disengagement.
2. **Missing Assignments** ($w \approx +1.30$): Strongly correlates with impending failure to sit for exams.
3. **Declining Grade Trajectory** ($w \approx +0.65$): Captures downward trends before formal failure.
4. **Average Grade** ($w \approx -0.85$): Higher averages counteract isolated absences.
5. **Submission Late Rate** ($w \approx +0.40$): Weak to moderate secondary signal.

---

## 3. Comparative Analysis: Rule-Based vs ML

| Dimension | Rule-Based Scoring (`rules`) | ML Logistic Regression (`ml`) |
|---|---|---|
| **Default** | Yes (production baseline) | Optional |
| **Explainability** | Absolute (exact point attribution) | High (coefficients & signal attribution) |
| **Cold-Start Sensitivity** | Guarded by `MIN_SAMPLE = 3` | Guarded by default feature imputation |
| **Calibration** | Step-function jumps (0, 20, 40, etc.) | Smooth continuous sigmoid probabilities |
| **Institutional Governance** | Direct mapping to university policy | Requires model documentation & monitoring |

---

## 4. Limitations and Future Work

1. **Synthetic vs Real Disconnect**: Synthetic distributions assume independent Gaussian grade noise, whereas real student performance exhibits semester-phase correlations (e.g. midterms, exam periods).
2. **Cold-Start Problem**: Students in their first 2 weeks lack sufficient data points for statistical inference; baseline monitoring is required until at least 3 sessions occur.
3. **Intervention Feedback Loops**: If teachers intervene successfully based on risk alerts, the student's trajectory changes, creating distribution shift over time.
