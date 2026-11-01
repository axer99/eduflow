# DESIGN.md — EduFlow Visual Design System & Tokens

This document defines the visual system, CSS design tokens, typography scale, component patterns, and state semantics for the EduFlow frontend.

---

## 1. Design Principles & Anti-References

- **Tone & Personality**: Clear, calm, dependable academic platform (ISLAIB Béja / Université de Jendouba).
- **Brand Identity**: Bold ISLAIB Academic Pine (`#0f4a3c`) used **strictly** for primary calls-to-action, focused active states, and critical anchors. Tinted academic neutral canvas (`#f4f7f6`) with crisp white surfaces (`#ffffff`).
- **No Decoration for Decoration's Sake**: No glowing gradients, no neon halos, no faux glassmorphism, no gamified streaks or confetti.
- **Unambiguous State**: Status is NEVER communicated by color alone. Every state uses an inline SVG icon, high-contrast localized text, tinted background, and semantic border.
- **Mobile First for Students, Keyboard First for Teachers**: 
  - Students: 44px minimum touch targets, thumb-accessible layout at 360px width, full-width primary scanning trigger, bottom navigation bar on mobile viewports.
  - Teachers: Sticky headers, rapid `Tab`/`Enter` navigation, fullscreen amphi projector mode readable from 20 meters.
- **Accessibility (WCAG 2.1 AA)**:
  - Contrast ratios ≥ 4.5:1 for body copy and ≥ 3:1 for large display elements.
  - Explicit `:focus-visible` on every interactive control (2px solid `--border-focus` with 2px offset).
  - Strict support for `@media (prefers-reduced-motion: reduce)` with transition/animation suppression.
  - Authored SVG icon system in `frontend/src/components/Icons.jsx` replacing all raw Unicode glyphs / emojis.

---

## 2. CSS Design Tokens

