import "server-only";
import { nowIso, sydneyDate, todaySydney } from "../dates";
import { clearBotSession, getBotSession, readSnapshot, readWaLogs, setBotSession } from "../db/store";
import { storeGroupPhoto } from "../blob";
import { env, isAdminPhone } from "../env";
import { currentGateway } from "../gateway";
import { applyChanges } from "../piket/apply";
import { applyAbsen, readMembers } from "./absensi-sheet";
import { spreadsheetId } from "./pengajar";
import { applyEdits } from "./sheet-access";
import { sheetsFor } from "./sheet-list";
import { sendPreview } from "../piket/jobs";
import { sendImage, sendText as sendLogged, uploadMedia } from "../whatsapp/client";
import { runAgent } from "./agent";
import { renderCalendarPng } from "./calendar-image";
import { sendReply } from "./handle";
import { type LoadedMedia, PDF_TYPE } from "./media";
import { ASISTEN_JENIS, type Contact, DRAFT_TTL_MINUTES, type Draft, type DraftItem, draftMemory, draftPreviews, type PrivateAccess, privateAccess, readableGroups, uniqueContacts, withProgramMessages } from "./private-logic";
import { infoFor, standInGroups } from "./group-info";
import { failureText, withNotice } from "./long-answer";
import { type AsistenGroup, type HistoryMessage, idDigits, privateChatId } from "./schema";
import { addLog, answersToday, archiveMessages, pushHistory, readAsisten, readCalendar } from "./store";
import type { OutFile } from "./tools";

/**
 * The assistant in a private chat with the bot's number (spec §17.6), so work
 * on an announcement or a calendar doesn't fill a group. The admin program
 * answers its own commands first (see whatsapp/handler.ts); what it doesn't
 * know comes here. Messages for groups or other people are drafts until the
 * user answers "ya".
 */

/** Private messages kept as the chat's short-term memory. */
const PRIVATE_RIWAYAT = 40;

const LIMIT = "Maaf, batas jawaban asisten untuk hari ini sudah tercapai. Insya Alloh besok bisa lagi.";

/** Every message from here is marked as the assistant's in the WA log (see `withProgramMessages`). */
const sendText = (to: string, text: string) => sendLogged(to, text, ASISTEN_JENIS);

const draftKey = (from: string) => `${idDigits(from)}#asisten-draf`;

/** Who may use the private assistant: reads the permit list (one Sheet read). */
export async function readPrivateAccess(from: string): Promise<PrivateAccess> {
  const data = await readAsisten({ withLogs: false });
  return privateAccess(from, data.settings, data.users, env.adminPhones);
}

/** A draft from the last answer, still waiting for "ya". */
export async function pendingDraft(from: string): Promise<Draft | null> {
  const d = await getBotSession<Draft>(draftKey(from));
  return d && Array.isArray(d.items) && (d.items.length || d.perubahan?.isi?.length || d.absensi?.isi?.length || d.sheet?.isi?.length) ? d : null;
}

export interface PrivateRequest {
  from: string;
  /** Message id, to skip a delivery the gateway retries. */
  id?: string;
  name?: string;
  text: string;
  image?: LoadedMedia | null;
  /** Why the file that came with it can't be read. */
  imageError?: string;
  /** A document's name, to remember it by. */
  filename?: string;
  /** What the admin program already tried with this message. */
  note?: string;
}

