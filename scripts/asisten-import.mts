/**
 * Import WhatsApp chat exports into the groups' chat tabs (spec §17, §17.7).
 *
 *   pnpm asisten:import --env .env.asisten ~/Downloads/"WhatsApp Chat - "*.zip
 *   pnpm asisten:import --env .env.asisten --nama "Piket Jumatan" chat.txt
 *   pnpm asisten:import --env .env.asisten --grup 120363…@g.us chat.zip
 *
 * On the phone: open the group → group info → Export chat → Without media, and
 * save the file (.zip on iPhone, .txt on Android). Add --dry-run to see what
 * would happen without writing anything.
 *
 * Which group a file belongs to: `--grup` (WhatsApp id), else `--nama`, else
 * the name in the file name ("WhatsApp Chat - <name>.zip"). A name is looked up
 * among the assistant's groups and in AsistenInfoGrup (nama, nama_lain), so the
 * assistant doesn't have to be in the group. `--nama` with an unknown name adds
 * it to AsistenInfoGrup; an unknown file name is skipped.
 *
 * `--sampai` says when the chats were exported; it goes in the group's
 * `chat_sampai`, so the assistant knows what it can't have seen. Without it,
 * the time of the last message in the file is used.
 *
 * `--env` names a file with GOOGLE_SERVICE_ACCOUNT_JSON and ASISTEN_SHEET_ID;
 * kept apart from .env.local so `next dev` doesn't write to the real sheet.
 * Safe to run again: messages already there are skipped, and so is anything
 * from the time the bot started receiving the group live.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { AsistenGroup, HistoryMessage } from "../src/lib/asisten/schema";

const USAGE = 'Pakai: pnpm asisten:import --env .env.asisten [--nama "Nama grup" | --grup <id>@g.us] [--sampai "13 Des 2026 14.31 AEDT"] [--dry-run] <ekspor.txt|.zip> [file lain …]';
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { env: { type: "string" }, grup: { type: "string" }, file: { type: "string" }, nama: { type: "string" }, sampai: { type: "string" }, "dry-run": { type: "boolean" } },
});
const dryRun = !!values["dry-run"];
const files = [...(values.file ? [values.file] : []), ...positionals].map((f) => path.resolve(f.replace(/^~(?=\/)/, process.env.HOME ?? "~")));

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
if (!files.length) stop(USAGE);
if (values.grup && !values.grup.endsWith("@g.us")) stop(`--grup harus berakhiran "@g.us".\n${USAGE}`);
if (files.length > 1 && (values.grup || values.nama)) stop("--grup dan --nama hanya untuk satu file. Untuk beberapa file, grupnya diambil dari nama filenya.");
if (values.env) {
  if (!fs.existsSync(values.env)) stop(`File ${values.env} tidak ada.`);
  process.loadEnvFile(values.env);
}

const { chatFileIn, parseWhatsAppExport } = await import("../src/lib/asisten/export-parse");
const { sydneyDate } = await import("../src/lib/dates");
const { env } = await import("../src/lib/env");
const { stampInTimeZone } = await import("../src/lib/asisten/time");
const store = await import("../src/lib/asisten/store");
const info = await import("../src/lib/asisten/group-info");

function readExport(file: string): string {
  if (!file.toLowerCase().endsWith(".zip")) return fs.readFileSync(file, "utf8");
  const listing = execFileSync("unzip", ["-Z", "-l", file], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const entries = listing
    .split("\n")
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length >= 10 && /^\d+$/.test(p[3]))
    .map((p) => ({ name: p.slice(9).join(" "), size: Number(p[3]) }));
  const chat = chatFileIn(entries);
  if (!chat) throw new Error("tidak ada file chat (.txt) di dalam zip itu.");
  const media = entries.length - 1;
  if (media > 0) console.log(`  (+${media} file media di dalam zip, tidak diimpor)`);
  return execFileSync("unzip", ["-p", file, chat], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
}

/** The group a file goes to, or null when it should be skipped (the reason is printed). */
async function target(file: string): Promise<{ group: AsistenGroup; note: string } | null> {
  const { groups, infos } = await store.readAsisten({ withLogs: false });
  if (values.grup) {
    const known = groups.find((g) => g.id === values.grup);
    if (known) return { group: known, note: "" };
    if (dryRun) return { group: { ...info.standIn({ nama: values.nama ?? "", nama_lain: [], ringkasan: "", anggota: "", pengumuman: "", id_grup: "", tab_chat: "", chat_sampai: "" }), id: values.grup }, note: "grup baru, akan ditambahkan (nonaktif)" };
    return { group: await store.registerGroup(values.grup, values.nama ?? ""), note: "grup baru, ditambahkan (nonaktif)" };
  }
  const name = values.nama?.trim() || info.groupNameFromExportFile(path.basename(file));
  if (!name) {
    console.log(`  Dilewati: nama grup tidak terbaca dari nama file. Jalankan sendiri dengan --nama "Nama grup".`);
    return null;
  }
  const exact = info.groupsNamed(name, [...groups, ...info.standInGroups(infos, groups)], infos);
  if (exact.length === 1) return { group: exact[0], note: info.isStandIn(exact[0].id) ? "asisten belum ada di grup ini" : "" };
  if (exact.length > 1) {
    console.log(`  Dilewati: "${name}" cocok dengan beberapa grup: ${exact.map((g) => g.nama).join("; ")}.`);
    return null;
  }
  if (values.nama) {
    if (!dryRun) await store.addGroupInfo(name);
    const blank = { nama: name, nama_lain: [], ringkasan: "", anggota: "", pengumuman: "", id_grup: "", tab_chat: "", chat_sampai: "" };
    return { group: info.standIn(blank), note: `baru, ${dryRun ? "akan ditambahkan" : "ditambahkan"} ke tab AsistenInfoGrup` };
  }
  console.log(`  Dilewati: "${name}" belum ada di tab AsistenInfoGrup. Tulis nama itu di kolom nama_lain grupnya, lalu jalankan lagi.`);
  return null;
}

