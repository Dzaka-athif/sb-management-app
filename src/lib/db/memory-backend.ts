import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Backend, RekapCell } from "./backend";
import type { Cell } from "./schema";
import { buildDemoSeed } from "./seed";

type DemoData = { tabs: Record<string, Cell[][]>; grids: Record<string, RekapCell[][]> };

/**
 * Demo backend used when no Google Sheet is configured. Data lives in a JSON
 * file (`.data/demo-db.json`) so it survives dev-server restarts. Delete the
 * file to reset the demo data.
 */
export class MemoryBackend implements Backend {
  readonly kind = "demo" as const;
  private file: string;
  private seed: () => Record<string, Cell[][]>;

  /** `store: "piket"` / `"asisten"` keep that module's demo data in its own file, seeded by `seed`. */
  constructor(opts: { store?: "main" | "piket" | "asisten"; seed?: () => Record<string, Cell[][]> } = {}) {
    this.seed = opts.seed ?? buildDemoSeed;
    const local = path.join(process.cwd(), ".data");
    let dir = local;
    try {
      fs.mkdirSync(local, { recursive: true });
      fs.accessSync(local, fs.constants.W_OK);
    } catch {
      dir = path.join(os.tmpdir(), "sb-demo");
      fs.mkdirSync(dir, { recursive: true });
    }
    // Literal file names (not a variable) so the bundler doesn't trace the whole project.
    this.file =
      opts.store === "piket"
        ? path.join(dir, "piket-demo.json")
        : opts.store === "asisten"
          ? path.join(dir, "asisten-demo.json")
          : path.join(dir, "demo-db.json");
  }

  private load(): DemoData {
    try {
      return JSON.parse(fs.readFileSync(this.file, "utf8")) as DemoData;
    } catch {
      const data: DemoData = { tabs: this.seed(), grids: {} };
      this.save(data);
      return data;
    }
  }

  private save(data: DemoData) {
    fs.writeFileSync(this.file, JSON.stringify(data, null, 1));
  }

  async readTabs(tabs: string[]): Promise<Record<string, Cell[][]>> {
    const data = this.load();
    return Object.fromEntries(tabs.map((t) => [t, structuredClone(data.tabs[t] ?? [])]));
  }

  async appendRows(tab: string, rows: (string | number)[][]): Promise<void> {
    const data = this.load();
    (data.tabs[tab] ??= []).push(...rows);
    this.save(data);
  }

  async updateRow(tab: string, rowIndex: number, row: (string | number)[]): Promise<void> {
    const data = this.load();
    const rows = (data.tabs[tab] ??= []);
    while (rows.length <= rowIndex) rows.push([]);
    rows[rowIndex] = row;
    this.save(data);
  }

  async updateCells(tab: string, rowIndex: number, cells: { col: number; value: string | number }[]): Promise<void> {
    const data = this.load();
    const rows = (data.tabs[tab] ??= []);
    while (rows.length <= rowIndex) rows.push([]);
    const row = rows[rowIndex];
    for (const c of cells) {
      while (row.length < c.col) row.push("");
      row[c.col] = c.value;
    }
    this.save(data);
  }

  async updateManyCells(rows: { tab: string; row: number; cells: { col: number; value: string | number }[] }[]): Promise<void> {
    for (const r of rows) await this.updateCells(r.tab, r.row, r.cells);
  }

  async clearRow(tab: string, rowIndex: number): Promise<void> {
    const data = this.load();
    const rows = data.tabs[tab];
    if (rows && rows[rowIndex]) rows[rowIndex] = [];
    this.save(data);
  }

  async clearRows(tab: string, rowIndexes: number[]): Promise<void> {
    for (const i of rowIndexes) await this.clearRow(tab, i);
  }

  async writeGrid(tab: string, grid: RekapCell[][]): Promise<void> {
    const data = this.load();
    data.grids[tab] = grid;
    this.save(data);
  }

  async ensureSchema(columns: Record<string, readonly string[]>): Promise<string[]> {
    const data = this.load();
    const done: string[] = [];
    for (const t of Object.keys(columns)) {
      if (!data.tabs[t]) {
        data.tabs[t] = [];
        done.push(`Tab dibuat: ${t}`);
      }
    }
    this.save(data);
    return done;
  }
}
