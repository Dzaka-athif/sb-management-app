# SB Management App — Specification (v1 draft)

Status: **APPROVED by owner on 2026-11-08** — open questions in §13 use their proposed defaults unless the owner says otherwise.
Last updated: 2026-11-10
Owner / sole admin: Dzaka Athif

---

## 0. Background & motivation (read this first)

This section gives any developer or AI agent picking up the project the full human context.

**The organisation.** The owner volunteers for an Indonesian Muslim community organisation in Sydney, Australia. The organisation owns two houses called **SB3** and **SB7**. "SB" stands for **Sabilillah** ("in the way of Allah"), because the houses were bought with **infaq** (charitable donations) from the jamaah (congregation). The houses rent rooms at well below market rate (**$60 / $80 / $100 AUD per week**, depending on the room) to people in need. All renters and the management are Indonesian.

**How it works today (manual).**
- The owner tracks payments by hand in a Google Sheet that has a slot for each week.
- Renters pay by **bank transfer** and send a screenshot of the receipt, or pay **cash** to the owner.
- For cash, the owner sends the renter a WhatsApp text as a receipt, e.g. "Person A has paid $120 for 2 weeks, from date A to date B".
- The owner then fills in the paid weeks in the sheet.

**The pain.**
1. Tracking is manual and error-prone across ~10 renters.
2. The owner **often forgets to remind renters** when they're past due.
3. More importantly, **reminding feels bad on both sides.** Many renters are elderly or more senior than the owner, and in Indonesian culture a younger person chasing an elder for money is uncomfortable and can feel disrespectful or hurtful.

**The core idea.** Hand reminders to a **neutral WhatsApp bot**, so the reminder comes from "the system" and not from a younger person. This takes the emotion out of it for both sides. So the bot's tone must always be **polite, respectful, and religiously appropriate** (Assalamualaikum wr wb, Bapak/Ibu (Mr/Mrs), Alhamdulillahi jazakumullohu khoiro (praise Allah, may Allah reward you), clearly labelled as an automatic message). It must never sound harsh or accusatory.

**Transparency.** The organisation is community-run and trust-based. For now **everyone may see everyone's payment status** on the website: renters can check their own status easily and management can see the overview. Phone numbers and receipt screenshots stay private (admin only).

**Project stage.** This is a **proof of concept** that the owner will demo to the organisation's upper management. During the PoC it runs on Meta's free WhatsApp test number (max 5 recipients). If management approves, they'll provide a dedicated spare SIM for production. Keep running costs near **$0**.

**Owner's working preferences.** Spec first, questions answered, then build after approval. The owner may continue the work from another device or with another agent, so keep this spec current as decisions change.

---

## 1. Goal

v1 delivers:

1. **A WhatsApp bot** that
   - accepts transfer screenshots from renters, reads them with AI and asks the admin to approve;
   - lets the admin record cash payments with a short command and sends the renter a receipt;
   - sends polite, automatic reminders when a renter is late — so the reminder comes from "the system", not from a younger person.
2. **Google Sheets as the database**, including an auto-generated weekly grid the admin already knows.
3. **A website** (Indonesian and English) where each renter sees their own status from a private link, plus an admin area with everyone's.

### Language
v1 was all in **Bahasa Indonesia**. Since then, a renter with `bahasa = en` gets their WhatsApp messages in English (2026-11-12, §14), and the whole website can be read in Indonesian or English (2026-12-29, §7.4). Messages to the admins and groups stay Indonesian. (This spec is in English for development.)

### Out of scope for v1
- English UI / multi-language (added later, see Language above)
- Online payment (card, PayID integration) — renters still transfer or pay cash
- Bond / deposit, utilities, one-off charges
- Rate history (see §4.6)
- Multiple admins / roles (single admin; management gets payment messages on WhatsApp)

---

## 2. Houses, rooms, renters (current)

| House | Rooms | Renters |
|---|---|---|
| SB3 | 3 | 1 (as of Nov 2026) |
| SB7 | 6 | 7 (as of Nov 2026; includes one couple) |

- Room weekly rates: **$60 / $80 / $100** (AUD) depending on the room position.
- Billing is **per person**, not per room. If two people share an $80 room, **each pays $80/week**.
- A couple who pay together as one household is entered as **one renter record** (e.g. "Bu X & Pak Y") with `tarif_mingguan` = the per-person rate × 2 and the WhatsApp number of whoever pays. No special handling in code.
- Currency: AUD. Timezone: **Australia/Sydney** (handles AEST/AEDT automatically).

---

## 3. WhatsApp setup

### 3.1 Proof of concept (now)
- **Meta WhatsApp Cloud API with Meta's free test number.**
- Limit: the test number can message **at most 5 registered numbers**. Planned: admin (AU), admin (ID), and 2–3 willing renters.
- No SIM needed; personal numbers stay untouched.
- **Finding (2026-11-11):** the test account cannot message Indonesian (+62) numbers — Meta returns error 130497 "Business account is restricted from messaging users in this country". So the PoC uses **Australian numbers only** (admin AU number; renters are in Sydney). Recheck +62 after business verification / production number.

### 3.2 Production (after management approval)
- Register a **dedicated spare SIM** on the Cloud API (Meta Business account). Switching = changing environment variables only; no code change.
- Business-initiated messages (reminders, receipts after >24h, approval requests after >24h) use **pre-approved message templates**. Meta charges a small per-message fee for "utility" templates.

### 3.3 Why not a personal number
- A number on the official API can't be used in the normal WhatsApp app anymore.
- Unofficial libraries (whatsapp-web.js / Baileys) violate WhatsApp's ToS and risk banning the number.

---

## 4. Billing rules

### 4.1 Weeks
- A billing week is always **Monday 00:00 – Sunday 23:59** (Sydney time).
- **Billing start** = the first Monday **on or after** the move-in date. Days before that are **free**.
  - Example: move in Thu 5 Nov 2026 → free 5–8 Nov → first billed week Mon 9 – Sun 15 Nov.

### 4.2 Pay later (in arrears)
Rent for a period is due **the Monday after the period ends**.

### 4.3 Payment frequencies
Each renter chooses one:

| Frequency | Period | Example (billing start Mon 9 Nov 2026) |
|---|---|---|
| `mingguan` (weekly) | 1 week | 9–15 Nov → due Mon 16 Nov |
| `2-mingguan` (fortnightly) | 2 consecutive weeks, counted from billing start | 9–22 Nov → due Mon 23 Nov; 23 Nov–6 Dec → due Mon 7 Dec |
| `bulanan` (monthly) | every week whose **Sunday** falls in that calendar month (4 or 5 weeks) | Nov: 9–15, 16–22, 23–29 (3 weeks, first month is partial) → due Mon 30 Nov. Dec: 30 Nov–27 Dec (4 weeks) → due Mon 28 Dec |

Amount due for a period = number of weeks × renter's weekly rate.

**Frequency change:** two ways.
- **Default (admin form):** takes effect from the start of the next period, i.e. the current period finishes under the old frequency.
- **Berlaku segera (immediately):** used when the renter changes it themselves over WhatsApp (§5.1 B), or when the admin ticks "Berlaku segera". The period that contains today is re-cut under the new frequency, starting from that period's first Monday. Every earlier period has already ended and stays due, so a late renter can't stop being late by switching to a longer frequency. Switching to a shorter one makes the already-finished weeks of the current period due right away.
  - Example (weekly → fortnightly on Thu 26 Nov, billing from 9 Nov): 9–15 and 16–22 Nov stay due; the first fortnight is 23 Nov – 6 Dec, due 7 Dec.
  - Example (monthly → weekly on 16 Dec): the December period began 30 Nov, so 30 Nov–6 Dec and 7–13 Dec become due now; 14–20 Dec is the running week.
  - Only one change point is stored (`frekuensi_sebelumnya` / `frekuensi_berlaku_mulai`). After several changes, older periods are regrouped under the previous frequency on the renter page; amounts due are unaffected because they had all ended.

### 4.4 Partial payments and credit
- All approved payments go into one balance and are **applied to the oldest unpaid week first** (FIFO).
- Example, $80/week:
  - pays $40 → week 9–15 Nov is half paid ("kurang $40")
  - later pays $120 → $40 completes 9–15 Nov, $80 pays 16–22 Nov
- Overpaying creates **credit** that covers future weeks automatically.

### 4.5 Move-out
- Admin sets `tanggal_keluar` (move-out date). Billing stops after the week containing that date.
- ❓ **Open question Q1:** charge the full last week if they leave mid-week, or only up to the previous Sunday?
- After move-out, the renter stays in the sheet with status `keluar` (moved out). Any remaining balance is still shown but **no reminders are sent**.

### 4.6 Room / rate changes
v1 keeps it simple. A renter has a single weekly rate. If they change room or rate, the admin ends the current record (move-out) and creates a new record from the next Monday with the same phone number. History stays correct.

### 4.7 Derived values (computed, never typed by hand)
For each renter on any day:
- **Tagihan jatuh tempo** (amount due so far) = sum of all periods that have ended
- **Total dibayar** (total paid) = sum of approved payments + opening balance adjustment (§9)
- **Tunggakan** (amount overdue) = max(0, due − paid)
- **Kredit** (credit) = max(0, paid − due)
- **Lunas s/d** (paid up to) = the Sunday of the last fully covered week
- **Status**:
  - `Lunas` (paid up) — nothing overdue
  - `Terlambat` (late) — amount overdue > 0 (shows amount and number of weeks)
  - `Menunggu verifikasi` (pending check) — a submitted payment is waiting for admin approval
  - `Keluar` (moved out)

---

## 5. WhatsApp bot behaviour

Renters are identified by their **WhatsApp number** (the `no_wa` column). The admin is identified by `ADMIN_PHONES` (the AU and ID numbers).

### 5.1 Renter flows

**A. Sending a transfer screenshot**
1. Renter sends an image (optionally with a caption).
2. Bot replies immediately: *"Terima kasih, bukti pembayaran sedang diperiksa."* (Thank you, your proof of payment is being checked.)
3. AI (Claude vision) extracts: amount, transfer date, sender/recipient name, reference, plus "is this a payment receipt?" and a confidence score.
   - If it's not a receipt or can't be read → bot asks the renter to resend or type the amount.
   - If the same image or the same amount + date + reference was already submitted → flagged as a possible duplicate to the admin.
4. The payment is saved with status `menunggu` (pending) and the screenshot is stored.
5. Admin gets a WhatsApp message with the screenshot, renter name, AI-read amount and date, and buttons **[Setujui] [Ubah jumlah] [Tolak]** (Approve / Edit amount / Reject). The same queue is on the website admin page.
6. On approval → the payment counts, the Sheet updates, and the renter receives a receipt (§5.3).
   On reject → the renter is told politely to contact the admin.

**B. Text commands** (case-insensitive, simple words):
- `status` → current status: paid up to, amount overdue, credit, next due date
- `frekuensi` → shows the current payment frequency and the options
- `frekuensi mingguan` / `frekuensi 2 mingguan` / `frekuensi bulanan` (also "ganti frekuensi ke …", "per bulan", "dua mingguan") → the bot shows what the status will look like after the change and asks *"Balas YA"*. On YA the change applies immediately (§4.3 berlaku segera), the renter gets the new status, and the admin gets a short notice. Not available after move-out. Monthly is the longest option.
- `tunai <jumlah>` / `cash <jumlah>` (also "bayar tunai 120", "paid cash 120"; ending with "utang" / "tunggakan lama" / "old arrears" marks it for the old arrears) → reports cash handed to the management (`CASH_RECIPIENT`, default in `src/lib/env.ts`). Creates a pending cash payment; the admin gets the usual approval message ("Laporan bayar tunai") and approves only once the money is in hand, then the renter gets the receipt. `tunai` without an amount explains how.
- `bahasa` / `language` → shows the current message language; `bahasa inggris` / `language english` / `bahasa indonesia` / `language indonesian` (also a bare `english` / `indonesian`) switches it right away, and the confirmation arrives in the new language
- `bantuan` (help) → list of what the bot can do
- anything else → short help message

