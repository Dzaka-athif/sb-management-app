/**
 * KHUSUS DZAKA (pemakaian pribadi). Dzaka's WhatsApp Mac sync (spec §17.10).
 *
 * Reads WhatsApp for Mac's local database and sends new messages from the
 * groups chosen on /asisten/pengaturan/whatsapp-mac to the website, which adds
 * them to their chat tabs. The device needs only the site's address and its
 * own token (made on that page), no Google key, so it runs on any Mac with a
 * copy of this repo. It only reads WhatsApp: nothing is sent to WhatsApp, and
 * messages from other chats are skipped on the laptop and never leave it.
 *
 *   pnpm asisten:mac-sync --env .env.sinkron --cek       # access, database layout and token, nothing sent
 *   pnpm asisten:mac-sync --env .env.sinkron --dry-run   # how many messages per group, nothing sent
 *   pnpm asisten:mac-sync --env .env.sinkron             # sync once
 *   pnpm asisten:mac-sync --env .env.sinkron --plist     # launchd job to run it every hour
 *
 * .env.sinkron (keep it out of git, like every .env file):
 *   ASISTEN_SYNC_URL=https://<site>
 *   ASISTEN_SYNC_TOKEN=sbm_sinkron_…
 *
 * macOS protects WhatsApp's data: the node binary that runs this needs Full
 * Disk Access (System Settings → Privacy & Security → Full Disk Access).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { openMacDb } from "../src/lib/asisten/mac-db";
import { appleToIso, MAC_DB_DEFAULT, macMessage, matchChats, type SyncGroup, syncBatches } from "../src/lib/asisten/mac-sync";
import type { GroupInfo, HistoryMessage } from "../src/lib/asisten/schema";
import { stampInTimeZone } from "../src/lib/asisten/time";

const USAGE = "Pakai: pnpm asisten:mac-sync --env .env.sinkron [--cek | --dry-run | --plist] [--db <ChatStorage.sqlite>] [--saya Dzaka]";
const { values } = parseArgs({
  options: {
    env: { type: "string" },
    db: { type: "string" },
    saya: { type: "string", default: "Dzaka" },
    cek: { type: "boolean" },
    "dry-run": { type: "boolean" },
    plist: { type: "boolean" },
  },
});
const send = !values.cek && !values["dry-run"];

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!values.env) stop(`--env wajib diisi.\n${USAGE}`);
if (!fs.existsSync(values.env)) stop(`File ${values.env} tidak ada.`);

if (values.plist) {
  const repo = path.resolve(import.meta.dirname, "..");
  const log = path.join(os.homedir(), "Library/Logs/asisten-mac-sync.log");
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  // Homebrew's versioned path changes on every upgrade; its bin/node link doesn't (Full Disk Access still has to be given again).
  const brew = process.execPath.match(/^(.*)\/Cellar\/node\/[^/]+\/bin\/node$/)?.[1];
  const node = brew && fs.existsSync(`${brew}/bin/node`) ? `${brew}/bin/node` : process.execPath;
  const args = [node, "--import", "tsx", path.join(repo, "scripts/asisten-mac-sync.mts"), "--env", path.resolve(values.env), ...(values.db ? ["--db", values.db] : [])];
  console.log(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.dzaka.asisten-mac-sync</string>
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    <string>${xml(a)}</string>`).join("\n")}
  </array>
  <key>WorkingDirectory</key><string>${xml(repo)}</string>
  <key>StartInterval</key><integer>3600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict>
</plist>`);
  process.exit(0);
}

process.loadEnvFile(values.env);
const base = (process.env.ASISTEN_SYNC_URL ?? "").trim().replace(/\/+$/, "");
const token = (process.env.ASISTEN_SYNC_TOKEN ?? "").trim();
if (!/^https?:\/\//.test(base)) stop(`ASISTEN_SYNC_URL di ${values.env} harus alamat situsnya, mis. https://contoh.vercel.app`);
if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) stop("ASISTEN_SYNC_URL harus https (http hanya untuk localhost): tokennya ikut terkirim.");
if (!token) stop(`ASISTEN_SYNC_TOKEN di ${values.env} kosong. Buat token di /asisten/pengaturan/whatsapp-mac.`);

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function api<T>(route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base}${route}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(90_000),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) throw new Error("Token ditolak (tidak dikenal atau sudah dicabut). Buat token baru di /asisten/pengaturan/whatsapp-mac.");
  if (!res.ok) throw new ApiError(`${route}: ${data.error ?? `HTTP ${res.status}`}`, res.status);
  return data;
}

/**
 * Google allows 60 Sheet reads a minute, shared with the website itself, and
 * the site needs about 7 for each POST. So: about 30 a minute at most, and when
 * the site can't save, once more after the limit has reset. Sending twice is
 * safe: the site skips the messages it already has.
 */
