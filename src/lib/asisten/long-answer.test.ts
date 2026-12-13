import { describe, expect, it, vi } from "vitest";
import { failureText, STILL_WORKING, TooLongError, withNotice } from "./long-answer";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("withNotice", () => {
  it("says nothing when the answer is quick", async () => {
    const send = vi.fn(async () => {});
    expect(await withNotice(send, async () => "jawaban", 20)).toBe("jawaban");
    await wait(40);
    expect(send).not.toHaveBeenCalled();
  });
  it("says once that it's still working, before the answer", async () => {
    const said: string[] = [];
    const send = async (t: string) => {
      await wait(30);
      said.push(t);
    };
    await withNotice(send, () => wait(20), 5);
    said.push("jawaban");
    expect(said).toEqual([STILL_WORKING, "jawaban"]);
  });
  it("passes on a failure, and isn't stopped by a notice that can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(withNotice(async () => {}, async () => Promise.reject(new TooLongError()), 5)).rejects.toThrow(TooLongError);
    expect(await withNotice(async () => Promise.reject(new Error("gateway")), () => wait(20).then(() => "jawaban"), 5)).toBe("jawaban");
  });
});

describe("failureText", () => {
  it("only tells people to try again when that can help", () => {
    expect(failureText(new TooLongError())).toContain("dipersempit");
    expect(failureText(new Error("overloaded"))).toContain("Coba ulangi");
  });
});
