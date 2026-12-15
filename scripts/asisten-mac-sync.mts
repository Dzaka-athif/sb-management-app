/**
 * KHUSUS DZAKA (pemakaian pribadi). Dzaka's WhatsApp Mac sync (spec §17.10).
 *
 * Reads WhatsApp for Mac's local database on Dzaka's laptop and adds new
 * messages from the groups chosen on /asisten/pengaturan/whatsapp-mac to their
 * chat tabs, so the assistant knows groups its own number can't join. It only
 * reads: nothing is sent and WhatsApp's servers aren't contacted. Messages
 * from other chats are read on the laptop and skipped; they never leave it.
 *
 *   pnpm asisten:mac-sync --env .env.asisten --cek       # access and database layout, nothing written
 *   pnpm asisten:mac-sync --env .env.asisten --dry-run   # what would be added
 *   pnpm asisten:mac-sync --env .env.asisten             # sync once
 *   pnpm asisten:mac-sync --env .env.asisten --plist     # launchd job to run it every hour
 *
 * macOS protects WhatsApp's data: the node binary that runs this needs Full
 * Disk Access (System Settings → Privacy & Security → Full Disk Access). The
 * --cek output names the binary.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import type { AsistenGroup, HistoryMessage } from "../src/lib/asisten/schema";

const USAGE = "Pakai: pnpm asisten:mac-sync --env .env.asisten [--cek | --dry-run | --plist] [--db <ChatStorage.sqlite>] [--saya Dzaka]";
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
const write = !values.cek && !values["dry-run"];

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

if (values.plist) {
  if (!values.env) stop(`--plist perlu --env.\n${USAGE}`);
  const repo = path.resolve(import.meta.dirname, "..");
  const log = path.join(os.homedir(), "Library/Logs/asisten-mac-sync.log");
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  // Homebrew's versioned path changes on every upgrade; its bin/node link doesn't (Full Disk Access still has to be given again).
  const brew = process.execPath.match(/^(.*)\/Cellar\/node\/[^/]+\/bin\/node$/)?.[1];
  const node = brew && fs.existsSync(`${brew}/bin/node`) ? `${brew}/bin/node` : process.execPath;
  const args = [node, "--import", "tsx", "--conditions=react-server", path.join(repo, "scripts/asisten-mac-sync.mts"), "--env", path.resolve(values.env), ...(values.db ? ["--db", values.db] : [])];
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

if (values.env) {
  if (!fs.existsSync(values.env)) stop(`File ${values.env} tidak ada.`);
  process.loadEnvFile(values.env);
}

const { openMacDb } = await import("../src/lib/asisten/mac-db");
const { MAC_DB_DEFAULT, appleToIso, macMessage, matchChats } = await import("../src/lib/asisten/mac-sync");
const { infoFor, standIn, withImportedUntil } = await import("../src/lib/asisten/group-info");
const { stampInTimeZone } = await import("../src/lib/asisten/time");
const { env } = await import("../src/lib/env");
const store = await import("../src/lib/asisten/store");

const started = new Date().toISOString();
console.log(`\n${stampInTimeZone(started)} · Sinkron WhatsApp Mac (khusus Dzaka) · ${values.cek ? "--cek" : values["dry-run"] ? "--dry-run" : "menulis"}`);
console.log(env.asistenDemoMode ? "Tujuan: data demo lokal (.data/asisten-demo.json)" : `Tujuan: Google Sheet ${env.asistenOwnSheet ? "asisten" : "piket"}`);

let db: ReturnType<typeof openMacDb> | undefined;
try {
  db = openMacDb(values.db ?? MAC_DB_DEFAULT);
  const { missing, optionalMissing } = db.check();
  if (missing.length) throw new Error(`Susunan database WhatsApp berubah (tidak ada: ${missing.join(", ")}). Sinkron dihentikan supaya tidak menulis baris yang salah; skripnya perlu disesuaikan.`);
  if (optionalMissing.length) console.log(`Catatan: tidak ada ${optionalMissing.join(", ")}; nama pengirim atau keterangan foto bisa kosong.`);

  const chats = db.chats();
  const newest = db.newest();
  console.log(`Database terbaca: ${chats.length} grup, pesan terbaru ${newest ? stampInTimeZone(appleToIso(newest)) : "-"}. Node: ${process.execPath}`);

  const [{ grup: chosen }, data] = await Promise.all([store.readMacSync(), store.readAsisten({ withLogs: false })]);
  if (!chosen.length) console.log("Belum ada grup yang dipilih di /asisten/pengaturan/whatsapp-mac.");

  const results: { nama: string; ditambahkan: number; catatan?: string }[] = [];
  for (const m of matchChats(chosen, chats, data.infos)) {
    if (!m.chat || !m.info) {
      console.log(`- ${m.nama}: ${m.error}`);
      results.push({ nama: m.nama, ditambahkan: 0, catatan: m.error });
      continue;
    }
    try {
      const rows = db.messages(m.chat.pk, 0);
      const messages = rows.map((r) => macMessage(r, values.saya!)).filter((x): x is HistoryMessage => !!x);
      if (!write) {
        console.log(`- ${m.nama}: ${messages.length} pesan di WhatsApp Mac${messages.length ? `, ${stampInTimeZone(messages[0].at)} s.d. ${stampInTimeZone(messages.at(-1)!.at)}` : ""}`);
        results.push({ nama: m.nama, ditambahkan: 0 });
        continue;
      }
      const joined = data.groups.find((g) => infoFor(g, data.infos) === m.info);
      const group: AsistenGroup = joined ?? standIn(m.info);
      await store.chatTab(group);
      const r = await store.syncMacArchive(group, messages);

      const notes: string[] = [];
      const first = db.firstMessage(m.chat.pk);
      if (r.importedUntil && first && appleToIso(first) > new Date(new Date(r.importedUntil).getTime() + 86_400_000).toISOString())
        notes.push(`WhatsApp Mac baru punya pesan sejak ${stampInTimeZone(appleToIso(first))}; pesan sesudah impor terakhir (${stampInTimeZone(r.importedUntil)}) dan sebelum itu tidak ada. Impor ekspor chat dari HP untuk mengisinya.`);
      if (r.liveFrom) notes.push(`asisten menerima grup ini langsung sejak ${stampInTimeZone(r.liveFrom)}; hanya pesan sebelum itu yang ditambahkan.`);
      else if (newest) await store.setInfoChatSpan(m.info.nama, withImportedUntil(m.info.chat_sampai, `${stampInTimeZone(appleToIso(newest))} (WhatsApp Mac Dzaka)`));

      console.log(`- ${m.nama}: ${r.added} pesan baru ke tab "${group.tab_chat}"${notes.length ? `. ${notes.join(" ")}` : ""}`);
      results.push({ nama: m.nama, ditambahkan: r.added, ...(notes.length ? { catatan: notes.join(" ") } : {}) });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.log(`- ${m.nama}: gagal: ${message}`);
      results.push({ nama: m.nama, ditambahkan: 0, catatan: `gagal: ${message}` });
    }
  }
  if (write) await store.saveMacStatus({ at: new Date().toISOString(), grup: results });
  if (results.some((r) => r.catatan?.startsWith("gagal"))) process.exitCode = 1;
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Gagal: ${message}`);
  if (write) await store.saveMacStatus({ at: new Date().toISOString(), error: message, grup: [] }).catch(() => {});
  process.exitCode = 1;
} finally {
  db?.close();
}
