/**
 * What the pengurus wrote about their WhatsApp groups (spec §17.7), in the
 * AsistenInfoGrup tab: also groups the assistant hasn't joined, so it knows
 * who an announcement is for. Pure, for tests.
 */
import type { Lang } from "../format";
import { fold } from "./private-logic";
import { type AsistenGroup, chatTabSafe, type GroupInfo } from "./schema";
import type { AsistenData } from "./store";
import { stampInTimeZone } from "./time";
import type { GroupReadContext } from "./tools";

const STAND_IN = "info:";

/** The row about a group the assistant is in: by `id_grup`, else a row without id whose name (or other name) is the group's. */
export function infoFor(group: Pick<AsistenGroup, "id" | "nama">, infos: GroupInfo[]): GroupInfo | undefined {
  const byId = infos.find((i) => i.id_grup === group.id);
  if (byId) return byId;
  const name = fold(group.nama);
  return name ? infos.find((i) => !i.id_grup && [i.nama, ...i.nama_lain].some((n) => fold(n) === name)) : undefined;
}

/** Every name a group goes by, for matching what people call it. */
export function namesOf(group: Pick<AsistenGroup, "id" | "nama">, infos: GroupInfo[]): string[] {
  const i = isStandIn(group.id) ? infos.find((x) => standInId(x.nama) === group.id) : infoFor(group, infos);
  return [group.nama, ...(i ? [i.nama, ...i.nama_lain] : [])].filter(Boolean);
}

export const isStandIn = (id: string) => id.startsWith(STAND_IN);
const standInId = (nama: string) => `${STAND_IN}${fold(nama)}`;

/**
 * Groups on the list that the assistant hasn't joined, in the shape the tools
 * read. Nothing can be sent there; an imported chat (`tab_chat`) can be read.
 */
export function standInGroups(infos: GroupInfo[], groups: AsistenGroup[]): AsistenGroup[] {
  const joined = new Set(groups.map((g) => infoFor(g, infos)).filter(Boolean));
  return infos.filter((i) => !joined.has(i)).map(standIn);
}

export function standIn(i: GroupInfo): AsistenGroup {
  return { id: standInId(i.nama), nama: i.nama, aktif: false, siapa: "admin", riwayat: 0, instruksi: "", ditemukan_pada: "", diperbarui_pada: "", tab_chat: i.tab_chat, pribadi: false, baca_semua: false };
}

/** Every group, when this one may read them all and a pengurus asks (spec §17.8). Everyone in the group sees the answer. */
export function otherGroups(group: AsistenGroup, data: Pick<AsistenData, "groups" | "infos" | "history" | "notes">, pengurus: boolean): GroupReadContext | undefined {
  if (!group.baca_semua || !pengurus) return undefined;
  return { groups: data.groups, standIns: standInGroups(data.infos, data.groups), infos: data.infos, history: data.history, allNotes: data.notes };
}

/** Chat tab of a group without a WhatsApp id. It keeps this name after the assistant joins. */
export function standInChatTab(nama: string): string {
  return `Chat · ${chatTabSafe(nama)}`;
}

const LIVE = /(?:pesan langsung\s*)?\(?live\)? sejak .*$/i;

/** The two halves of `chat_sampai`: the import's end, and "pesan langsung (live) sejak …". `lang` "en": as shown on the English website. */
export function chatSpan(text: string, lang: Lang = "id"): { until: string; live: string } {
  const live = LIVE.exec(text);
  const span = { until: (live ? text.slice(0, live.index) : text).replace(/[;,\s]+$/, "").trim(), live: live?.[0].trim() ?? "" };
  if (lang === "id") return span;
  return { until: stampsInEnglish(span.until), live: stampsInEnglish(span.live).replace(/^.*? sejak /i, "live messages since ") };
}

const MONTH_EN: Record<string, string> = { Mei: "May", Agu: "Aug", Okt: "Oct", Des: "Dec" };

/** "13 Des 2026 14.31 AEDT" inside a text → "13 Dec 2026 14:31 AEDT". */
function stampsInEnglish(text: string): string {
  return text.replace(/\b(\d{1,2}) (Mei|Agu|Okt|Des)\b/g, (_, day, month) => `${day} ${MONTH_EN[month]}`).replace(/\b(\d{4} \d{2})\.(\d{2})\b/g, "$1:$2");
}

/** `chat_sampai` after an import: the live half stays. */
export function withImportedUntil(text: string, until: string): string {
  return [until.trim(), chatSpan(text).live].filter(Boolean).join("; ");
}

/** `chat_sampai` once live messages come in, or null when it already says since when. */
export function withLiveSince(text: string, iso: string): string | null {
  const { until, live } = chatSpan(text);
  return live ? null : [until, `pesan langsung (live) sejak ${stampInTimeZone(iso)}`].filter(Boolean).join("; ");
}

/** One group's row as text for the prompt, without its name. */
export function infoText(i: GroupInfo): string {
  const { until, live } = chatSpan(i.chat_sampai);
  return [
    i.ringkasan,
    i.anggota ? `Anggota: ${i.anggota}` : "",
    i.pengumuman ? `Pengumuman: ${i.pengumuman}` : "",
    until || live ? `Chat tersimpan: ${[until ? `impor lengkap sampai ${until}` : "", live].filter(Boolean).join("; ")}` : "",
    i.nama_lain.length ? `Disebut juga: ${i.nama_lain.join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The whole list for a pengurus's private chat. */
export function infoList(infos: GroupInfo[], groups: AsistenGroup[]): string {
  return infos
    .map((i) => {
      const g = groups.find((x) => infoFor(x, infos) === i);
      const state = !g ? "asisten belum ada di grup ini" : g.nama && fold(g.nama) !== fold(i.nama) ? `di daftar grup: ${g.nama}` : "";
      const body = infoText(i).replace(/\n+/g, "\n  ");
      return `- ${i.nama}${state ? ` (${state})` : ""}${body ? `: ${body}` : ""}`;
    })
    .join("\n");
}

/** Groups with exactly this name (or other name), for imports: a chat in the wrong group is hard to undo. */
export function groupsNamed(name: string, groups: AsistenGroup[], infos: GroupInfo[]): AsistenGroup[] {
  const q = fold(name);
  return q ? groups.filter((g) => namesOf(g, infos).some((n) => fold(n) === q)) : [];
}

/** "WhatsApp Chat - Piket Jumatan.zip" / "WhatsApp Chat with Interstate.txt" / "Chat WhatsApp dengan …" → the group's name. */
export function groupNameFromExportFile(filename: string): string {
  const base = filename.normalize("NFC").replace(/\.(zip|txt)$/i, "").replace(/\s*\(\d+\)$/, "").replace(/\s*-\s*with(?:out)? media$/i, "");
  const m = /^(?:whatsapp chat|chat whatsapp)\s*(?:-|with|dengan)\s*(.+)$/i.exec(base);
  return m ? m[1].trim() : "";
}
