import type { Cell } from "./schema";

export interface RekapCell {
  value: string | number;
  /** Background colour as hex, e.g. "#c6efce". */
  bg?: string;
  bold?: boolean;
}

/**
 * Low-level tab storage. Both the Google Sheets backend and the local demo
 * backend implement this, so all higher-level logic (parsing, updating by id)
 * is shared and behaves identically.
 */
export interface Backend {
  readonly kind: "sheets" | "demo";
  /** Data rows (without the header row) for each requested tab. */
  readTabs(tabs: string[]): Promise<Record<string, Cell[][]>>;
  appendRows(tab: string, rows: (string | number)[][]): Promise<void>;
  /** `rowIndex` is 0-based among data rows. */
  updateRow(tab: string, rowIndex: number, row: (string | number)[]): Promise<void>;
  clearRow(tab: string, rowIndex: number): Promise<void>;
  /** Clear several rows in one call (0-based among data rows). */
  clearRows(tab: string, rowIndexes: number[]): Promise<void>;
  /** Write only the given cells of one row (0-based row among data rows, 0-based column). */
  updateCells(tab: string, rowIndex: number, cells: { col: number; value: string | number }[]): Promise<void>;
  /** The same for many rows, in any tabs, in one write. */
  updateManyCells(rows: { tab: string; row: number; cells: { col: number; value: string | number }[] }[]): Promise<void>;
  /** Replace the whole Rekap tab with a formatted grid. */
  writeGrid(tab: string, grid: RekapCell[][], frozenRows: number, frozenCols: number): Promise<void>;
  /** Create missing tabs and header rows. Returns a list of what was done. */
  ensureSchema(columns: Record<string, readonly string[]>, extraTabs: string[]): Promise<string[]>;
}
