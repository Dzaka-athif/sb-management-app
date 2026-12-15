import "server-only";
import { nowIso } from "../dates";
import { infoFor, standIn, withImportedUntil } from "./group-info";
import { type SyncGroup, type SyncPost } from "./mac-sync";
import { fold } from "./private-logic";
import type { AsistenGroup } from "./schema";
import { chatTab, readAsisten, readDevices, readMacSync, saveMacStatus, setInfoChatSpan, syncMacArchive, updateDevice } from "./store";
import { bearerToken, deviceForToken, shouldMarkUsed, type SyncDevice } from "./sync-token";
import { stampInTimeZone } from "./time";
import type { MacStatus } from "./mac-sync";

/**
 * The server side of Dzaka's WhatsApp Mac sync API (spec §17.10): devices
 * send messages here and the website writes them to the Sheet, so a device
 * needs only the site's address and its own token, never the Google key.
 */

/** The device behind the request's bearer token, or null. Marks it used (at most every few minutes). */
export async function authDevice(request: Request): Promise<SyncDevice | null> {
  const device = deviceForToken(await readDevices(), bearerToken(request.headers.get("authorization")));
  if (device && shouldMarkUsed(device)) await updateDevice(device.id, { terakhir_dipakai: nowIso() }).catch((err) => console.error("sinkron: last-used not saved", err));
  return device;
}

/** The groups chosen on the page, with what a device needs to find them. */
export async function chosenGroups(): Promise<SyncGroup[]> {
  const [{ grup }, { infos }] = await Promise.all([readMacSync(), readAsisten({ withLogs: false })]);
  return grup.map((n) => infos.find((i) => i.nama === n)).filter((i) => !!i).map((i) => ({ nama: i.nama, nama_lain: i.nama_lain, id_grup: i.id_grup }));
}

export class SyncRefused extends Error {}

/** Add one group's messages to its chat tab. Only a chosen group; see `newMacMessages` for what is skipped. */
export async function ingest(device: SyncDevice, post: SyncPost): Promise<{ ditambahkan: number; catatan?: string }> {
  const [{ grup }, data] = await Promise.all([readMacSync(), readAsisten({ withLogs: false })]);
  const nama = grup.find((n) => fold(n) === fold(post.grup));
  const info = nama ? data.infos.find((i) => i.nama === nama) : undefined;
  if (!info) throw new SyncRefused(`grup "${post.grup}" tidak dipilih di halaman WhatsApp Mac`);

  const joined = data.groups.find((g) => infoFor(g, data.infos) === info);
  const group: AsistenGroup = joined ?? standIn(info);
  await chatTab(group);
  const r = await syncMacArchive(group, post.pesan);

  const notes: string[] = [];
  if (r.importedUntil && post.pertama && Date.parse(post.pertama) > Date.parse(r.importedUntil) + 86_400_000)
    notes.push(`WhatsApp di ${device.nama} baru punya pesan sejak ${stampInTimeZone(post.pertama)}; pesan sesudah impor terakhir (${stampInTimeZone(r.importedUntil)}) dan sebelum itu tidak ada. Impor ekspor chat dari HP untuk mengisinya.`);
  if (r.liveFrom) notes.push(`asisten menerima grup ini langsung sejak ${stampInTimeZone(r.liveFrom)}; hanya pesan sebelum itu yang ditambahkan.`);
  else if (post.terbaru) {
    const text = withImportedUntil(info.chat_sampai, `${stampInTimeZone(post.terbaru)} (WhatsApp ${device.nama})`);
    if (text !== info.chat_sampai) await setInfoChatSpan(info.nama, text);
  }
  return { ditambahkan: r.added, ...(notes.length ? { catatan: notes.join(" ") } : {}) };
}

export async function saveStatus(device: SyncDevice, status: Omit<MacStatus, "at" | "perangkat">): Promise<void> {
  await saveMacStatus({ at: nowIso(), perangkat: device.nama, ...status });
}
