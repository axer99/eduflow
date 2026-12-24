import { useId } from 'react';

/**
 * ISLAIB mark, redrawn as a vector so it stays sharp at any size and works on
 * both light and dark backgrounds.
 *
 * Props:
 *  - size:  height in px (width follows the 100x110 viewBox)
 *  - mono:  render in a single colour (use on the indigo login panel)
 *  - label: also show the "ISLAIB" wordmark next to the mark
 *
 * To use the official raster logo instead, drop it in `frontend/public/logo-islaib.png`
 * and replace the <svg> below with <img src="/logo-islaib.png" alt="ISLAIB" />.
 */
export default function IslaibLogo({ size = 36, mono = false, label = false, className = '' }) {
  const gid = useId().replace(/:/g, '');
  const fillA = mono ? '#ffffff' : `url(#a${gid})`;
  const fillB = mono ? '#ffffff' : `url(#b${gid})`;

  return (
    <span className={`islaib-logo ${className}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
      <svg
        width={(size * 100) / 110}
        height={size}
        viewBox="0 0 100 110"
        role="img"
        aria-label="ISLAIB"
        focusable="false"
      >
        {!mono && (
          <defs>
            <linearGradient id={`a${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2d12d4" />
              <stop offset="1" stopColor="#6d5cff" />
            </linearGradient>
            <linearGradient id={`b${gid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#6d5cff" />
              <stop offset="1" stopColor="#b9a8ff" />
            </linearGradient>
          </defs>
        )}
        {/* head */}
        <circle cx="27" cy="9" r="8" fill={mono ? '#ffffff' : '#2d12d4'} />
        {/* left blade + flag */}
        <path d="M38 14 L47 11 C49 30 50 44 53 60 L46 64 C40 48 36 32 38 14 Z" fill={fillA} />
        <path d="M25 29 L39 21 L39 34 Z" fill={fillA} />
        {/* right blade */}
        <path d="M78 6 C81 32 69 54 49 68 L47 59 C60 47 72 28 78 6 Z" fill={fillA} />
        {/* lower swoosh */}
        <path d="M33 62 C50 50 66 62 71 84 C58 74 44 70 33 62 Z" fill={fillB} />
      </svg>
      {label && (
        <span
          style={{
            fontStyle: 'italic',
            fontWeight: 800,
            letterSpacing: '0.04em',
            fontSize: size * 0.5,
            color: mono ? '#ffffff' : 'var(--primary)',
          }}
        >
          ISLAIB
        </span>
      )}
    </span>
  );
}