const POST_EVERY_MS = 14_000;
const RETRY_AFTER_MS = 65_000;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
let nextPost = 0;
async function post<T>(route: string, body: unknown): Promise<T> {
  for (let retried = false; ; retried = true) {
    await sleep(Math.max(0, nextPost - Date.now()));
    nextPost = Date.now() + POST_EVERY_MS;
    try {
      return await api<T>(route, body);
    } catch (err) {
      if (retried || !(err instanceof ApiError) || err.status < 500) throw err;
      console.log(`  ${err.message}; dicoba lagi sebentar lagi.`);
      nextPost = Date.now() + RETRY_AFTER_MS;
    }
  }
}

const started = new Date().toISOString();
console.log(`\n${stampInTimeZone(started)} · Sinkron WhatsApp Mac (khusus Dzaka) · ${values.cek ? "--cek" : values["dry-run"] ? "--dry-run" : "mengirim"} · ${base}`);

let db: ReturnType<typeof openMacDb> | undefined;
const results: { nama: string; ditambahkan: number; catatan?: string }[] = [];
let runError: string | undefined;
try {
  db = openMacDb(values.db ?? MAC_DB_DEFAULT);
  const { missing, optionalMissing } = db.check();
  if (missing.length) throw new Error(`Susunan database WhatsApp berubah (tidak ada: ${missing.join(", ")}). Sinkron dihentikan supaya tidak mengirim baris yang salah; skripnya perlu disesuaikan.`);
  if (optionalMissing.length) console.log(`Catatan: tidak ada ${optionalMissing.join(", ")}; nama pengirim atau keterangan foto bisa kosong.`);

  const chats = db.chats();
  const newest = db.newest();
  console.log(`Database terbaca: ${chats.length} grup, pesan terbaru ${newest ? stampInTimeZone(appleToIso(newest)) : "-"}. Node: ${process.execPath}`);

  const { perangkat, grup } = await api<{ perangkat: string; grup: SyncGroup[] }>("/api/asisten/sinkron");
  console.log(`Token diterima: perangkat "${perangkat}". ${grup.length ? `${grup.length} grup dipilih.` : "Belum ada grup yang dipilih di /asisten/pengaturan/whatsapp-mac."}`);
  const infos: GroupInfo[] = grup.map((g) => ({ ...g, ringkasan: "", anggota: "", pengumuman: "", tab_chat: "", chat_sampai: "" }));

  for (const m of matchChats(grup.map((g) => g.nama), chats, infos)) {
    if (!m.chat) {
      console.log(`- ${m.nama}: ${m.error}`);
      results.push({ nama: m.nama, ditambahkan: 0, catatan: m.error });
      continue;
    }
    try {
      const messages = db
        .messages(m.chat.pk, 0)
        .map((r) => macMessage(r, values.saya!))
        .filter((x): x is HistoryMessage => !!x);
      if (!send) {
        console.log(`- ${m.nama}: ${messages.length} pesan di WhatsApp Mac${messages.length ? `, ${stampInTimeZone(messages[0].at)} s.d. ${stampInTimeZone(messages.at(-1)!.at)}` : ""}`);
        continue;
      }
      const first = db.firstMessage(m.chat.pk);
      let added = 0;
      let catatan: string | undefined;
      for (const batch of syncBatches(messages)) {
        const r = await post<{ ditambahkan: number; catatan?: string }>("/api/asisten/sinkron", {
          grup: m.nama,
          pesan: batch,
          ...(newest ? { terbaru: appleToIso(newest) } : {}),
          ...(first ? { pertama: appleToIso(first) } : {}),
        });
        added += r.ditambahkan;
        catatan = r.catatan;
      }
      console.log(`- ${m.nama}: ${added} pesan baru${catatan ? `. ${catatan}` : ""}`);
      results.push({ nama: m.nama, ditambahkan: added, ...(catatan ? { catatan } : {}) });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.log(`- ${m.nama}: gagal: ${message}`);
      results.push({ nama: m.nama, ditambahkan: 0, catatan: `gagal: ${message}` });
    }
  }
  if (results.some((r) => r.catatan?.startsWith("gagal"))) process.exitCode = 1;
} catch (err) {
  runError = err instanceof Error ? err.message : String(err);
  console.error(`Gagal: ${runError}`);
  process.exitCode = 1;
} finally {
  db?.close();
}

// Report the run on the page (not for --cek / --dry-run, and not when the token itself was refused).
if (send && !runError?.startsWith("Token ditolak")) {
  await post("/api/asisten/sinkron/status", { ...(runError ? { error: runError } : {}), grup: results }).catch((err) => {
    console.error(`Status tidak terkirim: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
