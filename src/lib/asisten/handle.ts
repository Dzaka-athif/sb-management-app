import "server-only";
import { type AsistenSheet, sheetsFor } from "./sheet-list";
import { nowIso, sydneyDate, todaySydney } from "../dates";
import { env, isAdminPhone } from "../env";
import type { Gateway, GatewayIncoming } from "../gateway/types";
import { addressedTo, recentImageFor } from "./address";
import { runAgent } from "./agent";
import { isPdf, type LoadedMedia, loadMedia, MAX_PDF, PDF_TYPE } from "./media";
import type { GroupReadContext, OutFile } from "./tools";
import { type AsistenGroup, type AsistenNote, type AsistenSettings, type GroupInfo, type HistoryMessage, idDigits, MAX_FOTO_HARIAN } from "./schema";
import { infoFor, otherGroups } from "./group-info";
import { failureText, withNotice } from "./long-answer";
import { membersToRecord } from "./private-logic";
import { addLog, answersToday, archiveMessages, noteLiveSince, pushHistory, readArchive, readAsisten, registerGroup, saveUsers } from "./store";
import { isStoredGroupPhoto, storeGroupPhoto } from "../blob";
import { downloadMedia } from "../whatsapp/client";

/**
 * A message written in a WhatsApp group the bot's number is in (spec §17).
 * - A new group is added to the list, switched off.
 * - In an active group every message goes to the group's chat tab (full
 *   history) and to short-term memory (the last `riwayat`, read with every
 *   request). Photos are copied to Blob storage first: gateway links expire.
 * - A message that tags the assistant (or starts with its call word) gets an
 *   answer from Claude, posted back into the group.
 */

export interface GroupResult {
  outcome: GroupOutcome;
  reply?: string;
  /** Pictures sent with the reply, by label. */
  files?: string[];
}

export type GroupOutcome = "registered" | "inactive" | "duplicate" | "remembered" | "refused" | "limit" | "answered" | "error";

const REFUSED = "Maaf, di grup ini asisten hanya menerima permintaan dari pengurus.";
const LIMIT = "Maaf, batas jawaban asisten untuk grup ini hari ini sudah tercapai. Insya Alloh besok bisa lagi.";

export async function handleGroupMessage(gateway: Gateway, m: GatewayIncoming): Promise<GroupResult> {
  const grupId = m.groupId;
  if (!grupId || !grupId.endsWith("@g.us")) return { outcome: "inactive" };

  const data = await readAsisten({ withLogs: false });
  const group = data.groups.find((g) => g.id === grupId);
  if (!group) {
    await registerGroup(grupId, m.groupName ?? "");
    return { outcome: "registered" };
  }
  if (!group.aktif) return { outcome: "inactive" };

  const history = data.history.get(grupId)?.messages ?? [];
  if (history.some((h) => h.id === m.id)) return { outcome: "duplicate" };

  // Members of a "pribadi" group may use the assistant in a private chat (spec §17.6).
  if (group.pribadi) {
    const { add, tag } = membersToRecord(grupId, [{ id: m.from, nama: m.name ?? "" }], data.users);
    if (add.length || tag.length) await saveUsers([...add, ...tag]).catch((err) => console.error("[asisten] member not recorded", grupId, err));
  }

  const text = (m.text ?? "").trim() || (m.mediaUrl ? "[lampiran]" : "");
  const incoming: HistoryMessage = {
    id: m.id,
    at: isoFrom(m.timestamp),
    from: m.from,
    ...(m.name ? { name: m.name } : {}),
    // A document without words is remembered by its name; it never counts as calling the assistant.
    text: text === "[lampiran]" && m.filename && m.extension === "pdf" ? m.filename : text,
    ...(m.mediaUrl ? { media: group.riwayat > 0 ? await keepPhoto(grupId, m.mediaUrl, history) : m.mediaUrl } : {}),
  };
  // riwayat 0 = this group's messages are not kept at all.
  const keep = async (messages: HistoryMessage[]) => {
    if (group.riwayat <= 0) return;
    await Promise.all([pushHistory(grupId, messages, group.riwayat), archiveMessages(group, messages, "wa")]);
    await noteLiveSince(group, infoFor(group, data.infos), incoming.at).catch((err) => console.error("[asisten] live note not written", grupId, err));
  };

  const ask = addressedTo({ text, mentions: m.mentions, quotedFrom: m.quotedFrom }, data.settings);
  if (!ask.addressed) {
    if (text) await keep([incoming]);
    return { outcome: "remembered" };
  }

  const senderName = m.name || m.from;
  const remember = (reply: string) => keep([incoming, { at: nowIso(), from: "bot", text: reply }]);

  if (!mayAsk(group, data.settings, m.from)) {
    await gateway.sendText(grupId, REFUSED);
    await Promise.all([
      remember(REFUSED),
      addLog({ grup_id: grupId, dari: `${senderName} (${m.from})`, permintaan: ask.request, jawaban: REFUSED, alat: "", status: "ditolak", token_masuk: 0, token_keluar: 0 }),
    ]);
    return { outcome: "refused", reply: REFUSED };
  }

  const { logs } = await readAsisten();
  if (answersToday(logs, grupId) >= data.settings.batasHarian) {
    // Say it once a day; after that stay quiet.
    const told = logs.some((l) => l.grup_id === grupId && l.status === "batas" && !!l.dibuat_pada && sydneyDate(new Date(l.dibuat_pada)) === todaySydney());
    if (!told) await gateway.sendText(grupId, LIMIT);
    await addLog({ grup_id: grupId, dari: `${senderName} (${m.from})`, permintaan: ask.request, jawaban: told ? "(diam)" : LIMIT, alat: "", status: "batas", token_masuk: 0, token_keluar: 0 });
    return { outcome: "limit", reply: told ? undefined : LIMIT };
  }

  return answer(gateway, {
    group,
    info: infoFor(group, data.infos),
    reads: otherGroups(group, data, isPengurus(data.settings, m.from)),
    history,
    notes: data.notes,
    settings: data.settings,
    // Everyone in the group reads the answer.
    sheets: sheetsFor(data.sheets, "anggota"),
    incoming,
    senderName,
    request: ask.request,
    remember,
    imageUrl: recentImageFor(incoming, history),
  });
}

