---
version: 1
slug: "src-app-penyewa-id-page-tsx"
primary_target: "src/app/penyewa/[id]/page.tsx"
related_targets: ["src/app/page.tsx","src/app/admin/layout.tsx","src/components/RenterDetail.tsx"]
---

# Rumah Sabilillah site (all routes)

Scope: the whole site, public overview `/`, public renter page `/penyewa/[id]`, login, and the admin area (`/admin`, `/admin/catat`, `/admin/penyewa`, `/admin/penyewa/[id]`, `/admin/kamar`, `/admin/log`, `/admin/pengaturan`). Visitor mode: Operate.

Audience and job: renters (often older, on phones, arriving from WhatsApp links) check whether they are paid up and what is next; pengurus (phone and laptop equally) record and check payments, manage renters, read logs. Constraints: Bahasa Indonesia, AUD, existing behaviour and copy kept; status never by colour alone; large type and tap targets. User said the current UI is generic, hard to read at a glance, cluttered in admin and bad on phones; avoid playful and religious kitsch.

Memorable moment: the renter's saldo slip, one big figure (owed, or paid up to a date) lifted out of the teal passbook cover, with their payments printed as passbook lines beneath.

## Direction contract

THESIS: Each renter's page is their passbook: a teal cover band, a saldo slip with the one figure that matters, and payments printed as dated lines. It refuses the grey-card SaaS dashboard of stacked rounded boxes.

OWN-WORLD: Passbook teal cover (#0d4f4b) for the shell band and selected states; a pale security-tint ground (#e9f1ec) with a faint diagonal guilloche; paper-white slips with hairline mint rules; printer-ink blue-black (#1b2b6b) for figures in a tabular mono (Spline Sans Mono); Public Sans for words. Fixed state inks: lunas green, sebagian amber, belum red, dibebaskan striped green, tidak di SB blank paper, each always with its word.

STORY: The visitor sees who this is and where they stand in one glance (Belum dibayar $480, or Lunas s/d 15 Nov), what is due next, their weeks as a strip, then every payment as a printed line. Admins see the same language at table density: all renters on one ruled sheet, actions plainly labelled.

FIRST VIEWPORT: Teal cover band across the top: brand and nav, then the renter's name (large), room, rate and frequency. Overlapping the band's lower edge, the saldo slip: label, the big mono figure in owed red or paid green, the period beneath, a dashed rule, then "Tagihan berikutnya" with amount and date. Below: the week strip and the start of the Buku pembayaran table. Primary admin action (Catat pembayaran) sits on the slip on admin pages.

FORM: Buku Tabungan (Indonesian bank passbook), candidate 3 of 7 on my ordered list; seed:e97a4702e6f2d986. Raises: focus (tapped week expands, rest recede), one fixed state language, nothing disappears it cancels, one reading size for renter figures, hairline admin tables, full-contrast key figures.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
