import { type DateStr, isDateStr, isoWeekday, monthKey } from "../dates";
import { levenshtein } from "../fuzzy";
import { normalizePhone } from "../phone";
import { bulanTahun, tanggalPanjang } from "../piket/messages";
import { type SheetCell, tabMonth } from "./pengajar";
import { bareName, type Contact, fold, matchByNames } from "./private-logic";

/**
 * The kelompok's attendance sheet (spec §17.11). The pengurus and a separate
 * attendance bot fill it in: a tab per month, a column per session (row 1 holds
 * the date, added by that bot), a row per person (name in column B), and one of
 * the dropdown's words in each cell. Tab `Members` holds everyone's number.
 * Pure, for tests; ./absensi-sheet.ts reads and writes.
 */

export const MEMBERS_TAB = "Members";

export interface AbsensiSession {
  tanggal: DateStr;
  /** 0-based column. */
  col: number;
}

export interface AbsensiTab {
  nama: string;
  /** "2026-12" */
  bulan: string;
  sessions: AbsensiSession[];
  people: { nama: string; row: number }[];
  rows: SheetCell[][];
}

/** One cell to fill in: `nama` as typed, `status` one of the dropdown's words, or "kosong". */
export interface AbsenChange {
  tanggal: DateStr;
  nama: string;
  status: string;
}

export interface AgreedAbsen {
  isi: AbsenChange[];
  baris: string[];
}

export interface CellWrite {
  tab: string;
  row: number;
  col: number;
  value: string;
}

/** The words in use since September 2026. Older tabs have their own; the cell's dropdown decides. */
export const STATUS = ["Hadir/ OT", "Hadir/ LT", "Hadir online", "Idzin sakit", "Idzin kerja", "Idzin sekolah", "Idzin other", "Bepergian", "Alpa", "Non-aktif"];
const KOSONG = "kosong";

/** The totals under the names, one row per word. */
const SUMMARY = /^(persentase|hadir\b|on time|terlambat|idzin|izin\b|alpa\b|absen\b|bepergian|non-aktif|tanpa keterangan)/i;

const NAME_COL = 1;
const FIRST_COL = 2;
const FIRST_ROW = 2;
const text = (c: SheetCell) => String(c ?? "").replace(/\s+/g, " ").trim();
const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const hari = (t: DateStr, year = true) => `${HARI[isoWeekday(t)]}, ${tanggalPanjang(t, year)}`;

/** "Des 26", "August 2025" → "2026-12", "2025-08"; "" for the other tabs. */
export function tabMonthKey(name: string): string {
  const year = /^\p{L}+\s+(?:20)?(\d{2})$/u.exec(name.trim())?.[1];
  const month = year ? tabMonth(name) : 0;
  return month ? `20${year}-${String(month).padStart(2, "0")}` : "";
}

