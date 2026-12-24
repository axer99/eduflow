import { useEffect } from 'react';
import Button from '../Button.jsx';
import { DownloadIcon } from '../Icons.jsx';

/**
 * In-app PDF reader modal with a direct download fallback.
 */
export default function PdfPreviewModal({ preview, onClose, onDownload }) {
  useEffect(() => {
    if (!preview) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, onClose]);

  if (!preview) return null;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="pdf-preview-title">
      <div
        className="modal-card"
        style={{ maxWidth: '900px', width: '95vw', height: '85vh', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
      >
        <div className="flex-between">
          <div style={{ minWidth: 0 }}>
            <h3 id="pdf-preview-title" style={{ margin: 0, fontSize: 'var(--text-lg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {preview.title || preview.fileName}
            </h3>
            <span className="text-muted" style={{ fontSize: '0.8rem' }}>{preview.fileName}</span>
          </div>
          <div className="flex-row" style={{ gap: '0.5rem', flexShrink: 0 }}>
            <Button variant="secondary" size="sm" icon={DownloadIcon} onClick={onDownload}>
              Télécharger
            </Button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.2rem 0.55rem', minHeight: '32px' }}
              onClick={onClose}
              aria-label="Fermer"
            >
              ✕
            </button>
          </div>
        </div>

        <iframe
          src={preview.url}
          title={preview.fileName || 'Aperçu PDF'}
          style={{ flex: 1, width: '100%', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: '#ffffff' }}
        />
      </div>
    </div>
  );
}
