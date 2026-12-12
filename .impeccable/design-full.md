---
name: Sabilillah Sydney
description: Rent and piket pages for the jamaah, read like the Indonesian tear-off wall calendar by the door.
colors:
  ink: "#141414"
  ink-hover: "#36342f"
  ink-2: "#3b3934"
  on-ink: "#ffffff"
  on-ink-muted: "#b8b5ad"
  muted: "#6b6861"
  faint: "#a7a39a"
  line: "#e7e3db"
  line-strong: "#d5d0c6"
  page: "#f9f7f2"
  surface: "#f9f7f2"
  well: "#f0ede6"
  late: "#c8102e"
  late-ink: "#9e0c24"
  late-soft: "#fcebee"
  late-block: "#c8102e"
  ok: "#1d6b45"
  ok-ink: "#155234"
  ok-soft: "#e7f1eb"
  ok-block: "#1d6b45"
  wait: "#8a5a00"
  wait-ink: "#6b4500"
  wait-soft: "#f8efda"
  wait-block: "#c98a12"
  out: "#6b6861"
  out-ink: "#4b4944"
  out-soft: "#efede8"
  out-block: "#d3d0c8"
typography:
  display:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.4rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.012em"
    fontVariation: "'wdth' 78"
  headline:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.012em"
    fontVariation: "'wdth' 78"
  title:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.3rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.012em"
    fontVariation: "'wdth' 78"
  numeral:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.1rem"
    fontWeight: 700
    lineHeight: 0.92
    letterSpacing: "-0.01em"
    fontFeature: "tnum, lnum"
    fontVariation: "'wdth' 72"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 400
    lineHeight: 1.5
  body-small:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
    lineHeight: 1.4
  tabular:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 500
    letterSpacing: "-0.005em"
    fontFeature: "tnum"
    fontVariation: "'wdth' 88"
  label:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    letterSpacing: "0.11em"
rounded:
  swatch: "2px"
  tile: "3px"
  sheet: "4px"
  control: "6px"
  leaf: "6px"
  full: "9999px"
spacing:
  gutter: "16px"
  gutter-wide: "24px"
  cell: "20px"
  row: "14px"
  section: "40px"
  container: "72rem"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.well}"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "40px"
  nav-item-active:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  tab-active-mobile:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
  week-tile-paid:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.sheet}"
    height: "3.25rem"
  week-tile-owed:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.late}"
    rounded: "{rounded.sheet}"
    height: "3.25rem"
  room-code:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.tile}"
    padding: "0 6px"
    height: "24px"
  totals-strip:
    backgroundColor: "{colors.well}"
    textColor: "{colors.muted}"
    padding: "10px 20px"
  totals-strip-owed:
    backgroundColor: "{colors.late-soft}"
    textColor: "{colors.late-ink}"
    padding: "10px 20px"
---

# Design System: Sabilillah Sydney

## Overview

**Creative North Star: "Kalender Dinding"**

Rent is counted in weeks, so every page reads as the Indonesian tear-off wall calendar hung by the jamaah's door. White calendar stock, warm hairlines, a warm-grey well for header strips, and big condensed numerals in ink. Each renter's last weeks are printed as dated tiles, the Monday's date inked solid when paid and ringed in calendar red when owed. Gregorian dates sit beside their Hijri date, as on the calendar itself. The landing page is a short chooser: today's Masehi and Hijri date under the heading, then each section with its live status.

Density follows the job. Renters arriving from WhatsApp see one big figure and their tiles; pengurus work the same sheets at table density, hairline rows, actions labelled in words. The world refuses the KPI-card SaaS dashboard (stacked shadowed rounded boxes, icon-topped stat cards) and religious kitsch. Copy is Indonesian throughout.

**Key Characteristics:**
- One family, Archivo, with its width axis doing the work: condensed for numerals and display, normal width for words.
- Ink for figures, primary actions, selection and focus; red only for money owed and for errors that need fixing.
- Flat sheets with 1px hairlines; section heads on a 1.5px ink rule.
- Week tiles, date tiles and room-code cells as the recurring objects.
- One perforated rule under the site header; nothing lifted, no decorative hero.

## Colors

