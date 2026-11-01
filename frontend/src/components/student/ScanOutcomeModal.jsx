import Button from '../Button.jsx';
import {
  CheckCircleIcon,
  ClockIcon,
  XCircleIcon,
  ShieldIcon,
  AlertTriangleIcon,
  CameraIcon,
} from '../Icons.jsx';

export default function ScanOutcomeModal({ outcome, onClose, onRetry }) {
  if (!outcome) return null;

  const isSuccess = outcome.type === 'success' || outcome.type === 'already';
  const isExpired = outcome.type === 'expired';
  const isForbidden = outcome.type === 'forbidden';
  const isOffline = outcome.type === 'offline';

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="scan-outcome-title">
      <div className="modal-card scan-outcome-card">
        <div className={`scan-outcome-icon-wrap ${outcome.type}`}>
          {isSuccess && <CheckCircleIcon size={36} aria-hidden="true" />}
          {isExpired && <ClockIcon size={36} aria-hidden="true" />}
          {isForbidden && <XCircleIcon size={36} aria-hidden="true" />}
          {isOffline && <ShieldIcon size={36} aria-hidden="true" />}
          {!isSuccess && !isExpired && !isForbidden && !isOffline && (
            <AlertTriangleIcon size={36} aria-hidden="true" />
          )}
        </div>

        <h3 id="scan-outcome-title" className="scan-outcome-title">
          {outcome.title}
        </h3>

        {outcome.timestamp && (
          <div className="scan-outcome-timestamp">
            Horodatage : {outcome.timestamp}
          </div>
        )}

        <p style={{ color: 'var(--text-secondary)', margin: '0 0 1rem', fontSize: 'var(--text-sm)' }}>
          {outcome.message}
        </p>

        {outcome.hint && (
          <div className="scan-outcome-instruction">
            <strong style={{ display: 'block', marginBottom: '0.25rem', color: 'var(--text-primary)' }}>
              Action à suivre :
            </strong>
            <span>{outcome.hint}</span>
          </div>
        )}

        <div className="flex-row" style={{ justifyContent: 'center', gap: '0.75rem', marginTop: '1rem' }}>
          {outcome.canRetry && onRetry && (
            <Button variant="primary" icon={CameraIcon} onClick={onRetry}>
              Rescanner
            </Button>
          )}
          <Button
            variant={outcome.canRetry ? 'secondary' : 'primary'}
            onClick={onClose}
          >
            {outcome.canRetry ? 'Fermer' : 'Compris'}
          </Button>
        </div>
      </div>
    </div>
  );
}
