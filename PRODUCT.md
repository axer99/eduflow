# Product

> Draft written by the project author so that `/impeccable init` can confirm it instead of interviewing from scratch.
> Edit anything that is wrong, then run `/impeccable init` and accept or correct what it proposes.

## Register

product

## Users

Three roles at a Tunisian higher-education institute (ISLAIB Béja). **Students** use their phone, often in a classroom with poor lighting and a
mediocre connection: they scan a QR code to prove attendance, download course files, upload TP files before a deadline, and check grades.
**Teachers** use a laptop in class and at home: they publish courses and TPs, open an attendance session and project the QR code, review submissions,
grade, and watch which students are at risk. **Administrators** manage accounts, groups and subjects and watch the health of the system.
Interface language is French; Arabic (right-to-left) is a stretch goal. Many users are not technical.

## Product Purpose

Replace scattered e-mails, messaging groups, paper attendance sheets and USB keys with one reliable place. Success: a student can validate attendance in
under 10 seconds, can never be unsure whether a TP was received (clear receipt, on time or late), and a teacher sees at a glance who submitted, who did not,
and who needs help. The interface must stay usable when a secondary service (notifications, risk) is down.

## Brand Personality

Calm, trustworthy, clear. A reliable academic tool, not a startup product. Plain French, short sentences, no jargon, no cheerleading.
Three-word personality: **clear, calm, dependable**.

## Anti-references

- Generic admin dashboards: identical metric cards, sparkline decoration, purple-to-blue gradients, glassmorphism.
- "AI startup" aesthetics: dark mode with neon accents, glowing effects, rounded-square icon tiles above every heading.
- Gamified learning apps: mascots, confetti, streaks. Students are adults being assessed.
- Dense spreadsheet-like screens on mobile; hover-only interactions (students are on phones).
- Vague or alarming error copy. Every failure (QR expired, already scanned, not enrolled, upload failed) must say what happened and what to do next.

## Design Principles

1. **State is never ambiguous.** Received, on time, late, absent, graded, pending: each has one unmistakable, accessible representation, not color alone.
2. **Mobile first for students, keyboard first for teachers.** The scan and upload flows are designed on a 360 px screen first.
3. **Time is visible.** Deadlines, the 30-second QR countdown and "last updated" are shown, never implied.
4. **Degrade honestly.** If a service is down, say which part is unavailable and keep the rest working.
5. **Purposeful restraint.** Every element earns its place; no decoration for its own sake.

## Accessibility & Inclusion

Baseline WCAG 2.1 AA. Verified contrast ratios, visible focus states, full keyboard navigation, `prefers-reduced-motion` respected,
semantic HTML first. Touch targets of at least 44 px. French copy readable at a plain-language level; Arabic RTL layout must mirror correctly when added.
Works on low-end Android phones and slow connections (small bundles, no heavy animation libraries).
