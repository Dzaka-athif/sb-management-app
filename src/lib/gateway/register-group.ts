/**
 * Make sure the gateway can send to a group (spec §16). Fonnte refuses a group
 * ("invalid group id") until its own group list was updated after the number
 * joined. The update is one API call for all groups, but Fonnte warns that
 * overusing it can get the number banned, so it only runs when an admin
 * switches on a group that Fonnte doesn't list, and at most once per
 * REFRESH_WAIT_MINUTES. No server imports, for tests.
 */
import type { Gateway, GatewayGroup } from "./types";

export const REFRESH_WAIT_MINUTES = 15;

/** Remembers when the list was last updated, across server instances. */
export interface RefreshGuard {
  /** ISO time of the last update, or null when it's longer ago than the wait. */
  last(): Promise<string | null>;
  mark(at: string): Promise<void>;
}

export type Registration =
  /** Nothing to register: the gateway doesn't need it, or already lists the group. */
  | { state: "ready"; groups: GatewayGroup[] }
  /** The list was updated just now and has the group. */
  | { state: "registered"; groups: GatewayGroup[] }
  /** Not listed, and the list was updated too recently to do it again. */
  | { state: "wait"; groups: GatewayGroup[]; minutes: number }
  | { state: "failed"; groups: GatewayGroup[]; error: string };

export async function registerWithGateway(gateway: Pick<Gateway, "listGroups" | "refreshGroups">, groupId: string, guard: RefreshGuard, now = new Date()): Promise<Registration> {
  let groups: GatewayGroup[] = [];
  const has = () => groups.some((g) => g.id === groupId);
  try {
    groups = await gateway.listGroups();
    if (has() || !gateway.refreshGroups) return { state: "ready", groups };

    const last = await guard.last();
    const left = last ? REFRESH_WAIT_MINUTES - (now.getTime() - new Date(last).getTime()) / 60_000 : 0;
    if (left > 0) return { state: "wait", groups, minutes: Math.ceil(left) };

    // Marked before the call, so one that times out counts too.
    await guard.mark(now.toISOString());
    const r = await gateway.refreshGroups();
    if (!r.ok) return { state: "failed", groups, error: r.error ?? "?" };
    groups = await gateway.listGroups();
    return has() ? { state: "registered", groups } : { state: "failed", groups, error: "grup ini tidak ada di daftar Fonnte sesudah diperbarui; pastikan nomor asisten masih ada di grup" };
  } catch (err) {
    return { state: "failed", groups, error: err instanceof Error ? err.message : String(err) };
  }
}
