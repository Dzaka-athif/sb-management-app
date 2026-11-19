---
name: Rumah Sabilillah
description: Rent status for SB3 and SB7, printed like an Indonesian bank passbook.
colors:
  sampul: "#0d4f4b"
  sampul-dark: "#083a37"
  sampul-ink: "#eaf5f1"
  sampul-muted: "#b3d3cb"
  figure: "#1b2b6b"
  ink: "#13201c"
  ink-2: "#31423c"
  muted: "#53635d"
  line: "#cddbd4"
  line-strong: "#a7bdb2"
  page: "#e7f0eb"
  paper: "#eef5f1"
  slip: "#fcfefd"
  ok: "#1d6a48"
  ok-ink: "#145137"
  ok-soft: "#dbeee3"
  ok-block: "#2b8559"
  late: "#b3261e"
  late-ink: "#8b1c16"
  late-soft: "#fae3e0"
  late-block: "#c9372e"
  wait: "#855700"
  wait-ink: "#684300"
  wait-soft: "#faefd1"
  wait-block: "#d4960f"
  out: "#5a6863"
  out-ink: "#434f4a"
  out-soft: "#e2eae6"
  out-block: "#bfcdc6"
typography:
  display:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.9rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  figure-display:
    fontFamily: "Spline Sans Mono, ui-monospace, Menlo, monospace"
    fontSize: "2.6rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.55
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  figure:
    fontFamily: "Spline Sans Mono, ui-monospace, Menlo, monospace"
    fontSize: "1.125rem"
    fontWeight: 700
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 600
    letterSpacing: "0.05em"
rounded:
  mark: "3px"
  tag: "4px"
  md: "6px"
spacing:
  gutter: "16px"
  sheet-sm: "16px"
  sheet-lg: "24px"
  row: "14px"
  section: "32px"
components:
  button-primary:
    backgroundColor: "{colors.sampul}"
    textColor: "{colors.sampul-ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.sampul-dark}"
  button-secondary:
    backgroundColor: "{colors.slip}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.paper}"
  button-danger:
    backgroundColor: "{colors.late}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    height: "44px"
  input:
    backgroundColor: "{colors.slip}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  sheet:
    backgroundColor: "{colors.slip}"
    rounded: "{rounded.md}"
    padding: "{spacing.sheet-sm}"
  badge-lunas:
    backgroundColor: "{colors.ok-soft}"
    textColor: "{colors.ok-ink}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  badge-terlambat:
    backgroundColor: "{colors.late-soft}"
    textColor: "{colors.late-ink}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  badge-menunggu:
    backgroundColor: "{colors.wait-soft}"
    textColor: "{colors.wait-ink}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  badge-keluar:
    backgroundColor: "{colors.out-soft}"
    textColor: "{colors.out-ink}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  nav-link-active:
    backgroundColor: "{colors.slip}"
    textColor: "{colors.sampul}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  table-head:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    padding: "10px 16px"
---

# Design System: Rumah Sabilillah

## Overview

**Creative North Star: "Buku Tabungan"**

The site reads like an Indonesian bank passbook. A teal cover band carries the shell. Pages sit on a pale security-tint ground with a faint diagonal guilloche. Content lives on paper-white sheets ruled with hairline mint lines, and every figure (money, dates, counts) is printed in a tabular mono in printer-ink blue-black, or in the fixed red or green of its payment state. The one figure that matters on a renter's page sits on a lifted slip that overlaps the cover's stitched edge.

Density follows the reader. Renters, many older and on phones, get one large reading size and one big figure. Admins get the same language at table density: all renters on one ruled sheet, hairline rows, actions labelled in words. The root type size is raised to 106.25% for the whole site. The world rejects the grey-card SaaS dashboard of stacked, shadowed, rounded boxes; surfaces are flat sheets, and lift is reserved.

**Key Characteristics:**
- Teal cover band with a dashed stitch along its lower edge.
- Security-tint page ground (two crossed hairline gradients at 3.5% and 2.5% teal).
- Flat paper sheets with 1px mint hairlines; only two slips cast a shadow.
- Figures in Spline Sans Mono, tabular, printer-ink blue by default.
- Four fixed state inks, each always paired with its word and a drawn mark.

## Colors

A cool mint-and-teal paper palette with one cover color, one figure ink, and a fixed set of state inks.

### Primary
- **Passbook Cover Teal** (sampul): the header band, the renter cover, primary buttons, the active admin tab, section titles, focus outlines, text selection and the caret. `brand` / `brand-dark` in the stylesheet are legacy aliases of the same values.
- **Cover Shadow Teal** (sampul-dark): button hover, the stitch dashes, the logo tile on the band.
- **Cover Ink** (sampul-ink) and **Cover Muted** (sampul-muted): primary and secondary text on the band; muted is also the inactive site-nav link.

