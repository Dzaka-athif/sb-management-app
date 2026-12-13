import { describe, expect, it, vi } from "vitest";
import { registerWithGateway, type RefreshGuard } from "./register-group";
import type { GatewayGroup } from "./types";

const ID = "120363000000000001@g.us";
const GROUP: GatewayGroup = { id: ID, name: "Piket Jumatan" };
const OTHER: GatewayGroup = { id: "2@g.us", name: "Lain" };
const NOW = new Date("2026-12-13T05:00:00.000Z");

function setup(lists: GatewayGroup[][], { last = null as string | null, refresh = { ok: true } as { ok: boolean; error?: string } } = {}) {
  const listGroups = vi.fn(async () => (lists.length > 1 ? lists.shift()! : lists[0]));
  const refreshGroups = vi.fn(async () => refresh);
  const guard: RefreshGuard = { last: vi.fn(async () => last), mark: vi.fn(async () => {}) };
  return { listGroups, refreshGroups, guard, run: () => registerWithGateway({ listGroups, refreshGroups }, ID, guard, NOW) };
}

describe("registerWithGateway", () => {
  it("doesn't update the list when the group is already on it", async () => {
    const t = setup([[GROUP]]);
    expect(await t.run()).toEqual({ state: "ready", groups: [GROUP] });
    expect(t.refreshGroups).not.toHaveBeenCalled();
  });

  it("updates the list once for a new group and returns the names", async () => {
    const t = setup([[OTHER], [OTHER, GROUP]]);
    expect(await t.run()).toEqual({ state: "registered", groups: [OTHER, GROUP] });
    expect(t.refreshGroups).toHaveBeenCalledTimes(1);
    expect(t.guard.mark).toHaveBeenCalledWith(NOW.toISOString());
  });

  it("waits when the list was updated a moment ago", async () => {
    const t = setup([[OTHER]], { last: "2026-12-13T04:55:30.000Z" });
    expect(await t.run()).toEqual({ state: "wait", groups: [OTHER], minutes: 11 });
    expect(t.refreshGroups).not.toHaveBeenCalled();
  });

  it("counts a failed update too, and says why", async () => {
    const t = setup([[]], { refresh: { ok: false, error: "Fonnte: cannot fetch with disconnected device" } });
    expect(await t.run()).toMatchObject({ state: "failed", error: "Fonnte: cannot fetch with disconnected device" });
    expect(t.guard.mark).toHaveBeenCalledTimes(1);
  });

  it("says so when the group still isn't listed", async () => {
    expect(await setup([[OTHER]]).run()).toMatchObject({ state: "failed", groups: [OTHER] });
  });

  it("never updates the list when it can't read the list or the last update", async () => {
    const down = setup([[]]);
    down.listGroups.mockRejectedValue(new Error("HTTP 502"));
    expect(await down.run()).toMatchObject({ state: "failed", error: "HTTP 502" });
    const sheet = setup([[]]);
    vi.mocked(sheet.guard.last).mockRejectedValue(new Error("quota"));
    expect(await sheet.run()).toMatchObject({ state: "failed", error: "quota" });
    expect(down.refreshGroups).not.toHaveBeenCalled();
    expect(sheet.refreshGroups).not.toHaveBeenCalled();
  });

  it("has nothing to do for a gateway without a list to update", async () => {
    const guard: RefreshGuard = { last: vi.fn(async () => null), mark: vi.fn(async () => {}) };
    expect(await registerWithGateway({ listGroups: async () => [] }, ID, guard)).toEqual({ state: "ready", groups: [] });
    expect(guard.last).not.toHaveBeenCalled();
  });
});
