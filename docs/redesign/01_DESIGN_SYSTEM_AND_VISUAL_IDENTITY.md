# 01. Proposed Visual Identity, Technology Evaluation & Design System

---

## 1. Proposed Visual Identity: *"Calm Academic Precision"*

For students with motor disabilities—who interact via keyboard, switches, voice commands, or head tracking—**visual calm, spatial predictability, and generous hit targets are functional requirements, not aesthetic extras.** Flashy dark-mode neon or heavy parallax ruins legibility and triggers vestibular/cognitive fatigue.

### Brand & Visual Direction
- **Aesthetic Pillar:** Modern, warm-light EdTech SaaS (inspired by Linear/Notion/Coursera clarity, adapted for Arabic RTL).
- **Palette Evolution (building on existing brand DNA):**
  - Keep the recognizable **Deep Aubergine (`#3C2355`)** primary authority and **Warm Ivory (`#F7F3ED` -> `#FBF8F3`)** paper-like canvas (eliminates harsh pure-white glare).
  - Elevate **Luminous Teal (`#0F766E` / `#14B8A6` / `#E6F6F4`)** as the dedicated *assistive & progress signal* (distinct from brand purple, avoiding `#7ACBC5` low-contrast text pitfalls).
  - Introduce **Subtle Translucent Glassmorphism** strictly for sticky navigation headers, floating assistive command pills, and modal backdrops (`rgba(255, 253, 251, 0.84)` + `backdrop-filter: blur(12px)` with opaque fallback for reduced-transparency/low-end mobile).
- **3D & Depth Strategy:**
  - **Restrained 3D:** Use crisp 2.5D/3D depth (subtle layered floating cards, tactile button bevels, and a progressive-enhanced lightweight 3D geometric learning/orbit centerpiece on Auth & Student Hero) **with an automatic static SVG fallback** when `prefers-reduced-motion: reduce`, low-memory mobile, or WebGL unavailability is detected.
- **Typography:** Primary `IBM Plex Sans Arabic` (self-hosted or preconnected with instant system fallback `Tahoma, Arial, sans-serif`), `18px` base reading body in learning workspaces, `16px` minimum for UI metadata, `tabular-nums` for scores/timers/progress.

---

## 2. Technology Evaluation Matrix (Phase 2)

> **Rule:** Do not install unnecessary dependencies. Every package must pass bundle-cost, React 19 compatibility, accessibility (`prefers-reduced-motion`), and RTL criteria.

| Technology | Bundle / Perf Cost | Accessibility & RTL Fit | Recommendation | Rationale |
|---|---|---|---|---|
| **Motion** (`motion` v12) | ~16–18 kB gzip via `LazyMotion` + `domAnimation` | **Excellent.** Global `<MotionConfig reducedMotion="user">` disables transforms automatically; `layoutId` animates active nav indicator cleanly. | **RECOMMENDED** | Best fit for React 19 SaaS transitions, accordion/drawer motion, and micro-interactions without fighting React state. |
| **GSAP** | ~28+ kB gzip | **Fair.** Imperative DOM control; requires manual `gsap.context` & `matchMedia` cleanup; can desync with `VoicePageActionController` rect checks. | **DO NOT INSTALL** | Redundant with `Motion` + CSS transitions; higher maintenance and accessibility risk. |
| **Spline** | ~150–400+ kB JS + large `.splinecode` CDN assets | **Poor.** Heavy GPU/RAM usage on mobile; external CDN breaks local/offline reliability; opaque canvas lacks semantic fallback control. | **DO NOT INSTALL** | Unacceptable bundle bloat and external runtime dependency for an assistive platform. |
| **React Three Fiber** | ~165 kB+ gzip (`three` + `@react-three/fiber`) | **Conditional.** Must wrap in `React.lazy`, `prefers-reduced-motion` guard, and static SVG fallback. | **OPTIONAL / DEFER** | Only justify if a bespoke WebGL hero is required on Auth/Welcome; **prefer lightweight CSS 3D + SVG/Motion** to keep total JS lean. Never load inside Student/Teacher/Admin workspaces. |
| **Drei** (`@react-three/drei`) | Heavy helper abstractions on top of R3F | **Poor ROI.** | **DO NOT INSTALL** | Unnecessary wrapper weight if R3F is avoided or kept minimal. |
| **Rive** (`@rive-app/react-canvas`) | ~35–45 kB WASM + small `.riv` files (self-hosted) | **Good.** Can pause state machines on `reducedMotion`, great for Voice Orb & Calibration guide. | **OPTIONAL (Phase 5)** | Useful if custom `.riv` vector state machines are authored; otherwise CSS/SVG + `Motion` handles the Voice Orb at ~0 kB extra. |
| **Aceternity UI** | Copy-paste Tailwind + dark-mode effects | **Poor.** Heavy mouse-hover spotlights, neon dark aesthetic, Tailwind lock-in, poor contrast & motion safety. | **DO NOT USE** | Conflicts directly with mouse-free operation, calm readability, and existing CSS architecture. |
| **Magic UI** | Copy-paste Tailwind + Motion snippets | **Mixed.** Good structural ideas (Bento Grid, Skeleton shimmer), but requires Tailwind and includes distracting confetti/particles. | **DO NOT INSTALL** | Adopt structural patterns (Bento grid, shimmer) natively in our CSS Token system without adding Tailwind. |
| **Lucide React** (`lucide-react`) | Tree-shakable (~0.3–0.5 kB per icon) | **Excellent.** Clean `strokeWidth={1.75}`, `aria-hidden="true"` on decorative icons, easy RTL mirroring. | **RECOMMENDED** | Replaces missing production iconography and unifies demo/production icons cleanly. |