### Secondary
- **Printer-Ink Blue** (figure): the default color of every printed figure that carries no state: next bill, ledger amounts and dates, counts, "lunas s/d" dates.

### Tertiary (state inks)
Each state has four steps: text tone (ok / late / wait / out), deep ink for text on its tint (-ink), tint fill (-soft), and a saturated block for week tiles (-block).
- **Lunas Green** (ok family): paid, credit, paid-up figures.
- **Belum Red** (late family): owed figures, overdue weeks, the danger button.
- **Sebagian Amber** (wait family): partial payment, awaiting verification, old arrears still open.
- **Keluar Grey-Green** (out family): moved out, free weeks.

### Neutral
- **Ledger Black** (ink): body text and names.
- **Ink 2** (ink-2): labels, supporting text, inactive tab text.
- **Muted** (muted): hints, table header text, counts.
- **Mint Hairline** (line) and **Strong Rule** (line-strong): row dividers and sheet borders; strong rules sit under table headers, control borders and the dashed rule inside the slip.
- **Security Tint** (page): the page ground beneath the guilloche.
- **Well Paper** (paper): table header bands, info wells inside a sheet, the admin action strip on the slip.
- **Slip White** (slip): every sheet, slip, input and the active site-nav pill.

### Named Rules
**The Word-With-Ink Rule.** A state color never appears alone. Badges carry an icon and a word; week tiles carry a drawn mark (check, cross, dash) and unpaid tiles add a white hatch; the legend is always visible.

**The Figure Ink Rule.** A figure is printed in printer-ink blue unless it states money owed (late red) or paid/credit (ok green). Never print figures in body black.

## Typography

**Display / Body Font:** Public Sans (with ui-sans-serif, system-ui)
**Figure Font:** Spline Sans Mono, weights 500 and 700 (with ui-monospace, Menlo)

**Character:** A plain civic sans for words, and a typewriter-like mono for everything a bank would print. The contrast between the two is the passbook.

### Hierarchy
- **Display** (700, 1.9rem rising to 2.25rem at sm, tight tracking): the page title and the renter's name on the cover.
- **Figure Display** (mono 700, 2.6rem rising to 3rem, line-height 1): the saldo figure on the slip only. Summary figures on the overview step down to 1.6 to 1.8rem; stat cards use 1.875rem.
- **Headline** (700, 1.125rem, cover teal): section titles on sheets ("Penyewa", "Buku pembayaran", "Pembayaran per minggu").
- **Body** (400, 1rem at a 17px root): all running text; supporting notes at 0.95rem in muted.
- **Figure** (mono, tabular, -0.01em): every money amount, date and count inline, at the size of its context.
- **Label** (600, 0.8rem, uppercase, wider tracking, muted): table column headers only.

### Named Rules
**The Printed Figure Rule.** Money, dates and counts are always set with the tabular mono class, including inside sentences ("Baru $1,290 · Lama $60").

**The One Reading Size Rule.** Renter-facing text does not drop below 0.95rem; 0.8rem is reserved for admin table headers.

## Layout

A single centered column, max 72rem (max-w-6xl), with a 16px gutter at every width. Main content sits 24px below the band on phones and 36px at sm. Sections stack with 32px between them. Sheets pad 16px on phones and 24px from sm.

The renter page is the signature layout: the cover band extends 80px below the name, and the saldo slip pulls up 56px to overlap the stitched edge (max 48rem wide). Below it, the week grid and the Buku pembayaran ledger sit side by side on wide screens and stack on phones.

Lists become tables on admin: hairline-divided rows with 14px vertical padding and a 20px first and last column inset. The overview summary is one ruled sheet split into a 2x2 grid of label-left, figure-right rows on large screens, single column below. Admin navigation is a sidebar at lg and a sideways-scrolling row of tabs below lg (the row scrolls, the page never does). Touch targets are 44px minimum (buttons, inputs, back links, nav tabs).

## Elevation & Depth

Flat by default. Depth comes from the stack of passbook materials: tinted page, white sheet with a mint hairline, paper wells inside it. The only shadows belong to the two slips that are lifted off the page, the saldo slip and the payment ledger.

### Shadow Vocabulary
- **Slip lift** (`box-shadow: 0 1px 0 rgb(13 79 75 / 0.05), 0 10px 28px -18px rgb(13 79 75 / 0.45)`): the saldo slip and the Buku pembayaran ledger only.
- **Cover edge** (`box-shadow: 0 1px 0 rgb(8 58 55)`): the 1px bottom edge on the primary button, a printed-edge detail rather than a lift.

### Named Rules
**The Two Slips Rule.** Only the saldo slip and the payment ledger cast a shadow. Every other container is a flat sheet. If a third surface wants lift, it is a sheet.

