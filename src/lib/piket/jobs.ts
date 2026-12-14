import "server-only";
import { addDays, type DateStr, monthKey, nowIso, sydneyHour, todaySydney } from "../dates";
import { env } from "../env";
import { samePhone } from "../phone";
import { insideWindow, sendButtons, sendList, sendTemplate, sendText, type ListRow, type SendResult } from "../whatsapp/client";
import {
  bersihAnggotaParams,
  bersihLeaderParams,
  bulanTahun,
  cekParams,
  jumatTugasParams,
  khotbahPengingatParams,
  tanggalPanjang,
  temaLine,
  weekendPanjang,
} from "./messages";
import { canonicalName, displayName, findPerson, sameName } from "./people";
import { khotbahMonthStatus, khotbahMonthsReady } from "./rotation";
import { announcementFor, bersihDraft, findRecord, jumatDraft, khotbahDraft, recipientsOf, recordLabel, recordWarnings, unavailableChange } from "./plan";
import { bersihDeadline, dueTasks } from "./schedule";
import { groupPostingEnabled, postAnnouncementToGroup } from "./group";
import { addAttendance, addRecord, readPiket, updateAttendance, updateRecord } from "./store";
import { fillPiketTemplate, type PiketTemplateName } from "./templates";
import type { Attendance, PiketData, PiketRecord } from "./types";

/**
 * The piket jobs: build each week's draft, show it to the owner, send the
 * private messages once approved, ask Sudah/Belum afterwards, close cleanup
 * weeks and remind about kafaroh. Every step records what it did in the
 * sheet, so running it twice sends nothing twice.
 */

// ---------------------------------------------------------------------------
// Sending

export interface Delivery {
  nama: string;
  ok: boolean;
  error?: string;
}

/**
 * A piket message: the normal text (with reply buttons) when the 24-hour
 * window is open, otherwise the approved template (same text and buttons).
 */
async function sendPiketMessage(to: string, name: PiketTemplateName, params: string[], buttons: { payload: string; title: string }[] = []): Promise<SendResult> {
  if (await insideWindow(to)) {
    const text = fillPiketTemplate(name, params);
    const r = buttons.length ? await sendButtons(to, text, buttons.map((b) => ({ id: b.payload, title: b.title }))) : await sendText(to, text);
    if (r.ok) return r;
  }
  return sendTemplate(to, { name, lang: "id", params, quickReplies: buttons.map((b) => b.payload) });
}

/** Send to a roster person by name. In test mode it goes to the admin numbers, labelled. */
async function sendToPerson(
  data: PiketData,
  typed: string,
  name: PiketTemplateName,
  params: string[],
  buttons: { payload: string; title: string }[] = [],
): Promise<Delivery> {
  const person = findPerson(data.people, typed);
  const label = displayName(data.people, typed);
  const phone = person?.no_wa ?? "";
  if (data.settings.modeUji) {
    const tagged = [`${params[0]} [uji, untuk ${label}${phone ? ` +${phone}` : ", belum ada nomor"}]`, ...params.slice(1)];
    const results = await Promise.all(env.adminPhones.map((a) => sendPiketMessage(a, name, tagged, buttons)));
    const failed = results.find((r) => !r.ok);
    return { nama: label, ok: !failed && results.length > 0, error: failed?.error ?? (results.length ? undefined : "ADMIN_PHONES kosong") };
  }
  if (!phone) return { nama: label, ok: false, error: "belum ada nomor" };
  const r = await sendPiketMessage(phone, name, params, buttons);
  return { nama: label, ok: r.ok, error: r.error };
}

