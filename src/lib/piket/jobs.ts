import "server-only";
import { addDays, type DateStr, monthKey, nowIso, sydneyHour, todaySydney } from "../dates";
import { env } from "../env";
import type { Lang } from "../format";
import { translator } from "../i18n/shared";
import { samePhone } from "../phone";
import { insideWindow, sendButtons, sendList, sendTemplate, sendText, type ListRow, type SendResult } from "../whatsapp/client";
import {
  bersihAnggotaParams,
  bersihLeaderParams,
  bulanTahun,
  cekParams,
  jumatTugasParams,
  khotbahPengingatParams,
  lainPribadi,
  tanggalPanjang,
  temaLine,
  weekendPanjang,
} from "./messages";
import { canonicalName, displayName, findPerson, sameName } from "./people";
import { khotbahMonthStatus, khotbahMonthsReady } from "./rotation";
import { lainChecks, lainDraft, lainDue, lainRecords } from "./pengingat";
import { announcementFor, bersihDraft, findRecord, jumatDraft, khotbahDraft, lainValues, messaged, recipientsOf, recordLabel, recordWarnings, unavailableChange } from "./plan";
import { bersihDeadline, dueTasks, PIKET_HOURS, type Timetable } from "./schedule";
import { inTest, groupIdOf, groupNameOf, kindStep, pengingatOf, sendsPrivately, stepOn, targetGroup } from "./steps";
import { groupPostingEnabled, postAnnouncementToGroup } from "./group";
import { addAttendance, addRecord, readPiket, updateAttendance, updateRecord } from "./store";
import { fillPiketTemplate, type PiketTemplateName } from "./templates";
import type { Attendance, Pengingat, PiketData, PiketRecord } from "./types";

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
  uji = data.settings.modeUji,
): Promise<Delivery> {
  const person = findPerson(data.people, typed);
  const label = displayName(data.people, typed);
  const phone = person?.no_wa ?? "";
  if (uji) {
    const tagged = [`${params[0]} [uji, untuk ${label}${phone ? ` +${phone}` : ", belum ada nomor"}]`, ...params.slice(1)];
    const results = await Promise.all(env.adminPhones.map((a) => sendPiketMessage(a, name, tagged, buttons)));
    const failed = results.find((r) => !r.ok);
    return { nama: label, ok: !failed && results.length > 0, error: failed?.error ?? (results.length ? undefined : "ADMIN_PHONES kosong") };
  }
  if (!phone) return { nama: label, ok: false, error: "belum ada nomor" };
  const r = await sendPiketMessage(phone, name, params, buttons);
  return { nama: label, ok: r.ok, error: r.error };
}

/** The same for a text of our own, without a template: a pengingat made in chat, or a standard message with a part left out. */
async function sendOwnText(data: PiketData, typed: string, text: string, uji = data.settings.modeUji): Promise<Delivery> {
  const label = displayName(data.people, typed);
  const phone = findPerson(data.people, typed)?.no_wa ?? "";
  const send = async (to: string, body: string): Promise<SendResult> =>
    // Meta only takes free text within 24 hours of the person's last message; it accepts it anyway and drops it later.
    (await insideWindow(to)) ? sendText(to, body) : { ok: false, error: "di luar jendela 24 jam WhatsApp" };
  if (uji) {
    const tagged = `[uji, untuk ${label}${phone ? ` +${phone}` : ", belum ada nomor"}]\n\n${text}`;
    const results = await Promise.all(env.adminPhones.map((a) => send(a, tagged)));
    const failed = results.find((r) => !r.ok);
    return { nama: label, ok: !failed && results.length > 0, error: failed?.error ?? (results.length ? undefined : "ADMIN_PHONES kosong") };
  }
  if (!phone) return { nama: label, ok: false, error: "belum ada nomor" };
  const r = await send(phone, text);
  return { nama: label, ok: r.ok, error: r.error };
}

/** This file's own reasons in English; what a provider answered stays as it is. */
const ERROR_EN: Record<string, string> = {
  gagal: "failed",
  "belum ada nomor": "no number yet",
  "ADMIN_PHONES kosong": "ADMIN_PHONES is empty",
  "di luar jendela 24 jam WhatsApp": "outside WhatsApp's 24-hour window",
};
const errorText = (error: string, lang: Lang) => (lang === "en" && ERROR_EN[error]) || error;

