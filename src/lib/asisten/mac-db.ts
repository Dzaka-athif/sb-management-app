/**
 * Reads WhatsApp for Mac's local database for Dzaka's personal sync (spec
 * §17.10). Used by `scripts/asisten-mac-sync.mts` on Dzaka's laptop only.
 *
 * The database is copied (with its -wal and -shm files) to a temporary folder
 * and read there, so WhatsApp's own files are never opened for writing or
 * locked. The copy is deleted afterwards.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { checkMacSchema, type MacChat, type MacRow } from "./mac-sync";

export interface MacDb {
  /** Group chats (id ends in @g.us), with their WhatsApp names. */
  chats(): MacChat[];
  /** Messages of one chat after the given time (Apple seconds), oldest first. */
  messages(chatPk: number, after: number): MacRow[];
  /** Time of the oldest message in a chat (Apple seconds), or null when it has none. */
  firstMessage(chatPk: number): number | null;
  /** Time of the newest message in any chat (Apple seconds): how far WhatsApp Mac has synced. */
  newest(): number | null;
  /** Missing tables and columns (empty when the sync can run). */
  check(): { missing: string[]; optionalMissing: string[] };
  close(): void;
}

export function expandHome(p: string): string {
  return p.replace(/^~(?=\/|$)/, os.homedir());
}

/** Open a copy of the database. Throws with a readable message when macOS refuses access. */
export function openMacDb(file: string): MacDb {
  const src = expandHome(file);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "asisten-mac-"));
  const copy = path.join(dir, "ChatStorage.sqlite");
  try {
    fs.copyFileSync(src, copy);
    for (const ext of ["-wal", "-shm"]) if (fs.existsSync(src + ext)) fs.copyFileSync(src + ext, copy + ext);
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EACCES")
      throw new Error(`macOS menolak akses ke ${src}. Beri Full Disk Access ke ${process.execPath} (System Settings → Privacy & Security → Full Disk Access), lalu jalankan lagi.`);
    if (code === "ENOENT") throw new Error(`Database WhatsApp tidak ada di ${src}. Apakah WhatsApp untuk Mac (dari App Store atau whatsapp.com) sudah terpasang dan masuk?`);
    throw err;
  }

  const db = new DatabaseSync(copy);
  const columns = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  const tables = new Map<string, string[]>();
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]) tables.set(t.name, columns(t.name));
  const has = (t: string) => tables.has(t);

  // Names and captions come from optional tables; without them the query still works.
  const pushName = has("ZWAPROFILEPUSHNAME") ? "(SELECT p.ZPUSHNAME FROM ZWAPROFILEPUSHNAME p WHERE p.ZJID = gm.ZMEMBERJID LIMIT 1)" : "NULL";
  const caption = has("ZWAMEDIAITEM") ? "(SELECT mi.ZTITLE FROM ZWAMEDIAITEM mi WHERE mi.Z_PK = m.ZMEDIAITEM)" : "NULL";

  return {
    check: () => checkMacSchema(tables),
    chats: () =>
      (db.prepare("SELECT Z_PK AS pk, ZCONTACTJID AS jid, COALESCE(ZPARTNERNAME, '') AS name FROM ZWACHATSESSION WHERE ZCONTACTJID LIKE '%@g.us'").all() as unknown as MacChat[]).map((c) => ({
        pk: Number(c.pk),
        jid: String(c.jid),
        name: String(c.name),
      })),
    messages: (chatPk, after) =>
      db
        .prepare(
          `SELECT m.Z_PK AS pk, m.ZSTANZAID AS stanza, COALESCE(m.ZISFROMME, 0) AS from_me, m.ZTEXT AS text, m.ZMESSAGEDATE AS date,
                  COALESCE(m.ZMESSAGETYPE, 0) AS type, gm.ZMEMBERJID AS member_jid, gm.ZCONTACTNAME AS member_name,
                  ${pushName} AS push_name, ${caption} AS caption
           FROM ZWAMESSAGE m LEFT JOIN ZWAGROUPMEMBER gm ON gm.Z_PK = m.ZGROUPMEMBER
           WHERE m.ZCHATSESSION = ? AND m.ZMESSAGEDATE > ?
           ORDER BY m.ZMESSAGEDATE`,
        )
        .all(chatPk, after) as unknown as MacRow[],
    firstMessage(chatPk) {
      const r = db.prepare("SELECT MIN(ZMESSAGEDATE) AS d FROM ZWAMESSAGE WHERE ZCHATSESSION = ?").get(chatPk) as { d: number | null } | undefined;
      return r?.d ?? null;
    },
    newest() {
      const r = db.prepare("SELECT MAX(ZMESSAGEDATE) AS d FROM ZWAMESSAGE").get() as { d: number | null } | undefined;
      return r?.d ?? null;
    },
    close() {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