async function importFile(file: string): Promise<boolean> {
  console.log(`\n${path.basename(file)}`);
  if (!fs.existsSync(file)) {
    console.log("  Dilewati: file tidak ada.");
    return false;
  }
  const { messages, system, dateOrder }: { messages: HistoryMessage[]; system: number; dateOrder: string } = parseWhatsAppExport(readExport(file));
  if (!messages.length) {
    console.log("  Dilewati: tidak ada pesan yang terbaca. Pastikan ini file ekspor chat WhatsApp (.txt atau .zip).");
    return false;
  }
  const day = (m: HistoryMessage) => sydneyDate(new Date(m.at));
  const people = new Set(messages.map((m) => m.name)).size;
  console.log(`  Terbaca ${messages.length} pesan dari ${people} orang, ${day(messages[0])} s.d. ${day(messages.at(-1)!)} (urutan tanggal ${dateOrder}; ${system} baris sistem dilewati).`);

  const to = await target(file);
  if (!to) return false;
  const { group, note } = to;
  console.log(`  Grup: ${group.nama || group.id}${note ? ` (${note})` : ""}`);
  if (dryRun) return true;
  if (values.grup && values.nama && !group.nama) {
    await store.updateGroup(group.id, { nama: values.nama });
    group.nama = values.nama;
  }
  const r = await store.importArchive(group, messages);
  console.log(`  Ditambahkan ${r.added} pesan ke tab "${group.tab_chat}"; ${r.skipped} dilewati${r.skipped ? ` (sudah ada${r.liveFrom ? `, atau sejak bot aktif ${sydneyDate(new Date(r.liveFrom))}` : ""})` : ""}.`);
  const { infos } = await store.readAsisten({ withLogs: false });
  const row = info.isStandIn(group.id) ? infos.find((i) => i.nama === group.nama) : info.infoFor(group, infos);
  if (row) {
    const until = values.sampai?.trim() || `${stampInTimeZone(messages.at(-1)!.at)} (pesan terakhir)`;
    await store.setInfoChatSpan(row.nama, info.withImportedUntil(row.chat_sampai, until));
    console.log(`  Dicatat di AsistenInfoGrup: chat sampai ${until}.`);
  }
  return true;
}

console.log(env.asistenDemoMode ? "Tujuan: data demo lokal (.data/asisten-demo.json)" : `Tujuan: Google Sheet ${env.asistenOwnSheet ? "asisten" : "piket"}`);
let failed = 0;
for (const file of files) {
  try {
    if (!(await importFile(file))) failed++;
  } catch (err) {
    failed++;
    console.log(`  Gagal: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`\n${dryRun ? "--dry-run: tidak ada yang ditulis. " : ""}${files.length - failed} dari ${files.length} file ${dryRun ? "siap diimpor" : "selesai"}.`);
if (failed) process.exitCode = 1;