function deliverySummary(list: Delivery[], lang: Lang = "id"): string {
  const t = translator(lang);
  const ok = list.filter((d) => d.ok).map((d) => d.nama);
  const bad = list.filter((d) => !d.ok);
  return [
    ok.length ? `✅ ${t("Terkirim ke", "Sent to")}: ${ok.join(", ")}` : "",
    bad.length ? `⚠️ ${t("Tidak terkirim", "Not sent")}: ${bad.map((d) => `${d.nama} (${errorText(d.error ?? "gagal", lang)})`).join(", ")}` : "",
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

export async function createLainDraft(data: PiketData, p: Pengingat, tanggal: DateStr): Promise<{ rec: PiketRecord; created: boolean }> {
  const existing = lainRecords(data.records, p.id).find((r) => r.tanggal === tanggal && r.status !== "batal");
  if (existing) return { rec: existing, created: false };
  const rec = await addRecord(lainDraft(data, p, tanggal));
  data.records.push(rec);
  return { rec, created: true };
}

/** Did an admin cancel this date? Then the job leaves it alone. */
const cancelled = (data: PiketData, jenis: PiketRecord["jenis"], tanggal: DateStr) =>
  !findRecord(data, jenis, tanggal) && data.records.some((r) => r.jenis === jenis && r.tanggal === tanggal && r.status === "batal");

// ---------------------------------------------------------------------------
// Owner preview and approval (WhatsApp)

const admPayload = (rec: PiketRecord, action: string, name?: string) => `piket:adm:${rec.id}:${action}${name ? `:${name}` : ""}`;

/** Tell the admins a draft is ready: the preview itself if their window is open, else the template. */
export async function notifyAdminsReady(data: PiketData, rec: PiketRecord, extra = ""): Promise<number> {
  let sent = 0;
  for (const admin of env.adminPhones) {
    const r = (await insideWindow(admin))
      ? await sendPreview(admin, data, rec, extra)
      : await sendTemplate(admin, { name: "piket_siap_admin", lang: "id", params: [recordLabel(rec, data)], quickReplies: [admPayload(rec, "lihat")] });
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
    return sendText(to, `☝️ Pengumuman ${recordLabel(rec, data)}. ${rec.status === "batal" ? "Dibatalkan" : "Sudah dikirim"}${rec.dikirim_pada ? ` (${formatTime(rec.dikirim_pada)})` : ""}.`);
  }
  const warnings = recordWarnings(data, rec);
  const target = targetGroup(data, rec);
  const priv = sendsPrivately(data, rec);
  const kafaroh = stepOn(data, rec, "kafaroh");
  const where = !stepOn(data, rec, "grup")
    ? "Tidak dikirim ke grup (langkah itu dimatikan)."
    : groupPostingEnabled(groupIdOf(target)) && !inTest(data, rec)
      ? `Cek dulu; setelah disetujui, bot mengirimnya ke grup${target ? ` ${groupNameOf(target)}` : ""}.`
      : `Cek dulu, lalu teruskan ke grup${target ? ` ${groupNameOf(target)}` : ""}.`;
  const lines = [`☝️ Pengumuman ${recordLabel(rec, data)}. ${where}`];
  if (extra) lines.push("", extra);
  if (rec.jenis === "jumat") {
    lines.push("", "Ada yang berhalangan? Pilih namanya; bot menggantinya dengan orang berikutnya dan membuat ulang pengumumannya.");
    if (rec.dilewati.length) lines.push(`Dilewati minggu ini: ${rec.dilewati.map((n) => dn(data, n)).join(", ")}`);
    if (rec.ditunda_akhir.length) lines.push(`Pindah ke minggu depan (jadi khotib/muadzin): ${rec.ditunda_akhir.map((n) => dn(data, n)).join(", ")}`);
  } else if (rec.jenis === "bersih") {
    lines.push("", `Ada yang berhalangan? Pilih namanya. Ia tetap tercantum${kafaroh ? `, dicatat kafaroh ${data.settings.kafaroh}` : ""}, dan leader yang membagi tugasnya.`);
    if (rec.ditandai.length) lines.push(`Berhalangan: ${rec.ditandai.map((n) => dn(data, n)).join(", ")}`);
  } else if (rec.jenis === "lain" && (rec.anggota.length || rec.ditandai.length)) {
    lines.push("", "Ada yang berhalangan? Pilih namanya; ia dikeluarkan dari pengumuman ini.");
    if (rec.ditandai.length) lines.push(`Berhalangan: ${rec.ditandai.map((n) => dn(data, n)).join(", ")}`);
  }
  if (warnings.length) lines.push("", ...warnings.map((w) => `⚠️ ${w}`));
  if (!priv && rec.jenis !== "khotbah" && rec.anggota.length) lines.push("", "Pesan pribadi ke petugas dimatikan.");
  if (inTest(data, rec) && priv) lines.push("", "Mode uji: pesan pribadi dikirim ke nomor admin, bukan ke petugas.");
  lines.push("", "Kalau sudah benar, pilih ✅ Siap, kirim.");

  const rows: ListRow[] = [];
  if (rec.jenis === "jumat") {
    for (const n of rec.anggota) rows.push({ id: admPayload(rec, "x", n), title: `❌ ${dn(data, n)}`, description: "Berhalangan, ganti orang berikutnya" });
    for (const n of rec.ditandai) rows.push({ id: admPayload(rec, "u", n), title: `↩️ ${dn(data, n)}`, description: "Batal berhalangan" });
  } else if (rec.jenis === "lain") {
    for (const n of rec.anggota) rows.push({ id: admPayload(rec, "x", n), title: `❌ ${dn(data, n)}`, description: "Berhalangan, keluarkan" });
    for (const n of rec.ditandai) rows.push({ id: admPayload(rec, "u", n), title: `↩️ ${dn(data, n)}`, description: "Batal berhalangan" });
  } else if (rec.jenis === "bersih") {
    for (const n of rec.anggota) {
      const marked = rec.ditandai.some((m) => sameName(m, n));
      rows.push(
        marked
          ? { id: admPayload(rec, "u", n), title: `↩️ ${dn(data, n)}`, description: "Batal berhalangan" }
          : { id: admPayload(rec, "x", n), title: `❌ ${dn(data, n)}`, description: kafaroh ? `Berhalangan (kafaroh ${data.settings.kafaroh})` : "Berhalangan" },
      );
    }
  }
  const siap: ListRow = { id: admPayload(rec, "siap"), title: "✅ Siap, kirim", description: priv ? "Kirim pesan pribadi ke petugas" : "Tandai sudah dicek" };
  return sendList(to, lines.join("\n"), "Pilih", [...rows.slice(0, 9), siap]);
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });
}