/**
 * Try the assistant from the website without WhatsApp: the same answer, sent
 * through `gateway` (the demo outbox), without touching the group's memory.
 */
export async function simulateGroupRequest(gateway: Gateway, grupId: string, senderName: string, request: string, image: LoadedMedia | null = null): Promise<GroupResult> {
  const data = await readAsisten({ withLogs: false });
  const group = data.groups.find((g) => g.id === grupId) ?? demoGroup(grupId);
  const history = data.history.get(grupId)?.messages ?? [];
  const incoming: HistoryMessage = { at: nowIso(), from: "simulasi", name: senderName, text: request };
  return answer(gateway, {
    group,
    info: infoFor(group, data.infos),
    // Asked from the website, which only admins can open.
    reads: otherGroups(group, data, true),
    history,
    notes: data.notes,
    settings: data.settings,
    // Everyone in the group reads the answer.
    sheets: sheetsFor(data.sheets, "anggota"),
    incoming,
    senderName: `${senderName} (simulasi)`,
    request,
    remember: async () => [],
    image,
  });
}

async function answer(
  gateway: Gateway,
  a: {
    group: AsistenGroup;
    info?: GroupInfo;
    reads?: GroupReadContext;
    history: HistoryMessage[];
    notes: AsistenNote[];
    settings: AsistenSettings;
    sheets: AsistenSheet[];
    incoming: HistoryMessage;
    senderName: string;
    request: string;
    remember: (reply: string) => Promise<unknown>;
    /** A picture or PDF sent with the request, or a picture just before it, for the agent to look at. */
    imageUrl?: string;
    /** The same, already loaded (from the website's test form). */
    image?: LoadedMedia | null;
  },
): Promise<GroupResult> {
  const { group } = a;
  const dari = `${a.senderName}${a.incoming.from && a.incoming.from !== "simulasi" ? ` (${a.incoming.from})` : ""}`;
  try {
    const image = a.image ?? (a.imageUrl ? await loadMedia(a.imageUrl) : null);
    const result = await withNotice((text) => gateway.sendText(group.id, text), () => runAgent({
      group,
      info: a.info,
      reads: a.reads,
      sheets: a.sheets,
      history: a.history,
      notes: a.notes.filter((n) => n.grup_id === group.id || n.grup_id === "*"),
      senderName: a.senderName,
      senderId: a.incoming.from,
      request: a.request,
      today: todaySydney(),
      // Only a file that came with the question is worth a remark, not a voice note sent a few minutes before it.
      ...(typeof image !== "string" ? { image, imageUrl: a.imageUrl } : a.incoming.media ? { imageError: image } : {}),
    }));
    await sendReply(gateway, group.id, result.text, result.files);
    const labels = result.files.map((f) => f.label);
    const remembered = [result.text, ...labels.map((l) => `[${l}]`)].filter(Boolean).join("\n");
    await Promise.all([
      a.remember(remembered),
      addLog({
        grup_id: group.id,
        dari,
        permintaan: a.request,
        jawaban: remembered,
        alat: result.tools.join(", "),
        status: result.demo ? "demo" : "ok",
        token_masuk: result.inputTokens,
        token_keluar: result.outputTokens,
      }),
    ]);
    return { outcome: "answered", reply: result.text, files: labels };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[asisten] answer failed", group.id, err);
    const reply = failureText(err);
    await gateway.sendText(group.id, reply).catch(() => {});
    await addLog({ grup_id: group.id, dari, permintaan: a.request, jawaban: message, alat: "", status: "error", token_masuk: 0, token_keluar: 0 }).catch(() => {});
    return { outcome: "error", reply };
  }
}

