import "server-only";
import { nowIso, sydneyDate, todaySydney } from "../dates";
import type { Backend } from "../db/backend";
import { MemoryBackend } from "../db/memory-backend";
import { newId } from "../db/store";
import { env } from "../env";
import type { Lang } from "../format";
import { translator } from "../i18n/shared";
import { appendHistory } from "./address";
import { calendarRows, type MonthCalendar, parseCalendars } from "./calendar";
import {
  ARSIP_COLUMNS,
  type ArsipSumber,
  archiveRow,
  ASISTEN_COLUMNS,
  ASISTEN_TABS,
  type AsistenGroup,
  type AsistenLogEntry,
  type AsistenNote,
  type AsistenSettings,
  type AsistenTab,
  type AsistenUser,
  chatTabName,
  DEFAULT_RIWAYAT,
  type GroupInfo,
  type HistoryMessage,
  idDigits,
  objectToRow,
  parseArchive,
  parseGroup,
  parseGroupInfo,
  parseHistory,
  parseLog,
  parseNote,
  parseSettings,
  parseUser,
  rowToObject,
  SETTING_KEYS,
} from "./schema";
import { type AsistenSheet, parseSheet, sheetRow, withOldLinks, withOwnSheets } from "./sheet-list";
import { infoFor, isStandIn, standInChatTab, withLiveSince } from "./group-info";
import { MAC_KEYS, type MacStatus, newMacMessages, parseMacGroups, parseMacStatus } from "./mac-sync";
import { deviceRow, hashToken, newToken, parseDevice, type SyncDevice } from "./sync-token";

/**
 * Data of the group assistant (spec §17). Its tabs live in its own Google
 * Sheet (ASISTEN_SHEET_ID), or the piket sheet when that isn't set (same
 * service account); without either, in `.data/asisten-demo.json`.
 */

let backend: Promise<Backend> | null = null;

function getBackend(): Promise<Backend> {
  backend ??= createBackend().catch((err) => {
    backend = null;
    throw err;
  });
  return backend;
}

async function createBackend(): Promise<Backend> {
  if (env.asistenDemoMode) return new MemoryBackend({ store: "asisten", seed: () => ({}) });
  const { SheetsBackend } = await import("../db/sheets-backend");
  const b = new SheetsBackend(env.asistenSheetId, env.serviceAccountJson);
  try {
    const done = await b.ensureSchema(ASISTEN_COLUMNS, []);
    if (done.length) console.log("Asisten tabs:", done.join("; "));
  } catch (err) {
    console.error("Asisten tab check failed", err);
  }
  return b;
}

export interface GroupHistory {
  grup_id: string;
  messages: HistoryMessage[];
  diperbarui_pada: string;
}

export interface AsistenData {
  groups: AsistenGroup[];
  history: Map<string, GroupHistory>;
  notes: AsistenNote[];
  /** Newest first. */
  logs: AsistenLogEntry[];
  settings: AsistenSettings;
  calendars: MonthCalendar[];
  /** The private-chat permit list. */
  users: AsistenUser[];
  /** What each group is for, also groups the assistant isn't in (spec §17.7). */
  infos: GroupInfo[];
  /** Google Sheets the assistant may open (spec §17.12). */
  sheets: AsistenSheet[];
}

// The device tokens (§17.10) are read only when a token is checked.
const ALL_TABS = Object.values(ASISTEN_TABS).filter((t) => t !== ASISTEN_TABS.perangkat);

