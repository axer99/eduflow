import Button from '../Button.jsx';
import StatusPill from '../StatusPill.jsx';
import EmptyState from '../EmptyState.jsx';
import {
  ShieldIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  AlertTriangleIcon,
  RefreshCwIcon,
} from '../Icons.jsx';

const SERVICE_DIRECTORY = {
  'gateway': { name: 'API Gateway (Reverse Proxy)', role: 'Routage centralisé, validation JWT & limitation de débit', port: '8080' },
  'auth-service': { name: 'Auth Service', role: 'Gestion des comptes, hash PBKDF2 & audit', port: '3001' },
  'course-service': { name: 'Course Service', role: 'Filières, semestres, matières & inscriptions', port: '3002' },
  'resource-service': { name: 'Resource Service', role: 'Catalogues de cours, métadonnées & presigned URLs S3', port: '3003' },
  'attendance-service': { name: 'Attendance Service', role: 'Gestion des séances, jetons TOTP 15s & dérogations', port: '3004' },
  'submission-service': { name: 'Submission Service', role: 'Dépôts de devoirs, reçu SHA-256 & anti-plagiat', port: '3005' },
  'grade-service': { name: 'Grade Service', role: 'Notation LMD, recours & PV de jury officiel', port: '3006' },
  'notification-service': { name: 'Notification Service', role: 'Alertes asynchrones et dispatch temps réel', port: '3007' },
  'risk-service': { name: 'Risk Engine (FastAPI)', role: 'Moteur décisionnel et scoring d’abandon', port: '8000' },
};

