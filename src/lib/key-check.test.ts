import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const KEYS = ["ANTHROPIC_API_KEY", "GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_SHEET_ID", "PIKET_SHEET_ID", "ASISTEN_SHEET_ID", "KIRIMI_USER_CODE", "KIRIMI_SECRET", "KIRIMI_DEVICE_ID", "FONNTE_TOKEN", "WA_ACCESS_TOKEN", "WA_PHONE_NUMBER_ID", "BLOB_READ_WRITE_TOKEN"];

beforeEach(() => {
  for (const k of KEYS) vi.stubEnv(k, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const answer = (fn: (url: string) => Response | Promise<Response>) => {
  const mock = vi.fn(async (url: string | URL | Request) => fn(url instanceof Request ? url.url : String(url)));
  vi.stubGlobal("fetch", mock);
  return mock;
};

async function result(name: string) {
  const { checkKeys } = await import("./key-check");
  return (await checkKeys()).find((r) => r.name === name)!;
}

const claudeError = (status: number, type: string, message: string) => Response.json({ type: "error", error: { type, message } }, { status });

describe("checkKeys", () => {
  it("calls nothing for keys that aren't set", async () => {
    const mock = answer(() => Response.json({}));
    const { checkKeys } = await import("./key-check");
    expect((await checkKeys()).every((r) => r.state === "off")).toBe(true);
    expect(mock).not.toHaveBeenCalled();
  });

  it("Claude: works only when a real message goes through", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "uji");
    const mock = answer((url) => Response.json(url.includes("/models/") ? { id: "m", type: "model" } : { id: "x", type: "message", role: "assistant", content: [], usage: {} }));
    expect((await result("Claude")).state).toBe("ok");
    expect(mock.mock.calls.map(([u]) => String(u)).some((u) => u.endsWith("/v1/messages"))).toBe(true);
  });

  it("Claude: an expired key is bad, without repeating it", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "rahasia-uji");
    answer(() => claudeError(401, "authentication_error", "invalid x-api-key"));
    const r = await result("Claude");
    expect(r.state).toBe("bad");
    expect(r.note?.[1]).toMatch(/expired/);
    expect(JSON.stringify(r)).not.toContain("rahasia-uji");
  });

  it("Claude: a good key without credit is bad, and says why", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "uji");
    answer((url) => (url.includes("/models/") ? Response.json({ id: "m", type: "model" }) : claudeError(400, "invalid_request_error", "Your credit balance is too low")));
    expect(await result("Claude")).toMatchObject({ state: "bad", note: ["Your credit balance is too low", "Your credit balance is too low"] });
  });

  it("Claude: busy, down or unreachable doesn't blame the key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "uji");
    answer(() => claudeError(529, "overloaded_error", "Overloaded"));
    expect((await result("Claude")).state).toBe("unsure");
    answer(() => claudeError(429, "rate_limit_error", "Slow down"));
    expect((await result("Claude")).state).toBe("unsure");
    answer(() => Promise.reject(new TypeError("fetch failed")));
    expect((await result("Claude")).state).toBe("unsure");
  });

  it("Google: a broken service account JSON is bad", async () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "{bukan json");
    vi.stubEnv("GOOGLE_SHEET_ID", "s1");
    expect((await result("Google Sheet")).state).toBe("bad");
  });

  it("Fonnte: refused token is bad, an outage is unsure", async () => {
    vi.stubEnv("FONNTE_TOKEN", "tok");
    answer(() => Response.json({ status: false, reason: "token invalid" }));
    expect(await result("WhatsApp (Fonnte)")).toMatchObject({ state: "bad", note: ["token invalid", "token invalid"] });
    answer(() => new Response("<html>", { status: 502 }));
    expect((await result("WhatsApp (Fonnte)")).state).toBe("unsure");
  });

  it("Meta: an expired token is bad", async () => {
    vi.stubEnv("WA_ACCESS_TOKEN", "tok");
    vi.stubEnv("WA_PHONE_NUMBER_ID", "123");
    answer(() => Response.json({ error: { message: "Session has expired", code: 190 } }, { status: 401 }));
    expect((await result("WhatsApp (Meta)")).state).toBe("bad");
    answer(() => Response.json({ id: "123" }));
    expect((await result("WhatsApp (Meta)")).state).toBe("ok");
  });
});