export async function readAsisten(opts: { withLogs?: boolean } = {}): Promise<AsistenData> {
  const b = await getBackend();
  const tabs = opts.withLogs === false ? ALL_TABS.filter((t) => t !== ASISTEN_TABS.log) : ALL_TABS;
  const raw = await b.readTabs(tabs);
  const history = new Map<string, GroupHistory>();
  for (const row of raw[ASISTEN_TABS.riwayat] ?? []) {
    const o = rowToObject(ASISTEN_TABS.riwayat, row);
    const id = String(o.grup_id ?? "").trim();
    if (id) history.set(id, { grup_id: id, messages: parseHistory(o.pesan_json), diperbarui_pada: String(o.diperbarui_pada ?? "") });
  }
  const settings = parseSettings(raw[ASISTEN_TABS.pengaturan] ?? []);
  return {
    groups: (raw[ASISTEN_TABS.grup] ?? []).map(parseGroup).filter((g): g is AsistenGroup => !!g),
    history,
    notes: (raw[ASISTEN_TABS.catatan] ?? []).map(parseNote).filter((n): n is AsistenNote => !!n),
    logs: (raw[ASISTEN_TABS.log] ?? [])
      .map(parseLog)
      .filter((l): l is AsistenLogEntry => !!l)
      .reverse(),
    settings,
    calendars: parseCalendars(raw[ASISTEN_TABS.kalender] ?? [], todaySydney()),
    users: (raw[ASISTEN_TABS.pengguna] ?? []).map(parseUser).filter((u): u is AsistenUser => !!u),
    infos: (raw[ASISTEN_TABS.info] ?? []).map(parseGroupInfo).filter((i): i is GroupInfo => !!i),
    sheets: withOwnSheets(withOldLinks((raw[ASISTEN_TABS.sheet] ?? []).map(parseSheet).filter((s): s is AsistenSheet => !!s), settings.jadwalPengajar), ownSheets()),
  };
}

/** Row index (0-based among data rows) whose first column equals `key`, or -1. */
async function findRow(tab: AsistenTab, key: string): Promise<{ b: Backend; idx: number; row: (string | number | boolean | null | undefined)[] | undefined }> {
  const b = await getBackend();
  const rows = (await b.readTabs([tab]))[tab] ?? [];
  const idx = rows.findIndex((r) => String(r[0] ?? "").trim() === key);
  return { b, idx, row: idx >= 0 ? rows[idx] : undefined };
}

// ---------- Groups ----------

/** A group seen for the first time is added switched off, so the admin can name it and turn it on. */
export async function registerGroup(id: string, nama = ""): Promise<AsistenGroup> {
  const group: AsistenGroup = {
    id,
    nama,
    aktif: false,
    siapa: "admin",
    riwayat: DEFAULT_RIWAYAT,
    instruksi: "",
    ditemukan_pada: nowIso(),
    diperbarui_pada: nowIso(),
    tab_chat: "",
    pribadi: false,
    baca_semua: false,
  };
  const b = await getBackend();
  await b.appendRows(ASISTEN_TABS.grup, [objectToRow(ASISTEN_TABS.grup, group)]);
  return group;
}

export async function updateGroup(id: string, patch: Partial<Omit<AsistenGroup, "id">>): Promise<boolean> {
  const { b, idx, row } = await findRow(ASISTEN_TABS.grup, id);
  if (idx < 0 || !row) return false;
  const current = parseGroup(row);
  if (!current) return false;
  await b.updateRow(ASISTEN_TABS.grup, idx, objectToRow(ASISTEN_TABS.grup, { ...current, ...patch, id, diperbarui_pada: nowIso() }));
  return true;
}

/** Remove a group from the list (and its short-term memory). It comes back, switched off, if it writes again. */
export async function forgetGroup(id: string): Promise<void> {
  const g = await findRow(ASISTEN_TABS.grup, id);
  if (g.idx >= 0) await g.b.clearRow(ASISTEN_TABS.grup, g.idx);
  await clearHistory(id);
}

// ---------- Short-term memory ----------

/** Add messages to a group's memory. Re-reads the row first, so two webhooks in a row don't lose each other's message. */
export async function pushHistory(grupId: string, add: HistoryMessage[], keep: number): Promise<HistoryMessage[]> {
  const { b, idx, row } = await findRow(ASISTEN_TABS.riwayat, grupId);
  const current = row ? parseHistory(rowToObject(ASISTEN_TABS.riwayat, row).pesan_json) : [];
  const next = appendHistory(current, add, keep);
  const out = objectToRow(ASISTEN_TABS.riwayat, { grup_id: grupId, pesan_json: JSON.stringify(next), diperbarui_pada: nowIso() });
  if (idx >= 0) await b.updateRow(ASISTEN_TABS.riwayat, idx, out);
  else await b.appendRows(ASISTEN_TABS.riwayat, [out]);
  return next;
}

export async function clearHistory(grupId: string): Promise<void> {
  const { b, idx } = await findRow(ASISTEN_TABS.riwayat, grupId);
  if (idx >= 0) await b.clearRow(ASISTEN_TABS.riwayat, idx);
}

