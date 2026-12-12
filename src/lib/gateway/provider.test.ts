import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveProvider } from "./provider";

vi.mock("server-only", () => ({}));

describe("resolveProvider", () => {
  it("uses the admin's choice when that provider is configured", () => {
    expect(resolveProvider("fonnte", ["kirimi", "fonnte"])).toBe("fonnte");
    expect(resolveProvider("kirimi", ["kirimi", "fonnte"])).toBe("kirimi");
  });

  it("falls back to Kirimi, then Fonnte, when there is no usable choice", () => {
    expect(resolveProvider(null, ["kirimi", "fonnte"])).toBe("kirimi");
    expect(resolveProvider("fonnte", ["kirimi"])).toBe("kirimi"); // choice no longer configured
    expect(resolveProvider("kirimi", ["fonnte"])).toBe("fonnte");
    expect(resolveProvider(undefined, [])).toBeNull();
  });
});

describe("Fonnte gateway", () => {
  const calls: { url: string; headers: HeadersInit | undefined; form: FormData }[] = [];
  function reply(body: unknown, status = 200) {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers, form: init.body as FormData });
      return typeof body === "string" ? new Response(body, { status }) : Response.json(body, { status });
    });
    vi.stubGlobal("fetch", fetchMock);
  }
  afterEach(() => {
    calls.length = 0;
    vi.unstubAllGlobals();
  });

  it("sends a file as multipart with the caption, to the full number", async () => {
    const { createFonnteGateway } = await import("./fonnte");
    reply({ status: true, id: ["80367170"], detail: "success! message in queue" });
    const r = await createFonnteGateway("tok").sendFile!("+61 412 345 678", { bytes: new Uint8Array([1, 2, 3]), mime: "image/jpeg" }, "Bukti");
    expect(r).toEqual({ ok: true, id: "80367170" });
    const { url, headers, form } = calls[0];
    expect(url).toBe("https://api.fonnte.com/send");
    expect(headers).toEqual({ Authorization: "tok" });
    expect(form.get("target")).toBe("61412345678");
    expect(form.get("countryCode")).toBe("0");
    expect(form.get("message")).toBe("Bukti");
    expect(form.get("filename")).toBe("bukti.jpg");
    expect(form.get("file")).toBeInstanceOf(Blob);
  });

  it("broadcasts in one paced request", async () => {
    const { createFonnteGateway } = await import("./fonnte");
    reply({ status: true, id: ["1", "2"] });
    const r = await createFonnteGateway("tok").broadcast!(["6281234567890", "0412345678"], "Halo", "label");
    expect(r.ok).toBe(true);
    expect(calls[0].form.get("target")).toBe("6281234567890,61412345678");
    expect(calls[0].form.get("delay")).toBe("30-60");
  });

  it("reports Fonnte's reason on failure (Status or status)", async () => {
    const { createFonnteGateway } = await import("./fonnte");
    reply({ Status: false, reason: "token invalid" });
    expect(await createFonnteGateway("tok").sendText("6281234567890", "x")).toEqual({ ok: false, error: "Fonnte: token invalid" });
  });

  it("tells an outage from a setup problem in the status", async () => {
    const { createFonnteGateway } = await import("./fonnte");
    reply("<html>502 Bad Gateway</html>", 502);
    expect(await createFonnteGateway("tok").status()).toMatchObject({ connected: false, reachable: false });
    reply({ status: false, reason: "token invalid" });
    expect(await createFonnteGateway("tok").status()).toMatchObject({ connected: false, reachable: true });
    reply({ status: true, device: "61468363784", device_status: "connect", package: "Super", quota: "900", expired: "12 Jan 2027" });
    expect(await createFonnteGateway("tok").status()).toMatchObject({ connected: true, reachable: true, number: "61468363784" });
  });
});
