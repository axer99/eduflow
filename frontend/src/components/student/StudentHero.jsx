import Button from '../Button.jsx';
import Countdown from '../Countdown.jsx';
import { CameraIcon, CheckCircleIcon } from '../Icons.jsx';

const fmt = (n) => Number(n).toFixed(2).replace('.', ',');
const fmt1 = (n) => Number(n).toFixed(1).replace('.', ',');

function Row({ title, sub, tone, end }) {
  return (
    <li className="home-row">
      <span className={`dot ${tone || ''}`} aria-hidden="true" />
      <div className="home-row-main">
        <div className="home-row-title">{title}</div>
        {sub && <div className="home-row-sub">{sub}</div>}
      </div>
      <div className="home-row-end">{end}</div>
    </li>
  );
}

/**
 * Student home (design B+C): indigo "live session" card with the scan button,
 * a 3-figure strip, then compact lists. Phone = one column, laptop = grid.
 */
export default function StudentHero({
  fullName,
  openSession,
  pendingTps = [],
  latestGrades = [],
  grades,
  attendance,
  riskInsight,
  onStartScan,
}) {
  const firstName = (fullName || '').trim().split(/\s+/)[0] || 'Étudiant';
  const live = Boolean(openSession);
  const alreadyPresent = openSession?.status === 'present';
  const subject = openSession?.subject_name || 'Cours en cours';
  const absences = attendance?.totalAbsences || 0;
  const average =
    grades && grades.average !== null && grades.average !== undefined ? fmt(grades.average) : '—';
  const insights = riskInsight?.actionable_insights;

  return (
    <div className="student-hero-section">
      <p className="home-hello">Salut, {firstName}</p>

      <div className="home-grid">
        <section className="home-hero" aria-labelledby="home-hero-title">
          {live && (
            <span className="home-hero-tag">
              <span className="tag-dot" aria-hidden="true" />
              Séance ouverte
            </span>
          )}
          <h1 id="home-hero-title" className="home-hero-title">
            {live ? subject : 'Aucune séance ouverte'}
          </h1>
          <p className="home-hero-sub">
            {live
              ? alreadyPresent
                ? 'Votre présence est enregistrée pour cette séance.'
                : 'L’appel est ouvert : scannez le code affiché en classe.'
              : 'Vous pourrez valider votre présence dès que l’enseignant ouvre l’appel.'}
          </p>

          {alreadyPresent ? (
            <div className="home-hero-ok">
              <CheckCircleIcon size={20} aria-hidden="true" />
              Présence validée
            </div>
          ) : (
            <Button
              variant="secondary"
              size="lg"
              icon={CameraIcon}
              className="home-scan"
              onClick={onStartScan}
            >
              Scanner ma présence
            </Button>
          )}
        </section>

        <section className="home-card home-rendre" aria-labelledby="home-rendre-title">
          <h2 id="home-rendre-title">À rendre</h2>
          {pendingTps.length === 0 ? (
            <p className="home-empty">Aucun TP à rendre pour l’instant.</p>
          ) : (
            <ul className="home-rows">
              {pendingTps.map((r, i) => (
                <Row
                  key={r.id}
                  title={r.title}
                  sub={r.subject_name || r.subjectName}
                  tone={i === 0 ? 'warn' : ''}
                  end={<Countdown targetDate={r.deadline} showIcon={false} />}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="home-card home-notes" aria-labelledby="home-notes-title">
          <h2 id="home-notes-title">Dernières notes</h2>
          {latestGrades.length === 0 ? (
            <p className="home-empty">Aucune note publiée pour l’instant.</p>
          ) : (
            <ul className="home-rows">
              {latestGrades.map((g) => (
                <Row
                  key={g.submission_id}
                  title={g.resource_title || 'Travail pratique'}
                  sub="Noté"
                  tone="ok"
                  end={`${fmt1(g.value)} / 20`}
                />
              ))}
            </ul>
          )}
        </section>

        <div className="home-side">
          <dl className="home-strip" aria-label="Mes chiffres">
            <div>
              <dt>Moyenne sur 20</dt>
              <dd>{average}</dd>
            </div>
            <div>
              <dt>{absences > 1 ? 'Absences' : 'Absence'}</dt>
              <dd className={absences > 0 ? 'figure-warn' : undefined}>{absences}</dd>
            </div>
            <div>
              <dt>À rendre</dt>
              <dd>{pendingTps.length}</dd>
            </div>
          </dl>

          {riskInsight && (
            <section className="home-card home-diag" aria-labelledby="home-diag-title">
              <h2 id="home-diag-title">Assiduité et objectif</h2>
              <div className="home-diag-body">
                <p>
                  {insights?.is_eliminated ? (
                    <strong className="figure-warn">Vous êtes éliminé pour absences excessives.</strong>
                  ) : (
                    <>
                      Vous pouvez encore manquer{' '}
                      <strong>{insights?.remaining_absences_before_elimination ?? 2}</strong>{' '}
                      séance(s) sans être éliminé.
                    </>
                  )}
                </p>
                <p>
                  Pour valider, visez une moyenne de{' '}
                  <strong>{insights?.target_grade_to_pass ?? '10'} sur 20</strong>.
                </p>
                {insights?.recommendation_fr && <p className="text-muted">{insights.recommendation_fr}</p>}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