// ---------- Full chat history: one tab per group ----------

export type ArchivedMessage = HistoryMessage & { sumber: ArsipSumber };

const readyTabs = new Set<string>();

/**
 * The group's chat tab ("Chat · <name> · 1234"), created on first use. Its
 * name is kept in AsistenGrup.tab_chat, so renaming the group keeps the tab.
 * A chat imported before the assistant joined (AsistenInfoGrup.tab_chat) is
 * carried on in the same tab.
 */
export async function chatTab(group: AsistenGroup): Promise<string> {
  const b = await getBackend();
  let tab = group.tab_chat;
  if (!tab) {
    if (isStandIn(group.id)) {
      tab = standInChatTab(group.nama);
      await setInfoChatTab(group.nama, tab);
    } else {
      const infos = ((await b.readTabs([ASISTEN_TABS.info]))[ASISTEN_TABS.info] ?? []).map(parseGroupInfo).filter((i): i is GroupInfo => !!i);
      tab = infoFor(group, infos)?.tab_chat || chatTabName(group);
      await updateGroup(group.id, { tab_chat: tab });
    }
    group.tab_chat = tab;
  }
  if (!readyTabs.has(tab)) {
    try {
      await b.ensureSchema({ [tab]: ARSIP_COLUMNS }, []);
    } catch {
      // Two messages at once can both try to create the tab: the second sees it exists.
      await b.ensureSchema({ [tab]: ARSIP_COLUMNS }, []);
    }
    readyTabs.add(tab);
  }
  return tab;
}

/** Append messages to the group's chat tab (in chunks, for big imports). */
export async function archiveMessages(group: AsistenGroup, messages: HistoryMessage[], sumber: ArsipSumber): Promise<void> {
  if (!messages.length) return;
  const tab = await chatTab(group);
  const b = await getBackend();
  const rows = messages.map((m) => archiveRow(m, sumber));
  for (let i = 0; i < rows.length; i += 2000) await b.appendRows(tab, rows.slice(i, i + 2000));
}

/** The group's whole chat history, oldest first. */
export async function readArchive(group: AsistenGroup): Promise<ArchivedMessage[]> {
  if (!group.tab_chat) return [];
  const b = await getBackend();
  const rows = (await b.readTabs([group.tab_chat]))[group.tab_chat] ?? [];
  return parseArchive(rows).sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Add messages from a WhatsApp chat export. Skips what's already in the tab
 * (same id) and anything from the time the bot started receiving the group
 * live, or Dzaka's WhatsApp Mac sync started (§17.10), so an export that
 * overlaps those adds nothing twice.
 * An empty short-term memory is filled with the newest imported messages.
 */
export async function importArchive(group: AsistenGroup, messages: HistoryMessage[]): Promise<{ added: number; skipped: number; liveFrom?: string }> {
  const existing = await readArchive(group);
  const ids = new Set(existing.map((m) => m.id).filter(Boolean));
  const liveFrom = existing.find((m) => m.sumber === "wa" || m.sumber === "mac")?.at;
  const toAdd = messages.filter((m) => !(m.id && ids.has(m.id)) && (!liveFrom || m.at < liveFrom)).sort((a, b) => a.at.localeCompare(b.at));
  await archiveMessages(group, toAdd, "impor");
  if (toAdd.length && group.riwayat > 0) {
    const { row } = await findRow(ASISTEN_TABS.riwayat, group.id);
    const current = row ? parseHistory(rowToObject(ASISTEN_TABS.riwayat, row).pesan_json) : [];
    if (!current.length) await pushHistory(group.id, toAdd.slice(-group.riwayat), group.riwayat);
  }
  return { added: toAdd.length, skipped: messages.length - toAdd.length, ...(liveFrom ? { liveFrom } : {}) };
}

/** Add messages from Dzaka's WhatsApp Mac sync (§17.10); see `newMacMessages` for what is skipped. */
export async function syncMacArchive(group: AsistenGroup, messages: HistoryMessage[]): Promise<{ added: number; importedUntil?: string; liveFrom?: string }> {
  const existing = await readArchive(group);
  const toAdd = newMacMessages(messages, existing);
  await archiveMessages(group, toAdd, "mac");
  const importedUntil = existing.filter((m) => m.sumber === "impor").at(-1)?.at;
  const liveFrom = existing.find((m) => m.sumber === "wa")?.at;
  return { added: toAdd.length, ...(importedUntil ? { importedUntil } : {}), ...(liveFrom ? { liveFrom } : {}) };
}

// ---------- Dzaka's WhatsApp Mac sync (spec §17.10) ----------

export async function readMacSync(): Promise<{ grup: string[]; status: MacStatus | null }> {
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.pengaturan]))[ASISTEN_TABS.pengaturan] ?? [];
  const get = (k: string) => rows.find((r) => String(r[0] ?? "").trim().toLowerCase() === k)?.[1];
  return { grup: parseMacGroups(get(MAC_KEYS.grup)), status: parseMacStatus(get(MAC_KEYS.status)) };
}