/**
 * Copy a group photo or PDF to Blob storage, so it can still be opened after the
 * gateway's link expires. Up to MAX_FOTO_HARIAN per group per day (counted in
 * short-term memory); past that, or if the copy fails, the gateway link is kept.
 */
async function keepPhoto(grupId: string, url: string, history: HistoryMessage[]): Promise<string> {
  const today = todaySydney();
  const storedToday = history.filter((h) => h.media && isStoredGroupPhoto(h.media) && sydneyDate(new Date(h.at)) === today).length;
  if (storedToday >= MAX_FOTO_HARIAN) return url;
  try {
    const file = await downloadMedia(`gw:${url}`);
    if (!file || file.bytes.length > MAX_PDF) return url;
    const mime = isPdf(file.bytes) ? PDF_TYPE : file.mime;
    if (mime !== PDF_TYPE && !mime.startsWith("image/")) return url;
    return await storeGroupPhoto(file.bytes, mime, grupId);
  } catch (err) {
    console.error("[asisten] photo copy failed", grupId, err);
    return url;
  }
}

/** WhatsApp shows at most ~1000 characters as a picture caption; longer text goes first as its own message. */
const CAPTION_MAX = 900;

export async function sendReply(gateway: Gateway, to: string, text: string, files: OutFile[]): Promise<void> {
  const ensure = (r: { ok: boolean; error?: string }) => {
    if (!r.ok) throw new Error(`kirim ke grup gagal: ${r.error ?? "?"}`);
  };
  if (!files.length) return ensure(await gateway.sendText(to, text));
  const captionFits = text.length <= CAPTION_MAX;
  if (text && !captionFits) ensure(await gateway.sendText(to, text));
  for (const [i, f] of files.entries()) {
    const caption = i === 0 && captionFits ? text : undefined;
    if (gateway.sendFile) {
      ensure(await gateway.sendFile(to, { bytes: f.bytes, mime: f.mime, filename: f.filename }, caption));
    } else {
      // e.g. Fonnte: no upload from bytes. The picture is on the website (Asisten → Kalender).
      ensure(await gateway.sendText(to, [caption, `(${f.label} tersimpan; gambarnya bisa dibuka di website, menu Asisten → Kalender.)`].filter(Boolean).join("\n\n")));
    }
  }
}

/** "admin" groups: ADMIN_PHONES plus the extra ids in the settings (e.g. a pengurus who appears as a LID). */
export function mayAsk(group: Pick<AsistenGroup, "siapa">, settings: Pick<AsistenSettings, "pengirimTambahan">, from: string): boolean {
  return group.siapa === "semua" || isPengurus(settings, from);
}

export function isPengurus(settings: Pick<AsistenSettings, "pengirimTambahan">, from: string): boolean {
  if (!from.endsWith("@lid") && isAdminPhone(from)) return true;
  const id = idDigits(from);
  return !!id && (settings.pengirimTambahan.includes(id) || env.adminPhones.includes(id));
}

function isoFrom(ts?: string): string {
  const n = Number(ts);
  if (Number.isFinite(n) && n > 0) return new Date(n < 1e12 ? n * 1000 : n).toISOString();
  return nowIso();
}

function demoGroup(id: string): AsistenGroup {
  return { id, nama: "Grup percobaan", aktif: true, siapa: "semua", riwayat: 0, instruksi: "", ditemukan_pada: "", diperbarui_pada: "", tab_chat: "", pribadi: false, baca_semua: false };
}

/**
 * Put everyone seen writing in a group (its chat tab and recent messages) on
 * the private-chat permit list. Run when a group is marked "pribadi".
 * Returns how many people were added or newly linked to the group.
 */
export async function recordGroupMembers(grupId: string): Promise<number> {
  const data = await readAsisten({ withLogs: false });
  const group = data.groups.find((g) => g.id === grupId);
  if (!group) return 0;
  const seen = [...(await readArchive(group)), ...(data.history.get(grupId)?.messages ?? [])];
  const senders = seen.filter((m) => m.from && m.from !== "bot").map((m) => ({ id: m.from, nama: m.name ?? "" }));
  // Newest name wins: walk newest first.
  const { add, tag } = membersToRecord(grupId, senders.reverse(), data.users);
  await saveUsers([...add, ...tag]);
  return add.length + tag.length;
}
