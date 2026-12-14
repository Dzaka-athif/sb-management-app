import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { computeStatus } from "../billing/engine";
import { addDays } from "../dates";
import { ask, demoAsisten, QUESTIONS } from "./asisten";
import { approveWeek, DEMO_PIKET_NAMES, demoPiket, draftWeek, markUnavailable } from "./piket";
import { approvePayment, DEMO_CHAT_RENTER, DEMO_RENTER_IDS, demoRent, recordPayment, rejectPayment, renterSays, sendReminder } from "./rent";
import { SEED_KHOTBAH, SEED_PANGGILAN, seedNames } from "../piket/seed";

const NOW = "2026-12-14T01:00:00.000Z";
/** A year of "today"s: every weekday, month edge and leap-year edge is in there. */
const DAYS = Array.from({ length: 400 }, (_, i) => addDays("2026-12-14", i));
const TODAY = DAYS[0];

/** Every word of the names on the real roster, in lower case. */
const words = (s: string) => s.toLowerCase().split(/[^a-z']+/).filter((w) => w.length > 2);
const REAL_NAMES = new Set(
  [...seedNames(), ...Object.entries(SEED_PANGGILAN).flat(), ...SEED_KHOTBAH.flatMap((k) => [k.khotib, k.muadzin])].flatMap(words).filter((w) => !["pak", "mas", "ustadz", "bapak", "bang", "brother"].includes(w)),
);

describe("demo rent", () => {
  it("shows every state on any day", () => {
    for (const today of DAYS) {
      const { snap } = demoRent(today);
      expect(snap.renters.map((r) => r.id)).toEqual([...DEMO_RENTER_IDS]);
      expect(snap.payments.every((p) => p.tanggal_bayar <= today)).toBe(true);
      const s = Object.fromEntries(snap.renters.map((r) => [r.id, computeStatus(r, snap.payments, today)]));
      expect(s.omar.overdue).toBeGreaterThan(0);
      expect(s.budi.overdue).toBeGreaterThan(0);
      expect(s.ahmad.overdue).toBe(0);
      expect(s.hasan.overdue).toBe(0);
      expect(s.siti.overdue).toBe(0);
      expect(s.fatimah.overdue).toBe(0);
      expect(s.agus.movedOut).toBe(true);
      expect(s.agus.overdue).toBe(0);
      expect(s.nur.oldDebt?.remaining).toBe(440);
      expect(snap.payments.filter((p) => p.status === "menunggu").map((p) => p.penyewa_id)).toEqual(["rudi"]);
    }
  });

  it("takes a transfer from the chat through approval to a receipt", () => {
    const start = demoRent(TODAY);
    const sent = renterSays(start, DEMO_CHAT_RENTER, "bukti", TODAY, NOW);
    const waiting = sent.snap.payments.find((p) => p.penyewa_id === DEMO_CHAT_RENTER && p.status === "menunggu")!;
    expect(start.chat.map((l) => l.renterId)).toEqual(["omar", "budi", "dewi", "rudi"]);
    expect(sent.chat.slice(4).map((l) => l.from)).toEqual(["penyewa", "bot"]);
    const done = approvePayment(sent, waiting.id, TODAY, NOW);
    if (!done.ok) throw new Error(done.message);
    const renter = done.rent.snap.renters.find((r) => r.id === DEMO_CHAT_RENTER)!;
    expect(computeStatus(renter, done.rent.snap.payments, TODAY).overdue).toBe(0);
    expect(done.sent?.text).toContain("was received");
    expect(done.sent?.link?.url).toBe(`/demo/sb-management/penyewa/${DEMO_CHAT_RENTER}`);
    expect(approvePayment(done.rent, waiting.id, TODAY, NOW).ok).toBe(false);
    expect(start.chat).toHaveLength(4);
  });

  it("splits a payment with the old debt, rejects, records and reminds", () => {
    const start = demoRent(TODAY);
    const sent = renterSays(start, "nur", "bukti", TODAY, NOW);
    const p = sent.snap.payments.find((x) => x.penyewa_id === "nur" && x.status === "menunggu")!;
    const split = approvePayment(sent, p.id, TODAY, NOW, 180, 100);
    if (!split.ok) throw new Error(split.message);
    const nur = split.rent.snap.renters.find((r) => r.id === "nur")!;
    expect(computeStatus(nur, split.rent.snap.payments, TODAY).oldDebt?.remaining).toBe(340);
    expect(rejectPayment(sent, p.id).ok).toBe(true);
    expect(sendReminder(start, "omar", TODAY).ok).toBe(true);
    expect(sendReminder(start, "ahmad", TODAY).ok).toBe(false);
    const base = { renterId: "omar", amount: 80, date: TODAY, method: "tunai" as const, purpose: "sewa" as const, note: "", sendReceipt: true };
    expect(recordPayment(start, base, TODAY, NOW).ok).toBe(true);
    for (const bad of [{ amount: 0 }, { amount: NaN }, { date: addDays(TODAY, 1) }, { date: "" }, { purpose: "utang_lama" as const }, { renterId: "x" }]) expect(recordPayment(start, { ...base, ...bad }, TODAY, NOW).ok).toBe(false);
  });

  it("links only inside the demo and carries no real address", () => {
    let rent = demoRent(TODAY);
    for (const id of DEMO_RENTER_IDS) for (const what of ["status", "bantuan", "bukti"] as const) rent = renterSays(rent, id, what, TODAY, NOW);
    for (const id of ["omar", "budi", "dewi"]) {
      const r = sendReminder(rent, id, TODAY);
      if (r.ok) rent = r.rent;
    }
    for (const l of rent.chat) {
      expect(l.text).not.toMatch(/https?:|aidasydney|vercel/);
      if (l.link) expect(l.link.url.startsWith("/demo/sb-management")).toBe(true);
    }
  });
});

describe("demo piket", () => {
  it("has two drafts to check and someone stepping in, on any day", () => {
    for (const today of DAYS) {
      const data = demoPiket(today);
      const waiting = data.records.filter((r) => r.status === "menunggu");
      expect(waiting.map((r) => r.jenis).sort()).toEqual(["bersih", "jumat"]);
      expect(waiting.every((r) => r.tanggal >= today && r.tanggal <= addDays(today, 6))).toBe(true);
      const friday = waiting.find((r) => r.jenis === "jumat")!;
      expect(friday.anggota).toHaveLength(3);
      expect(friday.anggota).not.toContain(data.away[0].nama);
      expect(data.attendance.filter((a) => a.kafaroh === "perlu")).toHaveLength(1);
    }
  });

  it("brings in the next person and writes each a message", () => {
    const data = demoPiket(TODAY);
    const before = data.records.find((r) => r.id === "J-0")!;
    const marked = markUnavailable(data, "J-0", before.anggota[0], true);
    if (!marked.ok) throw new Error(marked.message);
    const after = marked.piket.records.find((r) => r.id === "J-0")!;
    expect(after.anggota).toHaveLength(3);
    expect(after.anggota).not.toContain(before.anggota[0]);
    for (const id of ["J-0", "S-0"]) {
      const sent = approveWeek(marked.piket, id, NOW);
      if (!sent.ok) throw new Error(sent.message);
      expect(sent.sent!.length).toBeGreaterThan(3);
      for (const m of sent.sent!) expect(m.text).not.toMatch(/\{\{|undefined/);
      expect(approveWeek(sent.piket, id, NOW).ok).toBe(false);
      expect(markUnavailable(sent.piket, id, after.anggota[0], true).ok).toBe(false);
    }
    expect(draftWeek(data, "jumat", before.tanggal, NOW).ok).toBe(false);
  });

  it("uses none of the real roster's names", () => {
    expect(REAL_NAMES.size).toBeGreaterThan(30);
    expect(DEMO_PIKET_NAMES.filter((n) => words(n).some((w) => REAL_NAMES.has(w)))).toEqual([]);
  });
});

describe("demo asisten", () => {
  it("answers every question on any day", () => {
    for (const today of DAYS) {
      const piket = demoPiket(today);
      let s = demoAsisten(today);
      for (const q of QUESTIONS) s = ask(s, q.id, piket, today, NOW);
      const answers = s.lines.filter((l) => l.from === "asisten");
      expect(answers).toHaveLength(QUESTIONS.length);
      for (const a of answers) expect(a.text).not.toMatch(/undefined|belum diketahui|belum diisi/);
      expect(s.calendars).toHaveLength(2);
      expect(new Set(s.notes.map((n) => n.id)).size).toBe(s.notes.length);
    }
  });
});

/**
 * The demo is public, so nothing it loads may reach the sheet, WhatsApp, the AI
 * or a Server Action. Follow every import from its files, and check.
 */
describe("demo isolation", () => {
  const src = resolve(__dirname, "../..");
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [join(dir, e.name)] : []));
  const find = (base: string) => [".ts", ".tsx", "/index.ts", "/index.tsx"].map((x) => base + x).find((f) => { try { return readFileSync(f), true; } catch { return false; } });

  it("loads no server code, secrets, actions or real names", () => {
    const todo = [...files(join(src, "lib/demo")), ...files(join(src, "app/demo"))];
    expect(todo.length).toBeGreaterThan(3);
    const seen = new Set<string>();
    const bad: string[] = [];
    while (todo.length) {
      const f = todo.pop()!;
      if (seen.has(f)) continue;
      seen.add(f);
      const code = readFileSync(f, "utf8");
      const name = f.slice(src.length + 1);
      if (/["']server-only["']|^["']use server["']|process\.env|\bfetch\(/m.test(code)) bad.push(name);
      // The code goes to the visitor too (comments don't), so sample values count.
      const shipped = code.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
      for (const w of shipped.match(/\b[A-Z][a-z']+\b/g) ?? []) if (REAL_NAMES.has(w.toLowerCase())) bad.push(`${name}: ${w}`);
      for (const m of code.matchAll(/^(import|export)\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']|^import\s+["']([^"']+)["']/gm)) {
        if (m[2]) continue; // types are gone once built
        const spec = m[3] ?? m[4];
        const base = spec.startsWith("@/") ? join(src, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(f), spec) : null;
        const hit = base && find(base);
        if (hit) todo.push(hit);
      }
    }
    expect(bad).toEqual([]);
  });
});
