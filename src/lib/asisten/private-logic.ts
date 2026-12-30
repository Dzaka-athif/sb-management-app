/**
 * The assistant in a private chat (spec §17.6): who may use it, which groups
 * they may read, and the drafts it prepares for other chats. Pure, for tests.
 */
import type { Lang } from "../format";
import { translator } from "../i18n/shared";
import { samePhone } from "../phone";
import type { AgreedChanges } from "../piket/apply";
import type { AgreedAbsen } from "./absensi";
import type { AgreedSheet } from "./sheet-edit";
import type { WaLog } from "../types";
import { type AsistenGroup, type AsistenSettings, type AsistenUser, findUser, type HistoryMessage, idDigits, isHiddenId, userKey } from "./schema";

export interface PrivateAccess {
  allowed: boolean;
  /** ADMIN_PHONES or an extra pengurus id: reads every group and may send messages. */
  pengurus: boolean;
  /** Name from the permit list, when there is one. */
  nama?: string;
  /** Group ids a non-pengurus may read (the groups they were seen in). */
  groups: string[];
}

/**
 * Pengurus (ADMIN_PHONES, the extra ids in Pengaturan) always may. Anyone else
 * needs a row in AsistenPengguna with izin on.
 */
export function privateAccess(
  from: string,
  settings: Pick<AsistenSettings, "pengirimTambahan">,
  users: AsistenUser[],
  adminPhones: string[],
): PrivateAccess {
  const id = idDigits(from);
  if (!id) return { allowed: false, pengurus: false, groups: [] };
  const user = findUser(users, from);
  // A LID's digits are not a phone number, but ADMIN_PHONES may hold an admin's LID too.
  const pengurus = adminPhones.includes(id) || settings.pengirimTambahan.includes(id);
  if (pengurus) return { allowed: true, pengurus: true, nama: user?.nama || undefined, groups: [] };
  if (user?.izin) return { allowed: true, pengurus: false, nama: user.nama || undefined, groups: user.grup };
  return { allowed: false, pengurus: false, groups: [] };
}

/** Groups the private chat may read: every known group for pengurus, else only the user's own groups. */
export function readableGroups(access: PrivateAccess, groups: AsistenGroup[]): AsistenGroup[] {
  return access.pengurus ? groups : groups.filter((g) => access.groups.includes(g.id));
}

/**
 * Who to add to the permit list for a `pribadi` group: senders not on it yet,
 * and those on it who aren't marked with this group yet. Rows switched off
 * stay off.
 */
export function membersToRecord(
  groupId: string,
  senders: { id: string; nama: string }[],
  users: AsistenUser[],
): { add: AsistenUser[]; tag: AsistenUser[] } {
  const add = new Map<string, AsistenUser>();
  const tag = new Map<string, AsistenUser>();
  for (const s of senders) {
    const id = idDigits(s.id);
    if (!id || s.id === "bot" || s.id === "simulasi") continue;
    const u = findUser(users, s.id);
    if (!u) {
      const prev = add.get(id);
      add.set(id, { id: userKey(s.id), nama: prev?.nama || s.nama || "", grup: [groupId], izin: true, diperbarui_pada: "", id_wa: "" });
    } else if (!u.grup.includes(groupId) && !tag.has(id)) {
      tag.set(id, { ...u, grup: [...u.grup, groupId], nama: u.nama || s.nama });
    }
  }
  return { add: [...add.values()], tag: [...tag.values()] };
}

/**
 * Change someone's name and phone number. The hidden id they were recorded
 * with moves to `id_wa`, so the group still recognises them. When the number
 * is already on the list (added by hand), the two rows become one. `row` is
 * the current id of the row to write, `remove` the row left over. A permit switched off on either row stays off.
 */
export function editUser(user: AsistenUser, nama: string, nomor: string, users: AsistenUser[], lang: Lang = "id"): { save: AsistenUser; row: string; remove?: string } | { error: string } {
  const t = translator(lang);
  const id = userKey(nomor);
  if (!/^\d{8,13}$/.test(id)) {
    if (idDigits(nomor) === idDigits(user.id)) return { save: { ...user, nama }, row: user.id };
    return { error: t("Nomor tidak dikenali. Tulis dengan kode negara, mis. 61412345678 atau 6281234567890.", "Number not recognised. Write it with the country code, e.g. 61412345678 or 6281234567890.") };
  }
  const id_wa = isHiddenId(user.id) ? user.id : user.id_wa;
  const other = users.find((u) => u !== user && idDigits(u.id) === id);
  if (!other) return { save: { ...user, id, id_wa, nama }, row: user.id };
  if (other.id_wa && id_wa && idDigits(other.id_wa) !== idDigits(id_wa)) return { error: t(`Nomor itu sudah dipakai ${other.nama || "orang lain"} di daftar ini.`, `That number is already used by ${other.nama || "someone else"} in this list.`) };
  return {
    save: { ...other, id, id_wa: id_wa || other.id_wa, nama, grup: [...new Set([...other.grup, ...user.grup])], izin: user.izin && other.izin },
    row: other.id,
    remove: user.id,
  };
}

