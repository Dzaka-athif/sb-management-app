import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {}, cacheTag: () => {}, cacheLife: () => {} }));

/** What is sent to the AI for changing Pengingat (spec §15.1). */
describe("the tools for changing Pengingat", () => {
  it("have schemas the API takes, and unique names", async () => {
    const { pengingatTools } = await import("./pengingat-tools");
    const tools = pengingatTools({ admin: true, groups: [] } as never, { today: "2026-12-28", mark: () => {}, findGroup: () => "tidak ada" }) as unknown as { name: string; description: string; input_schema: { type: string; properties?: object } }[];
    for (const t of tools) {
      const s = t.input_schema;
      expect(s.type, t.name).toBe("object");
      expect(Object.keys(s.properties ?? {}).length, t.name).toBeGreaterThan(0);
      expect(t.description.length, t.name).toBeGreaterThan(60);
      expect(t.name).toMatch(/^[a-z_]{1,64}$/);
      // Not allowed at the top level of a tool's schema.
      expect(Object.keys(s).filter((k) => ["oneOf", "anyOf", "allOf"].includes(k)), t.name).toEqual([]);
    }
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
  });
});
