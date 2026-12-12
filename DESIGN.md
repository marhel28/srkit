# SR-Kit Clinical Workspace — Design Direction (`DESIGN.md`)

## Design Read & Three Dials
> Reading this as: Clinical stroke rehabilitation monitoring workspace for patients and physiotherapists/nurses, in a calm high-contrast medical chartsheet language, dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.

- **ENERGY 1 (Calm):** Clinical precision without promotional flair. Data, margins, and targets speak first; visual noise never competes with reading a patient's range of motion.
- **RHYTHM 2 (Structured Variety):** Deliberate shift in density between sections: compact clinical header, asymmetric primary telemetry panel (5-axis movement breakdown paired with ROM target gauge), focused trend chart, and structured tabular session log.
- **MOTION 1 (Functional Hover & State Feedback Only):** Crisp `150ms` focus/hover transitions and clean modal transitions. Zero infinite pulse loops, zero floating hover lifts, zero decorative entrance staggers.

## Identity & Character
- **Product Concept:** *Clinical Rehabilitation Chartsheet* — modeled after structured hospital evaluation sheets and bed-side physiotherapy logs rather than SaaS templates.
- **Identity Motif:** Hairline clinical dividers (`1px solid #D8DFD9`), crisp solid `3px` primary edge markers only where an identity header anchors the document, and aligned tabular numerals (`font-variant-numeric: tabular-nums`) on every degree, repetition count, battery percentage, and timestamp.
- **Brand Mark:** Static geometric SVG pulse-goniometer emblem in `#0F5C59` paired with local initials monograms (no remote avatar fetches, no multi-stop gradients).

## Palette (R-29: 2 Core Colors + 1 Accent + Verified Neutrals)
All pairings mathematically checked with `contrast-check.py` (WCAG 2.x AA minimum: `4.5:1` normal text, `3.0:1` large text / non-text boundaries):

| Role | Token | Hex | Verified Contrast Pairings |
|---|---|---|---|
| Canvas Background | `--bg-canvas` | `#F6F7F4` | `#132026` ink = **15.47:1**, `#475569` muted = **7.05:1** |
| Card / Sheet Surface | `--bg-paper` | `#FFFFFF` | `#132026` ink = **16.64:1**, `#475569` muted = **7.58:1** |
| Subtle Tinted Surface | `--bg-tint` | `#EBF1EE` | `#0F5C59` teal = **6.81:1** |
| Core Primary | `--brand-teal` | `#0F5C59` | `#FFFFFF` text = **7.79:1**, `#F6F7F4` canvas = **7.25:1** |
| Core Primary Deep | `--brand-teal-deep` | `#0C4A47` | `#FFFFFF` text = **10.07:1**, `#E6F2F1` badge text = **8.79:1** |
| Single Deliberate Accent | `--accent-amber` | `#B45309` | `#FFFFFF` card = **5.02:1**, `#F6F7F4` canvas = **4.67:1**; `#FEF3C7` pill w/ `#78350F` = **8.15:1** |
| Error / Destructive | `--sem-rose` | `#BE123C` | `#FFFFFF` card = **6.29:1**, `#FFE4E6` pill w/ `#9F1239` = **6.68:1** |
| Interactive Borders | `--border-control` | `#76857D` | `#F6F7F4` = **3.60:1**, `#FFFFFF` = **3.87:1** (Non-text PASS >= 3:1) |
| Structural Grid Dividers | `--border-hairline` | `#D8DFD9` | Non-interactive horizontal rules & table cell lines |

### Accent Usage Rule
`#B45309` (Clinical Amber) is reserved strictly for:
1. The Target ROM benchmark line & gap-to-target emphasis (`Target ROM: 85%`).
2. Incomplete or 0-repetition exercise indicators (`Ekstensi 0 rep` / `Belum dilakukan`) and Moderate stroke severity chips.

## Typography (R-06)
- **Primary UI Font:** `Plus Jakarta Sans` (`14px`–`16px` readable body scale, `clamp()` fluid headings across narrow and desktop viewports). Chosen for clear Indonesian diacritics and legible open counters for post-stroke adult patients and clinical staff.
- **Tabular Telemetry Numbers:** `IBM Plex Mono` (`font-variant-numeric: tabular-nums`) applied strictly to IDs (`PST-001`), timestamps (`02:55 WIB`), rep counts, ROM degrees (`90°`), and durations (`41 mnt`) so tabular values align cleanly without terminal-style oversized monospace headings.

## Surface, Radius & Elevation (R-10, R-11, R-12)
- **No glassmorphism (`backdrop-filter: blur`):** Cards sit solidly on `#FFFFFF` over `#F6F7F4` canvas with crisp borders so text contrast never varies behind semi-transparent layers.
- **No floating shadow stacks:** Cards remain grounded (`box-shadow: none`). Elevation is reserved for active modal dialogs and floating toast alerts.
- **Deliberate Radius Scale:** `6px` for inputs/filters/table tags, `12px` for clinical cards and modal panels, `9999px` restricted strictly to status chips when semantic clarity benefits.

## Decision-Driven Screen Hierarchy
- **Login (`view: login`):** Role verification first (`Login Pasien` vs `Perawat / Dokter`), inline `role="alert"` validation errors, explicit QR banner when arrived from Station `?p=PST-001`, honest `Demo Lokal` labeling when offline.
- **Patient Portal (`view: patient-portal`):** Answers *"How did my last session perform against my target ROM, which exercises need attention, and is my daily trend improving?"* Asymmetric 2-column evaluation layout above a clinical question chart (`Capaian ROM vs Target & Durasi per Sesi`) and paginated structured session history (`10` rows initially).
- **Nurse/Doctor Dashboard (`view: dashboard`):** Answers *"Which patient needs follow-up right now, and how do I inspect telemetry or issue their portal QR?"* Compact population strip directly above search/filter controls and keyboard-accessible patient list (`Enter`/`Space` opens record modal, `Escape` restores focus).

## Breakpoints & Tap Targets (R-03)
- Three deliberate layout steps: Mobile `< 640px` (stacked single column + mobile record cards), Tablet `640px–1023px` (2-column compact panels + scrollable/adapted table), Desktop `>= 1024px` (asymmetric 7/5 primary split + dense clinical tables).
- Every clickable button, tab, filter chip, input, and close icon enforces minimum `44px` height/touch target with `>= 8px` spacing.

## Written Purpose Reasons (R-31)
1. **Why `#F6F7F4` + `#0F5C59` + `#B45309`?** High-contrast hospital chart palette eliminates neon-blue AI defaults while meeting `4.5:1+` contrast even for 58+ year-old patients in sunlit rooms.
2. **Why replace 5 rainbow exercise cards with unified rows?** Five arbitrary pastel hues fragment attention (`R-29`); unified rows let incomplete `0 rep` movements stand out via text state and single `#B45309` markers.
3. **Why asymmetric evaluation layout instead of 4 equal KPI boxes?** Patients prioritize their latest exercise movement breakdown and comparison to target ROM above raw aggregate counts.
4. **Why paginate at 10 rows and include `HH:mm` on same-day chart bars?** Prevent endless mobile scroll and resolve ambiguous identical X-axis labels when multiple sessions occur on the same date.
5. **Why remove gradients, blurs, dot grids, and pulse loops?** Zero motion distractions (`MOTION 1`), sharp borders for low-vision clarity (`R-25`), and clear printable reports (`@media print`).