// ---------- Finding a group or a person by name ----------

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Items whose name matches `query`: an exact name first; otherwise every
 * item whose name holds all the query's words. Empty query → none.
 */
export function matchByName<T>(query: string, items: T[], nameOf: (t: T) => string): T[] {
  return matchByNames(query, items, (t) => [nameOf(t)]);
}

/** The same for items that go by several names; one name must match. */
export function matchByNames<T>(query: string, items: T[], namesOf: (t: T) => string[]): T[] {
  const q = fold(query);
  if (!q) return [];
  const exact = items.filter((t) => namesOf(t).some((n) => fold(n) === q));
  if (exact.length) return exact;
  const words = q.split(" ");
  return items.filter((t) =>
    namesOf(t).some((name) => {
      const n = ` ${fold(name)} `;
      return words.every((w) => n.includes(` ${w}`));
    }),
  );
}

export interface Contact {
  nama: string;
  /** Number in international digits, or a LID ("…@lid"). */
  no: string;
  /** "penyewa", "pengurus", "pengguna asisten", "jamaah". */
  peran: string;
  /** Other names the same person goes by. */
  lain?: string[];
  /** Their name in the attendance sheet (spec §17.11). */
  absen?: string;
}

/** A name without the title in front: "Pak Khodim" → "Khodim". */
export const bareName = (s: string) => s.trim().replace(/^(mas|mbak|pak|bapak|om|tante|bu|ibu|ustadz|ustad|ust\.?|kak|bang)\s+/i, "");

/** Contacts by name, by one of their other names, by number, or as "Ahmad (jamaah)" to tell two apart. */
export function matchContacts(query: string, contacts: Contact[]): Contact[] {
  if (/^\+?[\d\s()-]{8,}$/.test(query.trim())) return contacts.filter((c) => idDigits(c.no) === idDigits(query));
  const role = /^(.+?)\s*\(([^)]+)\)$/.exec(query.trim());
  if (role && !matchByNames(query, contacts, contactNames).length) return matchContacts(role[1], contacts.filter((c) => fold(c.peran) === fold(role[2])));
  const found = matchByNames(query, contacts, contactNames);
  return found.length ? found : matchByNames(bareName(query), contacts, contactNames);
}
const contactNames = (c: Contact) => [c.nama, ...(c.lain ?? [])];

/** One entry per number; the first name given wins (pengurus are listed first), and keeps the names from the attendance sheet. */
export function uniqueContacts(list: Contact[]): Contact[] {
  const seen = new Map<string, Contact>();
  for (const c of list) {
    const key = idDigits(c.no);
    if (!key || !c.nama) continue;
    const first = seen.get(key);
    if (!first) seen.set(key, { ...c });
    else if (c.absen) {
      const names = [c.nama, ...(c.lain ?? [])].filter((n) => fold(n) !== fold(first.nama) && !first.lain?.includes(n));
      if (names.length) first.lain = [...(first.lain ?? []), ...names];
      first.absen ??= c.absen;
    }
  }
  return [...seen.values()];
}

// ---------- The rest of the private chat ----------

/** Kind (LogWA `jenis`) of the assistant's own private messages, so they aren't read back as the program's. */
export const ASISTEN_JENIS = "asisten";
/** Who the program's messages come from in the assistant's transcript. */
export const PROGRAM_NAME = "Program admin";

/** How far back, and how many, of the program's messages the assistant sees. */
const PROGRAM_DAYS = 7;
const PROGRAM_MAX = 30;

/**
 * The private chat as the person sees it: the assistant's own memory plus
 * everything else on the same line, from the WA log (payment cards, reminders,
 * piket drafts, commands and their replies). Only messages to or from this
 * person's own number. `keep` is the size of the assistant's memory: when it's
 * full, older log rows are left out, since its own part of that time is gone.
 */
export function withProgramMessages(
  history: HistoryMessage[],
  logs: Pick<WaLog, "wa_message_id" | "arah" | "no_wa" | "jenis" | "isi" | "status" | "dibuat_pada">[],
  opts: { from: string; name: string; now: number; keep: number; currentId?: string },
): HistoryMessage[] {
  const known = new Set(history.map((h) => h.id).filter(Boolean));
  if (opts.currentId) known.add(opts.currentId);
  const oldest = history.length >= opts.keep ? Date.parse(history[0].at) || 0 : 0;
  const since = Math.max(opts.now - PROGRAM_DAYS * 24 * 60 * 60_000, oldest);
  const program = logs
    .filter((l) => {
      // Failed sends never reached the chat; failed handling is logged a second time.
      if (l.status === "error" || l.jenis === ASISTEN_JENIS || !l.isi.trim() || !samePhone(l.no_wa, opts.from)) return false;
      if (l.arah === "masuk" && known.has(l.wa_message_id)) return false;
      return Date.parse(l.dibuat_pada) >= since;
    })
    .map((l): HistoryMessage =>
      l.arah === "masuk"
        ? { at: l.dibuat_pada, from: opts.from, name: opts.name, text: l.isi }
        : { at: l.dibuat_pada, from: "program", name: PROGRAM_NAME, text: l.isi },
    );
  const byTime = (a: HistoryMessage, b: HistoryMessage) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0);
  return [...history, ...program.sort(byTime).slice(-PROGRAM_MAX)].sort(byTime);
}

