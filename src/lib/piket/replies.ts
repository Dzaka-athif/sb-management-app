import "server-only";
import { nowIso, todaySydney } from "../dates";
import { isAdminPhone } from "../env";
import { sendText } from "../whatsapp/client";
import { approveRecord, createKhotbahDraft, khotbahStatusText, recordAnswer, sendPreview, setUnavailable } from "./jobs";
import { khotbahMonthsReady } from "./rotation";
import { readPiket, updateRecord } from "./store";
import { invalidatePiketFromRoute } from "./cached";

/**
 * Buttons from piket messages. Payloads:
 *   piket:adm:<weekId>:lihat | siap | x:<name> | u:<name>   (admins)
 *   piket:cek:<attendanceId>:sudah | belum                   (people on duty)
 *   piket:kaf:<attendanceId>:sudah | belum                   (kafaroh)
 */
export function isPiketPayload(id: string | undefined | null): id is string {
  return !!id && id.startsWith("piket:");
}

export async function handlePiketButton(from: string, payload: string): Promise<void> {
  const [, kind, id, action, ...rest] = payload.split(":");
  const name = rest.join(":");
  try {
    if (kind === "cek" || kind === "kaf") {
      const answer = action === "sudah" ? "sudah" : "belum";
      await sendText(from, await recordAnswer(kind, id, answer, from));
      return;
    }
    if (kind !== "adm") return;
    if (!isAdminPhone(from)) {
      await sendText(from, "Maaf, tombol ini khusus admin.");
      return;
    }
    if (action === "lihat") {
      const data = await readPiket();
      const rec = data.records.find((r) => r.id === id);
      if (!rec) await sendText(from, "Jadwal tidak ditemukan.");
      else await sendPreview(from, data, rec);
      return;
    }
    if (action === "siap") {
      const r = await approveRecord(id);
      await sendText(from, r.ok && r.forward ? `${r.message}\n\nJangan lupa teruskan pengumuman di atas ke grup.` : r.message);
      return;
    }
    if (action === "x" || action === "u") {
      const r = await setUnavailable(id, name, action === "x");
      if (!r.ok || !r.rec || !r.data) {
        await sendText(from, r.message);
        return;
      }
      await sendPreview(from, r.data, r.rec, `✏️ ${r.message}`);
    }
  } finally {
    invalidatePiketFromRoute();
  }
}

/** Admin text commands: "khotbah" and "piket" (or "pengingat"). Returns false if the text isn't one. */
export async function handlePiketCommand(from: string, text: string): Promise<boolean> {
  const t = text.trim().toLowerCase();
  if (t !== "khotbah" && t !== "khutbah" && t !== "piket" && t !== "pengingat") return false;
  const data = await readPiket();
  const today = todaySydney();

  if (t === "piket" || t === "pengingat") {
    const pending = data.records.filter((r) => r.status === "menunggu").sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    if (!pending.length) {
      await sendText(from, "Tidak ada pengumuman yang menunggu dicek.\n\nKetik *khotbah* untuk status jadwal khotbah. Untuk mengubah piket, orang atau jadwal, tulis saja perubahannya di sini.");
      return true;
    }
    for (const rec of pending) await sendPreview(from, data, rec);
    return true;
  }

  const months = khotbahMonthsReady(data.khotbah, data.records, today);
  if (!months.length) {
    await sendText(from, `${khotbahStatusText(data, today)}\n\nTulis khotib dan muadzinnya di sini (atau kirim foto jadwalnya), atau isi tab JadwalKhotbah; pengumuman dibuat begitu satu bulan lengkap.`);
    return true;
  }
  for (const m of months) {
    const d = await createKhotbahDraft(data, m);
    await sendPreview(from, data, d.rec);
    if (!d.rec.diberitahu_pada) await updateRecord(d.rec.id, { diberitahu_pada: nowIso() });
  }
  invalidatePiketFromRoute();
  return true;
}
