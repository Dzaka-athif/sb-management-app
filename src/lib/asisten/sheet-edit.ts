import type { SheetCell } from "./pengajar";
import { fold } from "./private-logic";

/** Any table in a Google Sheet as text, and changes to it (spec §17.12). Pure, for tests; ./sheet-access.ts reads and writes. */

export interface Table {
  /** As people see it. */
  rows: SheetCell[][];
  /** The same cells with formulas instead of results. */
  formulas: SheetCell[][];
  /** Size of the tab. */
  rowCount: number;
  colCount: number;
}

/** What is read of a tab at most. */
export const MAX_ROWS = 5000;
export const MAX_COLS = 60;
const MAX_CHARS = 20_000;

export type Nilai = string | number;

/** A cell to set ("B7"), or a new row under the last one. */
export type SheetEdit = { sheet: string; tab: string } & ({ sel: string; nilai: Nilai } | { baris: Nilai[] });

export interface AgreedSheet {
  isi: SheetEdit[];
  baris: string[];
}

export interface TableWrite {
  sheet: string;
  tab: string;
  row: number;
  col: number;
  value: Nilai;
}

const text = (c: SheetCell) => String(c ?? "").replace(/\s+/g, " ").trim();
/** An unticked checkbox is as good as empty. */
const isBlank = (c: SheetCell) => !text(c) || /^false$/i.test(text(c));

