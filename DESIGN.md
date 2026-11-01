# DESIGN.md — EduFlow Visual Design System & Tokens

This document defines the visual system, CSS design tokens, typography scale, component patterns, and state semantics for the EduFlow frontend.

---

## 1. Design Principles & Anti-References

- **Tone & Personality**: Clear, calm, dependable academic platform (ISLAIB Béja / Université de Jendouba).
- **Brand Identity**: Bold ISLAIB Academic Pine (`#0f4a3c`) used **strictly** for primary calls-to-action, focused active states, and critical anchors. Tinted academic neutral canvas (`#f4f7f6`) with crisp white surfaces (`#ffffff`).
- **No Decoration for Decoration's Sake**: No glowing gradients, no neon halos, no faux glassmorphism, no gamified streaks or confetti.
- **Unambiguous State**: Status is NEVER communicated by color alone. Every state uses an SVG icon, high-contrast text, tinted background, and semantic border.
- **Mobile First for Students, Keyboard First for Teachers**: 
  - Students: 44px minimum touch targets, thumb-accessible layout at 360px width, full-width primary scanning trigger, bottom navigation bar on mobile viewports.
  - Teachers: Sticky headers, rapid `Tab`/`Enter` navigation, fullscreen amphi projector mode readable from 20 meters.
- **Accessibility (WCAG 2.1 AA)**:
  - Contrast ratios ≥ 4.5:1 for body copy and ≥ 3:1 for large display elements.
  - Explicit `:focus-visible` on every interactive control (2px solid `--border-focus` with 2px offset).
  - Strict support for `@media (prefers-reduced-motion: reduce)`.
  - Authored SVG icon system in `frontend/src/components/Icons.jsx` replacing all raw Unicode glyphs.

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

  /* Brand Accent: Bold ISLAIB Academic Pine */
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

  /* Radii & Shadows */
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-full: 9999px;

  --shadow-sm: 0 1px 2px 0 rgba(16, 34, 28, 0.05);
  --shadow-md: 0 4px 6px -1px rgba(16, 34, 28, 0.07), 0 2px 4px -2px rgba(16, 34, 28, 0.04);
  --shadow-lg: 0 10px 15px -3px rgba(16, 34, 28, 0.08), 0 4px 6px -4px rgba(16, 34, 28, 0.03);

  --max-width: 1100px;
}
```

---

## 3. Component Classes & Standards

### 3.1 StatusPill (`.status-pill`)
- High-contrast pill containing an SVG icon + localized status text.
- Classes: `.status-pill-ontime`, `.status-pill-late`, `.status-pill-absent`, `.status-pill-graded`, `.status-pill-pending`, `.status-pill-risk-high`, `.status-pill-risk-med`, `.status-pill-risk-low`.

### 3.2 Navigation & Tabs
- `.nav-tabs`: Segmented pill container with `scrollbar-width: none` to prevent scrollbar tracks.
- Mobile: Students view a bottom navigation bar (`.student-mobile-nav`) at screen widths ≤ 768px with full thumb accessibility.

### 3.3 Buttons & Interactive Elements
- `.btn-primary`: Bold ISLAIB pine background (`#0f4a3c`), white text, 44px min height.
- `.btn-secondary`: Crisp white background, border `--border-color`, 44px min height.
- `.btn-ghost`: Zero-border button for icon buttons in header.

### 3.4 Projector Theater Mode (`.projector-fullscreen`)
- Amphitheatre display with high contrast:
  - Massive high-contrast QR code (min 360px).
  - 30-second circular / linear countdown.
  - Live `"23 / 31 présents"` counter readable from 20 meters.