**CSS Architecture Decision:** Consolidate the 11 fragmented CSS files into a clean **Tokenized CSS Layer Architecture** (`@layer reset, tokens, base, components, utilities`) using native CSS Custom Properties and logical properties (`margin-inline`, `padding-block`, `inset-inline-start`). **Do not migrate to Tailwind**—keeps existing test hooks intact and avoids rewriting 2,200+ lines of RTL-tuned rules.

---

## 3. Complete Design System Specification

### A. Color Tokens (WCAG 2.1 AA/AAA Verified)

| Token | Value | Usage | Contrast Check |
|---|---|---|---|
| `--ds-bg-canvas` | `#F7F3ED` | Primary page canvas | — |
| `--ds-bg-surface` | `#FFFDFB` | Cards, panels, inputs | `13.37:1` with `--ds-ink-primary` |
| `--ds-bg-subtle` | `#F1EBF0` | Secondary wells, table headers, tracks | `12.1:1` with `--ds-ink-primary` |
| `--ds-bg-glass` | `rgba(255, 253, 251, 0.86)` | Sticky topbar & floating command bar (`backdrop-filter: blur(12px)`) | Fallback `#FFFDFB` |
| `--ds-ink-primary` | `#2B1F33` | Headings & primary body text | `13.8:1` on `#FFFDFB` (AAA) |
| `--ds-ink-secondary` | `#534A59` | Subtitles, metadata, labels | `7.9:1` on `#FFFDFB` (AAA) |
| `--ds-ink-muted` | `#625968` | Placeholders, timestamps (replaces `#71837e`!) | `6.1:1` on `#FFFDFB`, **`5.2:1` on `#E6F5F3`** (Passes AA!) |
| `--ds-brand-primary` | `#3C2355` | Primary CTA, active nav, focus emphasis | `13.23:1` with `#FFFFFF` |
| `--ds-brand-hover` | `#2B1740` | Hover/active primary | `15.5:1` with `#FFFFFF` |
| `--ds-brand-soft` | `#EFE8F5` | Selected options, subtle highlights | — |
| `--ds-assistive-accent` | `#0F766E` | Voice/Head active accents, progress fills | `5.45:1` with `#FFFFFF` (AA) |
| `--ds-assistive-soft` | `#E6F5F3` | Assistive status panels, active mic banner | — |
| `--ds-border-default` | `#8A7F8C` | Input borders, functional dividers (>=3:1 UI contrast) | `3.7:1` on `#FFFDFB` |
| `--ds-border-subtle` | `#E4DCE2` | Card hairlines & table row dividers | — |
| `--ds-focus-ring` | `#5B3782` | `3px solid` outer focus ring + `2px` white halo | High visibility on light & dark surfaces |
| `--ds-success` / `soft` | `#146346` / `#ECF7F1` | Completion, published, approved | `6.6:1` |
| `--ds-warning` / `soft` | `#7A4E0D` / `#FFF5DF` | Drafts, pending review, inline confirmations | `6.5:1` |
| `--ds-danger` / `soft` | `#9F232A` / `#FFF0EE` | Errors, emergency stop, destructive actions | `6.9:1` |
| `--ds-info` / `soft` | `#2E4E7E` / `#EEF3FB` | Guidance notices, AAL2 security info | `7.3:1` |

### B. Typography Scale (Arabic RTL Optimized)
- `--ds-font-sans`: `'IBM Plex Sans Arabic', 'Tahoma', 'Arial', sans-serif`
- `--ds-text-xs`: `0.875rem` (`14px`) — **Minimum floor** for badges/captions (eliminates `9px–12px` text!).
- `--ds-text-sm`: `1rem` (`16px`) — Form labels, helper hints, secondary metadata.
- `--ds-text-base`: `1.125rem` (`18px`) — Standard body, lesson reading, controls in workspaces.
- `--ds-text-lg`: `1.3125rem` (`21px`) — Card titles, section subheadings.
- `--ds-text-xl`: `1.625rem` (`26px`) — Section headings (`h2`).
- `--ds-text-2xl`: `clamp(1.75rem, 2.6vw, 2.375rem)` — Page titles (`h1`), line-height `1.3`.
- `--ds-leading-body`: `1.75` (learning content `1.9`, max line width `68ch–75ch`).

