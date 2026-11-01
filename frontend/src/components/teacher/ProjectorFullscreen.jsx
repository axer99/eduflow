import { useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Button from '../Button.jsx';
import { UsersIcon, ClockIcon } from '../Icons.jsx';

export default function ProjectorFullscreen({
  isOpen,
  onClose,
  qr,
  countdown,
  session,
  sessionRoster = [],
  subjectName = 'Séance de cours',
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const presentCount = sessionRoster.filter((r) => r.status === 'present').length;
  const totalCount = sessionRoster.length;
  const percent = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;
  const qrData = qr ? JSON.stringify({ sessionId: qr.sessionId, token: qr.token }) : '';

  return (
    <div
      className="projector-fullscreen"
      role="dialog"
      aria-modal="true"
      aria-label="Mode Vidéoprojecteur Amphithéâtre"
    >
      {/* Top Bar */}
      <div className="projector-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span
              className="pulse-dot"
              style={{ width: '12px', height: '12px', background: '#0f4a3c' }}
            />
            <h1 style={{ margin: 0, fontSize: 'var(--text-xl)', fontWeight: 800 }}>
              ISLAIB Béja — {subjectName}
            </h1>
          </div>
          <div className="text-muted" style={{ marginTop: '0.25rem', fontSize: 'var(--text-sm)' }}>
            Émargement en amphithéâtre • Code de séance :{' '}
            <code style={{ fontVariantNumeric: 'tabular-nums' }}>{session?.id?.slice(0, 8)}</code>
          </div>
        </div>

        <div className="flex-row">
          <Button variant="secondary" onClick={onClose}>
            Quitter le plein écran (Échap)
          </Button>
        </div>
      </div>

      {/* Main Stage */}
      <div className="projector-stage">
        {/* Giant QR Code */}
        <div className="projector-qr-huge">
          {qr ? (
            <QRCodeSVG
              value={qrData}
              size={380}
              level="H"
              includeMargin
              aria-label="Code QR d'émargement dynamique"
            />
          ) : (
            <div style={{ width: 380, height: 380, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="text-muted">Génération du code QR en cours…</span>
            </div>
          )}
        </div>

        {/* Live Metrics Panel */}
        <div className="projector-live-panel">
          {/* Live Attendance Counter */}
          <div
            style={{
              background: 'var(--bg-subtle)',
              padding: '1.5rem',
              borderRadius: 'var(--radius-lg)',
              border: '2px solid var(--border-color)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <UsersIcon size={20} style={{ color: 'var(--primary)' }} />
              <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Émargements confirmés
              </span>
            </div>

            <div className="projector-counter">
              {presentCount} <span style={{ fontSize: 'var(--text-2xl)', color: 'var(--text-muted)' }}>/ {totalCount}</span>
            </div>

            <div className="text-muted" style={{ marginTop: '0.5rem', fontSize: 'var(--text-base)', fontWeight: 600 }}>
              {percent}% de la promotion présente
            </div>
          </div>

          {/* 15s Countdown Timer */}
          <div
            style={{
              background: 'var(--bg-subtle)',
              padding: '1.5rem',
              borderRadius: 'var(--radius-lg)',
              border: '2px solid var(--border-color)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <ClockIcon size={20} style={{ color: countdown <= 4 ? '#b42318' : 'var(--primary)' }} />
              <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Rotation du jeton anti-triche
              </span>
            </div>

            <div
              className="projector-countdown-timer"
              style={{ color: countdown <= 4 ? '#b42318' : 'var(--text-primary)' }}
            >
              {countdown} <span style={{ fontSize: 'var(--text-lg)', fontWeight: 600 }}>secondes</span>
            </div>

            <div className="countdown-bar-container" style={{ height: '10px', marginTop: '0.75rem' }}>
              <div
                className="countdown-bar"
                style={{
                  width: `${Math.max(0, (countdown / 15) * 100)}%`,
                  background: countdown <= 4 ? '#b42318' : 'var(--primary)',
                }}
              />
            </div>

            <div className="text-muted" style={{ fontSize: 'var(--text-xs)', marginTop: '0.5rem' }}>
              Renouvelé automatiquement toutes les 15s pour empêcher la transmission de photos.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
