import "server-only";
import { nowIso } from "../dates";
import { env } from "../env";
import { spreadsheetId } from "./pengajar";
import { sheetsApi } from "./pengajar-sheet";
import { type AgreedSheet, colLetter, MAX_COLS, MAX_ROWS, planEdits, type SheetEdit, type Table, type TableWrite } from "./sheet-edit";
import { type AsistenSheet, plainSheets, type SheetStatus } from "./sheet-list";
import { readAsisten, setSheetStatuses } from "./store";

/** Opening the sheets in the list (spec §17.12): what the app's account may do there, reading any tab, and saving agreed changes. */

const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** The app's own data (rent, Pengingat, the assistant) has its own rules, so it never goes through these tools. */
export const isOwnSheet = (link: string) => [env.sheetId, env.piketSheetId, env.asistenSheetId].some((id) => id && id === spreadsheetId(link));

const codeOf = (err: unknown) => {
  const e = err as { status?: unknown; code?: unknown; response?: { status?: unknown } };
  return Number(e.response?.status ?? e.status ?? e.code) || 0;
};
/** Not shared with the app, or gone: something the person has to fix, not a hiccup. */
export const isRefused = (err: unknown) => [403, 404].includes(codeOf(err));

/**
 * What the app's Google account may really do with a sheet. Google has no
 * question for "may I edit?" here, so an edit is asked for that can't happen
 * (on a tab that doesn't exist): "no such tab" means yes, "no permission" no.
 * Null when it can't be told right now.
 */
export async function checkAccess(link: string): Promise<{ status: SheetStatus; judul: string; tabs: string[] } | null> {
  const id = spreadsheetId(link);
  if (!id) return { status: "tidak", judul: "", tabs: [] };
  try {
    const api = sheetsApi("write");
    const r = await api.spreadsheets.get({ spreadsheetId: id, fields: "properties.title,sheets(properties(sheetId,title))" });
    const props = (r.data.sheets ?? []).map((s) => s.properties);
    let none = 1_999_999_999;
    while (props.some((p) => p?.sheetId === none)) none--;
    const refusal = await api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests: [{ clearBasicFilter: { sheetId: none } }] } }).then(() => 400, codeOf);
    if (refusal !== 400 && refusal !== 403) return null;
    return { status: refusal === 400 ? "ubah" : "baca", judul: r.data.properties?.title ?? "", tabs: props.map((p) => p?.title ?? "").filter(Boolean) };
  } catch (err) {
    if (isRefused(err)) return { status: "tidak", judul: "", tabs: [] };
    console.error("[asisten] sheet access not checked", err);
    return null;
  }
}

/** Look again at every sheet in the list and note what was found (daily, and from the website). */
export async function checkAllSheets(): Promise<AsistenSheet[]> {
  const { sheets } = await readAsisten({ withLogs: false });
  const found = await Promise.all(sheets.map((s) => checkAccess(s.link)));
  const at = nowIso();
  const now = sheets.map((s, i) => (found[i] ? { ...s, status: found[i].status, dicek_pada: at } : s));
  if (sheets.length) await setSheetStatuses(now);
  return now;
}

export interface OpenTables {
  tabs(sheet: AsistenSheet): Promise<{ nama: string; rowCount: number; colCount: number }[]>;
  /** One tab, read once. */
  table(sheet: AsistenSheet, tab: string): Promise<Table>;
  write(sheet: AsistenSheet, cells: TableWrite[]): Promise<void>;
}

