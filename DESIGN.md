# DESIGN.md — EduFlow Visual Design System & Tokens

This document defines the visual system, CSS design tokens, typography, component patterns, and state semantics for the EduFlow frontend.

---

## 1. Design Principles & Anti-References

- **Tone & Personality**: Calm, trustworthy, clear academic tool (ISLAIB Béja).
- **No Decoration for Decoration's Sake**: No glowing AI neons, no glassmorphism gradients, no gamified badges or confetti.
- **Unambiguous State**: Status is NEVER communicated by color alone. Every state uses text, badge background, border, and semantic icon.
- **Mobile First for Students, Keyboard First for Teachers**: Touch targets >= 44px on mobile; fast keyboard navigation with clear focus outlines on desktop.

---

## 2. CSS Design Tokens

```css
:root {
  /* Typography */
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  /* Neutrals */
  --bg-canvas: #f8fafc;
  --bg-surface: #ffffff;
  --bg-subtle: #f1f5f9;
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --text-muted: #64748b;
  --border-color: #e2e8f0;
  --border-focus: #1e3a34;

  /* Brand Academic Pine (ISLAIB) */
  --primary: #1e3a34;
  --primary-hover: #162d28;
  --primary-tint: #e6f0ed;
  --primary-text: #ffffff;

  /* Semantic Status Tokens (WCAG AA Compliant) */
  --status-ontime-text: #15803d;
  --status-ontime-bg: #f0fdf4;
  --status-ontime-border: #bbf7d0;

  --status-late-text: #b45309;
  --status-late-bg: #fffbeb;
  --status-late-border: #fde68a;

  --status-absent-text: #b91c1c;
  --status-absent-bg: #fef2f2;
  --status-absent-border: #fecaca;

  --status-graded-text: #1d4ed8;
  --status-graded-bg: #eff6ff;
  --status-graded-border: #bfdbfe;

  --status-pending-text: #475569;
  --status-pending-bg: #f1f5f9;
  --status-pending-border: #cbd5e1;

  /* Risk Signals */
  --risk-high-text: #991b1b;
  --risk-high-bg: #fee2e2;
  --risk-high-border: #fca5a5;

  --risk-med-text: #92400e;
  --risk-med-bg: #fef3c7;
  --risk-med-border: #fcd34d;

  --risk-low-text: #166534;
  --risk-low-bg: #dcfce7;
  --risk-low-border: #86efac;

  /* Layout & Elevations */
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
  --shadow-md: 0 4px 6px -1px rgba(0, 0, 0, 0.08), 0 2px 4px -2px rgba(0, 0, 0, 0.05);
  --max-width: 1040px;
}
```

---

## 3. Component Classes

### 3.1 Badges & Chips
- `.badge-ontime`: Green chip for on-time TP submissions and present attendance.
- `.badge-late`: Amber chip for submissions received after the deadline.
- `.badge-absent`: Red chip for unverified attendance.
- `.badge-graded`: Blue chip for evaluated student work.
- `.badge-risk-high`: Deep red chip indicating significant academic distress.
- `.badge-risk-med`: Warm amber chip indicating emerging attendance or assignment warnings.
- `.badge-risk-low`: Soft green chip indicating regular academic engagement.

### 3.2 Forms & Inputs
- Inputs have minimum 44px height on touch screens (`padding: 0.65rem 0.85rem`).
- Hover and focus states have visible 2px outlines (`--border-focus`) for accessibility.
- Button styles:
  - `.btn-primary`: Academic pine button with crisp white typography.
  - `.btn-secondary`: Light slate background with dark text for cancel or navigation actions.
  - `.btn-danger`: Red button for irreversible destructive actions (e.g. closing an attendance session).

### 3.3 Cards & Data Tables
- Clean 1px solid borders (`--border-color`), no heavy drop shadows.
- Generous padding (`1.25rem 1.5rem`).
- Tabular layouts have zebra striping on hover, sticky column headers, and responsive horizontal scrolling on mobile.
