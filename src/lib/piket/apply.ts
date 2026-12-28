import "server-only";
import { nowIso, sydneyHour, todaySydney } from "../dates";
import { newId } from "../db/store";
import { invalidatePiketFromRoute } from "./cached";
import { type Change, planChanges } from "./changes";
import { announcementFor } from "./plan";
import { parsePiket, type PiketRaw } from "./schema";
import { readPiketRaw, writePiketRaw } from "./store";
import type { PiketData, PiketRecord } from "./types";

/** Changes agreed in chat, as shown to the person who said "ya". */
export interface AgreedChanges {
  isi: Change[];
  baris: string[];
}

const context = () => ({ today: todaySydney(), now: nowIso(), hour: sydneyHour(), newId });

/** What these changes would do to the Sheet as it was read. Saves nothing, and doesn't wait for anything. */
export function previewChanges(isi: Change[], raw: PiketRaw) {
  return planChanges(raw, isi, context());
}

/**
 * Save agreed changes. They are worked out again on the Sheet as it is now;
 * when that reads differently from what was agreed, nothing is saved.
 * `waiting`: drafts whose announcement changed, to show again.
 */
export async function applyChanges(agreed: AgreedChanges): Promise<{ ok: true; data: PiketData; waiting: PiketRecord[] } | { ok: false; message: string }> {
  const before = await readPiketRaw();
  const plan = planChanges(before, agreed.isi, context());
  if (!plan.ok) return { ok: false, message: plan.message };
  if (plan.lines.join("\n") !== agreed.baris.join("\n")) return { ok: false, message: "Datanya sudah berubah sejak perubahan ini disiapkan." };
  try {
    await writePiketRaw(before, plan.raw);
  } finally {
    invalidatePiketFromRoute();
  }
  const old = parsePiket(before, todaySydney());
  const data = parsePiket(plan.raw, todaySydney());
  const waiting = data.records.filter((r) => {
    if (r.status !== "menunggu") return false;
    const was = old.records.find((x) => x.id === r.id);
    return !was || announcementFor(old, was) !== announcementFor(data, r);
  });
  return { ok: true, data, waiting };
}