/** The owner marks someone unavailable (`unmark` to undo). Returns the updated week. */
export async function setUnavailable(recId: string, name: string, unavailable: boolean, lang: Lang = "id"): Promise<{ ok: boolean; message: string; rec?: PiketRecord; data?: PiketData }> {
  const data = await readPiket();
  const rec = data.records.find((r) => r.id === recId);
  if (!rec) return { ok: false, message: translator(lang)("Jadwal tidak ditemukan.", "Schedule not found.") };
  const change = unavailableChange(data, rec, name, unavailable, lang);
  if (!change.ok) return change;
  const { patch, message } = change;
  await updateRecord(rec.id, patch);
  const updated = { ...rec, ...patch };
  data.records = data.records.map((r) => (r.id === rec.id ? updated : r));
  return { ok: true, message, rec: updated, data };
}

/** The owner approves: record who's on duty, then send every private message. `lang` is only for the result shown to them. */
export async function approveRecord(recId: string, lang: Lang = "id"): Promise<{ ok: boolean; message: string; /** The announcement still has to be forwarded to the group by hand. */ forward?: boolean }> {
  const data = await readPiket();
  const rec = data.records.find((r) => r.id === recId);
  if (!rec) return { ok: false, message: translator(lang)("Jadwal tidak ditemukan.", "Schedule not found.") };
  if (rec.status !== "menunggu") return { ok: false, message: translator(lang)(
        `Pesan ${recordLabel(rec, data)} ${rec.status === "batal" ? "dibatalkan" : "sudah dikirim"}${rec.dikirim_pada ? ` (${formatTime(rec.dikirim_pada)})` : ""}.`,
        `The messages for ${recordLabel(rec, data, "en")} ${rec.status === "batal" ? "were cancelled" : "have already been sent"}${rec.dikirim_pada ? ` (${formatTime(rec.dikirim_pada)})` : ""}.`,
      ),
    };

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
    for (const a of rows.filter((r) => messaged(data, rec, r.peran))) {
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
    const kafaroh = stepOn(data, rec, "kafaroh");
    const isAbsent = (n: string) => rec.ditandai.some((m) => sameName(m, n));
    const rows = await addAttendance(
      recipientsOf(data, rec).map((r) => ({
        piket_id: rec.id,
        jenis: "bersih" as const,
        tanggal: rec.tanggal,
        nama: r.nama,
        peran: r.peran,
        status: isAbsent(r.nama) ? ("berhalangan" as const) : ("" as const),
        kafaroh: kafaroh && isAbsent(r.nama) ? ("perlu" as const) : ("" as const),
        kafaroh_lunas_pada: "",
        dicek_pada: "",
        kafaroh_diingatkan: "",
        catatan: isAbsent(r.nama) ? "ditandai berhalangan oleh admin" : "",
      })),
    );
    const leader = rec.anggota[0] ?? "";
    const others = rec.anggota.slice(1).map((n) => `${dn(data, n)}${isAbsent(n) ? " (berhalangan)" : ""}`);
    for (const a of rows.filter((r) => messaged(data, rec, r.peran))) {
      const name = dn(data, a.nama);
      const params = bersihAnggotaParams(name, rec.tanggal, sunday, dn(data, leader), deadline, s.kafaroh);
      if (a.peran === "leader") deliveries.push(await sendToPerson(data, a.nama, "piket_bersih_leader", bersihLeaderParams(name, rec.tanggal, sunday, others, deadline)));
      else if (a.status !== "berhalangan")
        deliveries.push(
          kafaroh
            ? await sendToPerson(data, a.nama, "piket_bersih_anggota", params)
            : await sendOwnText(data, a.nama, fillPiketTemplate("piket_bersih_anggota", params).replace(/Bagi yang tidak melaksanakan[^\n]*\n\n/, "")),
        );
    }
  } else if (rec.jenis === "lain") {
    const p = pengingatOf(data, rec);
    const rows = await addAttendance(
      recipientsOf(data, rec).map((r) => ({
        piket_id: rec.id,
        jenis: "lain" as const,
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
    for (const a of rows.filter((r) => messaged(data, rec, r.peran))) deliveries.push(await sendOwnText(data, a.nama, lainPribadi(dn(data, a.nama), lainValues(data, rec), p?.teks_pribadi), inTest(data, rec)));
  } else if (messaged(data, rec, "khotib")) {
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

  // v2: with a gateway and a group to send to, the announcement goes into the group too (no manual forward).
  const toGroup = stepOn(data, rec, "grup");
  const group = toGroup
    ? await postAnnouncementToGroup(announcementFor(data, rec), inTest(data, rec), groupIdOf(targetGroup(data, rec))).catch((err) => ({
        line: [
          `Pengumuman ke grup gagal: ${err instanceof Error ? err.message : String(err)}`,
          `The announcement to the group failed: ${err instanceof Error ? err.message : String(err)}`,
        ] as const,
        posted: false,
      }))
    : { line: null, posted: false };
  const summaryIn = (l: Lang) => {
    const t = translator(l);
    const people = deliverySummary(deliveries, l) || (rec.jenis !== "lain" && sendsPrivately(data, rec) ? t("Tidak ada penerima.", "Nobody to send to.") : "");
    return [people, group.line ? t(...group.line) : ""].filter(Boolean).join("\n");
  };
  await updateRecord(rec.id, { catatan: summaryIn("id").replace(/\n/g, " · ").slice(0, 900) });
  const wentOut = deliveries.length > 0 || group.posted;
  const head = translator(lang)(
    `${wentOut ? "Pesan" : "Pengumuman"} ${recordLabel(rec, data)} ${wentOut ? "dikirim" : "sudah dicek"}.`,
    wentOut ? `Messages for ${recordLabel(rec, data, "en")} sent.` : `Announcement for ${recordLabel(rec, data, "en")} checked.`,
  );
  return { ok: true, message: [head, summaryIn(lang)].filter(Boolean).join("\n"), forward: toGroup && !group.posted };
}

/** Tell the admins about a draft, or send it at once when it doesn't wait for a check. Returns a line for the job's summary. */
async function readyOrSend(data: PiketData, rec: PiketRecord, extra = ""): Promise<string> {
  await updateRecord(rec.id, { diberitahu_pada: nowIso() });
  if (stepOn(data, rec, "persetujuan")) return `admin diberi tahu (${await notifyAdminsReady(data, rec, extra)})`;
  const r = await approveRecord(rec.id);
  // Quiet when all went well; the admins hear about what failed or still has to be forwarded.
  const failed = r.message.includes("⚠️") || r.message.includes("gagal");
  if (r.forward || failed || !r.ok || extra) {
    for (const admin of env.adminPhones) {
      if (r.forward) await sendText(admin, announcementFor(data, rec));
      await sendText(admin, [r.message, r.forward ? "Mohon teruskan pengumuman di atas ke grup." : "", extra].filter(Boolean).join("\n\n"));
    }
  }
  return `dikirim tanpa dicek: ${r.message.replace(/\n/g, " · ")}`;
}

// ---------------------------------------------------------------------------
// Sudah / Belum checks, closing cleanup weeks, kafaroh

const cekButtons = (a: Attendance) => [
  { payload: `piket:cek:${a.id}:sudah`, title: "Sudah" },
  { payload: `piket:cek:${a.id}:belum`, title: "Belum" },
];

function cekWhat(data: PiketData, a: Attendance, today: DateStr): string {
  if (a.jenis === "jumat") return a.tanggal === today ? `piket Jumatan hari ini (${tanggalPanjang(a.tanggal, false)})` : `piket Jumatan ${tanggalPanjang(a.tanggal, false)}`;
  if (a.jenis === "lain") {
    const rec = data.records.find((r) => r.id === a.piket_id);
    return rec ? recordLabel(rec, data) : `piket ${tanggalPanjang(a.tanggal, false)}`;
  }
  return `piket bersih masjid weekend ${weekendPanjang(a.tanggal, addDays(a.tanggal, 1))}`;
}

async function sendChecks(data: PiketData, rows: Attendance[], today: DateStr): Promise<Delivery[]> {
  const out: Delivery[] = [];
  for (const a of rows) {
    if (a.dicek_pada === today) continue;
    const rec = data.records.find((r) => r.id === a.piket_id);
    const uji = rec ? inTest(data, rec) : data.settings.modeUji;
    const d = await sendToPerson(data, a.nama, "piket_cek", cekParams(dn(data, a.nama), cekWhat(data, a, today)), cekButtons(a), uji);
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

/** Cleanup deadline passed: anyone not "sudah" owes kafaroh (unless that step is off). Returns a one-line result for the owner. */
async function bersihClose(data: PiketData, saturday: DateStr): Promise<string> {
  const rec = sentRecord(data, "bersih", saturday);
  if (!rec) return "";
  const rows = data.attendance.filter((a) => a.piket_id === rec.id && (a.peran === "leader" || a.peran === "anggota"));
  const kafaroh = kindStep(data, "bersih", "kafaroh");
  // Someone who was never asked can't owe anything for not answering.
  const asked = kindStep(data, "bersih", "cek");
  for (const a of kafaroh ? rows : []) {
    if (a.status !== "sudah" && a.kafaroh === "" && (asked || a.status !== "")) {
      await updateAttendance(a.id, { kafaroh: "perlu", catatan: a.status === "belum" ? "menjawab belum" : a.status === "" ? "tidak menjawab" : a.catatan });
      a.kafaroh = "perlu";
    }
  }
  const done = rows.filter((a) => a.status === "sudah").map((a) => dn(data, a.nama));
  const owe = rows.filter((a) => a.kafaroh === "perlu").map((a) => dn(data, a.nama));
  return `Weekend lalu (${weekendPanjang(saturday, addDays(saturday, 1))}): sudah ${done.length ? done.join(", ") : "-"}${kafaroh ? `; kafaroh ${owe.length ? owe.join(", ") : "-"}` : ""}.`;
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
  if (answer === "sudah") return `Alhamdulillah, jazakumullohu khoiro. Tercatat sudah melaksanakan ${cekWhat(data, a, today)}.`;
  if (a.jenis !== "bersih") return "Baik, tercatat belum. Jazakumullohu khoiro atas jawabannya.";
  const deadline = bersihDeadline(a.tanggal);
  if (today < deadline) return `Baik. Piket masih bisa dikerjakan sampai Kamis, ${tanggalPanjang(deadline, false)} jam 7 malam. Nanti bot menanyakan lagi.`;
  if (!kindStep(data, "bersih", "kafaroh")) return "Baik, tercatat belum. Jazakumullohu khoiro atas jawabannya.";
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

  const on: Timetable["on"] = (kind, step) => kindStep(data, kind, step);
  const tasks = dueTasks(date, hour, { jumatHmin: data.settings.jumatHmin, bersihHmin: data.settings.bersihHmin, on });
  for (const task of tasks) {
    let result = "";
    try {
      switch (task.kind) {
        case "jumat_draft": {
          if (cancelled(data, "jumat", task.friday)) {
            result = "dibatalkan admin";
            break;
          }
          const d = await createJumatDraft(data, task.friday);
          if (!d) result = "sebelum tanggal mulai";
          else if (d.rec.diberitahu_pada) result = "sudah diberitahukan";
          else result = `${d.rec.anggota.join(", ")}; ${await readyOrSend(data, d.rec)}`;
          break;
        }
        case "bersih_close":
          lastWeek = await bersihClose(data, task.saturday);
          result = lastWeek || "tidak ada minggu lalu";
          // Normally shown with this weekend's draft, made in the same run; on its own when that comes on another day.
          if (lastWeek && !tasks.some((t) => t.kind === "bersih_draft")) {
            for (const admin of env.adminPhones) await sendText(admin, `Piket bersih masjid. ${lastWeek}`);
          }
          break;
        case "bersih_draft": {
          if (cancelled(data, "bersih", task.saturday)) {
            result = "dibatalkan admin";
            break;
          }
          const d = await createBersihDraft(data, task.saturday);
          if (!d) result = "sebelum tanggal mulai";
          else if (d.rec.diberitahu_pada) result = "sudah diberitahukan";
          else result = `grup ${d.rec.grup}; ${await readyOrSend(data, d.rec, lastWeek)}`;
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
          const months = khotbahMonthsReady(data.khotbah, data.records, date).filter((m) => !cancelled(data, "khotbah", `${m}-01`));
          const done: string[] = [];
          for (const m of months) {
            const d = await createKhotbahDraft(data, m);
            if (!d.rec.diberitahu_pada) {
              await readyOrSend(data, d.rec);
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
  summary.tasks.push(...(await runPengingat(data, date, hour)));
  return summary;
}

/** The pengingat made in chat: new dates that are due, one nudge for drafts still waiting, and the Sudah/Belum questions. */
async function runPengingat(data: PiketData, date: DateStr, hour: number): Promise<PiketJobSummary["tasks"]> {
  const out: PiketJobSummary["tasks"] = [];
  const step = async (kind: string, name: string, run: () => Promise<string>) => {
    try {
      out.push({ kind, result: `${name}: ${await run()}` });
    } catch (err) {
      out.push({ kind, result: `${name}: GAGAL: ${err instanceof Error ? err.message : String(err)}` });
      console.error("pengingat failed", kind, name, err);
    }
  };
  if (hour === PIKET_HOURS[0]) {
    const waiting = data.records.filter((r) => r.jenis === "lain" && r.status === "menunggu" && r.diberitahu_pada && !r.diingatkan_pada && r.tanggal >= date);
    for (const rec of waiting) {
      if (!stepOn(data, rec, "ingat_admin") || pengingatOf(data, rec)?.aktif !== "ya") continue;
      await step("pengingat_nudge", recordLabel(rec, data), async () => {
        await notifyAdminsReady(data, rec);
        await updateRecord(rec.id, { diingatkan_pada: nowIso() });
        return "admin diingatkan";
      });
    }
  }
  for (const { p, tanggal } of lainDue(data, date, hour)) {
    await step("pengingat", `${p.nama} ${tanggal}`, async () => readyOrSend(data, (await createLainDraft(data, p, tanggal)).rec));
  }
  for (const rec of lainChecks(data, date, hour)) {
    const rows = data.attendance.filter((a) => a.piket_id === rec.id && a.status === "");
    await step("pengingat_cek", recordLabel(rec, data), async () => deliverySummary(await sendChecks(data, rows, date)) || "tidak ada yang perlu ditanya");
  }
  return out;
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