```css
:root {
  /* Typography Scale */
  --font-sans: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  --text-xs: 0.75rem;     /* 12px */
  --text-sm: 0.875rem;    /* 14px */
  --text-base: 1rem;       /* 16px */
  --text-lg: 1.125rem;    /* 18px */
  --text-xl: 1.25rem;     /* 20px */
  --text-2xl: 1.5rem;     /* 24px */
  --text-3xl: 2rem;       /* 32px */
  --text-display: clamp(2.25rem, 4.5vw, 3.25rem);

  /* Surfaces & Neutrals (Light Mode - Tinted Academic Neutral) */
  --bg-canvas: #f4f7f6;
  --bg-surface: #ffffff;
  --bg-subtle: #e9eeec;
  --bg-elevated: #ffffff;

  --text-primary: #10221c;
  --text-secondary: #3b5249;
  --text-muted: #627b72;

  --border-color: #d6e2de;
  --border-subtle: #e4ece9;
  --border-focus: #0f4a3c;

  /* Brand Accent: Bold ISLAIB Academic Pine (Used ONLY for primary actions & active states) */
  --primary: #0f4a3c;
  --primary-hover: #0a352b;
  --primary-active: #06231c;
  --primary-tint: #eaf3f0;
  --primary-border: #a3cdc3;
  --primary-text: #ffffff;

  /* Semantic Status Tokens (High Contrast, WCAG 2.1 AA Compliant) */
  --status-ontime-text: #115e3b;
  --status-ontime-bg: #ecfdf3;
  --status-ontime-border: #a6f4c5;

  --status-late-text: #8c3809;
  --status-late-bg: #fff6ed;
  --status-late-border: #fecdca;

  --status-absent-text: #912018;
  --status-absent-bg: #fef3f2;
  --status-absent-border: #fee4e2;

  --status-graded-text: #0e4c75;
  --status-graded-bg: #f0f9ff;
  --status-graded-border: #b9e6fe;

  --status-pending-text: #344054;
  --status-pending-bg: #f2f4f7;
  --status-pending-border: #eaecf0;

  /* Risk Engine Tokens */
  --risk-high-text: #7a1515;
  --risk-high-bg: #fef2f2;
  --risk-high-border: #f87171;

  --risk-med-text: #78350f;
  --risk-med-bg: #fef3c7;
  --risk-med-border: #fcd34d;

  --risk-low-text: #14532d;
  --risk-low-bg: #dcfce7;
  --risk-low-border: #86efac;

  /* Radii & Shadows (Calm, structured, no exaggerated blurs or glows) */
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-full: 9999px;

  --shadow-sm: 0 1px 2px 0 rgba(16, 34, 28, 0.05);
  --shadow-md: 0 4px 6px -1px rgba(16, 34, 28, 0.07), 0 2px 4px -2px rgba(16, 34, 28, 0.04);
  --shadow-lg: 0 10px 15px -3px rgba(16, 34, 28, 0.08), 0 4px 6px -4px rgba(16, 34, 28, 0.03);

  --max-width: 1100px;
}

/* Dark Mode Theme */
[data-theme="dark"] {
  --bg-canvas: #091210;
  --bg-surface: #101c18;
  --bg-subtle: #182823;
  --bg-elevated: #1f332d;

  --text-primary: #f0f6f4;
  --text-secondary: #c2d5cd;
  --text-muted: #839d94;

  --border-color: #263c35;
  --border-subtle: #1b2d27;
  --border-focus: #34d399;

  --primary: #10b981;
  --primary-hover: #059669;
  --primary-active: #047857;
  --primary-tint: #132b23;
  --primary-border: #059669;
  --primary-text: #052018;

  --status-ontime-text: #6ee7b7;
  --status-ontime-bg: #064e3b;
  --status-ontime-border: #047857;

  --status-late-text: #fcd34d;
  --status-late-bg: #451a03;
  --status-late-border: #78350f;

  --status-absent-text: #fca5a5;
  --status-absent-bg: #450a0a;
  --status-absent-border: #7f1d1d;

  --status-graded-text: #7dd3fc;
  --status-graded-bg: #082f49;
  --status-graded-border: #0284c7;

  --status-pending-text: #94a3b8;
  --status-pending-bg: #1e293b;
  --status-pending-border: #334155;

  --risk-high-text: #fca5a5;
  --risk-high-bg: #450a0a;
  --risk-high-border: #991b1b;

  --risk-med-text: #fde047;
  --risk-med-bg: #451a03;
  --risk-med-border: #854d0e;

  --risk-low-text: #86efac;
  --risk-low-bg: #052e16;
  --risk-low-border: #166534;
}
```

---

## 3. Shared Design System Components

All core UI building blocks are located in `frontend/src/components/`:

### 3.1 StatusPill (`StatusPill.jsx`)
- Accessible high-contrast status badge pairing an inline SVG icon with localized French copy.
- Never conveys state through color alone.
- Supported statuses: `ontime` (À temps), `late` (En retard), `absent` (Absent), `present` (Présent), `graded` (Noté), `pending` (En attente), `submitted` (Rendu), `open` (En cours), `closed` (Clôturé), `risk-high` (Élevé), `risk-med` (Moyen), `risk-low` (Faible).

### 3.2 Button (`Button.jsx`)
- Standardized interactive button guaranteeing WCAG AA minimum 44px touch targets.
- Variants:
  - `primary`: Solid `--primary` background with crisp white typography.
  - `secondary`: Clean white surface with subtle neutral border.
  - `danger`: Red action state with clear warning semantics.
  - `ghost`: Transparent container for header and tabular micro-actions.

### 3.3 Card (`Card.jsx`)
- Structural content container with clean borders and subtle box-shadows.
- Features optional structured header slots, subtitle descriptions, and contextual actions.

### 3.4 EmptyState (`EmptyState.jsx`)
- Clear, respectful placeholder when datasets (e.g. submissions, grades, appeals) are empty.
- Always provides an instructional message and recovery action.

### 3.5 ErrorMessage (`ErrorMessage.jsx`)
- Institutional alert box displaying **what happened** and **what to do next**.
- Handles 410 (Séance expirée), 409 (Déjà scanné), 403 (Non inscrit), 500 (Panne serveur temporaire).
- Free of emojis; uses SVG status icons.

