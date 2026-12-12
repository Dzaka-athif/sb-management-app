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
  line: "#eceae4"
  line-strong: "#d9d6ce"
  page: "#ffffff"
  surface: "#ffffff"
  well: "#f6f5f1"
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
    height: "4.25rem"
  week-tile-owed:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.late}"
    rounded: "{rounded.sheet}"
    height: "4.25rem"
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

<!-- impeccable:design-map -->
Name: Sabilillah Sydney
Colors: primary: ink #141414; secondary: late #c8102e; tertiary: ok #1d6b45; neutral: muted #6b6861; primary: ink-hover #36342f; primary: ink-2 #3b3934; primary: on-ink #ffffff (+21 more in the sidecar)
Fonts: Archivo (display, headline, title, numeral, body, body-small, tabular, label)
Type sizes: display 3.4rem, headline 1.6rem, title 1.3rem, numeral 3.1rem, body 0.95rem, body-small 0.85rem, tabular 0.95rem, label 0.6875rem
Spacing: gutter 16px, gutter-wide 24px, cell 20px, row 14px, section 40px, container 72rem
Radius: swatch 2px, tile 3px, sheet 4px, control 6px, leaf 6px, full 9999px
North Star: "Kalender Dinding"
Rules:
- The Red Means Owed Rule. Calendar red appears only on money owed and unpaid weeks, and on errors and failures that need fixing (a form error, a message that failed to send, a cancelled payment).
- The Word Carries It Rule. No state rests on colour alone: every status has its word and a drawn mark (filled dot paid, ring owed, dashed ring waiting, bar moved out); every tile state has a legend word and a full label.
- The Ink Is Action Rule. Primary actions, selection, focus and the current item are ink, never a brand hue.
- The Width Not Weight Rule. Figures and headings are separated from text by the condensed width of the same family, never by a second typeface.
- The Tabular Figures Rule. Any figure that can line up with another uses tabular numerals (`.tabular` inline, `.numeral` for the big ones).
- The Flat Sheet Rule. Nothing is lifted: every surface is a flat sheet drawn with hairlines.
Don't:
- Don't use red for actions, buttons (a destructive button is an ink outline until hovered), selection or decoration.
- Don't put boxes inside boxes: a sheet holds rows and dividers, not nested bordered cards.
- Don't add eyebrows or kickers above headings; the uppercase label belongs to strip labels and table heads only.
- Don't use emoji as icons; icons are drawn 16px strokes in currentColor.
- Don't add shadows to sheets, cards or buttons; nothing hangs.
- Don't use a second typeface or a brand accent colour.
- Don't build KPI-card dashboards with icon-topped stat boxes.
Do:
- Do set every figure in Archivo's condensed cut (`.numeral` for big figures, `.tabular` inline) and every word at normal width.
- Do keep calendar red to money owed, unpaid weeks and errors that need fixing, plus the binding band on calendar marks and date tiles.
- (+5 more)
Components (15): Buttons, Status marks, Navigation, Week tiles (signature), Totals band, Room code, Motion, Primary Button, Secondary Button, Danger Button, Text Input, Header Brand, Status Marks, Week Tiles, Totals Band
Full: .impeccable/design-full.md (read a section when you need its detail)