function deliverySummary(list: Delivery[]): string {
  const ok = list.filter((d) => d.ok).map((d) => d.nama);
  const bad = list.filter((d) => !d.ok);
  return [
    ok.length ? `✅ Terkirim ke: ${ok.join(", ")}` : "",
    bad.length ? `⚠️ Tidak terkirim: ${bad.map((d) => `${d.nama} (${d.error ?? "gagal"})`).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------------------
// Texts

const dn = (data: PiketData, n: string) => displayName(data.people, n);


export async function createJumatDraft(data: PiketData, friday: DateStr): Promise<{ rec: PiketRecord; created: boolean } | null> {
  if (friday < data.settings.jumatMulai.tanggal) return null;
  const existing = findRecord(data, "jumat", friday);
  if (existing) return { rec: existing, created: false };
  const rec = await addRecord(jumatDraft(data, friday));
  data.records.push(rec);
  return { rec, created: true };
}

export async function createBersihDraft(data: PiketData, saturday: DateStr): Promise<{ rec: PiketRecord; created: boolean } | null> {
  if (saturday < data.settings.bersihMulai.tanggal) return null;
  const existing = findRecord(data, "bersih", saturday);
  if (existing) return { rec: existing, created: false };
  const draft = bersihDraft(data, saturday);
  if (!draft) return null;
  const rec = await addRecord(draft);
  data.records.push(rec);
  return { rec, created: true };
}

export async function createKhotbahDraft(data: PiketData, month: string): Promise<{ rec: PiketRecord; created: boolean }> {
  const existing = data.records.find((r) => r.jenis === "khotbah" && r.status !== "batal" && monthKey(r.tanggal) === month);
  if (existing) return { rec: existing, created: false };
  const rec = await addRecord(khotbahDraft(month));
  data.records.push(rec);
  return { rec, created: true };
}

// ---------------------------------------------------------------------------
// Owner preview and approval (WhatsApp)

const admPayload = (rec: PiketRecord, action: string, name?: string) => `piket:adm:${rec.id}:${action}${name ? `:${name}` : ""}`;

/** Tell the admins a draft is ready: the preview itself if their window is open, else the template. */
export async function notifyAdminsReady(data: PiketData, rec: PiketRecord, extra = ""): Promise<number> {
  let sent = 0;
  for (const admin of env.adminPhones) {
    const r = (await insideWindow(admin))
      ? await sendPreview(admin, data, rec, extra)
      : await sendTemplate(admin, { name: "piket_siap_admin", lang: "id", params: [recordLabel(rec)], quickReplies: [admPayload(rec, "lihat")] });
    if (r.ok) sent += 1;
  }
  return sent;
}

/**
 * The announcement text (to forward to the group), then a list to mark
 * people unavailable or approve. A sent week only gets the text.
 */
export async function sendPreview(to: string, data: PiketData, rec: PiketRecord, extra = ""): Promise<SendResult> {
  const text = announcementFor(data, rec);
  const r = await sendText(to, text);
  if (!r.ok) return r;
  if (rec.status !== "menunggu") {
    return sendText(to, `☝️ Pengumuman ${recordLabel(rec)}. Pesan pribadi sudah dikirim${rec.dikirim_pada ? ` (${formatTime(rec.dikirim_pada)})` : ""}.`);
  }
  const warnings = recordWarnings(data, rec);
  const lines = [`☝️ Pengumuman ${recordLabel(rec)}. ${groupPostingEnabled() && !data.settings.modeUji ? "Cek dulu; setelah disetujui, bot mengirimnya ke grup." : "Cek dulu, lalu teruskan ke grup."}`];
  if (extra) lines.push("", extra);
  if (rec.jenis === "jumat") {
    lines.push("", "Ada yang berhalangan? Pilih namanya; bot menggantinya dengan orang berikutnya dan membuat ulang pengumumannya.");
    if (rec.dilewati.length) lines.push(`Dilewati minggu ini: ${rec.dilewati.map((n) => dn(data, n)).join(", ")}`);
    if (rec.ditunda_akhir.length) lines.push(`Pindah ke minggu depan (jadi khotib/muadzin): ${rec.ditunda_akhir.map((n) => dn(data, n)).join(", ")}`);
  } else if (rec.jenis === "bersih") {
    lines.push("", `Ada yang berhalangan? Pilih namanya. Ia tetap tercantum, dicatat kafaroh ${data.settings.kafaroh}, dan leader yang membagi tugasnya.`);
    if (rec.ditandai.length) lines.push(`Berhalangan: ${rec.ditandai.map((n) => dn(data, n)).join(", ")}`);
  }
  if (warnings.length) lines.push("", ...warnings.map((w) => `⚠️ ${w}`));
  if (data.settings.modeUji) lines.push("", "Mode uji: pesan pribadi dikirim ke nomor admin, bukan ke petugas.");
  lines.push("", "Kalau sudah benar, pilih ✅ Siap, kirim.");

  const rows: ListRow[] = [];
  if (rec.jenis === "jumat") {
    for (const n of rec.anggota) rows.push({ id: admPayload(rec, "x", n), title: `❌ ${dn(data, n)}`, description: "Berhalangan, ganti orang berikutnya" });
    for (const n of rec.ditandai) rows.push({ id: admPayload(rec, "u", n), title: `↩️ ${dn(data, n)}`, description: "Batal berhalangan" });
  } else if (rec.jenis === "bersih") {
    for (const n of rec.anggota) {
      const marked = rec.ditandai.some((m) => sameName(m, n));
      rows.push(
        marked
          ? { id: admPayload(rec, "u", n), title: `↩️ ${dn(data, n)}`, description: "Batal berhalangan" }
          : { id: admPayload(rec, "x", n), title: `❌ ${dn(data, n)}`, description: `Berhalangan (kafaroh ${data.settings.kafaroh})` },
      );
    }
  }
  const siap: ListRow = { id: admPayload(rec, "siap"), title: "✅ Siap, kirim", description: "Kirim pesan pribadi ke petugas" };
  return sendList(to, lines.join("\n"), "Pilih", [...rows.slice(0, 9), siap]);
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });
}

/** The owner marks someone unavailable (`unmark` to undo). Returns the updated week. */
export async function setUnavailable(recId: string, name: string, unavailable: boolean): Promise<{ ok: boolean; message: string; rec?: PiketRecord; data?: PiketData }> {
  const data = await readPiket();
  const rec = data.records.find((r) => r.id === recId);
  if (!rec) return { ok: false, message: "Jadwal tidak ditemukan." };
  const change = unavailableChange(data, rec, name, unavailable);
  if (!change.ok) return change;
  const { patch, message } = change;
  await updateRecord(rec.id, patch);
  const updated = { ...rec, ...patch };
  data.records = data.records.map((r) => (r.id === rec.id ? updated : r));
  return { ok: true, message, rec: updated, data };
}

/** The owner approves: record who's on duty, then send every private message. */
export async function approveRecord(recId: string): Promise<{ ok: boolean; message: string; postedToGroup?: boolean }> {
  const data = await readPiket();
  const rec = data.records.find((r) => r.id === recId);
  if (!rec) return { ok: false, message: "Jadwal tidak ditemukan." };
  if (rec.status !== "menunggu") return { ok: false, message: `Pesan ${recordLabel(rec)} sudah dikirim${rec.dikirim_pada ? ` (${formatTime(rec.dikirim_pada)})` : ""}.` };

  // Mark it sent first, so a double tap can't send everything twice.
  const sentAt = nowIso();
  await updateRecord(rec.id, { status: "terkirim", dikirim_pada: sentAt });
  const s = data.settings;
  const deliveries: Delivery[] = [];

  if (rec.jenis === "jumat") {
    const recipients = recipientsOf(data, rec);
    const rows = await addAttendance(
      recipients.map((r) => ({
        piket_id: rec.id,
        jenis: "jumat" as const,
        tanggal: rec.tanggal,
        nama: r.nama,
        peran: r.peran,
        status: "" as const,
        kafaroh: "" as const,
        kafaroh_lunas_pada: "",
        dicek_pada: "",
        kafaroh_diingatkan: "",
        catatan: "",
      })),
    );
    const day = data.khotbah.find((k) => k.tanggal === rec.tanggal);
    for (const a of rows) {
      const name = dn(data, a.nama);
      if (a.peran === "piket") deliveries.push(await sendToPerson(data, a.nama, "piket_jumat_tugas", jumatTugasParams(name, rec.tanggal, s.jamPiketJumat, s.tugasJumat)));
      else
        deliveries.push(
          await sendToPerson(
            data,
            a.nama,
            "khotbah_pengingat",
            khotbahPengingatParams(name, a.peran === "khotib" ? "khotib" : "muadzin", rec.tanggal, day?.jam || s.jamKhotbah, day?.tema ?? "", day?.jilid_halaman ?? ""),
          ),
        );
    }
  } else if (rec.jenis === "bersih") {
    const sunday = addDays(rec.tanggal, 1);
    const deadline = bersihDeadline(rec.tanggal);
    const isAbsent = (n: string) => rec.ditandai.some((m) => sameName(m, n));
    const rows = await addAttendance(
      recipientsOf(data, rec).map((r) => ({
        piket_id: rec.id,
        jenis: "bersih" as const,
        tanggal: rec.tanggal,
        nama: r.nama,
        peran: r.peran,
        status: isAbsent(r.nama) ? ("berhalangan" as const) : ("" as const),
        kafaroh: isAbsent(r.nama) ? ("perlu" as const) : ("" as const),
        kafaroh_lunas_pada: "",
        dicek_pada: "",
        kafaroh_diingatkan: "",
        catatan: isAbsent(r.nama) ? "ditandai berhalangan oleh admin" : "",
      })),
    );
    const leader = rec.anggota[0] ?? "";
    const others = rec.anggota.slice(1).map((n) => `${dn(data, n)}${isAbsent(n) ? " (berhalangan)" : ""}`);
    for (const a of rows) {
      const name = dn(data, a.nama);
      if (a.peran === "leader") deliveries.push(await sendToPerson(data, a.nama, "piket_bersih_leader", bersihLeaderParams(name, rec.tanggal, sunday, others, deadline)));
      else if (a.status !== "berhalangan")
        deliveries.push(await sendToPerson(data, a.nama, "piket_bersih_anggota", bersihAnggotaParams(name, rec.tanggal, sunday, dn(data, leader), deadline, s.kafaroh)));
    }
  } else {
    const month = monthKey(rec.tanggal);
    const days = data.khotbah.filter((k) => monthKey(k.tanggal) === month);
    for (const r of recipientsOf(data, rec)) {
      const duties = days.flatMap((k) => [
        ...(k.khotib && sameName(canonicalName(data.people, k.khotib), r.nama) ? [`Khotbah Jumat ${tanggalPanjang(k.tanggal, false)} (${temaLine(k.tema, k.jilid_halaman)})`] : []),
        ...(k.muadzin && sameName(canonicalName(data.people, k.muadzin), r.nama) ? [`Muadzin Jumat ${tanggalPanjang(k.tanggal, false)}`] : []),
      ]);
      deliveries.push(await sendToPerson(data, r.nama, "khotbah_jadwal", [dn(data, r.nama), bulanTahun(month), duties.join("; ")]));
    }
  }

  // v2: with a gateway and PIKET_GROUP_ID, the announcement goes into the group too (no manual forward).
  const group = await postAnnouncementToGroup(announcementFor(data, rec), s.modeUji).catch((err) => ({
    line: `Pengumuman ke grup gagal: ${err instanceof Error ? err.message : String(err)}`,
    posted: false,
  }));
  const summary = [deliverySummary(deliveries) || "Tidak ada penerima.", group.line].filter(Boolean).join("\n");
  await updateRecord(rec.id, { catatan: summary.replace(/\n/g, " · ").slice(0, 900) });
  return { ok: true, message: `Pesan ${recordLabel(rec)} dikirim.\n${summary}`, postedToGroup: group.posted };
}

// ---------------------------------------------------------------------------
// Sudah / Belum checks, closing cleanup weeks, kafaroh

const cekButtons = (a: Attendance) => [
  { payload: `piket:cek:${a.id}:sudah`, title: "Sudah" },
  { payload: `piket:cek:${a.id}:belum`, title: "Belum" },
];

function cekWhat(a: Attendance, today: DateStr): string {
  if (a.jenis === "jumat") return a.tanggal === today ? `piket Jumatan hari ini (${tanggalPanjang(a.tanggal, false)})` : `piket Jumatan ${tanggalPanjang(a.tanggal, false)}`;
  return `piket bersih masjid weekend ${weekendPanjang(a.tanggal, addDays(a.tanggal, 1))}`;
}

async function sendChecks(data: PiketData, rows: Attendance[], today: DateStr): Promise<Delivery[]> {
  const out: Delivery[] = [];
  for (const a of rows) {
    if (a.dicek_pada === today) continue;
    const d = await sendToPerson(data, a.nama, "piket_cek", cekParams(dn(data, a.nama), cekWhat(a, today)), cekButtons(a));
    out.push(d);
    if (d.ok) await updateAttendance(a.id, { dicek_pada: today });
  }
  return out;
}

function sentRecord(data: PiketData, jenis: PiketRecord["jenis"], tanggal: DateStr) {
  return data.records.find((r) => r.jenis === jenis && r.tanggal === tanggal && r.status === "terkirim");
}

async function jumatCheck(data: PiketData, friday: DateStr, today: DateStr) {
  const rec = sentRecord(data, "jumat", friday);
  if (!rec) return "belum dikirim, tidak ada yang ditanya";
  const rows = data.attendance.filter((a) => a.piket_id === rec.id && a.peran === "piket" && a.status === "");
  return deliverySummary(await sendChecks(data, rows, today)) || "tidak ada yang perlu ditanya (sudah ditanya hari ini atau sudah menjawab)";
}

async function bersihCheck(data: PiketData, saturday: DateStr, today: DateStr) {
  const rec = sentRecord(data, "bersih", saturday);
  if (!rec) return "belum dikirim, tidak ada yang ditanya";
  const rows = data.attendance.filter((a) => a.piket_id === rec.id && (a.peran === "leader" || a.peran === "anggota") && a.status !== "sudah" && a.status !== "berhalangan");
  return deliverySummary(await sendChecks(data, rows, today)) || "tidak ada yang perlu ditanya (sudah ditanya hari ini, sudah, atau berhalangan)";
}

/** Cleanup deadline passed: anyone not "sudah" owes kafaroh. Returns a one-line result for the owner. */
async function bersihClose(data: PiketData, saturday: DateStr): Promise<string> {
  const rec = sentRecord(data, "bersih", saturday);
  if (!rec) return "";
  const rows = data.attendance.filter((a) => a.piket_id === rec.id && (a.peran === "leader" || a.peran === "anggota"));
  for (const a of rows) {
    if (a.status !== "sudah" && a.kafaroh === "") {
      await updateAttendance(a.id, { kafaroh: "perlu", catatan: a.status === "belum" ? "menjawab belum" : a.status === "" ? "tidak menjawab" : a.catatan });
      a.kafaroh = "perlu";
    }
  }
  const done = rows.filter((a) => a.status === "sudah").map((a) => dn(data, a.nama));
  const owe = rows.filter((a) => a.kafaroh === "perlu").map((a) => dn(data, a.nama));
  return `Weekend lalu (${weekendPanjang(saturday, addDays(saturday, 1))}): sudah ${done.length ? done.join(", ") : "-"}; kafaroh ${owe.length ? owe.join(", ") : "-"}.`;
}

async function kafarohReminders(data: PiketData, today: DateStr) {
  const rows = data.attendance.filter((a) => a.kafaroh === "perlu" && monthKey(a.tanggal) < monthKey(today) && a.kafaroh_diingatkan !== today);
  const out: Delivery[] = [];
  for (const a of rows) {
    const d = await sendToPerson(
      data,
      a.nama,
      "kafaroh_pengingat",
      [dn(data, a.nama), weekendPanjang(a.tanggal, addDays(a.tanggal, 1)), data.settings.kafaroh],
      [
        { payload: `piket:kaf:${a.id}:sudah`, title: "Sudah" },
        { payload: `piket:kaf:${a.id}:belum`, title: "Belum" },
      ],
    );
    out.push(d);
    if (d.ok) await updateAttendance(a.id, { kafaroh_diingatkan: today });
  }
  return deliverySummary(out) || "tidak ada kafaroh yang tertunggak";
}

// ---------------------------------------------------------------------------
// Answers from the private messages (buttons)

export async function recordAnswer(kind: "cek" | "kaf", attendanceId: string, answer: "sudah" | "belum", from: string): Promise<string> {
  const data = await readPiket();
  const a = data.attendance.find((x) => x.id === attendanceId);
  if (!a) return "Maaf, data piket ini tidak ditemukan.";
  const person = findPerson(data.people, a.nama);
  const allowed = (person?.no_wa && samePhone(person.no_wa, from)) || env.adminPhones.some((p) => samePhone(p, from));
  if (!allowed) return "Maaf, tombol ini untuk petugas yang bersangkutan.";
  const today = todaySydney();

  if (kind === "kaf") {
    if (answer === "sudah") {
      await updateAttendance(a.id, { kafaroh: "lunas", kafaroh_lunas_pada: today });
      return "Alhamdulillah, jazakumullohu khoiro. Kafaroh tercatat sudah dibayar.";
    }
    return "Baik, jazakumullohu khoiro. Bot akan mengingatkan lagi minggu depan.";
  }

  if (a.status === "berhalangan") return "Antum tercatat berhalangan untuk piket ini. Jazakumullohu khoiro.";
  await updateAttendance(a.id, { status: answer });
  if (answer === "sudah") return `Alhamdulillah, jazakumullohu khoiro. Tercatat sudah melaksanakan ${cekWhat(a, today)}.`;
  if (a.jenis === "jumat") return "Baik, tercatat belum. Jazakumullohu khoiro atas jawabannya.";
  const deadline = bersihDeadline(a.tanggal);
  if (today < deadline) return `Baik. Piket masih bisa dikerjakan sampai Kamis, ${tanggalPanjang(deadline, false)} jam 7 malam. Nanti bot menanyakan lagi.`;
  return `Baik, tercatat belum. Mohon membayar kafaroh ${data.settings.kafaroh} melalui shodaqoh bulanan bulan depan. Jazakumullohu khoiro.`;
}

// ---------------------------------------------------------------------------
// The cron job

export interface PiketJobSummary {
  date: DateStr;
  hour: number;
  tasks: { kind: string; result: string }[];
}

export async function runPiketJob(opts: { date?: DateStr; hour?: number } = {}): Promise<PiketJobSummary> {
  const date = opts.date ?? todaySydney();
  const hour = opts.hour ?? sydneyHour();
  const summary: PiketJobSummary = { date, hour, tasks: [] };
  const data = await readPiket();
  let lastWeek = "";

  for (const task of dueTasks(date, hour)) {
    let result = "";
    try {
      switch (task.kind) {
        case "jumat_draft": {
          const d = await createJumatDraft(data, task.friday);
          if (!d) result = "sebelum tanggal mulai";
          else if (d.rec.diberitahu_pada) result = "sudah diberitahukan";
          else {
            const n = await notifyAdminsReady(data, d.rec);
            await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
            result = `${d.rec.anggota.join(", ")}; admin diberi tahu (${n})`;
          }
          break;
        }
        case "bersih_close":
          lastWeek = await bersihClose(data, task.saturday);
          result = lastWeek || "tidak ada minggu lalu";
          break;
        case "bersih_draft": {
          const d = await createBersihDraft(data, task.saturday);
          if (!d) result = "sebelum tanggal mulai";
          else if (d.rec.diberitahu_pada) result = "sudah diberitahukan";
          else {
            const n = await notifyAdminsReady(data, d.rec, lastWeek);
            await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
            result = `grup ${d.rec.grup}; admin diberi tahu (${n})`;
          }
          break;
        }
        case "jumat_nudge":
        case "bersih_nudge": {
          const rec = findRecord(data, task.kind === "jumat_nudge" ? "jumat" : "bersih", task.kind === "jumat_nudge" ? task.friday : task.saturday);
          if (!rec || rec.status !== "menunggu" || rec.diingatkan_pada) result = "tidak perlu";
          else {
            await notifyAdminsReady(data, rec);
            await updateRecord(rec.id, { diingatkan_pada: nowIso() });
            result = "admin diingatkan";
          }
          break;
        }
        case "jumat_check":
          result = await jumatCheck(data, task.friday, date);
          break;
        case "bersih_checkin":
        case "bersih_final":
          result = await bersihCheck(data, task.saturday, date);
          break;
        case "kafaroh_reminders":
          result = await kafarohReminders(data, date);
          break;
        case "khotbah_check": {
          const months = khotbahMonthsReady(data.khotbah, data.records, date);
          const done: string[] = [];
          for (const m of months) {
            const d = await createKhotbahDraft(data, m);
            if (!d.rec.diberitahu_pada) {
              await notifyAdminsReady(data, d.rec);
              await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
              done.push(m);
            }
          }
          result = done.length ? `admin diberi tahu: ${done.join(", ")}` : "tidak ada bulan baru yang lengkap";
          break;
        }
      }
    } catch (err) {
      result = `GAGAL: ${err instanceof Error ? err.message : String(err)}`;
      console.error("piket task failed", task, err);
    }
    summary.tasks.push({ kind: task.kind, result });
  }
  return summary;
}

/** Status of this month and next in the khotbah schedule, for the owner. */
export function khotbahStatusText(data: PiketData, today: DateStr): string {
  const months = [monthKey(today), monthKey(addDays(`${monthKey(today)}-28`, 7))];
  return months
    .map((m) => {
      const s = khotbahMonthStatus(data.khotbah, data.records, m);
      const missing = s.fridays.filter((f) => !s.filled.includes(f)).map((f) => tanggalPanjang(f, false));
      if (s.announced) return `${bulanTahun(m)}: sudah diumumkan.`;
      return `${bulanTahun(m)}: ${s.filled.length}/${s.fridays.length} Jumat terisi${missing.length ? ` (belum: ${missing.join(", ")})` : ", siap diumumkan"}.`;
    })
    .join("\n");
}