### 3.6 Countdown (`Countdown.jsx`)
- Relative deadline timer with tabular numerals (`font-variant-numeric: tabular-nums`).
- Displays human-readable French countdowns (e.g., `"dans 2 j 4 h"`, `"dans 45 min"`).
- Automatically applies urgent warning styling when under 24 hours.

### 3.7 Icons (`Icons.jsx`)
- Cohesive, single-stroke 24×24 SVG icon set completely replacing unicode emojis:
  - `QrScanIcon`, `ClockIcon`, `CheckIcon`, `WarningIcon`, `AlertCircleIcon`, `DocumentIcon`, `UploadIcon`, `BookOpenIcon`, `AcademicCapIcon`, `AwardIcon`, `UserIcon`, `UsersIcon`, `ServerIcon`, `RefreshCwIcon`, `ChevronRightIcon`, `ShieldIcon`.

---

## 4. Screen-Specific Patterns

### 4.1 Student Home (`Student.jsx`)
- **`StudentHero.jsx`**:
  - Live session notification strip (`.session-live-strip`) when an attendance session is active.
  - Prominent full-width `"Scanner ma présence"` primary CTA.
  - Immediate display of the nearest upcoming TP deadline with relative countdown and submission status.
  - Academic summary grid (average grade, completed TPs, unexcused absences).
- **Mobile Bottom Navigation (`.student-mobile-nav`)**:
  - Fixed 5-tab bar at bottom of mobile viewports (≤ 768px): Présence, Devoirs, Notes, Planning, Forum.
  - Thumb-accessible 44px minimum touch targets.
- **`ScanOutcomeModal.jsx`**:
  - Dignified, focused feedback card for attendance scan outcomes.
  - High-contrast visual confirmation with timestamp and guidance for edge cases (expired QR, already scanned, unregistered student).
- **`ReceiptModal.jsx`**:
  - Academic submission receipt displaying assignment title, timestamp, and SHA-256 cryptographic deposit proof with 1-click clipboard copy.

### 4.2 Teacher Dashboard & Amphi Projector (`Teacher.jsx`)
- **`ProjectorFullscreen.jsx`**:
  - Dedicated amphitheatre theater mode designed for high visibility from 20 meters.
  - High-contrast 380px QR code with dark background backdrop.
  - Dynamic 15s/30s progress bar and countdown timer.
  - High-visibility `"23 / 31 présents"` counter.
- **`SubmissionsTable.jsx`**:
  - Sticky table headers for rapid scanning.
  - Clear status pills for submission states.
  - Risk indicators with accessible tooltips displaying score breakdown and reasons on hover AND keyboard `:focus-visible`.
- **Shortened Tab Labels**:
  - Clean, concise tab taxonomy: "Séance", "Documents", "Pupitre", "Justifications", "Recours", "PV Jury".

### 4.3 Admin Supervision Grid (`Admin.jsx`)
- **`ServiceHealthGrid.jsx`**:
  - Calm, institutional supervision dashboard monitoring API Gateway, 8 Microservices, RabbitMQ, Redis, and MinIO.
  - Cluster status badge (Opérationnel vs Dégradé).
  - Outbox backlog counters and Dead Letter Queue (DLQ) monitors.
  - 1-click DLQ message replay trigger for fault-recovery verification.
- **Concise Navigation**:
  - Clean tabs: "Structure", "Utilisateurs", "Risques", "PV & Relevés", "Audit", "Supervision".

---

## 5. Accessibility & Motion Guarantees

1. **Touch Targets**: All interactive elements (buttons, inputs, bottom navigation tabs) have a minimum dimension of `44px × 44px`.
2. **Keyboard Navigation**:
   - Explicit `:focus-visible` ring on all interactive components: `outline: 2px solid var(--border-focus); outline-offset: 2px;`.
   - Tooltips are fully operable using `Tab` and `Shift+Tab`.
3. **Reduced Motion**:
   - Fully honors `@media (prefers-reduced-motion: reduce)` by resetting transition durations and animation iterations to 0.
4. **Color Independence**:
   - Statuses and risk levels are always communicated through text labels, SVG icons, borders, and backgrounds—never color alone.
