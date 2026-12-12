/**
 * Import a WhatsApp group's chat export into the group's chat tab (spec §17).
 *
 *   pnpm asisten:import --env .env.asisten --grup 120363…@g.us --file "WhatsApp Chat - Pengurus.zip" [--nama "Pengurus Sydney 2"] [--dry-run]
 *
 * On the phone: open the group → group info → Export chat → Without media, and
 * save the file (.zip on iPhone, .txt on Android). `--env` names a file with
 * GOOGLE_SERVICE_ACCOUNT_JSON and ASISTEN_SHEET_ID; kept apart from .env.local
 * so `next dev` doesn't write to the real sheet. Safe to run again: messages already there
 * are skipped, and so is anything from the time the bot started receiving the
 * group live.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { env: { type: "string" }, grup: { type: "string" }, file: { type: "string" }, nama: { type: "string" }, "dry-run": { type: "boolean" } },
});
if (values.env) {
  if (!fs.existsSync(values.env)) {
    console.error(`File ${values.env} tidak ada.`);
    process.exit(1);
  }
  process.loadEnvFile(values.env);
}
if ((!values.grup?.endsWith("@g.us") && !values["dry-run"]) || !values.file) {
  console.error('Pakai: pnpm asisten:import --env .env.asisten --grup <id>@g.us --file <ekspor.txt|.zip> [--nama "Nama grup"] [--dry-run]');
  process.exit(1);
}

const { chatFileIn, parseWhatsAppExport } = await import("../src/lib/asisten/export-parse");

const file = path.resolve(values.file.replace(/^~(?=\/)/, process.env.HOME ?? "~"));
let text: string;
if (file.toLowerCase().endsWith(".zip")) {
  // "unzip -Z1" lists names; "-Zl" would add sizes, but names are enough to find the chat in practice.
  const listing = execFileSync("unzip", ["-Z", "-l", file], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const entries = listing
    .split("\n")
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length >= 10 && /^\d+$/.test(p[3]))
    .map((p) => ({ name: p.slice(9).join(" "), size: Number(p[3]) }));
  const chat = chatFileIn(entries);
  if (!chat) {
    console.error("Tidak ada file chat (.txt) di dalam zip itu.");
    process.exit(1);
  }
  const media = entries.length - 1;
  console.log(`Zip: ${chat}${media > 0 ? ` (+${media} file media, tidak diimpor)` : ""}`);
  text = execFileSync("unzip", ["-p", file, chat], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
} else {
  text = fs.readFileSync(file, "utf8");
}
const { sydneyDate } = await import("../src/lib/dates");
const { messages, system, dateOrder } = parseWhatsAppExport(text);
if (!messages.length) {
  console.error("Tidak ada pesan yang terbaca. Pastikan ini file ekspor chat WhatsApp (.txt atau .zip).");
  process.exit(1);
}
const first = sydneyDate(new Date(messages[0].at));
const last = sydneyDate(new Date(messages.at(-1)!.at));
const people = new Set(messages.map((m) => m.name)).size;
console.log(`Terbaca ${messages.length} pesan dari ${people} orang, ${first} s.d. ${last} (urutan tanggal ${dateOrder}; ${system} baris sistem dilewati).`);

if (!values.grup) {
  console.log("--dry-run tanpa --grup: file terbaca, tidak ada yang ditulis.");
  process.exit(0);
}

const { env } = await import("../src/lib/env");
const store = await import("../src/lib/asisten/store");
console.log(env.asistenDemoMode ? "Tujuan: data demo lokal (.data/asisten-demo.json)" : `Tujuan: Google Sheet ${env.asistenOwnSheet ? "asisten" : "piket"}`);

const data = await store.readAsisten({ withLogs: false });
let group = data.groups.find((g) => g.id === values.grup);
if (values["dry-run"]) {
  console.log(group ? `Grup: ${group.nama || group.id} (tab ${group.tab_chat || "belum ada"})` : "Grup belum terdaftar; akan ditambahkan (nonaktif).");
  console.log("--dry-run: tidak ada yang ditulis.");
  process.exit(0);
}
group ??= await store.registerGroup(values.grup, values.nama ?? "");
if (values.nama && !group.nama) {
  await store.updateGroup(group.id, { nama: values.nama });
  group.nama = values.nama;
}
const r = await store.importArchive(group, messages);
console.log(`Ditambahkan ${r.added} pesan ke tab "${group.tab_chat}"; ${r.skipped} dilewati (sudah ada${r.liveFrom ? `, atau sejak bot aktif ${sydneyDate(new Date(r.liveFrom))}` : ""}).`);
