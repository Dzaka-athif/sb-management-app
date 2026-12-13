---
version: 1
slug: "src-app-sb-management-page-tsx"
primary_target: "src/app/sb-management/page.tsx"
related_targets: ["src/app/page.tsx","src/app/layout.tsx","src/components/OverviewBoard.tsx","src/components/RenterDetail.tsx","src/app/sb-management/penyewa/[id]/page.tsx","src/app/sb-management/admin/layout.tsx"]
---

# Rumah Sabilillah site (all routes)

Scope: the whole site, landing `/` (a refined door, no product story), the SB section (`/sb-management` overview, `/sb-management/penyewa/[id]`, admin `/sb-management/admin/*`), login, and the shared shell that Piket (`/announcements/*`) also wears. Visitor mode: Operate (the landing is a door, not a pitch). Indonesian only.

Audience and job: pengurus (phone and laptop) record and check payments; renters open their page from WhatsApp; the site is also shown publicly as a portfolio piece, so it must look premium but subtle. The user lifted the older-reader constraints (2026-12-12): normal type sizes are fine. Avoid generic SaaS dashboards and religious kitsch. Existing behaviour and copy kept.

Memorable moment: each renter's weeks as calendar date tiles, the Monday's date numeral inked black when paid and ringed red when owed.

## Direction contract

THESIS: Rent is counted in weeks, so the product reads as the Indonesian wall calendar hung by every jamaah door: big condensed numerals, a red that only ever means owed, Hijri dates beside Gregorian. It refuses KPI-card SaaS dashboards and the old passbook.

OWN-WORLD: White calendar stock with a warm-grey well (#f6f5f1) and warm hairlines (#eceae4, #d6d3cb), ink #141414 for figures, primary buttons and selection; calendar red #c8102e only for money owed and unpaid weeks; green #1d6b45 for paid; amber ink for waiting. Archivo throughout, its condensed width for every numeral and display, normal width for text. One tear-off tile mark (red top band) and one perforated rule under the header. Room codes as fixed cells; 1px hairlines in one value; no boxes inside boxes.

STORY: A visitor sees at once what is owed and by whom, each renter's last weeks as dated tiles, and who is paid up to when; pengurus act from the same sheets at table density.

FIRST VIEWPORT: Overview: white top bar (tile mark, Rumah Sabilillah, Ringkasan/Admin), a perforation, title "Status sewa" with Gregorian and Hijri date and the tile legend at right, a four-cell totals band with calendar header strips (Belum dibayar in red), filters, then the renter table with 8 date tiles per row. Landing (revised 2026-12-14 after evaluation): on the shell's left edge, heading with today's Masehi and Hijri date line, the renters' pointer (their private link, or "status" to the bot), then one full-width row per section: title and description at left, its live status in a column at right from 768px, under the title on a phone (owed total of all renters; next Jumatan, plus who is on duty for a signed-in pengurus; the assistant's active groups for a signed-in pengurus, an example question for others, never a made-up figure). No decorative calendar leaf: it only repeated today's date. No phone preview or animation: built, evaluated and left out as less professional (kept on the local branch landing-animation). Not centred: that lines up with neither the header nor the next page.

FORM: Kalender Dinding (Indonesian tear-off wall calendar), my own top candidate, 1 of 7 on my ordered list, chosen by the user over the roll; seed:524a4a00c89b1ae7. Raises: room-code cells, focus without loss, one-value hairlines, value discipline.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
