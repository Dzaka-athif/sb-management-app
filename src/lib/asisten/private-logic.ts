/**
 * The assistant in a private chat (spec §17.6): who may use it, which groups
 * they may read, and the drafts it prepares for other chats. Pure, for tests.
 */
import { type AsistenGroup, type AsistenSettings, type AsistenUser, findUser, idDigits, isHiddenId, userKey } from "./schema";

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
export function editUser(user: AsistenUser, nama: string, nomor: string, users: AsistenUser[]): { save: AsistenUser; row: string; remove?: string } | { error: string } {
  const id = userKey(nomor);
  if (!/^\d{8,13}$/.test(id)) {
    if (idDigits(nomor) === idDigits(user.id)) return { save: { ...user, nama }, row: user.id };
    return { error: "Nomor tidak dikenali. Tulis dengan kode negara, mis. 61412345678 atau 6281234567890." };
  }
  const id_wa = isHiddenId(user.id) ? user.id : user.id_wa;
  const other = users.find((u) => u !== user && idDigits(u.id) === id);
  if (!other) return { save: { ...user, id, id_wa, nama }, row: user.id };
  if (other.id_wa && id_wa && idDigits(other.id_wa) !== idDigits(id_wa)) return { error: `Nomor itu sudah dipakai ${other.nama || "orang lain"} di daftar ini.` };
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
  /** "penyewa", "pengurus", "pengguna asisten". */
  peran: string;
}

/** One entry per number; the first name given wins (pengurus are listed first). */
export function uniqueContacts(list: Contact[]): Contact[] {
  const seen = new Set<string>();
  const out: Contact[] = [];
  for (const c of list) {
    const key = idDigits(c.no);
    if (!key || !c.nama || seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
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
  items: DraftItem[];
  dibuat_pada: string;
}

/** How long a draft waits for "ya". */
export const DRAFT_TTL_MINUTES = 60;

/** The confirmation shown under the assistant's answer: exactly what will be sent, and where. */
export function draftPreview(d: Draft): string {
  const where = d.items.map((i) => `*${i.label}*`);
  const sameText = d.items.every((i) => i.teks === d.items[0].teks && i.kalender?.label === d.items[0].kalender?.label);
  const body = sameText
    ? [d.items[0].teks, d.items[0].kalender ? `[${d.items[0].kalender.label}]` : ""].filter(Boolean).join("\n\n")
    : d.items.map((i) => [`➡️ ${i.label}:`, i.teks, i.kalender ? `[${i.kalender.label}]` : ""].filter(Boolean).join("\n")).join("\n\n");
  return [`📤 Akan dikirim ke ${listJoin(where)}:`, "", body, "", "Balas *ya* untuk mengirim, atau *tidak* untuk batal. Bila ingin mengubah, tulis saja perubahannya."].join("\n");
}

export function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} dan ${items.at(-1)}`;
}
