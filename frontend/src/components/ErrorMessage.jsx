import { AlertTriangleIcon, XCircleIcon } from './Icons.jsx';

export default function ErrorMessage({
  title = 'Une erreur est survenue',
  message,
  actionText,
  onAction,
  code,
  className = '',
}) {
  // Helpful context based on typical EduFlow error codes
  let hint = null;
  if (code === 410 || (message && message.toLowerCase().includes('expire'))) {
    hint = "Ce code QR a expiré (validité de 15 secondes). Regardez l'écran de l'amphi et scannez le nouveau code renouvelé.";
  } else if (code === 409 || (message && message.toLowerCase().includes('deja'))) {
    hint = 'Votre présence a déjà été validée pour cette séance. Aucune action supplémentaire requise.';
  } else if (code === 403 || (message && message.toLowerCase().includes('inscrit'))) {
    hint = "Vous n'êtes pas inscrit dans ce groupe ou cette matière. Contactez le secrétariat ou votre enseignant.";
  } else if (code === 503 || (message && message.toLowerCase().includes('indisponible'))) {
    hint = 'Le service est temporairement indisponible. Vos requêtes seront traitées dès son rétablissement.';
  }

  return (
    <div
      role="alert"
      className={`alert alert-danger ${className}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        padding: '1rem 1.25rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <XCircleIcon size={20} aria-hidden="true" style={{ flexShrink: 0 }} />
        <strong style={{ fontSize: 'var(--text-base)' }}>{title}</strong>
        {code && (
          <span className="badge badge-rejected" style={{ marginLeft: 'auto', fontSize: '0.7rem' }}>
            Erreur {code}
          </span>
        )}
      </div>

      <div style={{ paddingLeft: '1.85rem', fontSize: 'var(--text-sm)', lineHeight: 1.4 }}>
        {message && <p style={{ margin: '0 0 0.35rem' }}>{message}</p>}
        {hint && (
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', background: 'rgba(255, 255, 255, 0.6)', padding: '0.4rem 0.6rem', borderRadius: 'var(--radius-sm)' }}>
            💡 <strong>Action recommandée :</strong> {hint}
          </p>
        )}
      </div>

      {actionText && onAction && (
        <div style={{ paddingLeft: '1.85rem', marginTop: '0.25rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: '38px', padding: '0.35rem 0.85rem', fontSize: '0.82rem' }}
            onClick={onAction}
          >
            {actionText}
          </button>
        </div>
      )}
    </div>
  );
}
