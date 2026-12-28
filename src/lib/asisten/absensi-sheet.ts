import "server-only";
import { type sheets_v4 } from "googleapis";
import { type AbsenChange, type AbsensiTab, type AgreedAbsen, type CellWrite, MEMBERS_TAB, parseAbsensiTab, parseMembers, planAbsen, tabMonthKey } from "./absensi";
import { spreadsheetId } from "./pengajar";
import { colLetter } from "./sheet-edit";
import { sheetsApi } from "./pengajar-sheet";
import type { Contact } from "./private-logic";
import { readAsisten } from "./store";

/**
 * Reading and correcting the kelompok's attendance sheet (spec §17.11). Another
 * bot keeps this sheet, so only attendance cells are ever written: no columns,
 * no names, and none of that bot's own tabs.
 */

const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** One opened sheet; tabs are read once each. */
export interface AbsensiSheet {
  /** The months that have a tab ("2026-12"), oldest first. */
  months(): Promise<string[]>;
  /** The tabs of these months; a month without one is left out. */
  tabs(months: string[]): Promise<AbsensiTab[]>;
  /** The dropdown's words in this column. */
  options(tab: string, col: number): Promise<string[]>;
  write(cells: CellWrite[]): Promise<void>;
}

export function openAbsensi(id: string): AbsensiSheet {
  let api: sheets_v4.Sheets | null = null;
  const sheets = () => (api ??= sheetsApi("write"));
  let names: Promise<Map<string, string>> | null = null;
  const read = new Map<string, AbsensiTab>();
  const words = new Map<string, Promise<string[]>>();

  const tabNames = () =>
    (names ??= sheets()
      .spreadsheets.get({ spreadsheetId: id, fields: "sheets(properties(title))" })
      .then((r) => {
        const out = new Map<string, string>();
        for (const s of r.data.sheets ?? []) {
          const title = s.properties?.title ?? "";
          const month = tabMonthKey(title);
          if (month && !out.has(month)) out.set(month, title);
        }
        return out;
      }));

  return {
    months: async () => [...(await tabNames()).keys()].sort(),
    tabs: async (months) => {
      const known = await tabNames();
      const want = [...new Set(months)].flatMap((m) => known.get(m) ?? []);
      const missing = want.filter((t) => !read.has(t));
      if (missing.length) {
        // As shown: the dates in row 1 are typed text, and what counts is what people see.
        const r = await sheets().spreadsheets.values.batchGet({ spreadsheetId: id, ranges: missing.map((t) => `${quote(t)}!A1:Z400`), valueRenderOption: "FORMATTED_VALUE" });
        missing.forEach((t, i) => read.set(t, parseAbsensiTab(t, r.data.valueRanges?.[i]?.values ?? [])));
      }
      return want.map((t) => read.get(t)!);
    },
    options: (tab, col) => {
      const key = `${tab}|${col}`;
      const get = async () => {
        const c = colLetter(col);
        const r = await sheets().spreadsheets.get({ spreadsheetId: id, ranges: [`${quote(tab)}!${c}3:${c}200`], fields: "sheets(data(rowData(values(dataValidation(condition(type,values(userEnteredValue)))))))" });
        const out = new Set<string>();
        for (const row of r.data.sheets?.[0]?.data?.[0]?.rowData ?? []) {
          const rule = row.values?.[0]?.dataValidation?.condition;
          if (rule?.type === "ONE_OF_LIST") for (const v of rule.values ?? []) if (v.userEnteredValue) out.add(v.userEnteredValue);
        }
        return [...out];
      };
      const found = words.get(key) ?? get();
      words.set(key, found);
      found.catch(() => words.delete(key));
      return found;
    },
    write: async (cells) => {
      await sheets().spreadsheets.values.batchUpdate({
        spreadsheetId: id,
        requestBody: { valueInputOption: "RAW", data: cells.map((c) => ({ range: `${quote(c.tab)}!${colLetter(c.col)}${c.row + 1}`, values: [[c.value]] })) },
      });
    },
  };
}

/** Names and numbers of the jamaah, from tab Members. */
export async function readMembers(id: string): Promise<Contact[]> {
  const r = await sheetsApi("read").spreadsheets.values.get({ spreadsheetId: id, range: `${quote(MEMBERS_TAB)}!A1:Z1000`, valueRenderOption: "FORMATTED_VALUE" });
  return parseMembers(r.data.values ?? []);
}

/** The corrections worked out on the sheet as it is; saves nothing. */
export async function previewAbsen(sheet: AbsensiSheet, isi: AbsenChange[]) {
  const tabs = await sheet.tabs(isi.map((c) => c.tanggal.slice(0, 7)));
  const words = new Map<string, string[]>();
  for (const t of tabs) {
    for (const s of t.sessions.filter((x) => isi.some((c) => c.tanggal === x.tanggal))) words.set(`${t.nama}|${s.col}`, await sheet.options(t.nama, s.col));
  }
  return planAbsen(isi, tabs, (tab, col) => words.get(`${tab}|${col}`) ?? []);
}

/** Save agreed corrections: worked out again on the sheet as it is now, and not saved when that reads differently. */
export async function applyAbsen(agreed: AgreedAbsen): Promise<{ ok: true } | { ok: false; message: string }> {
  const listed = (await readAsisten({ withLogs: false })).sheets.find((s) => s.jenis === "absensi");
  const id = spreadsheetId(listed?.link ?? "");
  if (!id) return { ok: false, message: "Sheet absensi tidak ada di daftar Google Sheet (Pengaturan asisten)." };
  if (listed?.akses !== "ubah") return { ok: false, message: "Sheet absensi hanya boleh dibaca (Pengaturan asisten)." };
  const sheet = openAbsensi(id);
  const plan = await previewAbsen(sheet, agreed.isi);
  if (!plan.ok) return plan;
  if (plan.baris.join("\n") !== agreed.baris.join("\n")) return { ok: false, message: "Absensinya sudah berubah sejak disiapkan (mungkin baru diisi bot absensi)." };
  await sheet.write(plan.writes);
  return { ok: true };
}