### C. Spacing, Radii & Elevation
- **Spacing (4px base):** `--ds-space-1` (`4px`) through `--ds-space-12` (`48px`). Card internal padding: `clamp(18px, 2.5vw, 28px)`. Grid gap: `16px–24px`.
- **Border Radii:** `--ds-radius-sm: 8px` (badges/inner), `--ds-radius-md: 12px` (buttons/inputs), `--ds-radius-lg: 16px` (cards), `--ds-radius-xl: 22px` (hero/auth cards), `--ds-radius-pill: 9999px`.
- **Shadows (Soft SaaS Layers):**
  - `--ds-shadow-xs`: `0 1px 2px rgb(43 31 51 / 5%)`
  - `--ds-shadow-sm`: `0 4px 12px rgb(43 31 51 / 6%)`
  - `--ds-shadow-md`: `0 10px 28px rgb(43 31 51 / 9%)`
  - `--ds-shadow-float`: `0 18px 42px rgb(43 31 51 / 14%)`

### D. Core Component Specifications

1. **Buttons (`<DsButton>`)**:
   - **Variants:** `primary`, `secondary`, `ghost`, `danger`, `emergency`, `assistive`.
   - **Hit Targets:** Primary actions `min-height: 56px`, Secondary/Compact actions `min-height: 48px`, `min-width: 48px`.
   - **States:** Default, Hover (`translateY(-1px)` when motion allowed), Active, Focus-visible (`3px solid var(--ds-focus-ring)` + `outline-offset: 3px`), Disabled (high-contrast `#58505C` on `#ECE7EC`, never opacity-washed), Busy (`aria-busy="true"` + inline spinner + live text).
2. **Cards (`<DsCard>`)**:
   - Variants: `elevated` (white surface + subtle border + `--ds-shadow-sm`), `outlined` (clear `1px` border), `interactive` (border highlight on hover/focus-within), `hero` (gradient aubergine with decorative SVG/CSS 3D depth).
3. **Navigation (`<AppShellNav>`)**:
   - Desktop: Persistent collapsible RTL sidebar (`268px`) OR clean horizontal pill bar with `aria-current="page"` (fixing the current `location` vs `page` mismatch) and animated `layoutId` active indicator.
   - Mobile (`<= 768px`): Accessible drawer with `inert` + `aria-hidden` + `Escape` focus return (matching the proven pattern already in `App.tsx`).
4. **Forms (`<DsField>`, `<DsSelect>`, `<DsTextarea>`)**:
   - `min-height: 50px`, `16px–18px` font, explicit `<label htmlFor>` (never relying on placeholder as label), `aria-invalid`, `aria-describedby` linked to visible `#id-error` (`role="alert"`), `min-width: 0; width: 100%` to guarantee zero overflow at `320px`.
5. **Dialogs & Inline Confirmations (`<DsConfirmPanel>`, `<DsDrawer>`)**:
   - Prefer **inline contextual confirmation panels** for sensitive actions (preserving existing voice/head accessibility where modals can trap or break `scopeInfo()`), and true accessible `<dialog>`/`role="dialog"` with focus trap + `Escape` close + focus restoration for assistive settings drawers.
6. **Notifications (`<DsAlert>`, `<DsToastRegion>`)**:
   - `role="status"` (`aria-live="polite"`) for success/info; `role="alert"` (`aria-live="assertive"`) for errors. Persistent inline placement near the triggering action (never auto-dismissing critical errors!).
7. **Loading, Empty & Error States**:
   - **Loading:** Accessible skeleton cards (`aria-busy="true"` + `<span class="visually-hidden" role="status">`) with shimmer disabled under `prefers-reduced-motion`.
   - **Empty:** Calm icon + clear title + explanation + single primary CTA (e.g., «انضم لصف برمز» or «أنشئ أول مقرر مسودة»).
   - **Error / Access-Denied / AAL2:** Bordered soft-danger card (`role="alert"`) + clear Arabic remediation text + `48px+` Retry / Re-authenticate button.
8. **Responsive Breakpoints:**
   - `xs`: `320px–479px` (1-column stack, full-width buttons, zero horizontal scroll)
   - `sm`: `480px–767px` (2-column compact grids where appropriate)
   - `md`: `768px–1023px` (tablet 2-column splits, collapsible drawer nav)
   - `lg`: `1024px–1279px` (desktop sidebar + main workspace)
   - `xl`: `1280px+` (max reading/workspace container `1360px`)
9. **Accessibility States:**
   - Every interactive component explicitly defines: `:focus-visible`, `.is-head-focused` (high-visibility teal/purple double ring + dwell progress halo), `[aria-busy="true"]`, `[aria-disabled="true"]`, and `@media (prefers-reduced-motion: reduce)` / `@media (prefers-contrast: more)`.
