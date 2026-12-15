/**
 * Dzaka's personal WhatsApp Mac sync (spec §17.10). A script on Dzaka's own
 * laptop reads the local database of WhatsApp for Mac and adds new messages
 * from the groups chosen on /asisten/pengaturan/whatsapp-mac to their chat
 * tabs, so the assistant knows groups its own number can't join. It's for
 * Dzaka's use only: nothing here runs on the website or on anyone else's
 * phone, and nothing is ever sent. Pure, for tests.
 *
 * WhatsApp doesn't document the database. Its layout (Core Data, the same as
 * on the iPhone) is checked by `checkMacSchema` before every run, so an update
 * that changes it stops the sync instead of writing wrong rows.
 */
import { fold } from "./private-logic";
import { type GroupInfo, type HistoryMessage, userKey } from "./schema";

/** AsistenPengaturan keys. */
export const MAC_KEYS = {
  /** The chosen groups: AsistenInfoGrup names, one per line (names can have commas). */
  grup: "mac_dzaka_grup",
  /** JSON of the last run (`MacStatus`), written by the script. */
  status: "mac_dzaka_status",
} as const;

export const MAC_DB_DEFAULT = "~/Library/Group Containers/group.net.whatsapp.WhatsApp.shared/ChatStorage.sqlite";

/** Tables and columns the sync reads; `optional` ones only add names and captions. */
export const MAC_SCHEMA: { table: string; columns: string[]; optional?: boolean }[] = [
  { table: "ZWACHATSESSION", columns: ["Z_PK", "ZCONTACTJID", "ZPARTNERNAME"] },
  { table: "ZWAMESSAGE", columns: ["Z_PK", "ZCHATSESSION", "ZSTANZAID", "ZISFROMME", "ZTEXT", "ZMESSAGEDATE", "ZMESSAGETYPE", "ZGROUPMEMBER", "ZMEDIAITEM"] },
  { table: "ZWAGROUPMEMBER", columns: ["Z_PK", "ZMEMBERJID", "ZCONTACTNAME"] },
  { table: "ZWAPROFILEPUSHNAME", columns: ["ZJID", "ZPUSHNAME"], optional: true },
  { table: "ZWAMEDIAITEM", columns: ["Z_PK", "ZTITLE"], optional: true },
];

/** What's missing, given each table's columns; empty when the sync can run. Optional tables are reported apart. */
export function checkMacSchema(tables: Map<string, string[]>): { missing: string[]; optionalMissing: string[] } {
  const missing: string[] = [];
  const optionalMissing: string[] = [];
  for (const t of MAC_SCHEMA) {
    const cols = tables.get(t.table);
    const gone = cols ? t.columns.filter((c) => !cols.includes(c)).map((c) => `${t.table}.${c}`) : [t.table];
    (t.optional ? optionalMissing : missing).push(...gone);
  }
  return { missing, optionalMissing };
}

/** One group chat in the database. */
export interface MacChat {
  pk: number;
  jid: string;
  name: string;
}

/** One message row as the script's query returns it. */
export interface MacRow {
  pk: number;
  stanza: string | null;
  from_me: number;
  text: string | null;
  /** Seconds since 1 Jan 2001 (Apple's epoch). */
  date: number;
  type: number;
  member_jid: string | null;
  member_name: string | null;
  push_name: string | null;
  caption: string | null;
}

const APPLE_EPOCH = 978_307_200;
export const appleToIso = (seconds: number) => new Date((seconds + APPLE_EPOCH) * 1000).toISOString();
export const isoToApple = (iso: string) => new Date(iso).getTime() / 1000 - APPLE_EPOCH;

// ZMESSAGETYPE, as far as it's known. Unknown types are kept when they have text.
const TEXT_TYPES = new Set([0, 7]); // text, link
const SKIP_TYPES = new Set([6, 10, 14]); // group events, calls, deleted
const ATTACHMENT_TYPES = new Set([1, 2, 3, 4, 8, 11, 15, 38, 39]); // image, video, voice, contact, document, gif, sticker, view-once
const LOCATION = 5;

