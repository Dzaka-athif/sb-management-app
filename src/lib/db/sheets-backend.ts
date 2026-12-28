import "server-only";
import { google, type sheets_v4 } from "googleapis";
import type { Backend, RekapCell } from "./backend";
import type { Cell } from "./schema";

const q = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** 0-based column index → A1 letters (0 → A, 25 → Z, 26 → AA). */
function columnLetter(col: number): string {
  let s = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function hexToColor(hex: string): sheets_v4.Schema$Color {
  const h = hex.replace("#", "");
  return {
    red: parseInt(h.slice(0, 2), 16) / 255,
    green: parseInt(h.slice(2, 4), 16) / 255,
    blue: parseInt(h.slice(4, 6), 16) / 255,
  };
}

export class SheetsBackend implements Backend {
  readonly kind = "sheets" as const;
  private api: sheets_v4.Sheets;
  private sheetIds: Map<string, number> | null = null;

  constructor(
    private spreadsheetId: string,
    serviceAccountJson: string,
  ) {
    const creds = JSON.parse(serviceAccountJson) as { client_email: string; private_key: string };
    const auth = new google.auth.JWT({
      email: creds.client_email,
      key: creds.private_key.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    this.api = google.sheets({ version: "v4", auth });
  }

  async readTabs(tabs: string[]): Promise<Record<string, Cell[][]>> {
    const out: Record<string, Cell[][]> = Object.fromEntries(tabs.map((t) => [t, [] as Cell[][]]));
    // A missing tab makes the whole batchGet fail ("Unable to parse range"),
    // so only ask for tabs that exist; missing ones read as empty.
    let existing = await this.getSheetIds();
    if (tabs.some((t) => !existing.has(t))) existing = await this.getSheetIds(true);
    const present = tabs.filter((t) => existing.has(t));
    if (!present.length) return out;
    const res = await this.api.spreadsheets.values.batchGet({
      spreadsheetId: this.spreadsheetId,
      ranges: present.map((t) => `${q(t)}!A2:Z`),
      valueRenderOption: "UNFORMATTED_VALUE",
      dateTimeRenderOption: "FORMATTED_STRING",
    });
    present.forEach((t, i) => {
      out[t] = (res.data.valueRanges?.[i]?.values as Cell[][] | undefined) ?? [];
    });
    return out;
  }

  async appendRows(tab: string, rows: (string | number)[][]): Promise<void> {
    await this.api.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${q(tab)}!A1`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: rows },
    });
  }

  async updateRow(tab: string, rowIndex: number, row: (string | number)[]): Promise<void> {
    const sheetRow = rowIndex + 2;
    await this.api.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `${q(tab)}!A${sheetRow}`,
      valueInputOption: "RAW",
      requestBody: { values: [row] },
    });
  }

  async updateCells(tab: string, rowIndex: number, cells: { col: number; value: string | number }[]): Promise<void> {
    await this.updateManyCells([{ tab, row: rowIndex, cells }]);
  }

  async updateManyCells(rows: { tab: string; row: number; cells: { col: number; value: string | number }[] }[]): Promise<void> {
    const data = rows.flatMap((r) => r.cells.map((c) => ({ range: `${q(r.tab)}!${columnLetter(c.col)}${r.row + 2}`, values: [[c.value]] })));
    if (!data.length) return;
    await this.api.spreadsheets.values.batchUpdate({ spreadsheetId: this.spreadsheetId, requestBody: { valueInputOption: "RAW", data } });
  }

  async clearRow(tab: string, rowIndex: number): Promise<void> {
    const sheetRow = rowIndex + 2;
    await this.api.spreadsheets.values.clear({
      spreadsheetId: this.spreadsheetId,
      range: `${q(tab)}!A${sheetRow}:Z${sheetRow}`,
    });
  }

  async clearRows(tab: string, rowIndexes: number[]): Promise<void> {
    if (!rowIndexes.length) return;
    await this.api.spreadsheets.values.batchClear({
      spreadsheetId: this.spreadsheetId,
      requestBody: { ranges: rowIndexes.map((i) => `${q(tab)}!A${i + 2}:Z${i + 2}`) },
    });
  }

  private async getSheetIds(refresh = false): Promise<Map<string, number>> {
    if (this.sheetIds && !refresh) return this.sheetIds;
    const res = await this.api.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
      fields: "sheets.properties(sheetId,title)",
    });
    this.sheetIds = new Map(
      (res.data.sheets ?? []).map((s) => [s.properties!.title!, s.properties!.sheetId!] as const),
    );
    return this.sheetIds;
  }

  async writeGrid(tab: string, grid: RekapCell[][], frozenRows: number, frozenCols: number): Promise<void> {
    const ids = await this.getSheetIds();
    let sheetId = ids.get(tab);
    if (sheetId === undefined) {
      await this.ensureSchema({}, [tab]);
      sheetId = (await this.getSheetIds(true)).get(tab)!;
    }
    const width = Math.max(1, ...grid.map((r) => r.length));
    const rows: sheets_v4.Schema$RowData[] = grid.map((r) => ({
      values: Array.from({ length: width }, (_, i) => {
        const c = r[i];
        if (!c) return { userEnteredValue: { stringValue: "" } };
        return {
          userEnteredValue: typeof c.value === "number" ? { numberValue: c.value } : { stringValue: c.value },
          userEnteredFormat: {
            backgroundColor: c.bg ? hexToColor(c.bg) : hexToColor("#ffffff"),
            textFormat: { bold: !!c.bold },
            horizontalAlignment: typeof c.value === "number" ? "CENTER" : "LEFT",
          },
        };
      }),
    }));
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: [
          // Wipe old content and formatting
          {
            updateCells: {
              range: { sheetId },
              fields: "userEnteredValue,userEnteredFormat",
            },
          },
          {
            updateSheetProperties: {
              properties: {
                sheetId,
                gridProperties: {
                  frozenRowCount: frozenRows,
                  frozenColumnCount: frozenCols,
                  rowCount: Math.max(grid.length + 5, 20),
                  columnCount: Math.max(width + 2, 26),
                },
              },
              fields: "gridProperties(frozenRowCount,frozenColumnCount,rowCount,columnCount)",
            },
          },
          {
            updateCells: {
              start: { sheetId, rowIndex: 0, columnIndex: 0 },
              rows,
              fields: "userEnteredValue,userEnteredFormat(backgroundColor,textFormat.bold,horizontalAlignment)",
            },
          },
        ],
      },
    });
  }

  async ensureSchema(columns: Record<string, readonly string[]>, extraTabs: string[]): Promise<string[]> {
    const done: string[] = [];
    const ids = await this.getSheetIds(true);
    const wanted = [...Object.keys(columns), ...extraTabs];
    const missing = wanted.filter((t) => !ids.has(t));
    if (missing.length) {
      await this.api.spreadsheets.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) },
      });
      done.push(...missing.map((t) => `Tab dibuat: ${t}`));
      await this.getSheetIds(true);
    }
    const tabs = Object.keys(columns);
    const res = await this.api.spreadsheets.values.batchGet({
      spreadsheetId: this.spreadsheetId,
      ranges: tabs.map((t) => `${q(t)}!1:1`),
    });
    const data: sheets_v4.Schema$ValueRange[] = [];
    tabs.forEach((t, i) => {
      const header = (res.data.valueRanges?.[i]?.values?.[0] ?? []) as string[];
      const cols = columns[t];
      const matches = cols.every((c, j) => header[j] === c);
      if (matches) return;
      const isPrefix = header.every((h, j) => h === cols[j]);
      if (isPrefix) {
        // Empty tab, or new columns were added at the end: safe to (re)write.
        data.push({ range: `${q(t)}!A1`, values: [[...cols]] });
        done.push(header.length ? `Kolom baru ditambahkan: ${t}` : `Header ditulis: ${t}`);
      } else {
        done.push(
          `PERINGATAN: header tab ${t} tidak sesuai urutan yang diharapkan (${cols.join(", ")}). Tidak diubah — mohon periksa manual.`,
        );
      }
    });
    if (data.length) {
      await this.api.spreadsheets.values.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: { valueInputOption: "RAW", data },
      });
    }
    return done;
  }
}
