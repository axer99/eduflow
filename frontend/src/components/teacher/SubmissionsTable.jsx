import Button from '../Button.jsx';
import StatusPill from '../StatusPill.jsx';
import EmptyState from '../EmptyState.jsx';
import {
  ClipboardCheckIcon,
  DownloadIcon,
  UsersIcon,
  AlertTriangleIcon,
} from '../Icons.jsx';

export default function SubmissionsTable({
  submissions = [],
  studentRisks = {},
  similarityData = null,
  onDownload,
  onGrade,
  onConvene,
}) {
  if (!submissions || submissions.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheckIcon}
        title="Aucun devoir déposé pour ce TP"
        description="Les étudiants n'ont pas encore téléversé leurs travaux pratiques pour cette évaluation."
      />
    );
  }

  return (
    <div className="table-responsive" tabIndex={0} aria-label="Tableau des devoirs remis">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Étudiant(e)</th>
            <th scope="col">Binôme</th>
            <th scope="col">Statut Dépôt</th>
            <th scope="col">Indice de Risque</th>
            <th scope="col">Similarité Plagiat</th>
            <th scope="col">Note / 20</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {submissions.map((sub) => {
            const risk = studentRisks[sub.student_id];
            const simMatch = similarityData?.matrix?.[sub.id];
            const highestSim = simMatch ? Math.max(...Object.values(simMatch), 0) : null;

            return (
              <tr key={sub.id}>
                <td>
                  <strong>{sub.student_name}</strong>
                  <div className="text-muted" style={{ fontSize: 'var(--text-xs)', marginTop: '0.15rem', fontVariantNumeric: 'tabular-nums' }}>
                    {new Date(sub.submitted_at).toLocaleString('fr-FR')} (v{sub.version})
                  </div>
                </td>

                <td>
                  {sub.co_student_names ? (
                    <span className="badge badge-neutral" style={{ fontSize: '0.78rem' }}>
                      Binôme : {sub.co_student_names}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>

                <td>
                  <StatusPill status={sub.status} />
                </td>

                <td>
                  {risk ? (
                    <div className="flex-row" style={{ gap: '0.5rem', alignItems: 'center' }}>
                      <div
                        className="tooltip-container"
                        tabIndex={0}
                        aria-label={`Risque : ${risk.level}, score ${(risk.score * 100).toFixed(0)}%`}
                      >
                        <StatusPill status={risk.level} />
                        <div className="tooltip-box" role="tooltip">
                          Diagnostic :{' '}
                          {risk.level === 'CRITICAL'
                            ? 'Risque critique d’échec ou élimination'
                            : risk.level === 'WATCH'
                            ? 'Vigilance pédagogique requise'
                            : 'Trajectoire académique régulière'}{' '}
                          • Score : {(risk.score * 100).toFixed(0)}%
                        </div>
                      </div>

                      {risk.level !== 'NORMAL' && onConvene && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onConvene(sub.student_id, sub.student_name)}
                        >
                          Convoquer
                        </Button>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>

                <td>
                  {highestSim !== null ? (
                    <span
                      className={`badge ${
                        highestSim > 70 ? 'badge-rejected' : highestSim > 40 ? 'badge-pending' : 'badge-approved'
                      }`}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {highestSim}% similarité
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>

                <td>
                  {sub.grade !== null && sub.grade !== undefined ? (
                    <span
                      className="badge badge-graded"
                      style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', fontSize: '0.9rem' }}
                    >
                      {Number(sub.grade).toFixed(1)} / 20
                    </span>
                  ) : (
                    <span className="badge badge-pending">En attente</span>
                  )}
                </td>

                <td>
                  <div className="flex-row" style={{ gap: '0.35rem' }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={DownloadIcon}
                      onClick={() => onDownload(sub.id)}
                    >
                      Télécharger
                    </Button>

                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onGrade(sub)}
                    >
                      Noter
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