export async function handlePrivateMessage(req: PrivateRequest, access: PrivateAccess): Promise<void> {
  const [data, waLogs] = await Promise.all([
    readAsisten(),
    // Extra context only: without it the assistant still answers.
    readWaLogs().catch((err) => {
      console.error("[asisten] WA log not readable", err);
      return [];
    }),
  ]);
  const chatId = privateChatId(req.from);
  const name = req.name || access.nama || env.contactNames.get(idDigits(req.from)) || req.from;
  const history = data.history.get(chatId)?.messages ?? [];
  if (req.id && history.some((h) => h.id === req.id)) return;

  const incoming: HistoryMessage = {
    ...(req.id ? { id: req.id } : {}),
    at: nowIso(),
    from: req.from,
    name,
    text: [req.image ? (req.image.mime === PDF_TYPE ? "[PDF]" : "[gambar]") : req.imageError ? "[berkas tidak terbaca]" : "", req.text].filter(Boolean).join(" ") || "[pesan kosong]",
  };
  if (req.image) {
    // Keep the picture, so the next messages ("ya, Januari 2027") can still be about it. Deleted with the groups' photos.
    const media = await storeGroupPhoto(req.image.bytes, req.image.mime, "pribadi").catch((err) => {
      console.error("[asisten] picture not kept", err);
      return "";
    });
    if (media) Object.assign(incoming, { media, text: req.text || (req.image.mime === PDF_TYPE && req.filename) || "[lampiran]" });
  }
  const remember = (reply: string) => pushHistory(chatId, [incoming, { at: nowIso(), from: "bot", text: reply }], PRIVATE_RIWAYAT);

  if (answersToday(data.logs, chatId) >= data.settings.batasHarian) {
    const told = data.logs.some((l) => l.grup_id === chatId && l.status === "batas" && !!l.dibuat_pada && sydneyDate(new Date(l.dibuat_pada)) === todaySydney());
    if (!told) await sendText(req.from, LIMIT);
    await addLog({ grup_id: chatId, dari: name, permintaan: req.text, jawaban: told ? "(diam)" : LIMIT, alat: "", status: "batas", token_masuk: 0, token_keluar: 0 });
    return;
  }

  // Any new message ends a waiting draft; the assistant makes it again if the user is revising it.
  const pending = await pendingDraft(req.from);
  if (pending) await clearBotSession(draftKey(req.from));

  const groups = readableGroups(access, data.groups);
  const chat: AsistenGroup = { id: chatId, nama: `Chat pribadi ${name}`, aktif: true, siapa: "admin", riwayat: PRIVATE_RIWAYAT, instruksi: "", ditemukan_pada: "", diperbarui_pada: "", tab_chat: "", pribadi: false, baca_semua: false };
  const peran = access.pengurus ? "pengurus" : `anggota grup ${groups.map((g) => g.nama || g.id).join(", ") || "-"}`;

  try {
    const admin = isAdminPhone(req.from);
    const sheets = sheetsFor(data.sheets, admin ? "admin" : access.pengurus ? "pengurus" : "anggota");
    const absensi = sheets.find((s) => s.jenis === "absensi");
    const absensiId = admin && absensi ? spreadsheetId(absensi.link) : "";
    const [known, jamaah] = await Promise.all([
      access.pengurus ? contacts(data.users) : [],
      // Extra names and numbers only: without them the assistant still answers.
      absensiId
        ? readMembers(absensiId).catch((err) => {
            console.error("[asisten] jamaah not readable", err);
            return null;
          })
        : [],
    ]);
    const result = await withNotice((text) => sendText(req.from, text), () => runAgent({
      group: chat,
      sheets,
      history: withProgramMessages(history, waLogs, { from: req.from, name, now: Date.now(), keep: PRIVATE_RIWAYAT, currentId: req.id }),
      notes: data.notes.filter((n) => n.grup_id === chatId || n.grup_id === "*"),
      senderName: name,
      senderId: req.from,
      request: req.text,
      today: todaySydney(),
      image: req.image ?? null,
      imageUrl: incoming.media,
      imageError: req.imageError,
      private: {
        pengurus: access.pengurus,
        admin,
        nomor: req.from,
        peran,
        groups,
        standIns: access.pengurus ? standInGroups(data.infos, data.groups) : [],
        infos: access.pengurus ? data.infos : data.infos.filter((i) => groups.some((g) => infoFor(g, data.infos) === i)),
        history: data.history,
        allNotes: data.notes,
        contacts: jamaah?.length ? uniqueContacts([...known, ...jamaah]) : known,
        absensiId,
        absensiUbah: absensi?.akses === "ubah",
        jamaahTerbaca: jamaah !== null,
        pendingDraft: pending,
        note: req.note,
      },
    }));
    if (result.text || result.files.length) await replyPrivately(req.from, result.text, result.files);
    const draft = result.draft ?? null;
    if (draft) {
      // Only one question waits at a time: the next "ya" is for this draft, not an older admin command.
      await clearBotSession(req.from);
      await setBotSession(draftKey(req.from), draft, DRAFT_TTL_MINUTES);
      for (const part of draftPreviews(draft)) await sendText(req.from, part);
    }
    const labels = result.files.map((f) => `[${f.label}]`);
    const remembered = [result.text, ...labels, draft ? draftMemory(draft) : ""].filter(Boolean).join("\n");
    await Promise.all([
      remember(remembered),
      addLog({ grup_id: chatId, dari: name, permintaan: req.text, jawaban: remembered, alat: result.tools.join(", "), status: result.demo ? "demo" : "ok", token_masuk: result.inputTokens, token_keluar: result.outputTokens }),
    ]);
  } catch (err) {
    console.error("[asisten] private answer failed", chatId, err);
    await sendText(req.from, failureText(err)).catch(() => {});
    await addLog({ grup_id: chatId, dari: name, permintaan: req.text, jawaban: err instanceof Error ? err.message : String(err), alat: "", status: "error", token_masuk: 0, token_keluar: 0 }).catch(() => {});
  }
}