## Shapes

Gently squared corners throughout: 6px on sheets, slips, buttons, inputs, notices and nav items; 4px on status tags (they are tags, not pills); 3px on the mini week marks. Borders are 1px hairlines. Two printed devices carry the world: the stitch (a 5px band of 12px dashes with 5px gaps in cover-shadow teal along the bottom of the cover band, moved onto the renter cover on renter pages) and the dashed rule that divides the saldo figure from the next bill. Unpaid week tiles carry a 135-degree white hatch; waived weeks a green diagonal stripe; partial weeks a half fill from the bottom.

## Components

### Buttons
Plain, labelled, full-height.
- **Shape:** gently squared (6px), 44px minimum height, 16px horizontal padding, semibold.
- **Primary:** cover teal on cover ink, with a 1px cover-edge bottom line; hover deepens to cover-shadow teal.
- **Secondary:** slip white with a strong-rule border and ink text; hover tints to paper and warms the border toward teal.
- **Danger:** belum red on white; hover to late ink.
- **Focus:** a 2px cover-teal outline offset 2px, site-wide. Disabled drops to 60% opacity.

### Status tags
- **Style:** 4px corners, soft state tint fill, deep state ink text, a 1px inset ring of the state tone at 35 to 40%, a 14px stroked icon (check, alert, clock, exit) before the word.
- **States:** Lunas, Terlambat, Menunggu verifikasi, Keluar; "Tunggakan lama" reuses the amber tag with the alert icon. Tags are never links. On the cover band a tag sits on a slip-white backing.

### Cards / Containers (sheets)
- **Corner Style:** 6px.
- **Background:** slip white on the tinted page; paper wells inside.
- **Shadow Strategy:** none (see The Two Slips Rule).
- **Border:** 1px mint hairline.
- **Internal Padding:** 16px, 24px from sm. Stat cards are sheets with a label above a mono figure.

### Inputs / Fields
- **Style:** 44px tall, slip white, strong-rule border, 6px corners, 12px padding; selects carry a muted drawn chevron.
- **Hover / Focus:** border warms toward teal on hover; on focus the border turns cover teal with a 3px teal ring at 15%.
- **Disabled:** paper fill. Checkboxes use the teal accent.

### Navigation
- **Site nav (on the band):** semibold links in cover muted; hover fills cover-shadow teal; the current page is a slip-white pill with cover-teal text.
- **Admin nav:** sidebar at lg with the current page in solid cover teal; below lg, a sideways-scrolling row of tabs, current tab cover teal, others slip white with a hairline.

### Saldo slip (signature)
The lifted slip overlapping the cover: label, the figure-display amount in owed red or paid green, the period beneath, a dashed rule, then "Tagihan berikutnya" with the amount and date in printer-ink blue. Breakdown rows (old arrears, awaiting verification) follow as hairline rows; admin actions sit in a paper strip at the slip's foot. Enters with a 420ms rise (cubic-bezier(0.16, 1, 0.3, 1)) under no-preference motion only.

### Week strip (signature)
One tile per Monday-to-Sunday week, tappable, with a drawn mark and the short date in mono. Lunas solid green with a check; belum hatched red with a cross; sebagian half amber with a dash; dibebaskan green stripe with a check; current week slip white with a 2px teal ring; upcoming slip white with a hairline ring; gratis out-block; tidak di SB paper with a dash. The selected week's detail opens in a paper well beneath; the legend is always shown. The mini strip in list rows uses the same fills at 10 to 12px wide, read-only.

### Buku pembayaran ledger (signature)
A slip with a headline and count, then a ruled table: paper header band with uppercase labels, vertical hairlines between Tanggal, Keterangan and Jumlah, dates and amounts in printer-ink mono, amounts right-aligned.

## Do's and Don'ts

### Do:
- **Do** print every money amount, date and count in the tabular mono, in printer-ink blue unless it states owed (red) or paid (green).
- **Do** pair every state color with its word and a drawn mark; keep the week legend visible.
- **Do** build containers as flat slip-white sheets with a 1px mint hairline and 6px corners.
- **Do** keep the cover band and its stitch as the shell on every page; on renter pages the stitch moves to the renter cover.
- **Do** keep touch targets at 44px and renter text at 0.95rem or larger.

### Don't:
- **Don't** add shadows to sheets, cards or tables; lift belongs to the saldo slip and the ledger only.
- **Don't** introduce a state color outside the four fixed families, or reuse a state ink for decoration.
- **Don't** round tags into pills or containers past 6px.
- **Don't** set figures in Public Sans or in body black.
- **Don't** let a wide table or tab row scroll the page sideways; it scrolls inside itself.
