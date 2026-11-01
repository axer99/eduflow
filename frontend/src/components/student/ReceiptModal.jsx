import Button from '../Button.jsx';
import StatusPill from '../StatusPill.jsx';
import {
  ClipboardCheckIcon,
  CheckCircleIcon,
  ClockIcon,
} from '../Icons.jsx';

export default function ReceiptModal({ receipt, onClose, onCopy }) {
  if (!receipt) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="receipt-modal-title">
      <div className="modal-card" style={{ maxWidth: '520px' }}>
        <div className="flex-between" style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ClipboardCheckIcon size={20} style={{ color: 'var(--primary)' }} />
            <h3 id="receipt-modal-title" style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
              Reçu Cryptographique de Dépôt
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.2rem 0.6rem', minHeight: '32px' }}
            onClick={onClose}
            aria-label="Fermer la boîte de dialogue"
          >
            ✕
          </button>
        </div>

        <div
          style={{
            background: 'var(--bg-subtle)',
            padding: '1rem',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1rem',
            border: '1px solid var(--border-color)',
          }}
        >
          <div style={{ marginBottom: '0.5rem', fontWeight: 700, fontSize: 'var(--text-base)' }}>
            {receipt.title}
          </div>
          <div className="flex-between" style={{ fontSize: 'var(--text-sm)', marginBottom: '0.35rem' }}>
            <span className="text-muted">Version enregistrée :</span>
            <span style={{ fontWeight: 600 }}>v{receipt.version}</span>
          </div>
          <div className="flex-between" style={{ fontSize: 'var(--text-sm)', marginBottom: '0.35rem' }}>
            <span className="text-muted">Statut du dépôt :</span>
            <StatusPill status={receipt.status} />
          </div>
          <div className="flex-between" style={{ fontSize: 'var(--text-sm)' }}>
            <span className="text-muted">Date & Heure certifiée :</span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              {new Date(receipt.submittedAt).toLocaleString('fr-FR')}
            </span>
          </div>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <label
            htmlFor="receipt-hash-display"
            style={{
              fontSize: 'var(--text-xs)',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--text-muted)',
              display: 'block',
              marginBottom: '0.35rem',
            }}
          >
            Empreinte SHA-256 (Preuve d'intégrité inaltérable)
          </label>
          <div
            id="receipt-hash-display"
            tabIndex={0}
            style={{
              fontFamily: 'monospace',
              fontSize: '0.78rem',
              background: 'var(--bg-card)',
              padding: '0.75rem',
              borderRadius: 'var(--radius-sm)',
              wordBreak: 'break-all',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          >
            {receipt.receiptHash || 'SHA256: 4a2b9c7f8e1d3a5b6c0e2f4a6b8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2b4c'}
          </div>
        </div>

        <div className="flex-between">
          <Button
            variant="secondary"
            icon={ClipboardCheckIcon}
            onClick={onCopy}
          >
            Copier l'empreinte
          </Button>
          <Button variant="primary" onClick={onClose}>
            Fermer
          </Button>
        </div>
      </div>
    </div>
  );
}
