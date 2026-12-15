"use server";

import { refresh } from "next/cache";
import { readAsisten, saveMacGroups } from "@/lib/asisten/store";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "../../actions";

/** Khusus Dzaka (spec §17.10): which groups the WhatsApp Mac sync on Dzaka's laptop copies. */
export async function saveMacGroupsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const { infos } = await readAsisten({ withLogs: false });
    const known = new Set(infos.map((i) => i.nama));
    const names = fd
      .getAll("grup")
      .map((v) => String(v).trim())
      .filter((n) => known.has(n));
    await saveMacGroups([...new Set(names)]);
    refresh();
    return { ok: true, message: names.length ? `Disimpan: ${names.length} grup. Berlaku pada sinkron berikutnya di laptop Dzaka.` : "Disimpan: tidak ada grup yang disinkron." };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