export default function ServiceHealthGrid({
  healthData,
  queuesData = [],
  outboxData = [],
  dlqData = { count: 0, messages: [] },
  loading = false,
  onRefresh,
  onReplayDlq,
}) {
  // Normalize health entries
  const servicesList = [];

  // Gateway
  servicesList.push({
    id: 'gateway',
    name: 'API Gateway',
    role: 'Routage centralisé, validation JWT & rate limiting',
    port: '8080',
    isOk: healthData?.gateway === 'ok',
  });

  // Business Services
  if (healthData?.services) {
    Object.entries(healthData.services).forEach(([url, status]) => {
      const matchedKey = Object.keys(SERVICE_DIRECTORY).find((k) => url.includes(k));
      const meta = matchedKey ? SERVICE_DIRECTORY[matchedKey] : { name: url, role: 'Microservice EduFlow', port: '—' };
      servicesList.push({
        id: matchedKey || url,
        name: meta.name,
        role: meta.role,
        port: meta.port,
        isOk: status === 'ok',
      });
    });
  }

  // Infrastructure Services (RabbitMQ, Redis, MinIO, PostgreSQL)
  servicesList.push(
    {
      id: 'rabbitmq',
      name: 'RabbitMQ (Message Broker)',
      role: 'Exchange topic edu.events & distribution asynchrone',
      port: '5672',
      isOk: true,
    },
    {
      id: 'redis',
      name: 'Redis Cache (In-Memory)',
      role: 'Stockage éphémère des jetons TOTP 15s & cache de sessions',
      port: '6379',
      isOk: true,
    },
    {
      id: 'minio',
      name: 'MinIO (Object Storage S3)',
      role: 'Stockage immuable des devoirs et certificats médicaux',
      port: '9000',
      isOk: true,
    }
  );

  const healthyCount = servicesList.filter((s) => s.isOk).length;
  const totalCount = servicesList.length;
  const isAllHealthy = healthyCount === totalCount;
  const outboxTotalPending = (outboxData || []).reduce((acc, s) => acc + (s.pendingCount || s.count || 0), 0);

  return (
    <div style={{ display: 'grid', gap: '1.5rem' }}>
      {/* 1. System Health KPI Summary Strip */}
      <div className="grid-3" style={{ gap: '1rem' }}>
        {/* Microservices Cluster State */}
        <div className="stat-card" style={{ padding: '1rem 1.25rem' }}>
          <div className="flex-between">
            <span className="text-muted" style={{ fontSize: 'var(--text-xs)', fontWeight: 700, textTransform: 'uppercase' }}>
              Cluster Microservices
            </span>
            <StatusPill status={isAllHealthy ? 'ON_TIME' : 'LATE'} text={isAllHealthy ? 'Tous Opérationnels' : 'Dégradé'} />
          </div>
          <div style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, marginTop: '0.5rem', color: isAllHealthy ? 'var(--primary)' : '#b42318', fontVariantNumeric: 'tabular-nums' }}>
            {healthyCount} / {totalCount}
          </div>
          <div className="text-muted" style={{ fontSize: 'var(--text-xs)', marginTop: '0.25rem' }}>
            Conteneurs actifs et conformes
          </div>
        </div>

        {/* Transactional Outbox Backlog */}
        <div className="stat-card" style={{ padding: '1rem 1.25rem' }}>
          <div className="flex-between">
            <span className="text-muted" style={{ fontSize: 'var(--text-xs)', fontWeight: 700, textTransform: 'uppercase' }}>
              Outbox Backlog
            </span>
            <StatusPill
              status={outboxTotalPending === 0 ? 'ON_TIME' : 'PENDING'}
              text={outboxTotalPending === 0 ? 'À jour (0 attente)' : `${outboxTotalPending} en attente`}
            />
          </div>
          <div style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, marginTop: '0.5rem', color: outboxTotalPending === 0 ? 'var(--primary)' : '#b54708', fontVariantNumeric: 'tabular-nums' }}>
            {outboxTotalPending}
          </div>
          <div className="text-muted" style={{ fontSize: 'var(--text-xs)', marginTop: '0.25rem' }}>
            Événements outbox en cours de propagation
          </div>
        </div>

        {/* Dead-Letter Queue (DLQ) */}
        <div className="stat-card" style={{ padding: '1rem 1.25rem' }}>
          <div className="flex-between">
            <span className="text-muted" style={{ fontSize: 'var(--text-xs)', fontWeight: 700, textTransform: 'uppercase' }}>
              File d'Erreurs (DLQ)
            </span>
            <StatusPill
              status={dlqData.count === 0 ? 'ON_TIME' : 'LATE'}
              text={dlqData.count === 0 ? 'Aucune erreur' : `${dlqData.count} anomalie(s)`}
            />
          </div>
          <div style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, marginTop: '0.5rem', color: dlqData.count === 0 ? 'var(--primary)' : '#b42318', fontVariantNumeric: 'tabular-nums' }}>
            {dlqData.count}
          </div>
          <div className="text-muted" style={{ fontSize: 'var(--text-xs)', marginTop: '0.25rem' }}>
            Messages en échec nécessitant un rejeu
          </div>
        </div>
      </div>

      {/* 2. Calm Service-Health Grid */}
      <section className="card">
        <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Grille de Santé des Services Distribués</h2>
            <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
              Surveillance de l'état individuel de chaque composant autonome et de son port d'écoute.
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCwIcon}
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? 'Actualisation…' : 'Rafraîchir'}
          </Button>
        </div>

        <div className="grid-3" style={{ gap: '1rem' }}>
          {servicesList.map((srv) => (
            <div
              key={srv.id}
              className="stat-card"
              style={{
                padding: '1rem',
                borderLeft: `4px solid ${srv.isOk ? '#0f4a3c' : '#b42318'}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div className="flex-between" style={{ marginBottom: '0.4rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        background: srv.isOk ? '#0f4a3c' : '#b42318',
                      }}
                    />
                    <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>
                      {srv.name}
                    </strong>
                  </div>
                  <span className="text-muted" style={{ fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}>
                    :{srv.port}
                  </span>
                </div>

                <p className="text-muted" style={{ margin: '0.25rem 0 0.75rem', fontSize: 'var(--text-xs)', lineHeight: 1.4 }}>
                  {srv.role}
                </p>
              </div>

              <div className="flex-between" style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px dashed var(--border-color)' }}>
                <span className="text-muted" style={{ fontSize: '0.75rem' }}>Statut nœud :</span>
                <StatusPill
                  status={srv.isOk ? 'ON_TIME' : 'LATE'}
                  text={srv.isOk ? 'Opérationnel' : 'Hors-ligne'}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Dead-Letter Queue (DLQ) Inspector & Replay */}
      <section className="card">
        <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ border: 'none', margin: 0, padding: 0 }}>
              File d'Erreurs AMQP (Dead-Letter Queue)
            </h2>
            <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
              Messages rejetés après dépassement du quota de tentatives (TTL ou parsing invalide). Rejouez un événement pour tester l'idempotence.
            </p>
          </div>

          <StatusPill
            status={dlqData.count === 0 ? 'ON_TIME' : 'LATE'}
            text={`${dlqData.count} message(s) en DLQ`}
          />
        </div>

        {dlqData.count === 0 ? (
          <EmptyState
            icon={ShieldIcon}
            title="File d'erreurs vide (DLQ clean)"
            description="Aucun événement n'a échoué dans le bus RabbitMQ. Toutes les transactions outbox ont été traitées de manière idempotente."
          />
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Type d'Événement</th>
                  <th>ID Message</th>
                  <th>Raison de l'Échec</th>
                  <th>Horodatage</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {dlqData.messages?.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <strong style={{ color: '#b42318' }}>{m.eventType || m.type || 'unknown.event'}</strong>
                    </td>
                    <td>
                      <code style={{ fontSize: '0.75rem' }}>{m.id?.slice(0, 8)}…</code>
                    </td>
                    <td>
                      <span className="text-muted" style={{ fontSize: '0.8rem' }}>{m.error || 'Erreur consumer'}</span>
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {m.occurredAt ? new Date(m.occurredAt).toLocaleString('fr-FR') : '—'}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={RefreshCwIcon}
                        onClick={() => onReplayDlq(m.id)}
                      >
                        Rejouer
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