export function colLetter(col: number): string {
  let s = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function parseCell(sel: string): { row: number; col: number } | null {
  const m = /^\$?([A-Z]{1,2})\$?([1-9]\d{0,5})$/i.exec(sel.trim());
  if (!m) return null;
  return { row: Number(m[2]) - 1, col: [...m[1].toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 };
}

/** The column names: the first row with at least two words in it. */
const headerRow = (rows: SheetCell[][]) => rows.findIndex((r) => r.filter((c) => text(c) && Number.isNaN(Number(text(c)))).length >= 2);

/** Rows as "12 | a | b", with the column letters on top, from `dari` (1-based) or only those holding every word of `cari`. */
export function tableText(t: Table, opts: { cari?: string; dari?: number } = {}): string {
  const width = Math.max(0, ...t.rows.map((r) => r.reduce<number>((n, c, i) => (text(c) ? i + 1 : n), 0)));
  if (!width) return "Tab ini kosong.";
  const head = headerRow(t.rows);
  const words = fold(opts.cari ?? "").split(" ").filter(Boolean);
  const line = (r: SheetCell[], i: number) => `${i + 1} | ${Array.from({ length: width }, (_, c) => text(r[c]).slice(0, 200)).join(" | ").replace(/( \| )+$/, "")}`;
  const picked = t.rows.flatMap((r, i) => {
    if (r.every((c) => !text(c)) || i + 1 < (opts.dari ?? 1)) return [];
    return words.length && !words.every((w) => fold(r.map(text).join(" ")).includes(w)) ? [] : [i];
  });
  const out = [`Kolom | ${Array.from({ length: width }, (_, c) => colLetter(c)).join(" | ")}`];
  if (head >= 0 && !picked.includes(head)) out.push(line(t.rows[head], head));
  if (words.length && !picked.length) return `Tidak ada baris yang memuat "${opts.cari}".`;
  let size = 0;
  for (const i of picked) {
    const l = line(t.rows[i], i);
    size += l.length;
    if (size > MAX_CHARS) {
      out.push(`(Belum semua: lanjutkan dengan dari_baris ${i + 1}, atau persempit dengan cari.)`);
      return out.join("\n");
    }
    out.push(l);
  }
  if (t.rowCount > MAX_ROWS && t.rows.length >= MAX_ROWS) out.push(`(Hanya ${MAX_ROWS} baris pertama yang dibaca.)`);
  return out.join("\n");
}

/** How a value is typed into the sheet: dates and numbers are recognised, numbers with a leading 0 or + stay as written. */
function typed(v: Nilai): Nilai {
  if (typeof v === "number") return v;
  return /^0\d/.test(v) || (/^[+'@-]/.test(v) && !/^-\d+([.,]\d+)?$/.test(v)) ? `'${v}` : v;
}

/** Changing the same cell again replaces the earlier change; new rows add up. */
export function mergeEdits(old: SheetEdit[], add: SheetEdit[]): SheetEdit[] {
  const key = (e: SheetEdit) => ("sel" in e ? `${e.sheet}|${e.tab}|${e.sel.replace(/\$/g, "").toUpperCase()}` : "");
  const again = new Set(add.map(key).filter(Boolean));
  return [...old.filter((e) => !again.has(key(e))), ...add];
}

/** The changes on the tables as they were read: lines to show, cells to write. All or nothing. */
export function planEdits(isi: SheetEdit[], tableOf: (sheet: string, tab: string) => Table): { ok: true; baris: string[]; writes: TableWrite[] } | { ok: false; message: string } {
  const problems: string[] = [];
  const same: string[] = [];
  const writes: TableWrite[] = [];
  const shown = new Map<string, string[]>();
  const added = new Map<string, number>();
  for (const e of isi) {
    const t = tableOf(e.sheet, e.tab);
    const place = `${e.sheet} · ${e.tab}`;
    const say = (l: string) => shown.set(place, [...(shown.get(place) ?? []), l]);
    const head = headerRow(t.rows);
    const check = (row: number, col: number, v: Nilai) => {
      const at = `${colLetter(col)}${row + 1}`;
      if (typeof v === "string" && v.trim().startsWith("=")) problems.push("Rumus tidak bisa ditulis dari sini.");
      else if (col >= t.colCount) problems.push(`Kolom ${colLetter(col)} tidak ada di tab ${e.tab}.`);
      else if (text(t.formulas[row]?.[col]).startsWith("=")) problems.push(`${at} di ${place} berisi rumus, jadi tidak diubah.`);
      else return true;
      return false;
    };
    if ("baris" in e) {
      if (!e.baris.some((v) => text(v))) {
        problems.push("Baris baru kosong.");
        continue;
      }
      if (t.rowCount > MAX_ROWS) {
        problems.push(`Tab ${e.tab} terlalu panjang untuk ditambahi dari sini.`);
        continue;
      }
      const last = t.rows.reduce((n, r, i) => (r.some((c) => !isBlank(c)) ? i + 1 : n), 0);
      const row = last + (added.get(place) ?? 0);
      const cells = e.baris.flatMap((v, col) => (text(v) ? [{ col, v }] : []));
      if (!cells.every((c) => check(row, c.col, c.v))) continue;
      added.set(place, (added.get(place) ?? 0) + 1);
      for (const c of cells) writes.push({ sheet: e.sheet, tab: e.tab, row, col: c.col, value: typed(c.v) });
      say(`• baris baru ${row + 1}: ${cells.map((c) => `${(head >= 0 && text(t.rows[head][c.col])) || `kolom ${colLetter(c.col)}`} = ${text(c.v)}`).join("; ")}`);
      continue;
    }
    const at = parseCell(e.sel);
    if (!at) {
      problems.push(`"${e.sel}" bukan alamat sel (contoh: B7).`);
      continue;
    }
    if (at.row >= t.rowCount || at.row >= MAX_ROWS) {
      problems.push(`Baris ${at.row + 1} tidak ada di tab ${e.tab}. Untuk menambah, pakai baris_baru.`);
      continue;
    }
    if (!check(at.row, at.col, e.nilai)) continue;
    const now = text(t.rows[at.row]?.[at.col]);
    const next = text(e.nilai);
    const name = `${colLetter(at.col)}${at.row + 1}`;
    if (now === next) {
      same.push(`${name} memang sudah ${next || "kosong"}`);
      continue;
    }
    // What the cell is about, so a wrong row is noticed before "ya".
    const column = head >= 0 && at.row > head ? text(t.rows[head][at.col]) : "";
    const about = (t.rows[at.row] ?? []).map(text).find((c, i) => c && i !== at.col && Number.isNaN(Number(c))) ?? "";
    const label = [column, about ? `baris "${about.slice(0, 40)}"` : ""].filter(Boolean).join(", ");
    writes.push({ sheet: e.sheet, tab: e.tab, row: at.row, col: at.col, value: typed(e.nilai) });
    say(`• ${name}${label ? ` (${label})` : ""}: ${now || "kosong"} → ${next || "kosong"}`);
  }
  if (problems.length) return { ok: false, message: [...new Set(problems)].join(" ") };
  if (!writes.length) return { ok: false, message: `Tidak ada yang perlu diubah: ${same.join("; ")}.` };
  return { ok: true, writes, baris: [...shown].flatMap(([place, l]) => [`*${place}*`, ...l]) };
}
