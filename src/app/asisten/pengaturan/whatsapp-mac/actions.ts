"use server";

import { refresh } from "next/cache";
import { nowIso } from "@/lib/dates";
import { addDevice, readAsisten, readDevices, saveMacGroups, updateDevice } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import type { Translate } from "@/lib/i18n/shared";
import type { ActionState } from "../../actions";

/** Khusus Dzaka (spec §17.10). Every action needs the admin login; the tokens only work on /api/asisten/sinkron. */
async function run(fn: (t: Translate) => Promise<ActionState>): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await fn(await getT());
    refresh();
    return r;
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Which groups the WhatsApp Mac sync copies. */
export async function saveMacGroupsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const { infos } = await readAsisten({ withLogs: false });
    const known = new Set(infos.map((i) => i.nama));
    const names = [...new Set(fd.getAll("grup").map((v) => String(v).trim()))].filter((n) => known.has(n));
    await saveMacGroups(names);
    return {
      ok: true,
      message: names.length
        ? t(`Disimpan: ${names.length} grup. Berlaku pada sinkron berikutnya.`, `Saved: ${names.length} group${names.length === 1 ? "" : "s"}. Applies from the next sync.`)
        : t("Disimpan: tidak ada grup yang disinkron.", "Saved: no groups are synced."),
    };
  });
}

/** A token for a new device. It's shown once here; the Sheet keeps only its hash. */
export async function addDeviceAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const nama = String(fd.get("nama") ?? "").trim().slice(0, 60);
    if (!nama) return { ok: false, message: t('Beri nama perangkatnya, mis. "MacBook Dzaka".', 'Give the device a name, e.g. "MacBook Dzaka".') };
    const { token } = await addDevice(nama);
    return {
      ok: true,
      message: t(
        `Token untuk "${nama}". Salin sekarang: token ini tidak ditampilkan lagi.\n\nASISTEN_SYNC_TOKEN=${token}\n\nTaruh di file .env.sinkron di perangkat itu, bersama ASISTEN_SYNC_URL.`,
        `Token for "${nama}". Copy it now: it won't be shown again.\n\nASISTEN_SYNC_TOKEN=${token}\n\nPut it in the .env.sinkron file on that device, together with ASISTEN_SYNC_URL.`,
      ),
    };
  });
}

/** Revoke a device: its token stops working at once. The row stays as a record. */
export async function revokeDeviceAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (t) => {
    const id = String(fd.get("id") ?? "");
    const d = (await readDevices()).find((x) => x.id === id);
    if (!d) return { ok: false, message: t("Perangkat tidak ditemukan.", "Device not found.") };
    if (d.dicabut_pada) return { ok: true, message: t(`"${d.nama}" sudah dicabut.`, `"${d.nama}" is already revoked.`) };
    await updateDevice(id, { dicabut_pada: nowIso() });
    return { ok: true, message: t(`Token "${d.nama}" dicabut.`, `Token for "${d.nama}" revoked.`) };
  });
}
