/**
 * Changing the piket Sheet's tabs in memory and working out what to write
 * (pure). Only cells that differ are written, so notes, order and rows the
 * bot can't read stay as they are.
 */
import type { Cell } from "../db/schema";
import { cellStr, objectToRow, PIKET_COLUMNS, type PiketRaw, type PiketTab } from "./schema";

const blank = (row: Cell[] | undefined) => !row || row.every((c) => cellStr(c) === "");
const value = (c: Cell | undefined): string | number => (typeof c === "number" || typeof c === "string" ? c : c === null || c === undefined ? "" : c ? "ya" : "tidak");

export function copyRaw(raw: PiketRaw): PiketRaw {
  return Object.fromEntries(Object.entries(raw).map(([t, rows]) => [t, rows.map((r) => [...r])]));
}

/** Rows (0-based) of a tab that aren't blank and match. */
export function findRows(raw: PiketRaw, tab: PiketTab, match: (o: Record<string, Cell>) => boolean): number[] {
  const cols = PIKET_COLUMNS[tab];
  return (raw[tab] ?? []).flatMap((r, i) => (!blank(r) && match(Object.fromEntries(cols.map((c, j) => [c, r[j]]))) ? [i] : []));
}

/** Set some columns of one row. */
export function setRow(raw: PiketRaw, tab: PiketTab, row: number, patch: object): void {
  const cols = PIKET_COLUMNS[tab] as readonly string[];
  const r = raw[tab][row];
  const cells = objectToRow(tab, patch);
  for (const k of Object.keys(patch)) {
    const i = cols.indexOf(k);
    if (i < 0) continue;
    while (r.length <= i) r.push("");
    r[i] = cells[i];
  }
}

export function addRow(raw: PiketRaw, tab: PiketTab, rec: object): void {
  (raw[tab] ??= []).push(objectToRow(tab, rec));
}

export function removeRow(raw: PiketRaw, tab: PiketTab, row: number): void {
  raw[tab][row] = raw[tab][row].map(() => "");
}

export interface RawWrites {
  cells: { tab: string; row: number; cells: { col: number; value: string | number }[] }[];
  appends: { tab: string; rows: (string | number)[][] }[];
}

export function diffRaw(before: PiketRaw, after: PiketRaw): RawWrites {
  const out: RawWrites = { cells: [], appends: [] };
  for (const [tab, rows] of Object.entries(after)) {
    const old = before[tab] ?? [];
    rows.slice(0, old.length).forEach((r, row) => {
      const cells: { col: number; value: string | number }[] = [];
      for (let col = 0; col < Math.max(r.length, old[row].length); col++) {
        if (value(r[col]) !== value(old[row][col])) cells.push({ col, value: value(r[col]) });
      }
      if (cells.length) out.cells.push({ tab, row, cells });
    });
    const added = rows.slice(old.length).filter((r) => !blank(r));
    if (added.length) out.appends.push({ tab, rows: added.map((r) => r.map(value)) });
  }
  return out;
}