/** "ya" / "tidak" to a waiting draft. */
export async function answerDraft(from: string, send: boolean, id?: string): Promise<void> {
  const draft = await pendingDraft(from);
  await clearBotSession(draftKey(from));
  if (!draft) return;
  const chatId = privateChatId(from);
  const yesNo: HistoryMessage = { ...(id ? { id } : {}), at: nowIso(), from, text: send ? "ya" : "tidak" };
  if (!send) {
    const text = `Dibatalkan, tidak ada yang ${[draft.perubahan || draft.absensi || draft.sheet ? "diubah" : "", draft.items.length ? "dikirim" : ""].filter(Boolean).join(" atau ")}.`;
    await sendText(from, text);
    await pushHistory(chatId, [yesNo, { at: nowIso(), from: "bot", text }], PRIVATE_RIWAYAT);
    return;
  }

  const lines: string[] = [];
  let saved: Awaited<ReturnType<typeof applyChanges>> | null = null;
  if (draft.perubahan) {
    // Asked again here: only the admin's own "ya" saves.
    saved = !isAdminPhone(from)
      ? { ok: false, message: "Pengingat hanya bisa diubah oleh admin." }
      : await applyChanges(draft.perubahan).catch((err) => {
          console.error("[asisten] changes not saved", err);
          return { ok: false as const, failed: true, message: err instanceof Error ? err.message : String(err) };
        });
    lines.push(saved.ok
        ? "✅ Tersimpan."
        : `${"failed" in saved ? `❌ Gagal menyimpan, mungkin baru sebagian (${saved.message}). Tanya dulu keadaannya sekarang sebelum mengulang.` : `❌ Belum disimpan. ${saved.message} Tulis lagi perubahannya bila masih perlu.`}${draft.items.length ? " Pesannya juga tidak dikirim." : ""}`);
  }
  let noted: { ok: boolean } | null = null;
  if (draft.absensi) {
    const r = !isAdminPhone(from)
      ? { ok: false as const, message: "Absensi hanya bisa diubah oleh admin." }
      : await applyAbsen(draft.absensi).catch((err) => {
          console.error("[asisten] attendance not saved", err);
          return { ok: false as const, message: `Sheet absensi tidak bisa ditulis (${err instanceof Error ? err.message : String(err)}).` };
        });
    noted = r;
    lines.push(r.ok ? "✅ Absensi tersimpan." : `❌ Absensi belum disimpan. ${r.message} Minta lagi bila masih perlu.${draft.items.length ? " Pesannya juga tidak dikirim." : ""}`);
  }
  let written: { ok: boolean } | null = null;
  if (draft.sheet) {
    const r = !isAdminPhone(from)
      ? { ok: false as const, message: "Google Sheet hanya bisa diubah oleh admin." }
      : await applyEdits(draft.sheet).catch((err) => {
          console.error("[asisten] sheet not saved", err);
          return { ok: false as const, message: `Sheetnya tidak bisa ditulis (${err instanceof Error ? err.message : String(err)}). Pastikan dibagikan ke akun aplikasi sebagai Editor.` };
        });
    written = r;
    lines.push(r.ok ? "✅ Google Sheet tersimpan." : `❌ Google Sheet belum disimpan. ${r.message} Minta lagi bila masih perlu.${draft.items.length ? " Pesannya juga tidak dikirim." : ""}`);
  }
  const items = [saved, noted, written].some((r) => r && !r.ok) ? [] : draft.items;
  const data = items.length ? await readAsisten({ withLogs: false }) : { groups: [] };
  for (const item of items) {
    try {
      const live = await deliver(item, data.groups);
      lines.push(live ? `✅ Terkirim ke ${item.label}.` : `✅ (Mode demo, tidak benar-benar dikirim) ${item.label}.`);
    } catch (err) {
      console.error("[asisten] draft delivery failed", item.to, err);
      lines.push(`❌ Gagal ke ${item.label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const text = lines.join("\n");
  await sendText(from, text);
  // Drafts that read differently now: shown again with their buttons.
  if (saved?.ok) {
    for (const rec of saved.waiting) await sendPreview(from, saved.data, rec).catch((err) => console.error("[asisten] draft not shown again", rec.id, err));
  }
  const name = env.contactNames.get(idDigits(from)) || from;
  await Promise.all([
    pushHistory(chatId, [yesNo, { at: nowIso(), from: "bot", text }], PRIVATE_RIWAYAT),
    addLog({ grup_id: chatId, dari: name, permintaan: "ya (setuju draf)", jawaban: `${text}\n\n${draftMemory(draft)}`, alat: [draft.perubahan ? "simpan_perubahan" : "", draft.absensi ? "simpan_absensi" : "", draft.sheet ? "simpan_sheet" : "", draft.items.length ? "kirim_pesan" : ""].filter(Boolean).join(", "), status: "ok", token_masuk: 0, token_keluar: 0 }),
  ]);
}

/** Send one draft item from the bot's number (the gateway: Meta can't post to groups), and let the group remember it. */
async function deliver(item: DraftItem, groups: AsistenGroup[]): Promise<boolean> {
  // Without Kirimi/Fonnte this is the demo outbox (nothing really goes out; the reply says so).
  const gateway = await currentGateway();
  const files: OutFile[] = [];
  if (item.kalender) {
    const cal = await readCalendar(item.kalender.grup_id, item.kalender.bulan);
    if (!cal) throw new Error(`kalender ${item.kalender.bulan} sudah tidak ada`);
    files.push({ bytes: await renderCalendarPng(cal), mime: "image/png", filename: `kalender-${item.kalender.bulan}.png`, label: item.kalender.label });
  }
  await sendReply(gateway, item.to, item.teks, files);

  const group = groups.find((g) => g.id === item.to);
  if (group?.aktif && group.riwayat > 0) {
    const sent: HistoryMessage = { at: nowIso(), from: "bot", text: [item.teks, ...files.map((f) => `[${f.label}]`)].join("\n") };
    await Promise.all([pushHistory(group.id, [sent], group.riwayat), archiveMessages(group, [sent], "wa")]).catch((err) => console.error("[asisten] sent message not remembered", group.id, err));
  }
  return gateway.live;
}

/** The answer in the private chat, on whichever line the question came in (Meta or the gateway). */
async function replyPrivately(to: string, text: string, files: OutFile[]): Promise<void> {
  if (!files.length) {
    await sendText(to, text);
    return;
  }
  const captionFits = text.length <= 900;
  if (text && !captionFits) await sendText(to, text);
  for (const [i, f] of files.entries()) {
    const caption = i === 0 && captionFits ? text : undefined;
    const media = await uploadMedia(f.bytes, f.mime, [to]);
    if (media) await sendImage(to, media, caption, ASISTEN_JENIS);
    else await sendText(to, [caption, `(${f.label} tersimpan; gambarnya bisa dibuka di website, menu Asisten → Kalender.)`].filter(Boolean).join("\n\n"));
  }
}

/** People a pengurus can message through the assistant: pengurus, active renters, and the permit list. */
async function contacts(users: { id: string; nama: string; izin: boolean }[]): Promise<Contact[]> {
  const snap = await readSnapshot();
  return uniqueContacts([
    ...env.adminContacts.map((c) => ({ nama: c.name, no: c.phone, peran: "pengurus" })),
    ...env.paymentNotifyContacts.map((c) => ({ nama: c.name, no: c.phone, peran: "pengurus" })),
    ...snap.renters.filter((r) => r.status === "aktif" && r.no_wa).map((r) => ({ nama: r.nama, no: r.no_wa, peran: "penyewa" })),
    // A LID ("…@lid") still reaches the person: Kirimi accepts it as the receiver.
    ...users.filter((u) => u.izin && u.nama).map((u) => ({ nama: u.nama, no: u.id, peran: "pengguna asisten" })),
  ]);
}