export const saveMacGroups = (names: string[]) => setSettingRow(MAC_KEYS.grup, names.join("\n"), "Khusus Dzaka: grup yang disinkron dari WhatsApp Mac di laptopnya (§17.10).");
export const saveMacStatus = (status: MacStatus) => setSettingRow(MAC_KEYS.status, JSON.stringify(status), "Khusus Dzaka: hasil sinkron WhatsApp Mac terakhir, ditulis oleh skripnya.");

// ---------- Device tokens for the sync API (spec §17.10) ----------

export async function readDevices(): Promise<SyncDevice[]> {
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.perangkat]))[ASISTEN_TABS.perangkat] ?? [];
  return rows.map(parseDevice).filter((d): d is SyncDevice => !!d);
}

/** A new device; returns its token, which is shown once and never stored. */
export async function addDevice(nama: string): Promise<{ device: SyncDevice; token: string }> {
  const token = newToken();
  const device: SyncDevice = { id: newId("D"), nama, hash: hashToken(token), dibuat_pada: nowIso(), terakhir_dipakai: "", dicabut_pada: "" };
  const b = await getBackend();
  await b.appendRows(ASISTEN_TABS.perangkat, [deviceRow(device)]);
  return { device, token };
}

export async function updateDevice(id: string, patch: Partial<Pick<SyncDevice, "terakhir_dipakai" | "dicabut_pada">>): Promise<boolean> {
  const { b, idx, row } = await findRow(ASISTEN_TABS.perangkat, id);
  const d = row ? parseDevice(row) : null;
  if (idx < 0 || !d) return false;
  await b.updateRow(ASISTEN_TABS.perangkat, idx, deviceRow({ ...d, ...patch }));
  return true;
}

async function setSettingRow(key: string, value: string, note: string): Promise<void> {
  const { b, idx } = await findRow(ASISTEN_TABS.pengaturan, key);
  if (idx >= 0) await b.updateRow(ASISTEN_TABS.pengaturan, idx, [key, value, note]);
  else await b.appendRows(ASISTEN_TABS.pengaturan, [[key, value, note]]);
}

// ---------- What each group is for (spec §17.7) ----------

/** Add a group to AsistenInfoGrup with just its name; the pengurus fills in the rest in the Sheet. */
export async function addGroupInfo(nama: string): Promise<GroupInfo> {
  const info: GroupInfo = { nama, nama_lain: [], ringkasan: "", anggota: "", pengumuman: "", id_grup: "", tab_chat: "", chat_sampai: "" };
  const b = await getBackend();
  await b.appendRows(ASISTEN_TABS.info, [objectToRow(ASISTEN_TABS.info, { ...info, nama_lain: "" })]);
  return info;
}

const setInfoChatTab = (nama: string, tab: string) => setInfoCell(nama, "tab_chat", tab);
/** What the chat tab holds (shown to the assistant); see GroupInfo.chat_sampai. */
export const setInfoChatSpan = (nama: string, text: string) => setInfoCell(nama, "chat_sampai", text);

/**
 * Write "live sejak …" in the group's AsistenInfoGrup row, once. The time is
 * the first live message in the chat tab, so a row linked later is right too.
 */
export async function noteLiveSince(group: AsistenGroup, info: GroupInfo | undefined, at: string): Promise<void> {
  if (!info || withLiveSince(info.chat_sampai, at) === null) return;
  const first = (await readArchive(group)).find((m) => m.sumber === "wa")?.at ?? at;
  const text = withLiveSince(info.chat_sampai, first);
  if (text) await setInfoChatSpan(info.nama, text);
}

