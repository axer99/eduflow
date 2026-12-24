import { useEffect, useState } from 'react';
import { ClockIcon } from './Icons.jsx';

export default function Countdown({ targetDate, showIcon = true, className = '' }) {
  const [timeLeft, setTimeLeft] = useState(() => calculateTime(targetDate));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTime(targetDate));
    }, 30000); // refresh every 30s
    return () => clearInterval(timer);
  }, [targetDate]);

  function calculateTime(dateStr) {
    if (!dateStr) return { text: 'Sans échéance', isExpired: false, isUrgent: false };
    const diff = new Date(dateStr) - new Date();
    if (diff <= 0) {
      const pastHours = Math.abs(Math.floor(diff / (1000 * 60 * 60)));
      return {
        text: pastHours > 24 ? `Expiré il y a ${Math.floor(pastHours / 24)} j` : `Expiré il y a ${pastHours} h`,
        isExpired: true,
        isUrgent: false,
      };
    }
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

    if (days > 1) {
      return { text: `dans ${days} j ${hours} h`, isExpired: false, isUrgent: false };
    }
    if (days === 1) {
      return { text: `dans 1 j ${hours} h`, isExpired: false, isUrgent: true };
    }
    if (hours > 0) {
      return { text: `dans ${hours} h ${mins} min`, isExpired: false, isUrgent: true };
    }
    return { text: `dans ${mins} min`, isExpired: false, isUrgent: true };
  }

  const color = timeLeft.isExpired ? 'var(--status-absent-text)' : timeLeft.isUrgent ? 'var(--status-late-text)' : 'var(--text-secondary)';

  return (
    <span
      className={`countdown-val ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        fontSize: 'var(--text-sm)',
        fontWeight: 600,
        color,
      }}
    >
      {showIcon && <ClockIcon size={14} aria-hidden="true" />}
      <span>{timeLeft.text}</span>
    </span>
  );
}
