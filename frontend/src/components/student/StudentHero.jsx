import Button from '../Button.jsx';
import Card from '../Card.jsx';
import Countdown from '../Countdown.jsx';
import StatusPill from '../StatusPill.jsx';
import {
  CameraIcon,
  AlertTriangleIcon,
  ShieldIcon,
  ClockIcon,
} from '../Icons.jsx';

export default function StudentHero({
  fullName,
  subjects,
  openSession,
  nearestTp,
  grades,
  attendance,
  riskInsight,
  onStartScan,
}) {
  return (
    <div className="student-hero-section">
      {/* 1. Live Session Strip (When an attendance session is currently open) */}
      {openSession && (
        <div className="live-session-strip" role="region" aria-label="Séance de cours en cours">
          <div className="live-indicator">
            <span className="live-dot" aria-hidden="true" />
            <span>
              <strong>Séance ouverte</strong> — {openSession.subject_name || 'Cours magistral'}
            </span>
          </div>

          <div className="flex-row">
            {openSession.status === 'present' ? (
              <StatusPill status="PRESENT" text="Présence validée" />
            ) : (
              <Button
                variant="primary"
                size="sm"
                icon={CameraIcon}
                onClick={onStartScan}
              >
                Émarger maintenant
              </Button>
            )}
          </div>
        </div>
      )}

      {/* 2. Primary Full-Width Action: Scanner ma présence */}
      <div className="student-hero-cta">
        <Button
          variant="primary"
          size="lg"
          fullWidth
          icon={CameraIcon}
          onClick={onStartScan}
        >
          Scanner ma présence
        </Button>
      </div>

      {/* 3. Nearest TP Deadline Card */}
      {nearestTp && (
        <Card
          title="Prochaine échéance TP"
          action={
            <StatusPill
              status={new Date() > new Date(nearestTp.deadline) ? 'LATE' : 'PENDING'}
              text={new Date() > new Date(nearestTp.deadline) ? 'Délai dépassé' : 'À rendre'}
            />
          }
          className="nearest-deadline-card"
        >
          <div className="deadline-hero-content">
            <div>
              <div className="deadline-title">{nearestTp.title}</div>
              <div className="deadline-sub">{nearestTp.fileName}</div>
            </div>
            <div className="deadline-timer-box">
              <span className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                Temps restant :
              </span>
              <Countdown targetDate={nearestTp.deadline} />
            </div>
          </div>
        </Card>
      )}

      {/* 4. Student Academic Summary Card */}
      <div className="hero-card" style={{ marginBottom: '1.25rem' }}>
        <div className="flex-between">
          <div>
            <div style={{ fontSize: 'var(--text-lg)', fontWeight: 700, color: 'var(--text-primary)' }}>
              Bienvenue, {fullName || 'Étudiant'}
            </div>
            <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
              {subjects && subjects.length > 0 ? (
                <>Inscrit en : {subjects.map((s) => s.name).join(' • ')}</>
              ) : (
                'ISLAIB Béja — Licence LMD'
              )}
            </p>
          </div>

          <div className="flex-row" style={{ gap: '0.75rem' }}>
            {/* GPA Card */}
            <div className="stat-card" style={{ padding: '0.5rem 0.85rem', textAlign: 'center' }}>
              <div
                style={{
                  fontSize: 'var(--text-xl)',
                  fontWeight: 700,
                  color: 'var(--primary)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {grades && grades.average !== null && grades.average !== undefined
                  ? `${Number(grades.average).toFixed(2)}`
                  : '—'}
                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 500, color: 'var(--text-muted)' }}>
                  {' '}/ 20
                </span>
              </div>
              <div className="stat-label">Moyenne Générale</div>
            </div>

            {/* Total Absences Card */}
            <div className="stat-card" style={{ padding: '0.5rem 0.85rem', textAlign: 'center' }}>
              <div
                style={{
                  fontSize: 'var(--text-xl)',
                  fontWeight: 700,
                  color: (attendance?.totalAbsences || 0) > 0 ? '#b42318' : '#0f4a3c',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {attendance?.totalAbsences || 0}
              </div>
              <div className="stat-label">Absences au total</div>
            </div>
          </div>
        </div>

        {/* Actionable Risk Insights Card */}
        {riskInsight && (
          <div
            style={{
              marginTop: '1rem',
              padding: '0.85rem 1rem',
              background: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div className="flex-between" style={{ marginBottom: '0.4rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                {riskInsight.level === 'CRITICAL' ? (
                  <AlertTriangleIcon size={18} style={{ color: '#b42318' }} />
                ) : riskInsight.level === 'WATCH' ? (
                  <AlertTriangleIcon size={18} style={{ color: '#b54708' }} />
                ) : (
                  <ShieldIcon size={18} style={{ color: '#0f4a3c' }} />
                )}
                <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                  Diagnostic Pédagogique & Assiduité
                </span>
              </div>

              <StatusPill status={riskInsight.level} />
            </div>

            <div className="grid-2" style={{ gap: '0.5rem', fontSize: 'var(--text-sm)', marginTop: '0.5rem' }}>
              <div>
                <strong>Marge d'Assiduité : </strong>
                {riskInsight.actionable_insights?.is_eliminated ? (
                  <span style={{ color: '#b42318', fontWeight: 700 }}>Éliminé pour absences excessives</span>
                ) : (
                  <span>
                    Plus que{' '}
                    <strong style={{ color: '#b54708' }}>
                      {riskInsight.actionable_insights?.remaining_absences_before_elimination ?? 2}
                    </strong>{' '}
                    absence(s) autorisée(s).
                  </span>
                )}
              </div>

              <div>
                <strong>Objectif de Validation : </strong>
                <span>
                  Moyenne cible :{' '}
                  <strong style={{ color: 'var(--primary)' }}>
                    {riskInsight.actionable_insights?.target_grade_to_pass ?? '10.0'} / 20
                  </strong>
                </span>
              </div>
            </div>

            {riskInsight.actionable_insights?.recommendation_fr && (
              <div
                className="text-muted"
                style={{
                  marginTop: '0.4rem',
                  fontSize: 'var(--text-xs)',
                  paddingTop: '0.4rem',
                  borderTop: '1px dashed var(--border-color)',
                }}
              >
                Recommandation : {riskInsight.actionable_insights.recommendation_fr}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