Calendar stock and ink, with three state colours that each also carry a word.

### Primary
- **Calendar Ink** (#141414, `ink`): all figures that are not a payment state, display headings, primary buttons, the active mobile tab, paid week tiles, text selection, the caret and the 2px focus outline. Hover deepens to warm ink (`ink-hover`). Secondary text in `ink-2`.

### Secondary
- **Calendar Red** (`late`, with `late-ink` for text on tints and `late-soft` for the owed strip): money owed. The unpaid total, owed amounts in rows, the ring of an unpaid week tile, the "Terlambat" status word, the owed totals strip. Also the binding band on calendar marks and date tiles.

### Tertiary
- **Lunas Green** (`ok`, `ok-ink`, `ok-soft`): paid. Status word "Lunas", collected amounts, the paid figure on a renter page, waived ("Dibebaskan") week hatching.
- **Waiting Amber** (`wait`, `wait-ink`, `wait-soft`, `wait-block`): waiting for verification, partial payment, old arrears ("Tunggakan lama"). Text uses the dark amber; the brighter `wait-block` only rings and half-fills partial tiles.
- **Moved-out Grey** (`out` family): renters who have left ("Keluar").

### Neutral
- **Calendar Stock** (`page`, `surface`, #f9f7f2): page and sheets are the same warm paper, never stark white; sheets are drawn by their hairline, not by a tint.
- **Warm Well** (`well`): label strips on the totals band, active nav item, selected week detail, hover wash on rows (often at 50–70%).
- **Warm Hairline** (`line`): every border and row divider. **Strong Hairline** (`line-strong`): input borders, room-code cells, upcoming-week rings, separators inside a date line, the perforation.
- **Muted** (`muted`): secondary text and labels. **Faint** (`faint`): non-text marks only (upcoming week numerals, decorative arrows, dot separators).

### Named Rules
**The Red Means Owed Rule.** Calendar red appears only on money owed and unpaid weeks, and on errors and failures that need fixing (a form error, a message that failed to send, a cancelled payment). It never marks an action, the current item or decoration. The one decorative exception is the red binding band at the top of a calendar mark or date tile, which is the calendar's own printing, not a state.

**The Word Carries It Rule.** No state rests on colour alone: every status has its word and a drawn mark (filled dot paid, ring owed, dashed ring waiting, bar moved out); every tile state has a legend word and a full label.

**The Ink Is Action Rule.** Primary actions, selection, focus and the current item are ink, never a brand hue. There is no accent colour beyond the three states.

## Typography

**Display Font:** Archivo, width axis at 78% (with ui-sans-serif, system-ui fallback)
**Numeral Font:** Archivo, width axis at 72%, tabular lining figures
**Body Font:** Archivo at normal width

**Character:** One grotesque in three widths, like the condensed figures and plain captions of a printed calendar. Width, not a second family, separates figures from words.

### Hierarchy
- **Display** (700, 2.6rem phone / 3.4rem wide; landing greeting 2.25rem / 3.3rem; line-height 1, -0.012em, condensed 78%): the page title, one per page.
- **Headline** (700, 1.6rem, condensed): section heads ("Penyewa", admin sheet heads), on a 1.5px ink rule.
- **Title** (700, 1.45rem for section titles; 1.3rem for sheet, form and collapsible titles; condensed): titles inside sheets. Landing entries use 1.9rem / 2.2rem.
- **Numeral** (700, condensed 72%, line-height 0.92, tabular lining): totals 2.5rem / 3.1rem; renter headline figure 3.6rem / 4.6rem; landing money figure 2.3rem / 2.7rem; list amounts 1.3–1.5rem; week tiles 1.55rem / 1.7rem; date tiles 1.75rem; mini tiles 0.82rem / 0.9rem; brand mark 0.95rem.
- **Body** (400, 0.95rem default, 1rem base; names 1.02rem semibold): running text and table cells.
- **Body small** (0.92rem for subtitles, nav and buttons; 0.88rem / 0.85rem for meta lines, legends and notes): secondary information.
- **Tabular** (semi-condensed 88%, tabular figures, -0.005em): every figure inline in text: money, dates, counts, Hijri dates, room codes.
- **Label** (600, 0.6875rem, 0.11em tracking, uppercase): totals strip labels and table heads only. Tile month marks shrink it to 0.6rem / 0.58rem / 0.55rem.

The sizes above are the sanctioned ramp; they are written as arbitrary rem values in the code and are intentional, not drift.

### Named Rules
**The Width Not Weight Rule.** Figures and headings are separated from text by the condensed width of the same family, never by a second typeface.

**The Tabular Figures Rule.** Any figure that can line up with another uses tabular numerals (`.tabular` inline, `.numeral` for the big ones).

## Layout

One centred column, max 72rem, with 16px side gutters on phones and 24px from 640px; page padding 28px top on phones, 40px wide. The site header is a 64px white bar followed by the perforation. Admin pages put the section nav in a left sidebar from 1024px and a sideways-scrolling tab row below that.

The overview opens with the page title and date line (Gregorian, Hijri, hint) with the tile legend at right, then a four-cell totals band (2×2 on phones, `1.4fr 1fr 1fr 1fr` wide), then the renter table: card rows on phones, a full table from 768px with eight date tiles per row under a month rule. Table cells pad 16px with 20px at the outer edges, rows 14px vertical. Sections are spaced 40px apart. The landing is one chooser column (max 42rem) aligned to the page's left edge like the inner pages: the greeting heading, today's date line as on the overview (Masehi | Hijriah), one instruction line, then one row per section under a 1.5px ink rule. Each row is its name with an arrow, a line about it (Piket ends with a muted lock and "Khusus pengurus" for visitors not signed in), and its live status: a small label, then the figure with a muted note on its baseline. Money is a condensed numeral (2.3rem / 2.7rem, larger than the row title); the next piket is its date tile (the same tile as the renter pages) beside a phrase at normal width ("Piket Jumatan, 18 Des"), with who is on duty under it for a signed-in pengurus. Hover inks the row's bottom rule; nothing fills.

## Elevation & Depth

Flat. Depth is drawn with hairlines and the warm well, never with shadow. One exception exists in the build: the active thumb of the house segmented control carries a 1px-2px contact shadow.

### Named Rules
**The Flat Sheet Rule.** Nothing is lifted. Every surface is a flat sheet, drawn with hairlines and the warm well.

## Shapes

Near-square corners scaled to size: 2px on legend swatches, 3px on calendar marks, date tiles, mini week tiles and room codes, 4px on sheets, slips, notices, banners and the large week tiles, 6px on buttons, inputs and nav items. Status marks and the current-week underline are round.

Borders are 1px hairlines in one value (`line`). Section heads and table heads sit on a 1.5px ink rule; calendar marks and date tiles have a 1.5px ink border; owed, partial and current week tiles have a 1.5px inset ring. The perforation is a 7px repeat of 10px dots in `line-strong`, used once, under the site header.

## Components

### Buttons
- **Shape:** 6px radius, 40px min height, 16px side padding, 0.92rem semibold.
- **Primary:** ink fill, white text; hover warm ink; presses down 1px.
- **Secondary:** white with a strong hairline, ink text; hover darkens the border and washes in the well.
- **Danger:** an ink outline (1.5px) on white, the same weight as any other choice until hovered.
- **Focus:** 2px ink outline, 2px offset, site-wide.

### Status marks
- **Style:** no pills. A 10px drawn mark then the word, 0.9rem semibold in the state's colour: filled dot (Lunas), 2px ring (Terlambat), dashed ring (Menunggu verifikasi, Tunggakan lama), short bar (Keluar).

### Cards / Containers
- **Corner Style:** 4px.
- **Background:** white with a 1px `line` border; no fill change, no shadow.
- **Internal Padding:** 16px phones, 24px wide. Headers inside a sheet sit over a 1px divider.
- **Collapsible sheet:** native details/summary with a chevron, hover washes the well.

### Inputs / Fields
- **Style:** 40px high, 6px radius, strong-hairline border, white, 0.95rem ink text.
- **Focus:** border turns ink with a 3px ring of ink at 10%.
- **Disabled:** well fill. Selects carry a drawn chevron; checkboxes take ink as their accent.

### Navigation
- **Header:** calendar mark (red binding band over a condensed two-letter code, 1.5px ink border) beside the section name and subline; no chevron to the landing: the small "SS" mark and a slash lead the header as a location path ("SS / SB Rumah Sabilillah", on phones "SS / Ringkasan · Admin"); on a phone a page that sits under another (a renter) gets "‹ Ringkasan" (or "‹ Semua penyewa") there instead, stepping back to where you were when you came from it, while wide screens keep that link in the page; links "Ringkasan" and "Admin", active on the well in semibold ink.
- **Admin sidebar:** items 0.92rem, active on the well with a 3px ink bar at left. **Phone tabs:** active tab is solid ink, others white with a hairline.

### Week tiles (signature)
Each Monday-to-Sunday week is a tile printing its Monday's date as a condensed numeral. Paid: solid ink with white numeral. Owed: white with a red ring and red numeral. Partial: half amber fill from the bottom with an amber ring. Current: ink ring plus an ink underline below the tile. Upcoming: hairline ring, faint numeral. Free: well. Waived: green diagonal stripe. Not living there: dashed border, struck numeral. Every strip sits under a month rule (a hairline per month, the current month in ink, its name in small caps); tiles carry only the Monday's date. Large tiles (square, at most 3.25rem, numeral at most 1.2rem, about four months on the renter page) are buttons that reveal the week's detail on a well slip; the ink bar under a tile always marks this week, with "Minggu ini" under the strip; a tapped week gets a flush 2px ink outline with a paper line inside (never the gapped focus ring) and the slip describes it, otherwise this week. On the overview a figure whose filter is on becomes a well pill with a × (tap again to clear); an opened list only inks its label. The table toolbar's status select names the shortcut, and one plain line ("N penyewa · $total", "× Hapus filter") sits over the table whenever any filter is on. "Terkumpul bulan ini" opens inline as ruled lines (date, name, amount in green), under its own row on phones, under the band at a reading width on wider screens, latest six first. Mini tiles (1.6–1.75rem) sit in the overview rows. Tiles ink in once, left to right.

### Date tiles
A date tile is a small tear-off: 5px red binding band, condensed date numeral, month label, 1.5px ink border, 3px radius. Date tiles mark real dated items (payments, the next bill); they are never decoration.

### Totals band
Four cells in one hairline frame, each a calendar header strip (uppercase label on the well, chevron at right) over a big numeral and a note line of tappable parts. The owed cell's strip is `late-soft` with `late-ink` text. Each cell filters the table or opens the collected list.

### Room code
A fixed cell for "SB3·2": 24px high, 3px radius, strong hairline, tabular semibold 0.75rem in `ink-2`.

### Motion
One authored motion: week tiles ink in (520ms, ease-out-expo, 28ms stagger, a slight rise and blur clearing); new slips rise in (420ms). Both are off under reduced motion.

## Do's and Don'ts

### Do:
- **Do** set every figure in Archivo's condensed cut (`.numeral` for big figures, `.tabular` inline) and every word at normal width.
- **Do** keep calendar red to money owed, unpaid weeks and errors that need fixing, plus the binding band on calendar marks and date tiles.
- **Do** use ink for primary actions, the current item, selection and focus; green for paid; amber for waiting and verification.
- **Do** pair every state colour with its word and drawn mark.
- **Do** draw sheets with a 1px `line` hairline at 4px radius and sit section heads on a 1.5px ink rule.
- **Do** print Gregorian dates with the Hijri date beside them where a date heads a page.
- **Do** keep copy in Indonesian.

### Don't:
- **Don't** use red for actions, buttons (a destructive button is an ink outline until hovered), selection or decoration.
- **Don't** put boxes inside boxes: a sheet holds rows and dividers, not nested bordered cards.
- **Don't** add eyebrows or kickers above headings; the uppercase label belongs to strip labels and table heads only.
- **Don't** use emoji as icons; icons are drawn 16px strokes in currentColor.
- **Don't** add shadows to sheets, cards or buttons; nothing hangs.
- **Don't** use a second typeface or a brand accent colour.
- **Don't** build KPI-card dashboards with icon-topped stat boxes.