/**
 * Link a group the assistant is in with a chat imported before it joined
 * (an AsistenInfoGrup row): the group carries on in the imported chat's tab.
 * Refused when either is already linked elsewhere, or both have their own
 * chat tab, since the two histories can't be merged here.
 */
export async function linkGroupInfo(grupId: string, infoNama: string, lang: Lang = "id"): Promise<{ ok: true; group: AsistenGroup; info: GroupInfo } | { ok: false; message: string }> {
  const t = translator(lang);
  const data = await readAsisten({ withLogs: false });
  const group = data.groups.find((g) => g.id === grupId);
  const info = data.infos.find((i) => i.nama === infoNama);
  if (!group || !info) return { ok: false, message: t("Grup atau chat yang diimpor tidak ditemukan. Muat ulang halaman.", "Group or imported chat not found. Reload the page.") };
  const current = infoFor(group, data.infos);
  if (current === info) return { ok: true, group, info };
  if (current) return { ok: false, message: t(`Grup ini sudah tersambung dengan chat "${current.nama}".`, `This group is already linked to the chat "${current.nama}".`) };
  const other = data.groups.find((g) => g.id !== group.id && infoFor(g, data.infos) === info);
  if (other) return { ok: false, message: t(`Chat "${info.nama}" sudah tersambung dengan grup ${other.nama || "lain"}.`, `The chat "${info.nama}" is already linked to ${other.nama ? `the group ${other.nama}` : "another group"}.`) };
  if (group.tab_chat && info.tab_chat && group.tab_chat !== info.tab_chat)
    return {
      ok: false,
      message: t(
        `Grup ini sudah punya riwayat chat sendiri (tab "${group.tab_chat}"), terpisah dari chat yang diimpor (tab "${info.tab_chat}"). Keduanya tidak bisa digabung dari sini.`,
        `This group already has its own chat history (tab "${group.tab_chat}"), separate from the imported chat (tab "${info.tab_chat}"). The two can't be merged from here.`,
      ),
    };
  await setInfoCell(info.nama, "id_grup", group.id);
  if (!group.tab_chat && info.tab_chat) await updateGroup(group.id, { tab_chat: info.tab_chat });
  return { ok: true, group, info };
}

/** Only this cell is written: the rest of the row is the pengurus's own text. */
async function setInfoCell(nama: string, column: "tab_chat" | "chat_sampai" | "id_grup", value: string): Promise<void> {
  const { b, idx } = await findRow(ASISTEN_TABS.info, nama);
  if (idx < 0) throw new Error(`"${nama}" tidak ada di tab ${ASISTEN_TABS.info}.`);
  await b.updateCells(ASISTEN_TABS.info, idx, [{ col: ASISTEN_COLUMNS[ASISTEN_TABS.info].indexOf(column), value }]);
}

// ---------- Long-term notes ----------

export async function addNote(grupId: string, isi: string, oleh: string): Promise<AsistenNote> {
  const note: AsistenNote = { id: newId("N"), grup_id: grupId, isi: isi.trim().slice(0, 2000), oleh, dibuat_pada: nowIso() };
  const b = await getBackend();
  await b.appendRows(ASISTEN_TABS.catatan, [objectToRow(ASISTEN_TABS.catatan, note)]);
  return note;
}

export async function deleteNote(id: string): Promise<boolean> {
  const { b, idx } = await findRow(ASISTEN_TABS.catatan, id);
  if (idx < 0) return false;
  await b.clearRow(ASISTEN_TABS.catatan, idx);
  return true;
}

// ---------- Activity log ----------

export async function addLog(entry: Omit<AsistenLogEntry, "id" | "dibuat_pada">): Promise<void> {
  const full: AsistenLogEntry = {
    ...entry,
    permintaan: entry.permintaan.slice(0, 2000),
    jawaban: entry.jawaban.slice(0, 4000),
    id: newId("A"),
    dibuat_pada: nowIso(),
  };
  const b = await getBackend();
  await b.appendRows(ASISTEN_TABS.log, [objectToRow(ASISTEN_TABS.log, full)]);
}

/** Answers given in a group today (Sydney), for the daily limit. Refusals and the limit notice don't count. */
export function answersToday(logs: AsistenLogEntry[], grupId: string, now = new Date()): number {
  const today = sydneyDate(now);
  return logs.filter((l) => l.grup_id === grupId && (l.status === "ok" || l.status === "demo") && l.dibuat_pada && sydneyDate(new Date(l.dibuat_pada)) === today).length;
}