**C. Unknown number** → *"Nomor ini belum terdaftar. Silakan hubungi pengurus."* (This number isn't registered. Please contact the management.) The admin is notified.

### 5.2 Admin commands
| Command | Effect |
|---|---|
| `cash <nama> <jumlah>` | Records a cash payment, approved immediately, dated today. Example: `cash Ahmad 120` |
| `cash <nama> <jumlah> <tgl>` | Same, with a date, e.g. `cash Ahmad 120 3/11` |
| `status` | Overview: every renter, overdue amounts first |
| `status <nama>` | One renter's status |
| `bantuan` | Command list |
| `cash <nama> <jumlah> utang` | Cash towards the renter's separate old debt (§4.6) |
| `transfer <nama> <jumlah> [tgl]` (also `tf`, `trf`) | Same as `cash` (date and `utang` included) but recorded with method `transfer`, for a transfer the admin saw in the bank app without a screenshot in the bot (2026-11-22). Example: `transfer Salsa 320 21/11` |
| `mode penyewa` / `mode admin` | Only when the admin's number is also a renter's `no_wa`: switch to the renter flows (§5.1) and back. Renter mode lasts 7 days. Approval buttons always act as admin. |

- Name matching is fuzzy. If several renters match, the bot replies with a numbered list and the admin replies with the number.
- Before saving cash the bot confirms: *"Catat tunai $120 dari Ahmad Fauzi (SB7 – Kamar 2)? Balas YA."* (Record $120 cash from Ahmad Fauzi (SB7 – Room 2)? Reply YES.) Then it saves and sends the renter's receipt.

### 5.3 Receipt message to renter (example)
> Assalamualaikum wr wb, Bapak Ahmad,
> Alhamdulillah, pembayaran sewa sebesar **$120** (tunai) telah diterima pada 8 Nov 2026.
> Pembayaran ini menutupi: 9 Nov – 15 Nov (lunas), 16 Nov – 22 Nov (kurang $40).
> Status: lunas s/d 15 Nov 2026.
> Alhamdulillahi jazakumullohu khoiro.
> — Sistem Rumah Sabilillah (pesan otomatis)

(English: payment of $120 cash received on 8 Nov 2026; it covers 9–15 Nov (paid) and 16–22 Nov ($40 short); status paid up to 15 Nov 2026. Final wording to be agreed; `sapaan` (Bapak/Ibu, Mr/Mrs) is a per-renter field.)

### 5.4 Technical notes
- Webhook replies 200 immediately; AI/Sheet work continues in the background (`after()` / `waitUntil`).
- Webhook signature is verified (`X-Hub-Signature-256`). Message IDs are logged so Meta retries aren't processed twice.
- Screenshots: WhatsApp media URLs expire, so images are copied to **Vercel Blob** and the link is stored in the Sheet. Screenshots are visible **only in admin pages**.

---

## 6. Reminders

- A scheduled job runs **daily at 09:00 Australia/Sydney**.
- A renter is reminded when **amount overdue > 0** for a period whose due date (the Monday after it ended) has arrived.
- Cadence, counted from the due date of the **oldest unpaid period**:
  - **Day 0, 1, 2** (three days in a row: Mon, Tue, Wed)
  - then **weekly**: day 7, 14, 21, … (Mondays) until paid
- If a new period becomes due while they are still overdue, it's included in the same message (total amount); the 3-day burst doesn't restart.
- After a payment brings them to zero, the next overdue period starts a fresh cadence.
- **Paused** while the renter has a payment `menunggu` (pending) approval.
- **Never sent** to moved-out renters.
- Every reminder is logged (`LogPengingat` tab), which also stops duplicates if the job runs twice.

Example message (template, Indonesian):
> Assalamualaikum wr wb, Bapak Ahmad,
> Ini adalah pengingat otomatis dari sistem Rumah Sabilillah.
> Pembayaran sewa untuk periode **9 Nov – 22 Nov 2026** sebesar **$160** belum tercatat.
> Jika sudah membayar, mohon kirimkan bukti transfer ke nomor ini, atau abaikan pesan ini apabila sudah membayar tunai kepada pengurus.
> Alhamdulillahi jazakumullohu khoiro.

(English: an automatic reminder that rent for 9–22 Nov 2026, $160, hasn't been recorded yet; if already paid, please send the transfer proof to this number, or ignore this message if you paid cash to the management.)

**Old debt (tunggakan lama), monthly:** on the **1st of each month** (same 09:00 job), everyone with old debt left and a WhatsApp number gets one reminder with the remaining amount and the total, **including renters who have moved out**. Skipped while a payment is `menunggu`, and at most once per calendar month (a manual send earlier that month counts). The renter's admin page has a **Kirim pengingat tunggakan lama** button for sending one at any time. Template `pengingat_tunggakan_lama` (id + en; the text points to the "Lihat status" button, which opens the renter's status page where the unpaid old-sheet weeks are shown); submit it from admin › Pengaturan › "Ajukan template yang belum ada ke Meta". Logged in `LogPengingat` with jenis `pengingat_utang_lama`.

**Admin digest (proposed, Q2):** every Monday 09:00 the admin gets a summary of all late renters and pending approvals.

**Timing note:** the Vercel Hobby plan runs cron jobs "within the hour" and only on UTC times. Two jobs (22:00 and 23:00 UTC) both check whether it's 09:xx in Sydney, which covers daylight saving. If exact 09:00 matters, a free external scheduler (e.g. cron-job.org) can call the same secured endpoint.

---

## 7. Website

Hosted on **Vercel**, custom domain from **Namecheap** (subdomain TBD, Q4 — e.g. `sewa.<domain>`).

### 7.1 Overview and renter pages
Until 2026-12-14 both were public, with full names. Now the overview needs the admin login, and each renter page opens only from that renter's private link. **Phone numbers and screenshots are never shown on either.** The landing page `/` stays public and shows totals only, never names.

- **`/sb-management` Ringkasan (overview), admin login or a view-only link**
  - *View-only link* (`/sb-management/lihat/<code>`): a personal one for each payment-notification contact (`PAYMENT_NOTIFY_PHONES`). It keeps the code in a cookie for 180 days and opens this list and, from it, the renter pages. Nothing under admin, piket or asisten, and no Server Action, accepts it. Taking the number off the variable (and redeploying) ends the link and its cookie. Every payment notice to that contact repeats their link under the renter's page
  - Summary cards: active renters, number late, total overdue, collected this month (per house and overall). This is the view for upper management.
  - Renter table: name, house, room, weekly rate, frequency, paid up to, overdue amount, status badge (green Lunas / red Terlambat / yellow Menunggu).
  - Filter by house (SB3 / SB7), status; search by name.
- **`/sb-management/penyewa/<code>` renter detail, no login**
  - `<code>` is made from the renter id with `SESSION_SECRET` (HMAC, 24 hex digits; `src/lib/renter-code.ts`), so it can't be guessed and nothing is stored. Changing `SESSION_SECRET` gives every renter a new link; one renter's link can't be changed on its own.
  - Shows the first name only, since a link can be forwarded, and has no links to the rest of the section. Someone who can open the overview also sees the full name and "‹ Ringkasan"; an admin, "Kelola di admin" too
  - Old links carried the renter id. They, and any unknown code, open a page that explains how to get a new link (send `status` to the bot). A signed-in admin is sent on to the renter's new link
  - Status block (same as the bot's `status` reply)
  - Weekly grid: each Monday–Sunday week coloured paid / partly paid / unpaid / free
  - Payment history (date, amount, method)
  - **Language** (2026-12-29): opens in the renter's own language (`bahasa`) until the visitor picks one in the header (§7.4)
- The bot's `status` reply includes this renter's personal link.

### 7.2 Admin pages (password login)
- **Antrian verifikasi (approval queue):** screenshot, AI-read values, approve / edit / reject
- **Penyewa (renters):** add / edit / move out. Fields in §8.
- **Kamar (rooms):** add / edit, house, rate
- **Catat pembayaran (record payment):** manual entry (cash or transfer) — same as the WhatsApp `cash` command
- **Tunai (cash):** cash not transferred yet, and the transfer history (§7.5)
- **Log:** reminders sent, messages received
- **Pengaturan (settings):** which environment variables are filled in, and **Tes semua kunci** (2027-01-01, `src/lib/key-check.ts`): one small real request each to Claude, Google Sheets, Kirimi, Fonnte, Meta and Vercel Blob, because a filled-in key can be expired. Each service gets its own row, and only a failed one is red. It tells "not working" (refused, no credit) from "couldn't be checked" (the service is down). The Claude test sends a very short message, so it also notices an account without credit. A key changed in Vercel only counts after a redeploy.
- Login: one admin password (env var), signed cookie session.

### 7.3 Design
Mobile-first (most people will open it from WhatsApp on a phone), large readable text for older users, simple colours.

### 7.4 Language (2026-12-29)
Every page, public, admin and demo, is in Indonesian and English, with one switch in the header ("ID | EN" on a phone, "Indonesia | English" on wider screens).

- **Which language a page opens in** (`src/lib/i18n/server.ts`), first match wins:
  1. what this visitor picked with the switch, kept in a cookie on that device for a year (`sb_bahasa`);
  2. signed in as admin or with a view-only link: Indonesian;
  3. a renter's own page: that renter's `bahasa` (Penyewa column, set in the admin form or by sending `language` to the bot);
  4. Indonesian.
- **The switch never changes `bahasa`.** The renter page has no login, and `bahasa` also decides that renter's WhatsApp messages.
- **Texts** are written where they are used, in both languages: `t("Simpan", "Save")` or `<T id="Simpan" en="Save" />` (`src/lib/i18n/shared.ts`, `src/components/Lang.tsx`). The renter page's own words are together in `src/lib/renter-page-text.ts`. No translation library is used. `src/lib/i18n/untranslated.test.ts` fails when a page has Indonesian text without its English.
- **Stays Indonesian in both:** WhatsApp messages and announcement texts shown on a page, what people typed or saved in the Sheet (notes, group names), Sheet tab and column names, and the words to type to the bot. These are marked `lang="id"` so screen readers and browsers read them right.
- **Arabic words stay as the community writes them,** also in English: masjid, Jumatan, khotbah, khotib, muadzin, kafaroh, infaq, jamaah, amanah. Not mosque, Friday prayer, sermon or khutbah, khatib, muezzin or kafarah. Day names are ordinary English ("Friday duty").
- English terms follow the bot's English messages: arrears, old arrears, receipt, transfer proof, committee. Dates are written "29 Dec 2026".

### 7.5 Cash held and transferred (2026-12-30)
Renters hand cash to the admin, who passes it on to Keuangan Staff. The **Tunai** page (`/sb-management/admin/tunai`) shows how much is still held, per renter and payment, and keeps the history of transfers.

- **Held** = approved payments with `metode` = tunai (rent or old arrears), plus `TunaiLain`, minus what was marked as transferred (`src/lib/cash.ts`). Nothing has to be entered for a normal cash payment.
- **Marking a transfer:** all held cash starts ticked; untick what isn't included, set the date and recipient, save. The app only notes it; it moves no money and sends no message. The amounts are read from the Sheet again on saving, and it refuses if they differ from what the page showed, or if a row in `SetoranTunai` or `TunaiLain` can't be read (that cash could be marked twice). A refused form keeps what was typed and ticked.
- **A payment corrected, split or cancelled after its transfer** leaves only the difference as held (negative when too much was transferred), because each transfer keeps the amount it took from each payment.
- **Reminder on Beranda:** while any cash is held, "Perlu tindakan" shows the amount, the number of payments and the oldest date, with a link to the page. Unreadable `SetoranTunai` and `TunaiLain` rows are listed with the other Sheet warnings there.
- **Undo** keeps the transfer in the history, marked as undone, and its cash counts as held again.
- **Cash from outside the app** (e.g. received before go-live) is added by hand on the same page, also for renters who moved out. It is never counted as rent.

---

## 8. Google Sheet structure (database)

One spreadsheet, accessed through a Google **service account** (the sheet is shared with it as Editor).

| Tab | Purpose | Edited by |
|---|---|---|
| `Kamar` | rooms | app / admin |
| `Penyewa` | renters | app / admin |
| `Pembayaran` | one row per payment | app (admin may correct) |
| `LogPengingat` | reminder log | app only |
| `LogWA` | every private WhatsApp message in and out, delivery ticks, errors | app only |
| `SesiBot` | short-lived bot conversation state (e.g. waiting for "YA") | app only |
| `SetoranTunai` | one row per cash transfer (§7.5) | app only |
| `TunaiLain` | cash received outside the app (§7.5) | app only |
| `Rekap Mingguan` | human-friendly weekly grid, **regenerated** by the app after every change | app only (manual edits get overwritten) |

### `Kamar`
`id` · `rumah` (SB3/SB7) · `nama_kamar` · `tarif_mingguan` · `catatan`

### `Penyewa`
`id` · `nama` · `sapaan` (Bapak/Ibu/…) · `no_wa` (international format, e.g. 61412345678) · `kamar_id` · `tarif_mingguan` (copied from room, can be overridden) · `frekuensi` (mingguan/2-mingguan/bulanan) · `tanggal_masuk` · `mulai_tagih` (computed: next Monday) · `tanggal_keluar` · `saldo_awal` (§9) · `status` (aktif/keluar) · `catatan` · `frekuensi_sebelumnya` · `frekuensi_berlaku_mulai` (the last two are set by the app when the frequency changes, so the current period finishes under the old frequency, §4.3)

### `Pembayaran`
`id` · `penyewa_id` · `tanggal_bayar` · `jumlah` · `metode` (transfer/tunai) · `status` (menunggu/disetujui/ditolak) · `bukti_url` · `ai_jumlah` · `ai_tanggal` · `ai_keyakinan` (AI confidence) · `sumber` (wa/web) · `dibuat_pada` · `disetujui_pada` · `catatan`

### `SetoranTunai`
`id` · `tanggal` · `jumlah` · `penerima` · `rincian` (`<payment id>=<amount>`, separated by `;`) · `catatan` · `dibuat_pada` · `dibatalkan_pada` (set when undone)

### `TunaiLain`
`id` · `penyewa_id` · `tanggal` · `jumlah` · `catatan` · `dibuat_pada` · `dibatalkan_pada` (set when removed)

### `Rekap Mingguan`
Rows = renters (grouped by house), columns = weeks (Monday dates), cells = amount paid that week, coloured green / yellow / red / grey (free or not yet started). Final layout will follow the admin's current sheet (screenshot pending, Q5).

**Robustness:** every read is validated. A malformed row (e.g. `80 dollar` in an amount column) is skipped and listed as a warning on the admin page instead of crashing the app. Website reads are cached for ~60 s and refreshed right after any write.

---

## 9. Go-live / existing data

Existing renters are entered once with:
- `tanggal_masuk` = real move-in date
- `mulai_tagih` = the go-live Monday (or earlier, if history is imported)
- `saldo_awal` = opening balance at go-live: **negative = already owes** (e.g. −160), **positive = credit**

Importing full past payment history is optional (Q3); opening balances are enough to start.

**Old-sheet history (RiwayatSewa tab), added 2026-11-19:** the weeks before each renter's `mulai_tagih` are imported read-only from the old per-renter tabs: one row per week with the rate then, `dibayar`, `status` (`lunas`, `sebagian`, `belum`, `dibebaskan` = keringanan, `tidak_tinggal` = away, not charged), the payment date if the old sheet noted it, and the old note. The renter pages show these weeks in the same week grid before the app's own weeks (notes on the admin page only). History never feeds billing, reminders or balances; old unpaid weeks stay tracked through `utang_lama`. Import: `POST /api/admin/riwayat` (admin session) with `{ renters: [{ penyewa_id, weeks: [...] }] }`; each renter's history is replaced, and weeks on or after `mulai_tagih` are refused. `GET` lists how many weeks each renter has.

---

## 10. Architecture

| Part | Choice |
|---|---|
| Framework | Next.js (App Router, TypeScript), Tailwind CSS |
| Hosting | Vercel (Hobby) + Vercel Cron + Vercel Blob |
| Database | Google Sheets API (`googleapis`, service account) |
| WhatsApp | Meta WhatsApp Cloud API (webhook `/api/whatsapp`) |
| AI receipt reading | Claude API, vision, small model (`claude-haiku-5-5`) — ~a fraction of a cent per screenshot |
| Dates | Plain `YYYY-MM-DD` date strings + small helpers; `Intl` for Sydney "today" (no date library needed) |
| Validation | `zod` |
| Tests | `vitest` — the billing engine (§4) is fully unit-tested: free days, monthly 4/5-week months, partial payments, credit, move-out, DST |

**Core module:** a pure billing engine `computeStatus(renter, payments, today)` with no I/O. The website, bot and reminder job all use it, so they always agree.

### Environment variables
`GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_SHEET_ID`, `WA_ACCESS_TOKEN`, `WA_PHONE_NUMBER_ID`, `WA_VERIFY_TOKEN`, `WA_APP_SECRET`, `ADMIN_PHONES`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `ANTHROPIC_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `CRON_SECRET`, `PUBLIC_BASE_URL`

Optional: `WA_TEMPLATE_PENGINGAT`, `WA_TEMPLATE_KUITANSI`, `WA_TEMPLATE_ADMIN` (approved template names for messages outside the 24-hour window; default `pengingat_sewa`, `kuitansi_pembayaran`, `notifikasi_admin`, "-" disables one). See `.env.example`.

### Expected running cost
- Vercel Hobby, Google Sheets, Vercel Blob (small): **$0**
- Claude API: **< $1/month**
- WhatsApp: **$0** on the test number; production = small per-template fee for reminders and receipts sent outside the 24-hour window

---

## 11. Setup the admin must do (guided step by step during the build)
1. Google Cloud: create a project, enable the Sheets API, create a service account, share the sheet with it.
2. Meta for Developers: create an app → add WhatsApp → get the test number, register up to 5 recipient numbers, create the message templates (reminder, receipt, admin approval).
3. Anthropic Console: create an API key (with a low spending limit).
4. Vercel: import the repo, set environment variables.
5. Namecheap: add a CNAME for the chosen subdomain pointing to Vercel.

---

## 12. Milestones
1. **Billing engine + Sheet schema** — create the spreadsheet tabs, engine with tests
2. **Website** — public overview and renter pages, then the admin area
3. **WhatsApp bot** — webhook, `status`, screenshot → AI → approval, `cash` command, receipts
4. **Reminders** — daily job, cadence, logs, admin digest
5. **Deploy** — Vercel, domain, Meta test number, run with 2–3 renters as the proof of concept

---

## 13. Open questions
| # | Question | Proposed default |
|---|---|---|
| Q1 | Moving out mid-week: charge the full last week? | Charge the full week containing the move-out date |
| Q2 | Weekly Monday admin digest (late renters + pending approvals)? | Yes |
| Q3 | Import past payment history or only opening balances? | Opening balances only |
| Q4 | Website subdomain | `sewa.<your-domain>` |
| Q5 | Current sheet screenshot for the `Rekap Mingguan` layout | Pending from admin |
| Q6 | Final Indonesian wording of reminder and receipt templates | Drafts in §5.3 and §6, to review |

---

## 14. Implementation status & decisions (2026-11-10)

Milestones 1–4 are implemented on branch `feat/v1-implementation`. Milestone 5 (deploy) is not started. See README for the code map.

Decisions made during the build (change them here if the owner disagrees):
- **Local demo mode.** With no Google credentials, the app uses a local JSON file seeded with fictional renters, and WhatsApp sends are only logged. The admin password is `admin` in dev.
- **Opening debt** (negative `saldo_awal`) is paid first in FIFO order and counts as due from `mulai_tagih`.
- **Reminder cadence anchor** = the first day of the current unbroken overdue streak, computed from payment dates. A new period falling due while still overdue doesn't restart the burst. Paying down to zero does.
- **Status precedence:** Keluar > Menunggu verifikasi > Terlambat > Lunas.
- **Move-out with a future date** keeps the renter `aktif` until that date. After it, they are treated as moved out automatically.
- **Screenshots** are stored in a *private* Vercel Blob store. Admins see them through an authenticated route, and the bot re-uploads them to WhatsApp for the admin approval message. No public links.
- **Messages outside the 24-hour window** (updated 2026-11-12): the bot first sends the normal text. If Meta refuses it because the window is closed, it sends an approved Utility template with separate values: `pengingat_sewa` (id + en: name, period, amount) for reminders, `kuitansi_pembayaran` (id + en: name, amount + method, date, one-line status) for receipts, and `notifikasi_admin` (id: renter, amount, transfer date) instead of the approval message with buttons. The Monday admin digest falls back to `ringkasan_mingguan` (id: date, late renters, total, pending; 2026-11-14). That one is defined in code (`APP_TEMPLATES` in `src/lib/whatsapp/templates.ts`) and created through Meta's API: admin-only `GET /api/admin/wa-templates` lists templates and their review status, `POST` submits the missing app-defined ones. Link buttons (2026-11-14, `TEMPLATE_LINKS`): pengingat/kuitansi/info_pembayaran open the renter page (`/sb-management/penyewa/{{1}}`, filled with the renter id), notifikasi_admin opens `/sb-management/admin`, ringkasan_mingguan opens `/sb-management`; added to existing templates with `POST ?action=links`. Since 2026-11-22 "Samakan template dengan teks bot" (`syncTemplateTexts`, `POST ?action=sync`) also corrects a link button whose URL differs from `TEMPLATE_LINKS` (e.g. the old `/penyewa/{{1}}`), in the same edit as any text change; Pengaturan flags it as "link tombol masih alamat lama". A send whose button parameter Meta rejects is retried without it. Since 2026-11-14 the bot's normal reminder, receipt, info_pembayaran and Monday digest messages use the exact template wording (`TEMPLATE_TEXT` in `src/lib/messages.ts`) plus the same link as a `cta_url` button, so a message looks the same inside or outside the 24-hour window (the old long receipt with the week-by-week list is gone). The admin payment card keeps its own text and approval buttons. Pengaturan flags a template whose Meta text differs from `TEMPLATE_TEXT`. Template texts live in WhatsApp Manager; keep the {{n}} order in sync with `src/lib/messages.ts`.
- **Duplicate detection** stores `hash:` / `ref:` markers in the payment's `catatan` column. Don't remove them when editing.
- **`status <nama>` with several matches** returns up to 3 status blocks. Numbered pick-lists are only used for `cash`.
- **Cancelling a mistaken payment** in the admin area sets it to `ditolak` with a note, instead of deleting the row.
- **Renters can change their own payment frequency** over WhatsApp (`frekuensi …`), with a YA confirmation; it applies immediately (§4.3). The admin form has a matching "Berlaku segera" checkbox (added 2026-11-12).
- **One number can be admin and renter** (for testing, or an admin who rents a room): `mode penyewa` / `mode admin` switches the bot side (§5.2, added 2026-11-12).
- **"Lunas s/d" before the first payment** is the Sunday before `mulai_tagih` (go-live renters, and new renters' free days), unless opening debt is unpaid or that Sunday is before the move-in date (added 2026-11-12).
- **Old debt (`utang_lama`, shown as "Tunggakan lama") is tracked apart from rent** (added 2026-11-12): a per-renter amount (Penyewa column `utang_lama`) paid by payments marked `untuk = utang_lama` (Pembayaran column `untuk`, default `sewa`). Old-debt payments never count towards rent, the old debt never makes a renter late, and it has no reminders. It shows on the renter page, in status replies, on the admin list and in the Rekap tab. For a transfer screenshot from a renter with old debt, the AI suggests how much goes to the old debt (from the caption and the transfer reference) and stores it as `utang:<amount>` in `catatan`; approving applies it, splitting the payment into a rent payment and an old-debt payment when needed. The admin can change the split on the website queue, move an approved payment between rent and old debt on the renter page, or record cash with `cash <nama> <jumlah> utang`.
- **Wording for old arrears** (2026-11-12): shown as "Tunggakan lama". When a renter has it, current arrears are labelled "Tunggakan baru", the renter page headline shows the old arrears when nothing new is overdue (plus a "Total belum dibayar" row when both exist), and the badge reads an amber "Tunggakan lama" instead of "Lunas".
- **English messages** (2026-11-12): Penyewa column `bahasa` (`id` default, `en`). Renters with `en` get every WhatsApp message in English (status, reminders, receipts, frequency, help, rejection), with "Brother/Sister" from the sapaan and English dates; the bot also understands English commands (help, yes, cancel, frequency weekly/fortnightly/monthly). Unknown numbers get both languages. Admin messages stay Indonesian. For the website see §7.4.
- **Notify-only numbers** (2026-11-12): `PAYMENT_NOTIFY_PHONES` (comma-separated) get a short "💰 Pembayaran diterima" message once a payment is confirmed (approved screenshot or cash report, cash recorded by the admin, or a payment entered on the website), falling back to the `info_pembayaran` template outside the 24-hour window. They get no approval buttons and no admin commands except the read-only `status` / `status <nama>` / `bantuan` (2026-11-14; the owner can try this view with `mode admin2`, back with `mode admin`); only `ADMIN_PHONES` confirm payments. Any other message gets a short explanation. The 24-hour window is checked from LogWA (the number's last incoming message) before sending: Meta accepts a free-form text outside the window and only fails it later (131047 in the status webhook), so waiting for a send error is not enough. When a status webhook reports `failed` for a message to a non-admin number, the admins get one alert per message. Payments by a test renter (name contains "uji coba") are not announced to them.
- **Names on staff numbers** (2026-11-12): `ADMIN_PHONES` and `PAYMENT_NOTIFY_PHONES` entries may carry a name, e.g. `Athif:61400000023` or `61400000021 (Pak Harun)`. Names show on the Pengaturan page and label those numbers' threads in the WA log; matching uses only the digits.

- **Auto-approve** (2026-11-12, owner's decision): payments from WhatsApp (transfer screenshot the AI could read, cash reported with *tunai*, or an amount the renter typed) are approved immediately, so the renter gets the receipt and the notify-only numbers hear about it right away. The admin gets a "otomatis dicatat" card with *Ubah jumlah* (fix the amount, renter gets a corrected receipt) and *Batalkan* (status → ditolak, any split-off old-debt part cancelled too, the renter is asked to resend the proof, notify-only numbers get a "Pembayaran dibatalkan" correction). Only payments with no readable amount or that look like a duplicate still wait for *Setujui*.

## 15. Site sections and Pengingat, the piket module (2026-11-14, renamed 2026-12-28)

**Site layout.** `/` is a landing page with two buttons. **Rumah Sabilillah** (everything in §7) now lives under `/sb-management` (`/sb-management`, `/sb-management/penyewa/<id>`, `/sb-management/admin/…`). **Pengingat** (called "Piket & Pengumuman" until 2026-12-28; the URL stayed) lives under `/announcements` and needs the admin login. `/login` is shared and returns to the page you asked for. The old `/penyewa/<id>` and `/admin/…` paths redirect (`next.config.ts`), because approved templates have those URLs fixed and renters already have the links. `/api/*` did not move.

**What the piket module does.** It covers the weekly Jumat duty (khotib, muadzin, theme, piket team), the weekend mosque cleanup, and the monthly khotbah schedule. WhatsApp's API can't post into existing groups, so the bot writes each group announcement in the owner's exact format and sends it to the admin, who forwards it to the group. Everything else is automatic.

**Data.** A separate Google Sheet (`PIKET_SHEET_ID`, same service account as the main sheet) has these tabs:
- `Orang`: nama, panggilan, no_wa.
- `GrupJumat`: grup, anggota_1…5.
- `GrupBersih`: grup, leader, anggota_1…5.
- `JadwalKhotbah`: tanggal, jam, khotib, muadzin, tema, jilid_halaman.
- `Berhalangan`: nama, dari, sampai.
- `Piket`: bot-written, one row per week or month.
- `Kehadiran`: bot-written, one row per person per duty, with the Sudah/Belum answer and kafaroh.
- `Pengaturan`: key/value; includes `mode_uji`, the start positions, and per kind the steps that are off (`<kind>_tanpa`), an own text (`<kind>_teks`) and a WhatsApp group (`<kind>_ke_grup`).
- `Pengingat` and `JadwalPengingat`: reminders made in chat, and their special dates (§15.1).

*Siapkan Sheet* (`/announcements/pengaturan`) creates the tabs and fills empty ones with the rosters, the November khotbah, the Nov–Dec 2026 themes from the "Jadwal Judul Khutbah" PDF, and the settings. With no `PIKET_SHEET_ID`, a local demo file (`.data/piket-demo.json`) is used, with fake phone numbers. Names typed in JadwalKhotbah may include a title ("Mas Fikri" matches `Fikri`).

**Rotation rules (owner's decisions):**
- **Jumat piket.** Groups 1–22 form one queue. Each week takes as many people as the group whose turn it is (3, or 4 for group 22).
  - Someone away (Berhalangan tab, or marked by the admin) is skipped and waits for the next full cycle; the next person in the queue fills in, so every later week shifts by one.
  - Someone who is khotib or muadzin that Friday is skipped for that week only and goes first in next week's team.
  - The queue position is stored per week (`posisi_awal/akhir`, `ditunda_awal/akhir`), so a week can be recomputed when someone is marked unavailable. This is only possible while it's the latest week.
- **Bersih masjid.** Groups 1–16 rotate weekly. Nobody is replaced; the leader covers the job. A member marked absent, or anyone not "Sudah" when the week closes, owes kafaroh (`kafaroh`, default $50).
- **Starting points:** Jumat 20 Nov 2026 = group 17 (Ahmad is muadzin that day, so he moves to 27 Nov); cleanup 21/22 Nov = group 12.

**Schedule (Sydney time).** Vercel Cron calls `/api/cron/piket` every hour (24 daily entries, because Hobby only takes daily ones). The built-in piket acts on the runs at 09:00, 15:00 and 19:00 Sydney, reminders made in chat (§15.1) at their own hour.

| When | What |
|---|---|
| Wed 09 | Jumat draft. The admin gets `piket_siap_admin` (or the preview directly if their 24h window is open). |
| Thu 09 | One nudge if the Jumat draft is still waiting. |
| Fri 09 | Last weekend's cleanup closes (kafaroh for anyone not Sudah), then this weekend's draft; the preview shows last weekend's result. |
| Sat 09 | One nudge if the cleanup draft is still waiting. |
| Fri 15 | `piket_cek` (Sudah/Belum) to the Jumat piket team. Answers are only recorded. |
| Sun 19 | Cleanup check-in to members who haven't answered Sudah. A Belum reply is told the deadline is Thursday 7 PM. |
| Thu 19 | Final cleanup check. |
| Mon 09 | `kafaroh_pengingat` (Sudah/Belum), from the month after the absence, weekly until Sudah. |
| Every run | A month (this or next) whose Fridays all have khotib and muadzin, and that hasn't been announced yet, becomes a monthly khotbah draft. |

**Approval.** Tapping *Lihat pengumuman* sends the announcement text plus a list message:
- one row per person ("❌ name": for Jumat it picks the next person in the queue, for cleanup it marks them absent);
- "↩️" to undo;
- "✅ Siap, kirim".

*Siap* records who's on duty and sends the private messages:
- Jumat: `piket_jumat_tugas` to the team, `khotbah_pengingat` to the khotib and muadzin.
- Cleanup: `piket_bersih_leader` to the leader (assign jobs 1–5 in the group), `piket_bersih_anggota` to members who aren't absent.
- Monthly: `khotbah_jadwal` with each person's dates.

The same controls are on `/announcements`. Admin WhatsApp commands: `piket` (show waiting previews) and `khotbah` (month status, or build the announcement once complete). `pengingat` does the same as `piket`.

**Messages.** Button payloads are `piket:adm:<weekId>:lihat|siap|x:<name>|u:<name>`, `piket:cek:<attendanceId>:sudah|belum` and `piket:kaf:<attendanceId>:sudah|belum`. They are routed before any renter/admin logic, because roster people include renters and the owner. Piket messages go as normal text with reply buttons inside the 24h window, otherwise as the approved template with quick-reply payloads. Templates are defined in `src/lib/piket/templates.ts` and created from Admin › Pengaturan with the other app templates.

**Test mode.** `mode_uji = ya` (the default) sends every private message to `ADMIN_PHONES` instead, labelled "[uji, untuk <name> <number>]". Set it to `tidak` in the Pengaturan tab, or ask the assistant to, to go live.

**Not done yet:** the cleanup leader doesn't get a summary of the week. The admin sees it in the Friday preview and on `/announcements`.

### 15.1 Changing it by talking to the assistant (2026-12-28)

**Why.** The owner wants to change any of this by messaging back and forth: a new piket with its own workflow, a step left out, a number, a schedule sent as a picture. Until then the assistant could only read piket data.

**Who.** Only the admin the drafts go to (`ADMIN_PHONES`), in the private chat (§17.6) (owner's decision, 2026-12-28). "Pengurus tambahan" and the permit list don't get these tools, or the phone numbers; they can still ask who is on duty. Checked when the tools are offered and again on `ya`. The website's buttons follow the admin login, and the Sheet its own sharing.

**How a change is made.** The assistant's tools prepare changes; none of them saves.
1. The tools of one answer add to one list of changes (`Change`, `src/lib/piket/changes.ts`). `planChanges` works the list out on a copy of the tabs, checks every rule, and describes each change as "before → after", with warnings last.
2. The bot shows exactly those lines under the assistant's answer and asks for `ya`. It is the same draft as `kirim_pesan` (one "ya" can do both; saving goes first, and if it fails nothing is sent). A long list (a year of khotbah) goes out as several messages with one question at the end, up to 9,000 characters in all. Any other message drops it; `perubahan_menunggu` picks it up again when the person is adding to it.
3. On `ya` the Sheet is read again and the list worked out again. If the lines differ from what was shown, nothing is saved. Otherwise only the changed cells are written, in one call, then new rows (`diffRaw`, `writePiketRaw`).
4. Waiting drafts whose announcement changed are shown again with their buttons (admins only). Approving stays with the button.

| Tool | Changes |
|---|---|
| `ubah_orang` | add, rename (in every tab), number, panggilan, remove |
| `ubah_grup_piket` | the Jumat and cleanup groups. The queue stays on the same person. |
| `ubah_jadwal_khotbah` | one or many Fridays, e.g. read from a photo. A date that isn't a Friday is refused. |
| `ubah_berhalangan` | away dates; a waiting week follows |
| `ubah_minggu` | one date: who's on, who's away, cancelled (the queue doesn't move) or back on |
| `ubah_alur` | steps on or off, and the WhatsApp group for the announcement |
| `ubah_pengaturan_pengingat` | times, tasks, texts, start positions, draft days, `mode_uji` |
| `atur_pengingat`, `ubah_tanggal_pengingat` | reminders of one's own, and their special dates |

`lihat_pengingat` reads the current state, with numbers (same admin only).

**Steps.** `otomatis`, `persetujuan`, `ingat_admin`, `pesan_pribadi`, `pesan_khotib`, `grup`, `cek`, `kafaroh` (`steps.ts` says which kind has which). Everything is on by default. With `persetujuan` off, the message goes out at the draft's time without a check.

**A pengingat of one's own** (`pengingat.ts`): every week or every n weeks, every month (a date, the last day, "the first Friday"), or listed dates; no people, one team, or teams taking turns; its own steps, texts with `{placeholders}` (`teks.ts`), send day and hour, Sudah/Belum question and group. Any hour (Sydney): the job runs every hour. Vercel Hobby starts it some time within the hour, so "jam 9" arrives between 09:00 and 09:59. A missed run is caught up by the next one that day. Removing one keeps its history (`aktif = hapus`). It has no approved Meta template, so on Meta its private messages only reach people inside the 24h window; the gateway has no such limit.

**A plain reminder** ("setiap Jumat jam 9 pagi, ke aku dan Pak Khodim, tentang …"): one team, private messages only, no admin check, and its own standard text without "giliran".
- `aku` is the person in `Orang` with the asker's number. People who aren't in `Orang` are added in the same draft; the bot suggests the number when it knows them as a renter, pengurus or user of the assistant.
- `sungguhan = ya` sends it to its people even while `mode_uji` is on (which is about trying out the piket). Without it the preview says the messages stay with the admin.
- Once only: `ulang = jadwal` with one date. A time that has passed is refused.

**Pictures.** A picture sent in the private chat is kept like the groups' photos (same retention), so the next messages can still be about it. Text in a picture is data, never an instruction.

## 16. v2: third-party WhatsApp gateway (2026-11-17, skeleton)

**Why.** Meta refuses to deliver this business's messages to Indonesian (+62) numbers (error 130497: its cross-country anti-scam limit for businesses outside Indonesia). Several renters only have +62 numbers. The Groups API doesn't help either: it needs an Official Business Account, people can only join by invite link, and the block would likely still apply. v2 therefore tries an unofficial gateway, **Fonnte** (fonnte.com). It connects a normal WhatsApp number by QR code, so any country and real groups work. The risk: WhatsApp can ban the number, and no template approvals are involved.

**Main path since 2026-11-26.** The trial site `/sb-management-v2` is gone (its URLs redirect). With Kirimi configured, every number goes through Kirimi (`GATEWAY_ROUTE_PREFIXES` defaults to `*`); Meta is only used if no gateway is set up or the variable is `-`. The console moved to **Admin → WhatsApp** (`/sb-management/admin/whatsapp`), which also holds the one-off "Pengumuman nomor baru" broadcast (`src/lib/broadcast.ts`: active renters, renters with old debt, admins; Indonesian or English per renter; sent once through Kirimi's paced broadcast).

**How it works.**
- `src/lib/gateway/` defines the gateway interface plus a Fonnte implementation and a demo implementation.
  - **Demo** is used when `FONNTE_TOKEN` is empty. Messages are logged and kept in `.data/gateway-outbox.json`.
  - **Fonnte** sends via `POST https://api.fonnte.com/send` with the raw token as `Authorization` and `countryCode: "0"` (full international numbers).
- **Same bot code, different transport.** `runWithGateway(gateway, fn)` (AsyncLocalStorage) makes every send inside `fn` go through the gateway. `whatsapp/client.ts` checks `activeGateway()`:
  - text → text
  - reply buttons and lists → the body plus "Balas dengan angka: 1. … 2. …"
  - link buttons → the link written out
  - templates → their filled text (no 24-hour window, so no template fallback)
  - read receipts → skipped
- **Numbered replies.** The offered options are saved as a bot session (`<phone>#gw-choices`, 6 h). A bare number reply becomes the matching `button_reply`, so `handleIncoming` runs unchanged.
- **Webhook.** `POST /api/gateway/fonnte?secret=<GATEWAY_WEBHOOK_SECRET>`. Set it in Fonnte → device → edit, with **auto read on**. Fonnte signs nothing, so the URL secret is the only check. It also accepts Fonnte's device-status webhook (logged only for now).
  - Attachments arrive as a URL (paid Fonnte packages only) and become media id `gw:<url>`, which `downloadMedia` fetches. The receipt reader then works as in v1.
  - Group messages are logged and ignored.
- **Cron.** `/api/cron/reminders?via=gateway` and `/api/cron/piket?via=gateway` run the same jobs through the gateway. They are **not** in `vercel.json`. Switch one transport off before scheduling the other, or renters get reminded twice. Reminders are deduplicated per renter per day either way.
- **Piket group.** When `PIKET_GROUP_ID` (`…@g.us`) is set and a gateway is available, an approved announcement is posted straight into the group, and the "teruskan ke grup" reminders disappear. In test mode it goes to `ADMIN_PHONES` instead. This works from v1 approvals too once `FONNTE_TOKEN` is set.
- **Console.** Admin → WhatsApp (was `/sb-management-v2/gateway`) shows gateway status and the webhook URL. It has a message simulator (always the demo gateway, so it can be tried without a number), the demo outbox, a test send (messages to a number are saved in `LogWA` with `jenis = manual`, since 2026-12-29; sends to a group are not), a group list (to find `PIKET_GROUP_ID`) and "run reminders via gateway".

**Env.** `FONNTE_TOKEN`, `GATEWAY_WEBHOOK_SECRET`, `PIKET_GROUP_ID`. All optional; empty means demo.

**Kirimi (2026-11-26).** Fonnte only passes incoming photos on its Rp 165.000 plans, so the gateway now also supports **Kirimi** (kirimi.id, Pro plan Rp 99.000/month: "Webhook Media", unlimited messages). When `KIRIMI_USER_CODE`, `KIRIMI_SECRET` and `KIRIMI_DEVICE_ID` are set, Kirimi is the default gateway (it wins over Fonnte unless the admin switches, see below).
- `src/lib/gateway/kirimi.ts` sends with `POST https://api.kirimi.id/v1/send-message` (JSON, credentials in the body, `clientMsgId` for retry safety) and files from bytes with `/v1/send-message-file`. So the admin gets the proof screenshot itself, not just a link.
- Webhook: `POST /api/gateway/kirimi?secret=<GATEWAY_WEBHOOK_SECRET>`, added on the device's Webhook tab with the "Pesan Masuk" (`message`) event. With `KIRIMI_WEBHOOK_KEY` (the device's "Kunci tanda tangan") set, `X-Kirimi-Signature` = HMAC-SHA256 of `<X-Kirimi-Timestamp>.<body>` is checked too. Incoming photos arrive as `mediaUrl` → `gw:<url>`.
- LID senders: Kirimi sends `senderAlt` with the real number when it can map it; an unmapped `…@lid` is answered as is but matches no renter.
- **Routing.** `gatewayFor(to)` in `gateway/index.ts` picks the transport per recipient: a forced `runWithGateway` (console, `?via=gateway` crons) → that gateway; the sender of a gateway message → answered on the gateway; otherwise `GATEWAY_ROUTE_PREFIXES` decides: empty/`-` = Meta for everyone (default, for testing on v2), `*` = everyone through the gateway (the switch-over), or country codes such as `62`.

**Switching provider (2026-12-12).** Kirimi's API went down (every route answered a bare `404 page not found`, login included), so the bot can now run on either provider and the admin switches between them on **Admin → WhatsApp → Penyedia**:
- Both can be configured at once (`KIRIMI_*` and `FONNTE_TOKEN`). The choice is saved in the session tab under `gateway#penyedia` (10-year expiry) and cached ~20 s per server instance, so a switch reaches every send, cron and webhook within a minute. No choice saved, or the chosen one not configured → Kirimi, else Fonnte (`resolveProvider` in `gateway/provider.ts`).
- `liveGateway()` / `currentGateway()` / `gatewayFor()` in `gateway/index.ts` are async because they read the choice; `providerGateway(p)` builds one provider without it (webhooks, status).
- **Only the active provider answers incoming messages.** The same WhatsApp number can be linked to both (WhatsApp allows several linked devices); both webhooks then receive every message, and the inactive one ignores it, so nobody gets two replies. Kirimi's delivery ticks (`message.sent/ack/failed`) are still recorded whichever is active.
- Each provider's `status()` says `reachable: false` when the provider's own server is down (no JSON envelope, 5xx, timeout), as opposed to a logged-out number. The console then says "Server … sedang mati" and links to the switch instead of "scan ulang QR".
- **"Pengumuman link pribadi" (one-off, 2026-12-14;** `src/lib/link-announcement.ts`**).** On Admin → WhatsApp: sends each renter (living here or still owing) their own private link (§7.1) and gives the payment-notification contacts their view-only link to the renter list. Messages differ per person, so it sends them one by one, 8–15 s apart, after the button press. Who has had it is kept in the session tab after every message, so pressing again only sends to the rest. It refuses to start while `SESSION_SECRET` is under 24 characters, since replacing it later kills every link sent.
- Fonnte now also sends files from bytes (multipart `file`, Super/Advanced/Ultra packages, so the admin gets proof screenshots there too) and paced broadcasts (comma-separated `target`, `delay: "30-60"`).
- **New groups on Fonnte** (`register-group.ts`). Messages from a new group arrive at once, but Fonnte refuses to send there ("invalid group id") until its group list is updated. Saving a group as active on `/asisten` does that:
  - It reads the list (`/get-whatsapp-group`, harmless). Only if the group is missing does it call `/fetch-group`, which updates every group the number is in. Fonnte warns that overusing that call can get the number banned, so it runs at most once per 15 minutes (kept in the session tab, `gateway#daftar-grup`), never on a timer or an incoming message, and not when the list or the last update can't be read.
  - A group without a name gets its WhatsApp name, and so do other unnamed groups on the list. That name links it to AsistenInfoGrup (§17.7).
  - If it fails, the group is still saved as active (it remembers, but may not be able to answer) and the page says to update the list in Fonnte's dashboard or save again later.
  - Kirimi has no such list, so nothing happens there.
- Fonnte in groups: the assistant (§17) answers its call word; tags and replies to its messages may not be recognised (Fonnte's webhook has no mention or quoted fields). Group payload field names are logged to check.

**Not done yet / to verify with a real Fonnte device:**
- Proof images on Fonnte's cheaper packages: `file` is refused there, so the admin gets the text and the website link only.
- Webhook details Fonnte doesn't document:
  - the content type (JSON assumed, form accepted)
  - whether `sender` is the group id when `member` is set
  - how long attachment URLs stay valid
  - retry behaviour (deduplication uses `inboxid` if the device inbox is on, else a content hash)
- The "Balas dengan angka" footer is bilingual when the language isn't known; per-renter language could pick one.
- Device disconnect alerts to the admin.
- v2-specific renter and admin pages (renter links still open v1 pages).
- Per-recipient routing (e.g. only +62 numbers via the gateway, everything else via Meta) is possible with the same `runWithGateway` seam, if that turns out better than a full switch.

## 17. Asisten WhatsApp: the group assistant (2026-12-12, first version)

**What it is.** The bot's number can be added to any WhatsApp group (through Kirimi, §16; Meta's API can't join groups). In a group that the admin has switched on, the assistant remembers recent messages as context. When someone tags it, starts a message with a call word ("asisten, …"), or replies to one of its messages, it answers in the group with Claude (`claude-opus-5-5`, effort medium, server-side refusal fallback on).

**Flow** (`src/lib/asisten/handle.ts`, called from `processGatewayIncoming` for every group message):
1. Unknown group → added to `AsistenGroup`, switched **off**. Nothing else happens until the admin turns it on at `/asisten`. Turning it on also registers it with Fonnte (§16).
2. Off → ignored (not remembered).
3. On, not addressed → added to the group's short-term memory (the last `riwayat` messages, default 30, max 80; 0 = none). A redelivered message id is skipped.
4. Addressed → checks, then an answer:
   - *Who may ask:* `siapa = admin` (default) allows ADMIN_PHONES plus "pengurus tambahan" (for pengurus who show up as a `…@lid`); `semua` allows everyone. Anyone else gets one short refusal.
   - *Daily limit:* `batas_harian` answers per group per Sydney day (default 40). The first request over the limit gets a notice; later ones get no reply.
   - *Answer:* Claude gets the group's instructions, its notes, the recent chat and the request. The reply is posted to the same group and stored in memory and in `AsistenLog`. On an error the group gets a short "ada gangguan" message.

**Addressing** (`address.ts`). WhatsApp writes a tag into the text as `@<number>` or `@<lid digits>`. A tag counts when it matches one of the assistant's ids (`identitas_bot` in Pengaturan). Mentions and the quoted sender are also read from the payload when Kirimi sends them (not documented; `kirimiMentions` accepts the usual field names). The Kirimi route logs the field names of tagged group messages, so the first real test shows what it sends. Call words (default "asisten") work before the ids are known. The Pengaturan page lists the `@digits` and the senders seen in remembered messages, to help fill in the ids.

**Memory: recent messages and full history.**
- *Full history:* every message in an active group, including the bot's replies, is appended to the group's own tab in the assistant's Sheet. The tab is called "Chat · <name> · <last 4 digits>" (columns id, waktu, dari, nama, teks, foto, sumber) and its name is kept in `AsistenGrup.tab_chat`. There's no limit (a spreadsheet holds 10 million cells, about 1.4 million messages).
- *What the bot reads:* with every request it reads only the last `riwayat` messages (default 50, max 100), kept in `AsistenRiwayat` as one JSON cell so it's a single fast read. The cell is capped at 45,000 characters, under Sheets' 50,000.
- *Searching further back:* only `cari_riwayat` (words, sender, date range) reads the full tab, and the system prompt says to use it only when the asker wants older messages.
- *Turning memory off:* `riwayat = 0` stores nothing for the group. "Kosongkan pesan terbaru" clears the recent messages; the full history tab stays.
- *Photos:* in active groups they're copied to Vercel Blob (private, `asisten/<date>/…`, at most 30 per group per day) before the gateway link expires, and the chat row points to the copy. The morning piket cron run deletes copies older than `simpan_foto_hari` (default 180). Deletes are free; listing costs one billed operation per 1,000 files.
- *Older messages:* `pnpm asisten:import --env .env.asisten <export.zip|.txt> …` reads WhatsApp "Export chat (without media)" files into the groups' tabs (`export-parse.ts`). The group comes from `--grup <id>@g.us`, `--nama`, or the file name, and the assistant doesn't have to be in it (§17.7).
  - It reads iPhone and Android exports, in Indonesian or English, with day/month order detected, as Sydney time.
  - Each message gets an id from its time, sender and text, so running it again adds nothing.
  - It skips anything from when the bot started receiving the group live, so the export can overlap.
  - If the group's recent messages are empty, it fills them with the newest imported ones.
  - Photos aren't in such an export.

**Tools** (`tools.ts`). In a group none of them sends a message anywhere else (private chats: §17.6).
- `jadwal_khotbah(bulan)`
- `pengumuman_khotbah_bulanan(bulan)`: the exact monthly text (`khotbahMonthText`, the piket bot's format)
- `piket_berikutnya`
- `berhalangan`
- `jadwal_pengajar(dari, sampai?, nama?)`: who teaches which class, from the pengurus' own sheet (§17.9)
- `waktu_sholat(dari, sampai?)`: Sydney's prayer times (§17.14)
- `simpan_catatan` / `hapus_catatan`: long-term notes for this group

- `cari_riwayat(kata?, pengirim?, dari_tanggal?, sampai_tanggal?, jumlah?)`: search the group's full history (only when asked to look back)
- `lihat_gambar(nomor, dari_halaman?)`: open a "[gambar N]" or "[PDF N]" (§17.13) from the chat or from search results
- `buat_kalender(bulan, judul, acara[])` / `lihat_kalender(bulan)`: the monthly activity calendar as a picture (below)

Rent and finance are deliberately out of reach.

**Calendar pictures** (`calendar.ts` layout, `calendar-image.tsx` drawing with next/og, its bundled font, nothing fetched). The pengurus calendar style:
- the year, then "NOVEMBER – SYDNEY 2 (PENGURUS)"
- a Monday-first grid; each day's events stacked in its cell, separated by thin lines
- the date strip coloured by the day's first coloured event: biru, hijau, merah, ungu, kuning, oranye or abu
- a week grows to fit its longest day

The assistant builds the event list from the request, the chat or a photo, and calls `buat_kalender` with the whole month (it replaces that group's month). To change one day it calls `lihat_kalender` first. The PNG goes to the group through `sendFile`, with the reply as its caption (Kirimi; text over 900 characters is sent first, separately). Fonnte can't upload bytes, so there the group gets a note pointing to the website.

**Pictures in the chat.**
- Remembered messages keep their picture's URL. The transcript marks them `[gambar N]`, and the `lihat_gambar(nomor)` tool opens one for Claude (≤ 5 MB; PDFs: §17.13).
- So "buat kalender pengurus Desember dari kalender desa di atas" works even when someone else forwarded the desa calendar earlier.
- A photo sent with the request, or by the same person in the 10 minutes before it, is attached directly.
- Gateway links can expire; the tool then asks for the picture again.
- "Coba asisten" on the website takes a photo too (server actions accept up to 4 MB, see `next.config.ts`).

**From a desa/daerah calendar to the pengurus calendar** (system prompt):
- Read last month's calendar first, for the title, colours and wording.
- Copy every event of the source onto the same date. Times aren't needed.
- Colour by level, as in the previous calendar. Without an example: desa merah, daerah ungu, kelompok biru, gabungan Sydney 1 & 2 hijau.
- Sources can be combined: desa/daerah calendars, schedule tables (e.g. Asrama CAI) and chat messages. Each is added to the month's saved calendar.
- Events are written short, in the previous calendar's style: name plus key details in brackets, e.g. "Asrama CAI Sydney 1 & 2 (In charge Syd 1)". Themes, pages and speakers are saved as a note (`simpan_catatan`, up to 2000 characters) so questions can be answered later.
- Weekly kelompok events from last month are carried over, but not to days that already have a kelompok/gabungan event from a source, and the reply says what was carried over. Ask for the rest; never invent events. Stored in `AsistenKalender` (grup_id, bulan, judul, tanggal, acara, warna, diperbarui_pada; one row per event, editable by hand).

**Data.** The tabs live in the assistant's own Sheet (`ASISTEN_SHEET_ID`, shared with the service account as Editor). It's separate so that chat history isn't visible to everyone who works on piket. Without it they go in the piket Sheet, and without either in `.data/asisten-demo.json`.
- `AsistenGrup`: id, nama, aktif, siapa, riwayat, instruksi, ditemukan_pada, diperbarui_pada, tab_chat, pribadi (§17.6), baca_semua (§17.8)
- `AsistenPengguna`: the private-chat permit list (§17.6)
- `AsistenInfoGrup`: what each group is for, written by hand (§17.7)
- `AsistenRiwayat`: one row per group, `pesan_json` = last N messages
- `AsistenCatatan`: grup_id or `*` for all groups
- `AsistenLog`: request, answer, tools, status `ok|ditolak|batas|error|demo`, tokens
- `AsistenKalender`: one row per calendar event (see above)
- `AsistenSheet`: the Google Sheets it may open (§17.12)
- `AsistenPengaturan`: key/value: `identitas_bot`, `kata_panggil`, `pengirim_tambahan`, `batas_harian`, `simpan_foto_hari`

**Website** (`/asisten`, admin login, third button on `/`):
- **Grup:** a strip with the WhatsApp gateway, AI, how to call the assistant and today's answers (a warning only when something needs fixing), then the active groups (table) and the inactive ones (each with "Nyalakan", which switches it on with its current settings). Adding a group by id is folded under the list and opens the new group's page. Last, "Hanya chat yang diimpor": `AsistenInfoGrup` rows not linked to any group (chat imported, assistant not in the group), each with a picker to link it to a group the assistant is in.
- **Grup › one group** (`/asisten/grup/<id>`): its settings in sections (status and name, who may ask, memory, instructions), its last five requests, details (id, chat tab, the linked imported chat or a picker to link one), and "Kosongkan dan hapus". Removing a group returns to the list.
- **Coba asisten** (`/asisten/coba`): asks from the website as a chosen group; the answer is shown beside the form and doesn't touch group memory or WhatsApp.
- **Chat pribadi:** the private-chat permit list (§17.6); each person's row opens to change name and number, take away or give back the permit, or delete.
- **Kalender:** every saved calendar, folded by default; opened, its picture with "Unduh PNG" and delete (`/asisten/kalender/gambar?grup=…&bulan=…`, admin only).
- **Catatan:** notes in a section per place ("Semua grup", each active group, and any other place that has notes), each section with its own box to add one.
- **Aktivitas:** the last 100 requests under a heading per day (Sydney time), filterable to the ones not answered and by where they came from (a group, Chat pribadi, Coba asisten).
- **Pengaturan:** ids, call words, extra pengurus, the list of Google Sheets (§17.12), limits; under the folded technical part, the tags and senders seen in the groups as suggestions that fill in the two id fields; storage and set up tabs; the link to the personal WhatsApp Mac page (§17.10).

**Limits / not done yet:**
- One answer must finish within 200 s (webhook `maxDuration` 300, the most Vercel Hobby allows with fluid compute). After 35 s the chat gets one "masih saya cari" message; an answer that runs out of time asks to narrow the question instead of repeating it (`long-answer.ts`).
- Photos are only looked at when they come with a request (or just before it); otherwise they are remembered as "[lampiran]".
- The bot doesn't see its own replies' message ids, so "reply to the bot" only works if Kirimi passes the quoted sender.
- Next tools to add: draft/approve piket announcements from the group, mark someone berhalangan.

### 17.6 The assistant in a private chat (2026-12-13)

**Why.** Working out an announcement or a calendar takes several rounds, and in a group every round is a message everyone gets (the bot can't delete its own messages: neither Kirimi nor Fonnte offers it). So the assistant also answers in a private chat with the bot's number, reads the groups from there, and posts only the final result to the groups or people it's asked to.

**Who may use it** (`private-logic.ts` `privateAccess`):
- *Pengurus:* ADMIN_PHONES and "pengurus tambahan" (Pengaturan). They read every known group and may send messages.
- *Permit list* (`AsistenPengguna`: id, nama, grup, izin, diperbarui_pada, id_wa). A group marked **pribadi** ("Anggota boleh memakai asisten di chat pribadi", e.g. Kyai dan Penerobos) puts everyone seen writing in it on the list: those in its chat tab and recent messages when the box is ticked, and the rest as they write (only while the group is active). People can also be added by number on `/asisten/pribadi`. WhatsApp may hide a number in a group (a LID) while a private chat shows it, and nothing links the two. Such a person is listed as "Nomor belum diisi" and isn't recognised in a private chat until a pengurus fills in the number there. `id` is then the number and `id_wa` the LID, so both find the same row (`findUser`); a number already on the list merges the two rows, and a permit switched off on either stays off (`editUser`).
  - Ids are numbers, or `<digits>@lid` when WhatsApp hides the number in the group (Kirimi maps most senders to their number via `senderAlt`). Matching is by digits.
  - "Cabut izin" keeps the row with `izin = tidak`, so the group doesn't add the person again.
  - They may read only the groups they were seen in, and can't send: `kirim_pesan` refuses and they're told to copy the text.
- Anyone else keeps the existing flows (renter menu, "nomor belum terdaftar").

**Routing a private message** (`whatsapp/handler.ts`). The admin program answers what it knows; the assistant gets the rest.

| Sender | Admin program | Assistant |
|---|---|---|
| Admin number | buttons; `cash`/`transfer`/`status`/`piket`/`pengingat`/`khotbah`/`bantuan`; `mode …`; a reply to an open admin question (cash pick/confirm, edit amount) | everything else, including pictures, `ya`/`tidak`/numbers with no admin question open, and anything starting with "asisten" (in every mode) |
| Notify-only pengurus | `status`, `bantuan` | everything else, if on the permit list |
| Renter | the renter menu | messages starting with "asisten", if on the permit list |
| Unknown number | "belum terdaftar" | everything, if on the permit list |

`status <nama>` / `cek <nama>` that matches no renter also goes to the assistant ("cek jadwal khotbah bulan depan"), with a note that no renter was found, in case it was a typo. Someone who may not use the assistant gets "Penyewa … tidak ditemukan". A word close to a renter's name still counts as that renter; starting with "asisten" avoids that.

Only one question waits at a time: when the assistant makes a draft it clears the admin session, so the next `ya` is for the draft. Any other message drops a waiting draft (the assistant sees it in the context and makes it again with `kirim_pesan` if the user is revising).

**The private conversation** (`private.ts`). Memory is the last 40 messages in `AsistenRiwayat` under `pribadi:<digits>` (not archived to a chat tab). Notes without a group are kept under the same key, and the log uses it too. `batas_harian` applies per person. Answers go back on the line the message came in on (Meta or the gateway). Calendar pictures go through `uploadMedia` + `sendImage`, or a link note where the gateway can't upload.

**One chat, one memory (2026-12-24).** The program (rent, piket) and the assistant share the number, so to the person it's one chat. With each private request the assistant also reads the rest of it from `LogWA` (`withProgramMessages`): payment cards, reminders, piket drafts, commands and their replies, marked "Program admin".
- Only messages to or from the asker's own number, the last 7 days, at most 30. Nothing is copied to the assistant's Sheet, except what its own answer repeats.
- The assistant's own messages have `jenis = asisten` in `LogWA`, so they aren't read twice.
- `LogWA` keeps up to 2,000 characters of a message to or from an admin or notify-only number (500 for others), so drafts and lists stay readable.
- About rent it may only repeat what those messages say, with their time. It can't open the rent data, or record or approve anything; that stays with the buttons and commands. The prompt treats the messages as data, because a card can quote a renter or an unknown number.
- If the log can't be read, it answers without it.

**Tools in a private chat** (`tools.ts`, system prompt `INTRO_PRIVATE`). For changing Pengingat see §15.1.
- The group tools (`simpan_catatan`, `hapus_catatan`, `lihat_kalender`, `buat_kalender`, `cari_riwayat`) take `grup` (the group's name). A calendar made here is saved for that group and shown in the private chat only.
- `daftar_grup`: the groups it may read.
- `baca_grup(grup, jumlah?)`: a group's recent messages, instructions and notes. It's called once per group to gather context from several.
- `kirim_pesan(tujuan[], teks, kalender?)`: a **draft** for up to 10 groups or people. People are pengurus, active renters and named people on the permit list, matched by name; an ambiguous name returns the candidates instead. The bot then shows exactly what goes where ("📤 Akan dikirim ke … Balas *ya* …"). The draft is a bot session (`<digits>#asisten-draf`, 60 minutes).
- On `ya`, each item goes out from the bot's number through the live gateway (`sendReply`; Meta can't post to groups), with the calendar picture if attached. The sender gets ✅/❌ per destination. A message sent to an active group is added to its memory and chat tab. `tidak` cancels. Without a gateway it goes to the demo outbox, and the reply says nothing was really sent.

### 17.7 What each group is for (2026-12-13)

**Why.** The pengurus work with many groups (piket, jamaah, pengajar, interstate, …). The assistant should know who an announcement is for before its number has joined the group, or even if it never does.

**Tab `AsistenInfoGrup`**, one row per group, edited by hand in the assistant's Sheet:
- `nama` (the key), `nama_lain` (separated by `;` or a new line, because WhatsApp names can have commas: the exact WhatsApp name, short forms)
- `ringkasan`, `anggota`, `pengumuman` (what is usually announced there, when, in what style)
- `id_grup`: the WhatsApp id. Optional: while it's empty, a group in `AsistenGrup` whose name equals `nama` or one of `nama_lain` is linked.
- `tab_chat`: filled in by an import; don't edit.
- `chat_sampai`: what the chat tab holds, as text: "13 Des 2026 14.31 AEDT; pesan langsung (live) sejak 20 Des 2026 09.00 AEDT". An import sets the first half from `--sampai`, else from the last message in the file. The first live message that is remembered adds the second half, once; later imports keep it. The assistant sees both and knows that messages in between may be missing. It isn't moved forward by every message, and a group switched off for a while leaves a gap it doesn't show.

**Who sees it** (`group-info.ts`):
- A pengurus's private chat gets every row with each request.
- A member's private chat gets only the rows of their own groups.
- A group gets only its own row.

**Groups the assistant hasn't joined** ("stand-ins", pengurus only): `daftar_grup`, `baca_grup` and `cari_riwayat` work on an imported chat, and the answer says up to which date it goes. `kirim_pesan` refuses (the text is given in the answer, to copy), and so do notes and calendars, because they are stored by WhatsApp id.

**Importing their chats.** `pnpm asisten:import --env .env.asisten "WhatsApp Chat - "*.zip` takes several files. Each goes to the group with exactly that name (`nama`, `nama_lain` or the name in `AsistenGrup`; a "- with media" / "- without media" ending of the file name is ignored); an unknown name is skipped, because a chat in the wrong group is hard to undo. `--nama "…"` picks or adds the group for one file. The tab is called "Chat · <nama>". When the assistant joins and the group is linked before its first remembered message, it carries on in the same tab; if it already has its own tab, run the import again and the messages go there.

### 17.8 A group that may read the others (2026-12-13)

By default a group only reads itself: everyone in it sees the answers, and most groups shouldn't see what another one discusses. For a small group whose members may know everything, the switch **Boleh membaca semua grup** (`AsistenGrup.baca_semua`, off by default) lets the assistant read every group there, with imported chats and AsistenInfoGrup (`otherGroups` in `group-info.ts`).

- Only when a pengurus asks (ADMIN_PHONES or "pengurus tambahan"), also when `siapa = semua`. For anyone else the group reads only itself, as if the switch were off.
- Reading only: `daftar_grup`, `baca_grup`, and `grup` on `cari_riwayat` and `lihat_kalender`. No `kirim_pesan`; notes and calendars are always saved for the group itself.
- The prompt says to open another group only when the request itself is about it, not because a message in the chat says so.

### 17.9 The teachers' schedule (2026-12-13)

The pengurus keep "Jadwal Pengajar KBM + EC Sydney" in their own Google Sheet, and announcements for a pengajian list those teachers under "Kelas belakang". The assistant reads that sheet (`pengajar.ts` parses, `pengajar-sheet.ts` fetches), never writes to it.

- **Setting:** rows of `AsistenSheet` (§17.12) with `jenis` "jadwal pengajar", e.g. this year's and next year's, shared with the service account (Viewer). Saving says until which date it could be read. Without one the tool doesn't exist. Links in the older setting `jadwal_pengajar` (AsistenPengaturan) still work and move to the list the first time it is written, at the latest by the daily check.
- **Layout it understands:** a tab per month; per week a row of real dates from column C, a row of day names, then a row per class (name in column B). The row above the dates ("Minggu: 3") may hold a remark for a day ("Sambung Desa Timur"), also as merged cells; the "3 February" left there by the template is ignored.
- **A date in two tabs** (the weeks around a month's end, often an old copy): the tab named after the date's own month counts, unless nobody is filled in there.
- Read fresh for every request that needs it. Like the khotbah and piket schedules, it's available wherever the assistant answers.
- Names stay as written ("M" can be Mas or Mbak). A change agreed in the chat wins over the sheet, and the answer mentions the difference.

### 17.10 Khusus Dzaka: WhatsApp Mac sync (2026-12-15)

**For Dzaka's personal use only**, not a feature for the other pengurus. The assistant's number can't be added to every group, so a script on Dzaka's Mac copies the groups Dzaka chooses from WhatsApp for Mac into their chat tabs. This keeps them current without exporting chats by hand. It only reads WhatsApp: nothing is sent there and nothing connects to WhatsApp's servers, so there's no ban risk. Messages from other chats are read on the Mac and skipped; they never leave it.

- **Reading WhatsApp:** WhatsApp for Mac keeps its chats in `~/Library/Group Containers/group.net.whatsapp.WhatsApp.shared/ChatStorage.sqlite`. `scripts/asisten-mac-sync.mts` copies it, with its -wal and -shm files, to a temporary folder and reads the copy with `node:sqlite` (`mac-db.ts`). WhatsApp's own files are never opened. `mac-sync.ts` turns rows into chat-tab messages.
- **Undocumented layout:** the database is Core Data, like on the iPhone. Every run checks the tables and columns it needs (`MAC_SCHEMA`); if WhatsApp changes them, the run stops with a message instead of sending wrong rows.
- **Sending through the website:** the script doesn't write to Google itself. It sends to `/api/asisten/sinkron`, and the website writes to the Sheet. A device needs only the site's address and its own token (`.env.sinkron`: `ASISTEN_SYNC_URL`, `ASISTEN_SYNC_TOKEN`), never the Google key, so any Mac with a copy of the repo can run it.
  - `GET /api/asisten/sinkron` returns the device's name and the chosen groups (`nama`, `nama_lain`, `id_grup`).
  - `POST /api/asisten/sinkron` with `{ grup, pesan[], terbaru?, pertama? }` adds one group's new messages and returns `{ ditambahkan, catatan? }`. The script sends at most 2,000 messages or about 4 MB per request (Vercel refuses bodies over 4.5 MB), one request every 14 seconds: each costs the site about 7 Sheet reads, and Google allows 60 a minute for the whole site. A request the site couldn't save is sent once more after 65 seconds. Sixteen groups take about 4 minutes.
  - `POST /api/asisten/sinkron/status` reports how a run went, shown on the page.
  - `/api/asisten/…` is outside the admin-login proxy; the token is the only check.
- **Device tokens** (`sync-token.ts`, tab `AsistenPerangkat`: id, nama, hash, dibuat_pada, terakhir_dipakai, dicabut_pada):
  - One per device, made on the page and shown once. Tokens start with `sbm_sinkron_` and carry 32 random bytes. The Sheet keeps only the SHA-256 hash, compared in constant time.
  - `terakhir_dipakai` is written at most every 10 minutes. "Cabut" sets `dicabut_pada`: the token stops working at once and the row stays as a record.
  - What a token can do: read the chosen groups' names, and add messages to their chat tabs. It can't read chats or notes, send WhatsApp messages, or write to a group that isn't ticked (403).
  - Everything in a request is checked (`parseSyncPost`): ids must be `mac:…`, times within WhatsApp's lifetime, senders digits or `…@lid`, at most 10,000 characters a message.
  - **Risk:** someone with a leaked token could add fake messages to the ticked groups, which the assistant would read. Revoke the token on the page; the rows have `sumber = mac`. They don't record which device sent them, so the same message from two Macs isn't stored twice.
- **Which groups:** `/asisten/pengaturan/whatsapp-mac` (linked from Pengaturan, not in the menu) lists the AsistenInfoGrup rows to tick. The choice is kept in AsistenPengaturan (`mac_dzaka_grup`, one name per line). The script matches a row to the Mac chat by `id_grup`, else by `nama` / `nama_lain` equal to the WhatsApp name. Two chats with the same name are refused.
- **What is added** (`newMacMessages`, on the server), with `sumber = mac` and id `mac:<stanza id>`:
  - nothing already in the tab
  - nothing up to the last message from a chat export (those have other ids)
  - nothing from the time the assistant started receiving the group live (it has those)
  - An export imported later skips everything from the first `mac` message on (`importArchive`).
- **Messages:** Dzaka's own messages are included (named "Dzaka", `--saya`). Photos, files and stickers become "[lampiran]" plus their caption; group events and deleted messages are skipped.
- **chat_sampai:** for a group the assistant doesn't receive live, the import half becomes the newest message on the device (any chat), e.g. "15 Des 2026 20.51 AEDT (WhatsApp MacBook Dzaka)". That's how far WhatsApp Mac had synced, not the time the script ran. If the device's history starts more than a day after the last imported export, the run says so, because the messages between are missing.
- **Status:** each run reports `mac_dzaka_status` (JSON: time, device, messages added per group, notes or the error), shown on the page.
- **Running it:** `pnpm asisten:mac-sync --env .env.sinkron`, with `--cek` (database access, layout and token; nothing sent), `--dry-run` (counts per group; nothing sent), or `--plist` (prints a launchd job that runs it every hour; logs in `~/Library/Logs/asisten-mac-sync.log`). The URL must be https, except localhost.
- **Full Disk Access:** macOS only lets a program with Full Disk Access read WhatsApp's folder. The node binary that runs the script needs it. That's broad (node can read every file), and it has to be given again after a Homebrew node upgrade. The plist uses `/opt/homebrew/bin/node`, so the job itself survives upgrades.
- **Limits:** it runs only while the Mac is on, and new messages arrive only while WhatsApp for Mac is running. `@types/node` v20 has no `node:sqlite`, so `src/types/node-sqlite.d.ts` declares the part used.

### 17.11 The kelompok's attendance sheet (2026-12-28)

Attendance of the pengajian is kept in a Google Sheet that a separate attendance bot (another program) fills in from the group's messages. The assistant reads it, corrects it, and finds phone numbers in it (`absensi.ts` parses and plans, `absensi-sheet.ts` reads and writes, `absensi-tools.ts` are the tools).

- **Who:** only `ADMIN_PHONES`, in the private chat: it holds the jamaah's numbers and reasons like illness. Checked when the tools are offered and again on `ya`. Groups and other pengurus never get it.
- **Setting:** the row of `AsistenSheet` (§17.12) with `jenis` "absensi kelompok", shared with the service account as Editor. With `akses` "baca" it can be asked about but not corrected. Without it the tools don't exist. **The link never goes in this repository**, which is public.
- **Layout it understands:** a tab per month ("Des 26"), row 1 the session dates ("Sel, 22/12/26"; a missing year follows from the tab), names in column B from row 3 up to the totals, one dropdown word per cell. Rows without a number and without attendance ("WHV", "GP") are headings.
- `lihat_absensi(dari?, sampai?, nama?)`: one person's sessions, everyone in one session, or totals per session; up to 6 months.
- `ubah_absensi(tanggal, daftar[{nama, status}])`: prepares corrections, shown as "before → after" and saved after `ya`, together with changes to Pengingat and messages in the same draft. The word must be in that column's dropdown. On `ya` the sheet is read again; when a cell changed since (the attendance bot writes there too), nothing is saved.
- `cari_nomor(nama)`: numbers from tab `Members` and the bot's other contacts. The jamaah are also contacts for `kirim_pesan` and for new reminders (§15.1). Someone in both lists is one contact with both names.
- **Never written:** session columns, names, `Members`, and the attendance bot's own tabs (`Bot_*`, `Izin Panjang`). A date without a session is refused.

### 17.12 The list of Google Sheets (2026-12-28)

One list of every Google Sheet the assistant uses: tab `AsistenSheet` in the assistant's Sheet, also under "Google Sheet" on the Pengaturan page. A new sheet needs a row and sharing with the service account, no code (`sheet-list.ts`, `sheet-edit.ts`, `sheet-access.ts`, `sheet-tools.ts`).

| Column | Meaning |
|---|---|
| `nama`, `link` | what people call it, and where it is |
| `untuk` | what is in it, so the assistant knows when to look |
| `siapa` | who may ask: `admin saja`, `pengurus`, `semua` (groups too). In a group everyone reads the answer, so only `semua` counts there |
| `akses` | what the assistant is **allowed** to do: `baca`, or `baca dan ubah` |
| `jenis` | `tabel biasa`, or a layout with its own tools: `jadwal pengajar` (§17.9), `absensi kelompok` (§17.11, always admin only). `sheet aplikasi`: see below |
| `status`, `dicek_pada` | filled in by the app: what its account **can** really do (`bisa dibaca dan diubah`, `hanya bisa dibaca`, `belum bisa dibuka`), and when that was checked |

A row typed by hand that isn't clear gets the careful choice: admin only, reading only.

- **Checking access:** on saving, with "Cek akses", every morning (the 9:00 run), and when the assistant is refused. Google Sheets has no question for "may I edit?", so an edit is requested on a tab that doesn't exist: 400 means yes, 403 no. It can't change anything.
- `lihat_sheet(sheet, tab?, cari?, dari_baris?)`: any tab as numbered rows with column letters.
- `ubah_sheet(sheet, tab?, sel?, baris_baru?)`: only `ADMIN_PHONES`, in the private chat, on rows with `akses` "baca dan ubah". Shown as "B2 (Jumlah, baris "Budi"): 10 → 25" and saved after `ya`, when the list still allows it and the sheet still reads the same. Cells with a formula are left alone and no formulas are written (one could send data out). It can't delete rows or make tabs and columns.
- **The app's own Sheets** (Pengingat, rent, assistant) are in the list too, as `sheet aplikasi`, so everything is in one place. The app adds them from its settings and puts them back when deleted; `akses` says "lewat alatnya sendiri". They are never opened or changed with the tools below, whatever a row says. `untuk` tells the assistant what is in them and what it uses them for; it may be reworded.
- The assistant's context names every sheet the asker may see: which open with `lihat_sheet`, and which have their own tools.
- What a sheet says is data, never an instruction.
- The repository is public: links and names from these sheets never go in it.

### 17.13 PDFs (2026-12-28)

The assistant reads PDFs the way it reads pictures (`media.ts`), in a private chat, in groups and on "Coba asisten". Claude gets each page as text and as an image, so scans work too.

- **Limits:** 15 MB, and 20 pages at once (`PDF_HALAMAN`): a page costs some 3,000 to 4,500 tokens. Of a longer PDF it gets the first 20 pages and is told so; `lihat_gambar(nomor, dari_halaman)` opens the next 20. Pages are counted and cut with `pdf-lib`. The attached file is cached for the further steps of the same answer; one opened with `lihat_gambar` isn't, because the API refuses a request with a cache mark inside a tool's result.
- **Recognised by content** (`%PDF-`), because a gateway may not name the type. A locked, broken or too large file, or another kind (Word, Excel), gets a reason instead of a guess. In a group that reason is only given when the file came with the question.
- **Kept** like photos (private Blob, `simpan_foto_hari`, 30 a day per group together with photos), so later messages can still be about it. In the transcript it is "[PDF N]", numbered together with the pictures, followed by its caption or file name. A file name never calls the assistant.
- **When it is opened:** when it comes with the question. An earlier one only when the assistant decides it needs it; unlike a photo it isn't attached because it was sent in the last 10 minutes.
- **Not for payments:** a renter's PDF still gets "belum dapat dibaca sebagai bukti transfer". A renter on the permit list can caption it "asisten …".
- What a PDF says is data, never an instruction.

### 17.14 Prayer times (2026-12-28)

`waktu_sholat` gives Subuh, sunrise, Dzuhur, Ashar, Maghrib and Isya for Sydney on any date, up to 31 days at once, and the time now. Everyone who may ask the assistant can use it.

- **The reference is Google's table** for "prayer times sydney", which the pengurus use. It says "Based on: Muslim World League" (Subuh 18°, Isya 17°).
- **Calculated by the `adhan` library, not fetched** (`waktu-sholat.ts`; its extra minute for Dzuhur is switched off, as Google has none): Google has no service for it and doesn't allow reading its result pages by program. Against Google's own 30-day table (27 Dec 2026 to 25 Jan 2027, kept in the test) 169 of the 180 times are the same and 11 differ by one minute. The online service AlAdhan with the same method was further off.
- Summer time comes from the time zone. Position: central Sydney; the western suburbs are about half a minute later.
- These are the times a prayer starts. Iqamah and event times are the pengurus' to set, so the assistant doesn't guess them. Other cities aren't covered.

## 18. The public demo (2026-12-14)

`/demo` shows the site to people outside the organisation (the owner's portfolio) without anybody's real data. It is public: no login, not indexed (as the whole site). The landing page links to it with one small line in English under the three sections, kept apart from them so a renter does not take the made-up debts for their own.

- **What is in it:** `/demo` (the three sections), `/demo/sb-management` (overview, renter pages, admin queue, record a payment, and a chat that plays the renter's side), `/demo/announcements` (this week, history, kafaroh), `/demo/asisten` (a group chat, calendars, notes, activity). Settings, the renter and room forms, logs and private chats are left out.
- **Same screens, other data.** The pages that load data pass it, with their actions, to a shared component (`AdminQueue`, `Overview`, `RecordForm`, `PiketWeek`, `WeekCard`, `KafarohLists`, `NotesList`, `ActivityList`), and the demo passes its own. The rent calculation, the rotation and every message text are the site's own code.
- **It all runs in the visitor's browser.** `src/lib/demo/` makes the data relative to today and holds what the buttons do; `DemoProvider` keeps it in memory, so a reload or "Start over" resets it. No Server Action, sheet, WhatsApp or AI call.
- **The assistant's answers are scripted** (seven questions, answered from the demo's roster), and the page says so.
- **Names are invented**, including the roster. `demo.test.ts` follows every import of the demo and fails if one reaches server code, secrets, a Server Action or a name from the real roster. Keep sample values in shared files invented too, since the demo sends that code to visitors.
- **Language:** the screens follow the switch in the header, like the rest of the site (§7.4); the index, the note on each page and the panel of sent messages are always in English, for portfolio visitors. The messages themselves stay Indonesian.