/** "Sel, 22/12/26", "Rab, 7/10": the year may be missing, then it follows from the tab. */
function headerDate(cell: SheetCell, bulan: string): DateStr | null {
  const m = /(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{4}|\d{2}))?/.exec(text(cell));
  if (!m) return null;
  const [y, tabM] = bulan.split("-").map(Number);
  const month = Number(m[2]);
  const year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : y + (month - tabM > 6 ? -1 : tabM - month > 6 ? 1 : 0);
  const d = `${year}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isDateStr(d) ? d : null;
}

export function parseAbsensiTab(nama: string, rows: SheetCell[][]): AbsensiTab {
  const bulan = tabMonthKey(nama);
  const sessions = (rows[0] ?? []).flatMap((c, col) => {
    const tanggal = col >= FIRST_COL ? headerDate(c, bulan) : null;
    return tanggal ? [{ tanggal, col }] : [];
  });
  const people: AbsensiTab["people"] = [];
  for (let row = FIRST_ROW; row < rows.length; row++) {
    const name = text(rows[row]?.[NAME_COL]);
    if (SUMMARY.test(name)) break;
    // "WHV", "GP": a heading between the names has no number and nothing filled in.
    if (name && (text(rows[row][0]) || sessions.some((s) => text(rows[row][s.col])))) people.push({ nama: name, row });
  }
  return { nama, bulan, sessions, people, rows };
}

const valueAt = (tab: AbsensiTab, row: number, col: number) => text(tab.rows[row]?.[col]);

/** The jamaah in tab Members, with the names they go by in the monthly tabs. */
export function parseMembers(rows: SheetCell[][]): Contact[] {
  const head = (rows[0] ?? []).map((c) => text(c).toLowerCase());
  const at = (r: SheetCell[], k: string) => (head.includes(k) ? text(r[head.indexOf(k)]) : "");
  return rows.slice(1).flatMap((r) => {
    const no = normalizePhone(at(r, "phone"));
    const names = [...new Set(["kelompok", "desa", "gp"].map((k) => at(r, k)).filter(Boolean))];
    if (!names.length || !/^\d{8,15}$/.test(no)) return [];
    return [{ nama: names[0], no, peran: "jamaah", absen: names[0], ...(names.length > 1 ? { lain: names.slice(1) } : {}) }];
  });
}

/** The one person meant in this tab, or what to ask. */
function findInTab(tab: AbsensiTab, typed: string): AbsensiTab["people"][number] | string {
  const byName = (q: string) => matchByNames(q, tab.people, (p) => [p.nama]);
  const found = byName(typed).length ? byName(typed) : byName(bareName(typed));
  if (found.length === 1) return found[0];
  if (found.length) return `"${typed}" bisa berarti ${found.slice(0, 8).map((p) => p.nama).join(" / ")}. Tanyakan yang mana.`;
  const q = fold(bareName(typed));
  const near = tab.people.filter((p) => levenshtein(fold(p.nama).split(" ")[0], q.split(" ")[0]) <= 2);
  return `"${typed}" tidak ada di tab ${tab.nama}.${near.length ? ` Yang mirip: ${near.slice(0, 6).map((p) => p.nama).join(", ")}.` : ""}`;
}

const sessionList = (tab: AbsensiTab) => tab.sessions.map((s) => hari(s.tanggal, false)).join("; ") || "belum ada";
const noTab = (bulan: string) => `Belum ada tab absensi untuk ${bulanTahun(bulan)}.`;

/** Attendance as text: one person's sessions, one session's people, or the numbers of several sessions. */
export function absensiText(tabs: AbsensiTab[], opts: { dari: DateStr; sampai: DateStr; nama?: string }): string {
  const { dari, sampai, nama } = opts;
  const found = tabs.flatMap((tab) => tab.sessions.filter((s) => s.tanggal >= dari && s.tanggal <= sampai).map((s) => ({ tab, ...s }))).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  if (!found.length) {
    const near = tabs.map((t) => `${t.nama}: ${sessionList(t)}`).join("\n");
    return `Tidak ada sesi yang tercatat di absensi pada ${dari === sampai ? hari(dari) : `${hari(dari)} s/d ${hari(sampai)}`}.${near ? ` Sesi yang ada:\n${near}` : ""}`;
  }
  if (nama) {
    const lines: string[] = [];
    const count = new Map<string, number>();
    const problems = new Set<string>();
    const names = new Set<string>();
    for (const s of found) {
      const p = findInTab(s.tab, nama);
      if (typeof p === "string") {
        problems.add(p);
        continue;
      }
      names.add(p.nama);
      const v = valueAt(s.tab, p.row, s.col) || "belum tercatat";
      count.set(v, (count.get(v) ?? 0) + 1);
      lines.push(`- ${hari(s.tanggal)}: ${v}`);
    }
    if (!lines.length) return [...problems].join("\n");
    const total = [...count].map(([v, n]) => `${v} ${n}`).join(", ");
    return [`Absensi ${[...names].join(" / ")}:`, ...lines, `Jumlah dari ${lines.length} sesi: ${total}.`, ...problems].join("\n");
  }
  return found
    .map((s) => {
      const by = new Map<string, string[]>();
      for (const p of s.tab.people) {
        const v = valueAt(s.tab, p.row, s.col) || "Belum tercatat";
        by.set(v, [...(by.get(v) ?? []), p.nama]);
      }
      const groups = [...by].sort((a, b) => b[1].length - a[1].length);
      return found.length === 1
        ? [`Absensi ${hari(s.tanggal)}, ${s.tab.people.length} orang:`, ...groups.map(([v, n]) => `- ${v} (${n.length}): ${n.join(", ")}`)].join("\n")
        : `${hari(s.tanggal)}: ${groups.map(([v, n]) => `${v} ${n.length}`).join(", ")}`;
    })
    .join("\n");
}

/** Later corrections of the same person and session replace earlier ones. */
export function mergeAbsen(old: AbsenChange[], add: AbsenChange[]): AbsenChange[] {
  const key = (c: AbsenChange) => `${c.tanggal}|${fold(c.nama)}`;
  const out = new Map(old.map((c) => [key(c), c]));
  for (const c of add) {
    out.delete(key(c));
    out.set(key(c), c);
  }
  return [...out.values()];
}

/**
 * What the corrections do to the sheet as it was read: the lines to show
 * ("before → after") and the cells to write. All or nothing.
 * `options`: the words the dropdown of a column allows.
 */
export function planAbsen(isi: AbsenChange[], tabs: AbsensiTab[], options: (tab: string, col: number) => string[]): { ok: true; baris: string[]; writes: CellWrite[] } | { ok: false; message: string } {
  const problems: string[] = [];
  const same: string[] = [];
  const writes: CellWrite[] = [];
  const days = new Map<DateStr, string[]>();
  for (const c of isi) {
    const tab = tabs.find((t) => t.bulan === monthKey(c.tanggal));
    if (!tab) {
      problems.push(noTab(monthKey(c.tanggal)));
      continue;
    }
    const cols = tab.sessions.filter((s) => s.tanggal === c.tanggal);
    if (cols.length !== 1) {
      problems.push(cols.length ? `Ada ${cols.length} kolom untuk ${hari(c.tanggal)}; perbaiki dulu di sheetnya.` : `Tidak ada sesi pada ${hari(c.tanggal)} di absensi. Kolomnya dibuat oleh bot absensi, bukan dari sini. Sesi di tab ${tab.nama}: ${sessionList(tab)}.`);
      continue;
    }
    const p = findInTab(tab, c.nama);
    if (typeof p === "string") {
      problems.push(p);
      continue;
    }
    const { col } = cols[0];
    const allowed = options(tab.nama, col).length ? options(tab.nama, col) : STATUS;
    const word = (s: string) => fold(s).replace(/ /g, "");
    const value = word(c.status) === KOSONG ? "" : allowed.find((o) => word(o) === word(c.status));
    if (value === undefined) {
      problems.push(`"${c.status}" bukan pilihan di tab ${tab.nama}. Pilihannya: ${allowed.join("; ")}; atau kosong.`);
      continue;
    }
    if (writes.some((w) => w.tab === tab.nama && w.row === p.row && w.col === col)) {
      problems.push(`${p.nama} disebut dua kali untuk ${hari(c.tanggal)}.`);
      continue;
    }
    const now = valueAt(tab, p.row, col);
    if (now === value) {
      same.push(`${p.nama} pada ${hari(c.tanggal, false)} memang sudah ${value || KOSONG}`);
      continue;
    }
    writes.push({ tab: tab.nama, row: p.row, col, value });
    days.set(c.tanggal, [...(days.get(c.tanggal) ?? []), `• ${p.nama}: ${now || KOSONG} → ${value || KOSONG}`]);
  }
  if (problems.length) return { ok: false, message: [...new Set(problems)].join(" ") };
  if (!writes.length) return { ok: false, message: `Tidak ada yang perlu diubah: ${same.join("; ")}.` };
  return { ok: true, writes, baris: [...days].sort((a, b) => a[0].localeCompare(b[0])).flatMap(([t, l]) => [`*${hari(t)}*`, ...l]) };
}
