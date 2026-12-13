import "server-only";
import { nowIso, sydneyDate, todaySydney } from "../dates";
import { clearBotSession, getBotSession, readSnapshot, setBotSession } from "../db/store";
import { env } from "../env";
import { currentGateway } from "../gateway";
import { sendImage, sendText, uploadMedia } from "../whatsapp/client";
import { runAgent } from "./agent";
import { renderCalendarPng } from "./calendar-image";
import { sendReply } from "./handle";
import type { LoadedImage } from "./media";
import { type Contact, DRAFT_TTL_MINUTES, type Draft, type DraftItem, draftPreview, type PrivateAccess, privateAccess, readableGroups, uniqueContacts } from "./private-logic";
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

const draftKey = (from: string) => `${idDigits(from)}#asisten-draf`;

/** Who may use the private assistant: reads the permit list (one Sheet read). */
export async function readPrivateAccess(from: string): Promise<PrivateAccess> {
  const data = await readAsisten({ withLogs: false });
  return privateAccess(from, data.settings, data.users, env.adminPhones);
}

/** A draft from the last answer, still waiting for "ya". */
export async function pendingDraft(from: string): Promise<Draft | null> {
  const d = await getBotSession<Draft>(draftKey(from));
  return d && Array.isArray(d.items) && d.items.length ? d : null;
}

export interface PrivateRequest {
  from: string;
  /** Message id, to skip a delivery the gateway retries. */
  id?: string;
  name?: string;
  text: string;
  image?: LoadedImage | null;
}

export async function handlePrivateMessage(req: PrivateRequest, access: PrivateAccess): Promise<void> {
  const data = await readAsisten();
  const chatId = privateChatId(req.from);
  const name = req.name || access.nama || env.contactNames.get(idDigits(req.from)) || req.from;
  const history = data.history.get(chatId)?.messages ?? [];
  if (req.id && history.some((h) => h.id === req.id)) return;

  const incoming: HistoryMessage = {
    ...(req.id ? { id: req.id } : {}),
    at: nowIso(),
    from: req.from,
    name,
    text: [req.image ? "[gambar]" : "", req.text].filter(Boolean).join(" ") || "[pesan kosong]",
  };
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
    const known = access.pengurus ? await contacts(data.users) : [];
    const result = await withNotice((text) => sendText(req.from, text), () => runAgent({
      group: chat,
      jadwalPengajar: data.settings.jadwalPengajar,
      history,
      notes: data.notes.filter((n) => n.grup_id === chatId || n.grup_id === "*"),
      senderName: name,
      senderId: req.from,
      request: req.text,
      today: todaySydney(),
      image: req.image ?? null,
      private: {
        pengurus: access.pengurus,
        peran,
        groups,
        standIns: access.pengurus ? standInGroups(data.infos, data.groups) : [],
        infos: access.pengurus ? data.infos : data.infos.filter((i) => groups.some((g) => infoFor(g, data.infos) === i)),
        history: data.history,
        allNotes: data.notes,
        contacts: known,
        pendingDraft: pending,
      },
    }));
    if (result.text || result.files.length) await replyPrivately(req.from, result.text, result.files);
    const draft = result.draft ?? null;
    if (draft) {
      // Only one question waits at a time: the next "ya" is for this draft, not an older admin command.
      await clearBotSession(req.from);
      await setBotSession(draftKey(req.from), draft, DRAFT_TTL_MINUTES);
      await sendText(req.from, draftPreview(draft));
    }
    const labels = result.files.map((f) => `[${f.label}]`);
    const remembered = [result.text, ...labels, draft ? `[draf ke ${draft.items.map((i) => i.label).join(", ")} menunggu "ya":\n${draft.items[0].teks}]` : ""].filter(Boolean).join("\n");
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
export async function answerDraft(from: string, send: boolean): Promise<void> {
  const draft = await pendingDraft(from);
  await clearBotSession(draftKey(from));
  if (!draft) return;
  const chatId = privateChatId(from);
  const yesNo: HistoryMessage = { at: nowIso(), from, text: send ? "ya" : "tidak" };
  if (!send) {
    const text = "Dibatalkan, tidak ada yang dikirim.";
    await sendText(from, text);
    await pushHistory(chatId, [yesNo, { at: nowIso(), from: "bot", text }], PRIVATE_RIWAYAT);
    return;
  }

  const data = await readAsisten({ withLogs: false });
  const lines: string[] = [];
  for (const item of draft.items) {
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
  const name = env.contactNames.get(idDigits(from)) || from;
  await Promise.all([
    pushHistory(chatId, [yesNo, { at: nowIso(), from: "bot", text }], PRIVATE_RIWAYAT),
    addLog({ grup_id: chatId, dari: name, permintaan: "ya (kirim draf)", jawaban: `${text}\n\n${draft.items[0].teks}`, alat: "kirim_pesan", status: "ok", token_masuk: 0, token_keluar: 0 }),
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
    if (media) await sendImage(to, media, caption);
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