export function openTables(): OpenTables {
  const metas = new Map<string, Promise<{ nama: string; id: number; rowCount: number; colCount: number }[]>>();
  const read = new Map<string, Promise<Table>>();
  const once = <T>(map: Map<string, Promise<T>>, key: string, get: () => Promise<T>) => {
    const found = map.get(key) ?? get();
    map.set(key, found);
    found.catch(() => map.delete(key));
    return found;
  };
  const meta = (s: AsistenSheet) => {
    const id = spreadsheetId(s.link);
    return once(metas, id, async () => {
      const r = await sheetsApi("read").spreadsheets.get({ spreadsheetId: id, fields: "sheets(properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount)))" });
      return (r.data.sheets ?? []).flatMap(({ properties: p }) =>
        p?.title && (p.sheetType ?? "GRID") === "GRID" ? [{ nama: p.title, id: p.sheetId ?? 0, rowCount: p.gridProperties?.rowCount ?? 0, colCount: p.gridProperties?.columnCount ?? 0 }] : [],
      );
    });
  };
  return {
    tabs: meta,
    table: (s, tab) => {
      const id = spreadsheetId(s.link);
      return once(read, `${id}|${tab}`, async () => {
        const size = (await meta(s)).find((t) => t.nama === tab);
        if (!size) throw new Error(`Tab ${tab} tidak ada`);
        const range = `${quote(tab)}!A1:${colLetter(Math.min(size.colCount, MAX_COLS) - 1)}${Math.min(size.rowCount, MAX_ROWS)}`;
        const get = (valueRenderOption: string) => sheetsApi("read").spreadsheets.values.get({ spreadsheetId: id, range, valueRenderOption });
        const [shown, formulas] = await Promise.all([get("FORMATTED_VALUE"), get("FORMULA")]);
        return { rows: shown.data.values ?? [], formulas: formulas.data.values ?? [], rowCount: size.rowCount, colCount: size.colCount };
      });
    },
    write: async (s, cells) => {
      const id = spreadsheetId(s.link);
      const api = sheetsApi("write");
      const tabs = await meta(s);
      const requests = tabs.flatMap((t) => {
        const need = Math.max(0, ...cells.filter((c) => c.tab === t.nama).map((c) => c.row + 1)) - t.rowCount;
        return need > 0 ? [{ appendDimension: { sheetId: t.id, dimension: "ROWS", length: need } }] : [];
      });
      if (requests.length) await api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests } });
      await api.spreadsheets.values.batchUpdate({
        spreadsheetId: id,
        requestBody: { valueInputOption: "USER_ENTERED", data: cells.map((c) => ({ range: `${quote(c.tab)}!${colLetter(c.col)}${c.row + 1}`, values: [[c.value]] })) },
      });
    },
  };
}

/** The changes worked out on the sheets as they are; saves nothing. */
export async function previewEdits(open: OpenTables, isi: SheetEdit[], sheets: AsistenSheet[]) {
  const tables = new Map<string, Table>();
  for (const e of isi) {
    const key = `${e.sheet}|${e.tab}`;
    const s = sheets.find((x) => x.nama === e.sheet);
    if (!s) return { ok: false as const, message: `Sheet ${e.sheet} tidak ada lagi di daftar.` };
    if (!tables.has(key)) tables.set(key, await open.table(s, e.tab));
  }
  return planEdits(isi, (sheet, tab) => tables.get(`${sheet}|${tab}`)!);
}

/** Save agreed changes: only where the list still allows it, and only when they read the same on the sheet as it is now. */
export async function applyEdits(agreed: AgreedSheet): Promise<{ ok: true } | { ok: false; message: string }> {
  const { sheets } = await readAsisten({ withLogs: false });
  const allowed = plainSheets(sheets).filter((s) => s.akses === "ubah" && !isOwnSheet(s.link));
  const no = agreed.isi.find((e) => !allowed.some((s) => s.nama === e.sheet));
  if (no) return { ok: false, message: `Sheet ${no.sheet} tidak boleh diubah asisten (lihat Pengaturan asisten).` };
  const open = openTables();
  const plan = await previewEdits(open, agreed.isi, allowed);
  if (!plan.ok) return plan;
  if (plan.baris.join("\n") !== agreed.baris.join("\n")) return { ok: false, message: "Isi sheetnya sudah berubah sejak disiapkan." };
  for (const s of allowed) {
    const cells = plan.writes.filter((w) => w.sheet === s.nama);
    if (cells.length) await open.write(s, cells);
  }
  return { ok: true };
}