/** A database row as a chat-tab message, or null for system rows and empty ones. `me` names Dzaka's own messages. */
export function macMessage(row: MacRow, me: string): HistoryMessage | null {
  if (SKIP_TYPES.has(row.type) || !Number.isFinite(row.date)) return null;
  const text = (row.text ?? "").trim();
  const caption = (row.caption ?? "").trim() || text;
  let body: string;
  if (TEXT_TYPES.has(row.type)) body = text;
  else if (row.type === LOCATION) body = caption ? `[lokasi] ${caption}` : "[lokasi]";
  else if (ATTACHMENT_TYPES.has(row.type)) body = caption ? `[lampiran] ${caption}` : "[lampiran]";
  else body = text;
  if (!body) return null;

  const fromMe = row.from_me === 1;
  const from = fromMe ? "" : userKey(row.member_jid ?? "");
  const name = fromMe ? me : (row.member_name ?? "").trim() || (row.push_name ?? "").trim() || from;
  return {
    id: `mac:${row.stanza?.trim() || `pk${row.pk}`}`,
    at: appleToIso(row.date),
    from,
    ...(name ? { name } : {}),
    text: body,
  };
}

/**
 * The chat for each chosen group: by `id_grup`, else by its name or one of
 * its other names (exact, ignoring case and accents). Two chats with the same
 * name are refused: a chat in the wrong tab is hard to undo.
 */
export function matchChats(chosen: string[], chats: MacChat[], infos: GroupInfo[]): { nama: string; info?: GroupInfo; chat?: MacChat; error?: string }[] {
  return chosen.map((nama) => {
    const info = infos.find((i) => fold(i.nama) === fold(nama));
    if (!info) return { nama, error: "tidak ada lagi di tab AsistenInfoGrup" };
    if (info.id_grup) {
      const chat = chats.find((c) => c.jid === info.id_grup);
      return chat ? { nama, info, chat } : { nama, info, error: `id_grup ${info.id_grup} tidak ada di WhatsApp Mac` };
    }
    const names = new Set([info.nama, ...info.nama_lain].map(fold).filter(Boolean));
    const found = chats.filter((c) => names.has(fold(c.name)));
    if (found.length === 1) return { nama, info, chat: found[0] };
    if (found.length > 1) return { nama, info, error: `${found.length} grup di WhatsApp Mac bernama sama; isi id_grup di AsistenInfoGrup` };
    return { nama, info, error: "tidak ditemukan di WhatsApp Mac; tulis nama grup persis seperti di WhatsApp di kolom nama_lain" };
  });
}

/**
 * The messages to add to a chat tab: not already there (same id), newer than
 * the last message from a chat export (those came in under other ids), and
 * older than the first message the assistant received live (it has those).
 */
export function newMacMessages(messages: HistoryMessage[], existing: (HistoryMessage & { sumber: string })[]): HistoryMessage[] {
  const ids = new Set(existing.map((m) => m.id).filter(Boolean));
  const liveFrom = existing.filter((m) => m.sumber === "wa").reduce<string | undefined>((min, m) => (!min || m.at < min ? m.at : min), undefined);
  const importedUntil = existing.filter((m) => m.sumber === "impor").reduce<string | undefined>((max, m) => (!max || m.at > max ? m.at : max), undefined);
  return messages
    .filter((m) => !(m.id && ids.has(m.id)) && (!liveFrom || m.at < liveFrom) && (!importedUntil || m.at > importedUntil))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** The chosen groups, as saved. */
export function parseMacGroups(value: unknown): string[] {
  return String(value ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** How the last run went, shown on the page. */
export interface MacStatus {
  /** ISO time the run finished. */
  at: string;
  /** Set when the whole run failed (no access to the database, layout changed, …). */
  error?: string;
  grup: { nama: string; ditambahkan: number; catatan?: string }[];
}

export function parseMacStatus(value: unknown): MacStatus | null {
  try {
    const o = JSON.parse(String(value ?? "")) as Partial<MacStatus>;
    if (!o || typeof o.at !== "string") return null;
    return {
      at: o.at,
      ...(o.error ? { error: String(o.error) } : {}),
      grup: Array.isArray(o.grup) ? o.grup.map((g) => ({ nama: String(g?.nama ?? ""), ditambahkan: Number(g?.ditambahkan) || 0, ...(g?.catatan ? { catatan: String(g.catatan) } : {}) })) : [],
    };
  } catch {
    return null;
  }
}
