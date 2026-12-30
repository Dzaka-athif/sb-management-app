# SB Management App — Rumah Sabilillah

Rent tracking for the SB3 and SB7 houses: a status page for each renter behind a private link (Indonesian and English), an admin area, a WhatsApp bot that reads transfer screenshots with Claude, and polite automatic reminders. Google Sheets is the database.

The full specification lives in [docs/SPEC.md](docs/SPEC.md). Read it first.

## Quick start (local demo, no credentials)

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. With no `GOOGLE_*` variables set, the app runs in **demo mode**:

- Data is stored in `.data/demo-db.json`, seeded with fictional renters. Delete the file to reset.
- WhatsApp messages are printed to the server log instead of being sent.
- The admin password is `admin` (dev only).

You can simulate an incoming WhatsApp message:

```bash
curl -X POST localhost:3000/api/whatsapp -H 'content-type: application/json' \
  -d '{"entry":[{"changes":[{"value":{"messages":[{"id":"wamid.1","from":"61400000003","type":"text","text":{"body":"status"}}]}}]}]}'
```

You can also run the reminder job now:

```bash
curl "localhost:3000/api/cron/reminders?force=1"
```

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server |
| `pnpm test` | Unit tests (billing engine, reminders, Rekap, bot parsing) |
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |
| `pnpm build` | Production build |

## Going live

Copy `.env.example` to `.env.local` (or set the same values in Vercel) and follow spec §11. After the Google Sheet is connected, open **Admin → Pengaturan → Siapkan tab Sheet** to create the tabs and headers.

## Code map

| Path | Purpose |
|---|---|
| `src/lib/billing/engine.ts` | Pure billing engine: periods, FIFO allocation, status, reminder streaks |
| `src/lib/dates.ts` | Date-only helpers; Sydney "today" |
| `src/lib/db/` | Sheet schema + tolerant parsing, Google Sheets and demo backends, cached snapshot |
| `src/lib/payments.ts` | Approve / reject / record payment + receipts (used by web and bot) |
| `src/lib/messages.ts` | WhatsApp message texts, Indonesian and English |
| `src/lib/i18n/`, `src/components/Lang.tsx` | The website's two languages (spec §7.4) |
| `src/lib/whatsapp/` | Cloud API client, webhook signature, message handler, command parser |
| `src/lib/gateway/` | v2 third-party gateway (Fonnte + demo outbox), buttons → numbered text, webhook parsing (spec §16) |
| `src/lib/ai/receipt.ts` | Claude vision receipt reader |
| `src/lib/reminders*.ts` | Reminder cadence, job, Monday admin digest |
| `src/lib/rekap*.ts` | `Rekap Mingguan` weekly grid |
| `src/lib/asisten/` | WhatsApp group assistant (spec §17): addressing, memory, Claude agent and its tools |
| `src/app/` | Pages (public `/`, `/sb-management/*`, `/announcements/*`, `/asisten/*`) and API routes |

This is Next.js 16.4 with Cache Components. Pages that depend on "today" read data inside `<Suspense>` after `connection()`. See `node_modules/next/dist/docs/` for the current APIs.
