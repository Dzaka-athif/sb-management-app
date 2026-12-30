# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Renters** of Rumah Sabilillah's rooms in Sydney (houses SB3 and SB7): mostly Indonesian, many older, almost always on a phone. They open their own status page from a link in a WhatsApp message (reminder or receipt) to see whether they are paid up, what is due next and their payment history. Some read English instead of Indonesian.
- **Pengurus (admins)**: one or two committee members (currently Athif) who record payments, check transfer proofs, manage renters and rooms, and watch reminders and the WhatsApp log. They work on phone and laptop equally.
- **Ringkasan (overview) readers**: pengurus, signed in or (view only) from a personal link. Renters see only their own page (since 2026-12-14).

## Product Purpose

Track the weekly "shodaqoh rent" each renter owes for rooms in houses bought with the jamaah's infaq, so nobody has to go back and forth with the old per-renter spreadsheet. Success: every renter and pengurus can see at a glance who has paid, who is behind and by how much, and payments sent over WhatsApp are recorded, receipted and reminded without manual bookkeeping.

## Positioning

A community-run, WhatsApp-first rent ledger: renters pay by bank transfer or cash and send the screenshot to a WhatsApp bot, an AI reads it, the payment is recorded straight into a Google Sheet and a receipt goes back automatically. The website is the readable face of that ledger, not a property-management SaaS.

## Operating Context

- Renters arrive from WhatsApp links (reminders, receipts, status replies), on small phones, often without logging in. A renter's own page opens from their private link without a password; everything with other people's names needs the admin login.
- Admins move between WhatsApp (approval cards, alerts) and the admin area; the Google Sheet is the database and is still opened directly sometimes.
- Rent is per person per week (e.g. $60, $80, $100), billed weekly, fortnightly or monthly; weeks run Monday to Sunday. A week can be paid, partly paid, unpaid, waived (keringanan), or not charged because the renter was away.
- Old debt (tunggakan lama) is tracked separately from current rent and paid in instalments (cicilan); moved-out renters can still owe it.
- Weeks before each renter's go-live date are read-only history imported from the old sheet.
- Daily reminders, a Monday admin digest, a monthly old-debt reminder, and receipts go out over the WhatsApp Cloud API with approved templates.

## Capabilities and Constraints

- Next.js App Router on Vercel; Google Sheets as the database; WhatsApp Cloud API; Claude reads transfer screenshots.
- The whole website is in Indonesian (default) and English, with a switch in the header (SPEC §7.4); a renter's WhatsApp messages follow that renter's own language. Money in AUD ($).
- Routes: landing page `/` (one button per section); Rumah Sabilillah under `/sb-management`: overview `/sb-management` (admin login or a personal view-only link), a renter's own page `/sb-management/penyewa/<code>` (private link, no login), admin `/sb-management/admin` (Beranda), `/catat` (record payment), `/penyewa` (+ `/baru`, `/[id]`), `/kamar`, `/log`, `/pengaturan`; old `/penyewa/…` and `/admin/…` URLs redirect (approved templates link to them). Pengingat (admin only; piket, khotbah and reminders, called "Piket & Pengumuman" until 2026-12-28) under `/announcements` (+ `/riwayat`, `/kafaroh`, `/pengaturan`). Public demo with made-up data under `/demo` (SPEC §18). `/login`.
- Terms in use: Penyewa (renter), Kamar (room), Lunas (paid), Belum dibayar (unpaid), Sebagian (partial), Terlambat (late), Tunggakan (arrears), Tunggakan lama (old debt), Cicilan (instalment), Kuitansi (receipt), Pengingat (reminder), Pengurus (committee), Keluar (moved out).

## Brand Commitments

- Name: Rumah Sabilillah. Respectful, religiously appropriate tone (Assalamualaikum wr wb … Alhamdulillahi jazakumullohu khoiro). The footer line "Rumah Sabilillah dibeli dengan infaq jamaah. Jazakumullahu khairan atas amanahnya." expresses the amanah behind the houses.
- No binding visual identity: the redesign may replace the current look entirely (confirmed 2026-11-19).

## Evidence on Hand

- Real renter, room and payment data live in the production Google Sheet; demo data in `.data/demo-db.json` is fictional.
- No logo, photography or brand assets exist beyond the current house icon.

## Product Principles

1. The one number that matters first: paid up to when, and what is owed, readable in one glance on a phone.
2. Plain words for older readers: large type, labels they already use, nothing that needs explaining.
3. Accountability without shame: overdue amounts are clear but never punitive in tone; this is a community amanah, not a collections agency.
4. Every admin action is safe and reversible where possible, and says what it will send to whom.
5. WhatsApp is the front door; the website must make sense to someone who just tapped a link.

## Accessibility & Inclusion

Many renters are older and read on small phones: generous text size, strong contrast, large tap targets, and status that never relies on colour alone.
