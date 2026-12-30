import { beforeEach, expect, it, vi } from "vitest";

const set = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));

const { setLangAction } = await import("./lang-actions");

function form(lang?: string) {
  const f = new FormData();
  if (lang !== undefined) f.set("lang", lang);
  return f;
}

beforeEach(() => set.mockClear());

it("keeps the picked language in a cookie", async () => {
  await setLangAction(form("en"));
  expect(set).toHaveBeenCalledWith("sb_bahasa", "en", expect.objectContaining({ path: "/", httpOnly: true, maxAge: 365 * 86_400 }));
});

it("saves nothing for anything but the two languages", async () => {
  await setLangAction(form("fr"));
  await setLangAction(form());
  expect(set).not.toHaveBeenCalled();
});