// ---------- Calendars ----------

export async function readCalendar(grupId: string, bulan: string): Promise<MonthCalendar | null> {
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.kalender]))[ASISTEN_TABS.kalender] ?? [];
  return parseCalendars(rows, todaySydney()).find((c) => c.grup_id === grupId && c.bulan === bulan) ?? null;
}

/** Replace a group's calendar for a month (its old rows are cleared, the new ones appended). */
export async function saveCalendar(cal: MonthCalendar): Promise<void> {
  await deleteCalendar(cal.grup_id, cal.bulan);
  const b = await getBackend();
  await b.appendRows(ASISTEN_TABS.kalender, calendarRows(cal, nowIso()));
}

export async function deleteCalendar(grupId: string, bulan: string): Promise<boolean> {
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.kalender]))[ASISTEN_TABS.kalender] ?? [];
  const today = todaySydney();
  const idx = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => {
      if (String(r[0] ?? "").trim() !== grupId) return false;
      const own = parseCalendars([r], today)[0];
      return own?.bulan === bulan;
    })
    .map(({ i }) => i);
  if (idx.length) await b.clearRows(ASISTEN_TABS.kalender, idx);
  return idx.length > 0;
}

// ---------- Private-chat permit list ----------

const userRow = (u: AsistenUser) => objectToRow(ASISTEN_TABS.pengguna, { ...u, grup: u.grup.join(", "), diperbarui_pada: nowIso() });

/** Add new people and update existing rows (matched by id). */
export async function saveUsers(users: AsistenUser[]): Promise<void> {
  if (!users.length) return;
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.pengguna]))[ASISTEN_TABS.pengguna] ?? [];
  const index = new Map<string, number>();
  rows.forEach((r, i) => {
    const u = parseUser(r);
    if (u && !index.has(idDigits(u.id))) index.set(idDigits(u.id), i);
  });
  const fresh: (string | number)[][] = [];
  for (const u of users) {
    const i = index.get(idDigits(u.id));
    if (i === undefined) fresh.push(userRow(u));
    else await b.updateRow(ASISTEN_TABS.pengguna, i, userRow(u));
  }
  if (fresh.length) await b.appendRows(ASISTEN_TABS.pengguna, fresh);
}

/** Write a person's row, found by the id it has now (which the update may change). */
export async function replaceUser(currentId: string, user: AsistenUser): Promise<boolean> {
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.pengguna]))[ASISTEN_TABS.pengguna] ?? [];
  const idx = rows.findIndex((r) => idDigits(parseUser(r)?.id ?? "") === idDigits(currentId));
  if (idx < 0) return false;
  await b.updateRow(ASISTEN_TABS.pengguna, idx, userRow(user));
  return true;
}

export async function deleteUser(id: string): Promise<boolean> {
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.pengguna]))[ASISTEN_TABS.pengguna] ?? [];
  const idx = rows.findIndex((r) => idDigits(parseUser(r)?.id ?? "") === idDigits(id));
  if (idx < 0) return false;
  await b.clearRow(ASISTEN_TABS.pengguna, idx);
  return true;
}

// ---------- Google Sheets the assistant may open (spec §17.12) ----------

/** The app's own data, with what the assistant does with it. The first of two with the same sheet wins. */
const ownSheets = () => [
  { id: env.piketSheetId, nama: "Pengingat", untuk: "Piket Jumat dan bersih-bersih, jadwal khotbah, pengumuman, pengingat, siapa yang berhalangan, serta nama dan nomor petugas. Dilihat dan diubah lewat alat pengingat." },
  { id: env.sheetId, nama: "Sewa (SB Management)", untuk: "Penyewa, pembayaran, dan catatan pesan WhatsApp. Asisten hanya memakai nama dan nomor penyewa aktif untuk mengirim pesan; pembayaran tidak bisa dilihat asisten, adanya di menu SB Management." },
  { id: env.asistenSheetId, nama: "Asisten", untuk: "Data asisten sendiri: percakapan grup, catatan, kalender, aktivitas dan pengaturan. Dibuka lewat alat riwayat, catatan dan kalender." },
];

