# SR-Kit Clinical Workspace: Design Direction (`DESIGN.md`)

## Design Read & Three Dials
> Reading this as: clinical stroke rehabilitation workspace for patients and physiotherapists/nurses, in a calm high-contrast medical chartsheet language, dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.

- **ENERGY 2 (Confident):** one strong institutional gesture, the solid deep-blue app bar, carries the identity. Everything beneath it stays quiet so the numbers win. Not neon, not gradient, not glass.
- **RHYTHM 2 (Structured Variety):** deliberate shift in density between sections: compact clinical header, asymmetric primary telemetry panel (5-axis movement breakdown paired with ROM target gauge), focused trend chart, and structured tabular session log.
- **MOTION 1 (Functional Hover & State Feedback Only):** crisp `150ms` focus/hover transitions and clean modal transitions. Zero infinite pulse loops, zero floating hover lifts, zero decorative entrance staggers.

## Identity & Character
- **Product Concept:** *Clinical Rehabilitation Chartsheet*: modeled after structured hospital evaluation sheets and bed-side physiotherapy logs rather than SaaS templates.
- **Identity Motif:** hairline clinical dividers (`1px solid #D3DEE9`), a crisp solid `3px` primary edge marker only where an identity header anchors the document, and aligned tabular numerals (`font-variant-numeric: tabular-nums`) on every degree, repetition count, battery percentage, and timestamp.
- **Brand Mark:** static geometric SVG pulse-goniometer emblem in `#0F4C81` paired with local initials monograms (no remote avatar fetches, no multi-stop gradients).

## Palette (R-29: 2 Core Colors + 1 Accent + Verified Neutrals)
All pairings mathematically checked (WCAG 2.x AA minimum: `4.5:1` normal text, `3.0:1` large text / non-text boundaries):

| Role | Token | Hex | Verified Contrast Pairings |
|---|---|---|---|
| Canvas Background | `--bg-canvas` | `#F3F6FA` | `#0E1A26` ink = **16.22:1**, `#45566B` muted = **6.93:1** |
| Card / Sheet Surface | `--bg-paper` | `#FFFFFF` | `#0E1A26` ink = **17.58:1**, `#45566B` muted = **7.51:1** |
| Subtle Tinted Surface | `--bg-tint` | `#E6EEF7` | `#0F4C81` blue = **7.57:1**, `#0A3A63` deep = **9.98:1** |
| Core Primary | `--brand` | `#0F4C81` | `#FFFFFF` text = **8.86:1**, `#F3F6FA` canvas = **8.18:1** |
| Core Primary Deep | `--brand-deep` | `#0A3A63` | `#FFFFFF` text = **11.68:1**, `#E3EDF7` badge text = **9.86:1** |
| Core Primary Soft | `--brand-soft` | `#E3EDF7` | `#0A3A63` text = **9.86:1**, `#0F4C81` text = **7.48:1** |
| Single Deliberate Accent | `--accent-amber` | `#B45309` | `#FFFFFF` card = **5.02:1**, `#F3F6FA` canvas = **4.67:1**; `#FEF3C7` pill w/ `#78350F` = **8.15:1** |
| Error / Destructive | `--sem-rose` | `#BE123C` | `#FFFFFF` card = **6.29:1**, `#FFE4E6` pill w/ `#9F1239` = **6.68:1** |
| Interactive Borders | `--border-control` | `#5F7488` | `#FFFFFF` = **4.84:1**, `#F3F6FA` = **4.46:1** (Non-text PASS >= 3:1) |
| Structural Grid Dividers | `--border-hairline` | `#D3DEE9` | Non-interactive horizontal rules & table cell lines |

### Accent Usage Rule
`#B45309` (Clinical Amber) is reserved strictly for:
1. The Target ROM benchmark line & gap-to-target emphasis (`Target ROM: 85%`).
2. Incomplete or 0-repetition exercise indicators (`Ekstensi 0 rep` / `Belum dilakukan`) and Moderate stroke severity chips.

Amber is the only warm hue in the system. It exists so a missed target can never be mistaken for a brand element.

## Typography (R-06)
- **Primary UI Font:** `Plus Jakarta Sans` (`14px`–`16px` readable body scale, `clamp()` fluid headings across narrow and desktop viewports). Chosen for clear Indonesian diacritics and legible open counters for post-stroke adult patients and clinical staff.
- **Tabular Telemetry Numbers:** `IBM Plex Mono` (`font-variant-numeric: tabular-nums`) applied strictly to IDs (`PST-001`), timestamps (`02:55 WIB`), rep counts, ROM degrees (`90°`), and durations (`41 mnt`) so tabular values align cleanly without terminal-style oversized monospace headings.

