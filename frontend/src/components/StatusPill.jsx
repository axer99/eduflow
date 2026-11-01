import {
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  AlertTriangleIcon,
  ShieldIcon,
  GraduationCapIcon,
} from './Icons.jsx';

const STATUS_CONFIG = {
  // Submissions
  ON_TIME: { label: 'À temps', className: 'status-pill-ontime', icon: CheckCircleIcon },
  LATE: { label: 'En retard', className: 'status-pill-late', icon: ClockIcon },
  PENDING: { label: 'En attente', className: 'status-pill-pending', icon: ClockIcon },
  GRADED: { label: 'Noté', className: 'status-pill-graded', icon: GraduationCapIcon },

  // Attendance
  PRESENT: { label: 'Présent', className: 'status-pill-ontime', icon: CheckCircleIcon },
  EXCUSED: { label: 'Excusé', className: 'status-pill-late', icon: ShieldIcon },
  ABSENT: { label: 'Absent', className: 'status-pill-absent', icon: XCircleIcon },

  // Justifications & Appeals
  APPROVED: { label: 'Validé', className: 'status-pill-ontime', icon: CheckCircleIcon },
  REJECTED: { label: 'Refusé', className: 'status-pill-absent', icon: XCircleIcon },

  // Risk Engine Levels
  NORMAL: { label: 'Régulier', className: 'status-pill-risk-low', icon: ShieldIcon },
  LOW: { label: 'Faible risque', className: 'status-pill-risk-low', icon: ShieldIcon },
  WATCH: { label: 'À surveiller', className: 'status-pill-risk-med', icon: AlertTriangleIcon },
  CRITICAL: { label: 'Risque élevé', className: 'status-pill-risk-high', icon: AlertTriangleIcon },
  ELIMINATED: { label: 'Éliminé', className: 'status-pill-risk-high', icon: XCircleIcon },
};

export default function StatusPill({ status, text, icon: CustomIcon, className = '' }) {
  const normKey = String(status || '').toUpperCase();
  const config = STATUS_CONFIG[normKey] || {
    label: text || status || 'Inconnu',
    className: 'status-pill-pending',
    icon: ClockIcon,
  };

  const IconComponent = CustomIcon || config.icon;
  const displayText = text || config.label;

  return (
    <span className={`status-pill ${config.className} ${className}`}>
      {IconComponent && <IconComponent size={14} aria-hidden="true" />}
      <span>{displayText}</span>
    </span>
  );
}