// ---------- Drafts waiting for "ya" ----------

export interface DraftItem {
  /** Group id ("…@g.us") or a person's number / LID. */
  to: string;
  /** "Grup Kyai dan Penerobos" / "Ahmad (penyewa)". */
  label: string;
  teks: string;
  /** A saved calendar picture to send with the text. */
  kalender?: { grup_id: string; bulan: string; label: string };
}

export interface Draft {
  /** Messages to send. */
  items: DraftItem[];
  /** Changes to Pengingat to save, with the lines that were shown. */
  perubahan?: AgreedChanges;
  /** Corrections to the attendance sheet, with the lines that were shown. */
  absensi?: AgreedAbsen;
  /** Changes to other listed sheets (spec §17.12). */
  sheet?: AgreedSheet;
  dibuat_pada: string;
}

/** How long a draft waits for "ya". */
export const DRAFT_TTL_MINUTES = 60;

/** The confirmation shown under the assistant's answer: exactly what will be saved, and what will be sent where. */
export function draftPreview(d: Draft): string {
  return draftPreviews(d).join("\n\n");
}

/** All the changes agreed to with one "ya": a year of khotbah fits. */
export const MAX_PREVIEW = 9000;
/** One WhatsApp message holds 4,096 characters. */
const PREVIEW_PART = 3300;

/** A list of changes under its title, over as many messages as it needs. */
function listParts(title: string, lines: string[]): string[] {
  const parts: string[] = [];
  let part = `${title}\n`;
  // Only a line that is longer than a whole message is cut.
  for (const line of lines.flatMap((l) => l.match(new RegExp(`[^]{1,${PREVIEW_PART}}`, "gu")) ?? [""])) {
    if (part.length + line.length > PREVIEW_PART && part !== `${title}\n`) {
      parts.push(part);
      part = line;
    } else part += `\n${line}`;
  }
  return [...parts, part];
}

/** The same as separate messages: changes and messages each can be long. The question comes last. */
export function draftPreviews(d: Draft): string[] {
  const parts: string[] = [];
  if (d.perubahan) parts.push(...listParts("📝 Akan disimpan di Pengingat:", d.perubahan.baris));
  if (d.absensi) parts.push(...listParts("📝 Akan dicatat di absensi:", d.absensi.baris));
  if (d.sheet) parts.push(...listParts("📝 Akan disimpan di Google Sheet:", d.sheet.baris));
  if (d.items.length) parts.push(itemsPreview(d.items));
  const act = [d.perubahan || d.absensi || d.sheet ? "menyimpan" : "", d.items.length ? "mengirim" : ""].filter(Boolean).join(" lalu ");
  parts[parts.length - 1] += `\n\nBalas *ya* untuk ${act}, atau *tidak* untuk batal. Bila ingin mengubah, tulis saja perubahannya.`;
  return parts;
}

function itemsPreview(items: DraftItem[]): string {
  const where = items.map((i) => `*${i.label}*`);
  const sameText = items.every((i) => i.teks === items[0].teks && i.kalender?.label === items[0].kalender?.label);
  const body = sameText
    ? [items[0].teks, items[0].kalender ? `[${items[0].kalender.label}]` : ""].filter(Boolean).join("\n\n")
    : items.map((i) => [`➡️ ${i.label}:`, i.teks, i.kalender ? `[${i.kalender.label}]` : ""].filter(Boolean).join("\n")).join("\n\n");
  return [`📤 Akan dikirim ke ${listJoin(where)}:`, "", body].join("\n");
}

/** A waiting draft in the assistant's own memory. */
export function draftMemory(d: Draft): string {
  return [
    d.items.length ? `[draf ke ${d.items.map((i) => i.label).join(", ")} menunggu "ya":\n${d.items[0].teks}]` : "",
    d.perubahan ? `[perubahan pengingat menunggu "ya", belum disimpan:\n${d.perubahan.baris.join("\n")}]` : "",
    d.absensi ? `[absensi menunggu "ya", belum disimpan:\n${d.absensi.baris.join("\n")}]` : "",
    d.sheet ? `[perubahan Google Sheet menunggu "ya", belum disimpan:\n${d.sheet.baris.join("\n")}]` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} dan ${items.at(-1)}`;
}
