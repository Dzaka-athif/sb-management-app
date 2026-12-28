import "server-only";
import { google } from "googleapis";
import { env } from "../env";
import type { SheetTab } from "./pengajar";

/** Reading the teachers' schedule (spec §17.9). Read-only: the assistant never changes this sheet. */

export interface PengajarSheet {
  judul: string;
  tabs: SheetTab[];
}

function credentials(): { client_email: string; private_key: string } | null {
  try {
    return env.serviceAccountJson ? JSON.parse(env.serviceAccountJson) : null;
  } catch {
    return null;
  }
}

/** The account the sheet must be shared with. */
export const serviceAccountEmail = () => credentials()?.client_email ?? "";

/** The Sheets API with the app's own account. */
export function sheetsApi(mode: "read" | "write") {
  const c = credentials();
  if (!c) throw new Error("Service account belum diisi");
  const auth = new google.auth.JWT({
    email: c.client_email,
    key: c.private_key.replace(/\\n/g, "\n"),
    scopes: [`https://www.googleapis.com/auth/spreadsheets${mode === "read" ? ".readonly" : ""}`],
  });
  return google.sheets({ version: "v4", auth, timeout: 15_000 });
}

export async function readPengajarSheet(id: string): Promise<PengajarSheet> {
  const api = sheetsApi("read");
  const meta = await api.spreadsheets.get({ spreadsheetId: id, fields: "properties.title,sheets(properties(title,sheetType),merges)" });
  const sheets = (meta.data.sheets ?? []).filter((s) => s.properties?.title && (s.properties.sheetType ?? "GRID") === "GRID");
  const judul = meta.data.properties?.title ?? "";
  if (!sheets.length) return { judul, tabs: [] };
  const values = await api.spreadsheets.values.batchGet({
    spreadsheetId: id,
    ranges: sheets.map((s) => `'${s.properties!.title!.replace(/'/g, "''")}'!A1:Z400`),
    // Dates come as day numbers, with their year; the sheet only shows "15/12".
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  return {
    judul,
    tabs: sheets.map((s, i) => ({ nama: s.properties!.title!, rows: values.data.valueRanges?.[i]?.values ?? [], merges: s.merges ?? [] })),
  };
}