## Surface, Radius & Elevation (R-10, R-11, R-12)
- **No glassmorphism (`backdrop-filter: blur`):** cards sit solidly on `#FFFFFF` over `#F3F6FA` canvas with crisp borders so text contrast never varies behind semi-transparent layers.
- **No floating shadow stacks:** cards remain grounded (`box-shadow: none`). Elevation is reserved for active modal dialogs and floating toast alerts.
- **Deliberate Radius Scale:** `6px` for inputs/filters/table tags, `12px` for clinical cards and modal panels, `9999px` restricted strictly to status chips when semantic clarity benefits.

## Decision-Driven Screen Hierarchy
- **Login (`view: login`):** role verification first (`Login Pasien` vs `Perawat / Dokter`), inline `role="alert"` validation errors, explicit QR banner when arrived from Station `?p=PST-001`, honest `Demo Lokal` labeling when offline.
- **Patient Portal (`view: patient-portal`):** Answers *"How did my last session perform against my target ROM, which exercises need attention, and is my daily trend improving?"* Asymmetric 2-column evaluation layout above a clinical question chart (`Capaian ROM vs Target & Durasi per Sesi`) and paginated structured session history (`10` rows initially).
- **Nurse/Doctor Dashboard (`view: dashboard`):** Answers *"Which patient needs follow-up right now, and how do I inspect telemetry or issue their portal QR?"* Compact population strip directly above search/filter controls and keyboard-accessible patient list (`Enter`/`Space` opens record modal, `Escape` restores focus). The Total Pasien cell carries the tinted surface because it is the population anchor; severity cells stay neutral.

## Print Document (A4, `print.css`)
Printed output is a separate artifact from the screen, not a screenshot of it. `window.print()` replaces the viewport with one A4 sheet.

- **Structure:** letterhead (organisation + report number + print timestamp + printed-by) → `3px` primary rule → document title → **A. Identitas Pasien** → **B. Ringkasan Klinis** → **C. Hasil Sesi Alat Terakhir** → **D. Riwayat Sesi Latihan** → signature block → repeating footer.
- **Why tables and not cards:** a referral letter is read line by line and filed on paper. Bordered key/value rows survive faxing, photocopying, and black-and-white printing; tinted cards do not.
- **Why no chart in print:** the trend chart answers a comparison question that the session table already answers with exact numbers. A rasterised canvas loses labels at 300 dpi and forces a page break for no new information.
- **Why `A4 portrait`:** 12 history columns at `8pt` fit 182mm of usable width with `19mm` reserved for the row number and date. Landscape would widen every text line without adding a single column.
- **Why the footer closes the document instead of repeating on every page:** Chrome clips fixed elements to the page content box, so a `position: fixed` footer either sits on top of the last table row or is cut off entirely. The report number and print timestamp therefore close the document once; page numbering is left to the browser's own header/footer option instead of being faked.
- **Why paper stays `#FFFFFF` with `#0E1A26` ink:** toner cost, contrast under office lighting, and legibility after scanning. The only colour on paper is the `3px` primary rule and the accent used on target gaps.

## Breakpoints & Tap Targets (R-03)
- Three deliberate layout steps: Mobile `< 640px` (stacked single column + mobile record cards), Tablet `640px–1023px` (2-column compact panels + scrollable/adapted table), Desktop `>= 1024px` (asymmetric 7/5 primary split + dense clinical tables).
- Every clickable button, tab, filter chip, input, and close icon enforces minimum `44px` height/touch target with `>= 8px` spacing.

## Written Purpose Reasons (R-31)
1. **Why `#F3F6FA` + `#0F4C81` + `#B45309`?** Cool institutional blue reads as medical record, not SaaS marketing. At `8.86:1` on white it still passes AA after being photocopied to grey. Amber stays the only warm signal so target gaps cannot be confused with brand chrome.
2. **Why a solid deep-blue app bar instead of a hairline header?** It is the single ENERGY 2 gesture: one dark band fixes the top of every screen and lets every card below it stay white and quiet. A hairline header made every screen start with the same weight as its content.
3. **Why replace 5 rainbow exercise cards with unified rows?** Five arbitrary pastel hues fragment attention (`R-29`); unified rows let incomplete `0 rep` movements stand out via text state and single `#B45309` markers.
4. **Why asymmetric evaluation layout instead of 4 equal KPI boxes?** Patients prioritize their latest exercise movement breakdown and comparison to target ROM above raw aggregate counts.
5. **Why paginate at 10 rows and include `HH:mm` on same-day chart bars?** Prevent endless mobile scroll and resolve ambiguous identical X-axis labels when multiple sessions occur on the same date.
6. **Why remove gradients, blurs, dot grids, and pulse loops?** Zero motion distractions (`MOTION 1`), sharp borders for low-vision clarity (`R-25`), and clear printable reports (`@media print`).