/** The list as it is in the tab, after adding what belongs there: links from the old setting, and the app's own sheets. */
async function sheetTab(): Promise<{ b: Backend; names: string[] }> {
  const { sheets, settings } = await readAsisten({ withLogs: false });
  const b = await getBackend();
  const read = async () => ((await b.readTabs([ASISTEN_TABS.sheet]))[ASISTEN_TABS.sheet] ?? []).map((r) => parseSheet(r)?.nama ?? "");
  const names = await read();
  const missing = sheets.filter((s) => !names.includes(s.nama));
  if (!missing.length && !settings.jadwalPengajar.length) return { b, names };
  if (missing.length) await b.appendRows(ASISTEN_TABS.sheet, missing.map(sheetRow));
  if (settings.jadwalPengajar.length) await setSettingRow(SETTING_KEYS.jadwalPengajar, "", "Pindah ke tab AsistenSheet.");
  return { b, names: await read() };
}

/** Add a sheet, or write over the one now called `current`. */
export async function saveSheet(sheet: AsistenSheet, current = ""): Promise<boolean> {
  const { b, names } = await sheetTab();
  const idx = current ? names.indexOf(current) : -1;
  if (current && idx < 0) return false;
  if (idx >= 0) await b.updateRow(ASISTEN_TABS.sheet, idx, sheetRow(sheet));
  else await b.appendRows(ASISTEN_TABS.sheet, [sheetRow(sheet)]);
  return true;
}

export async function deleteSheet(nama: string): Promise<boolean> {
  const { b, names } = await sheetTab();
  const idx = names.indexOf(nama);
  if (idx < 0) return false;
  await b.clearRow(ASISTEN_TABS.sheet, idx);
  return true;
}

/** Note what the app's account can do with these sheets; the rest of each row stays as it is in the tab. */
export async function setSheetStatuses(found: Pick<AsistenSheet, "nama" | "status" | "dicek_pada">[]): Promise<void> {
  const { b } = await sheetTab();
  const rows = (await b.readTabs([ASISTEN_TABS.sheet]))[ASISTEN_TABS.sheet] ?? [];
  for (const [i, r] of rows.entries()) {
    const s = parseSheet(r);
    const f = s && found.find((x) => x.nama === s.nama);
    if (s && f && (f.status !== s.status || f.dicek_pada !== s.dicek_pada)) await b.updateRow(ASISTEN_TABS.sheet, i, sheetRow({ ...s, status: f.status, dicek_pada: f.dicek_pada }));
  }
}

// ---------- Settings ----------

export async function saveSettings(s: Omit<AsistenSettings, "jadwalPengajar">): Promise<void> {
  const b = await getBackend();
  const rows = (await b.readTabs([ASISTEN_TABS.pengaturan]))[ASISTEN_TABS.pengaturan] ?? [];
  const values: [string, string, string][] = [
    [SETTING_KEYS.identitas, s.identitas.join(", "), "Nomor dan LID asisten sendiri; tag ke salah satunya dianggap memanggil asisten."],
    [SETTING_KEYS.kataPanggil, s.kataPanggil.join(", "), "Kata di awal pesan yang juga memanggil asisten, mis. \"asisten, …\"."],
    [SETTING_KEYS.pengirimTambahan, s.pengirimTambahan.join(", "), "Nomor/LID selain ADMIN_PHONES yang boleh memberi perintah di grup \"admin\"."],
    [SETTING_KEYS.batasHarian, String(s.batasHarian), "Jawaban paling banyak per grup per hari."],
    [SETTING_KEYS.simpanFotoHari, String(s.simpanFotoHari), "Foto grup disimpan sekian hari di Vercel Blob; teksnya tetap di tab Chat."],
  ];
  for (const [key, value, note] of values) {
    const idx = rows.findIndex((r) => String(r[0] ?? "").trim().toLowerCase() === key);
    if (idx >= 0) await b.updateRow(ASISTEN_TABS.pengaturan, idx, [key, value, note]);
    else await b.appendRows(ASISTEN_TABS.pengaturan, [[key, value, note]]);
  }
}

/** Create the assistant's tabs and headers (Pengaturan page). */
export async function setupAsistenTabs(): Promise<string[]> {
  const b = await getBackend();
  return b.ensureSchema(ASISTEN_COLUMNS, []);
}
